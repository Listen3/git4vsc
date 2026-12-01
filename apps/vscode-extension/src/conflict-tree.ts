import { basename, dirname } from 'node:path';
import * as vscode from 'vscode';
import type { MergeConflict, RepositoryPhase, RepositoryStatus } from '@git4vsc/shared-types';
import type { RepositoryController } from '@git4vsc/repo-state';

export interface ConflictRepositoryNode {
  kind: 'repository';
  repository: RepositoryController;
}

export interface ConflictFileNode {
  kind: 'conflict';
  repository: RepositoryController;
  conflict: MergeConflict;
  path: string;
}

interface ContinueNode {
  kind: 'continue';
  repository: RepositoryController;
}

export type ConflictTreeNode = ConflictRepositoryNode | ConflictFileNode | ContinueNode;

export function unresolvedCount(status: RepositoryStatus | null): number {
  return status?.changes.filter(change => change.conflict).length ?? 0;
}

export function completionLabel(phase: RepositoryPhase | undefined): string | undefined {
  switch (phase) {
    case 'merging': return 'Complete Merge';
    case 'rebasing': return 'Continue Rebase';
    case 'cherry-picking': return 'Continue Cherry-Pick';
    case 'reverting': return 'Continue Revert';
  }
}

const kindLabels: Record<MergeConflict['kind'], string> = {
  'both-modified': 'both modified',
  'both-added': 'both added',
  'deleted-by-us': 'deleted by current',
  'deleted-by-them': 'deleted by incoming',
  'added-by-us': 'added by current',
  'added-by-them': 'added by incoming',
  'both-deleted': 'both deleted'
};

export class ConflictTree implements vscode.TreeDataProvider<ConflictTreeNode>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: vscode.TreeView<ConflictTreeNode>;
  private activeRepository: RepositoryController | null = null;
  private activePath: string | null = null;

  constructor(private readonly repositories: () => readonly RepositoryController[]) {
    this.view = vscode.window.createTreeView('git4vsc.conflicts', { treeDataProvider: this });
  }

  dispose(): void { this.view.dispose(); this.changed.dispose(); }

  get workflowRepositories(): readonly RepositoryController[] {
    const repositories = this.repositories().filter(repository => repository.root !== this.activeRepository?.root);
    return (this.activeRepository ? [this.activeRepository, ...repositories] : repositories)
      .filter(repository => unresolvedCount(repository.snapshot.status) || completionLabel(repository.snapshot.status?.phase));
  }

  refresh(repository: RepositoryController | null, path: string | null): void {
    this.activeRepository = repository;
    this.activePath = path;
    const repositories = this.workflowRepositories;
    const count = repositories.reduce((total, candidate) => total + unresolvedCount(candidate.snapshot.status), 0);
    const completion = completionLabel(repositories[0]?.snapshot.status?.phase);
    this.view.badge = count ? { value: count, tooltip: `${count} files need conflict resolution` } : undefined;
    this.view.description = count ? `${count} to resolve` : repositories.length ? 'Ready to continue' : '';
    this.view.message = count
      ? 'Resolve each file in the Merge Editor, then choose Save Resolution and Open Next.'
      : completion ? `All conflicts resolved. Select ${completion} to finish this step.` : '';
    void vscode.commands.executeCommand('setContext', 'git4vsc.hasConflictWorkflow', repositories.length > 0);
    void vscode.commands.executeCommand('setContext', 'git4vsc.hasConflicts', count > 0);
    void vscode.commands.executeCommand('setContext', 'git4vsc.operationInProgress', repositories.some(candidate => completionLabel(candidate.snapshot.status?.phase)));
    this.changed.fire();
  }

  focus(): Thenable<unknown> {
    return vscode.commands.executeCommand('git4vsc.conflicts.focus');
  }

  async reveal(repository: RepositoryController, conflict: MergeConflict): Promise<void> {
    if (this.view.visible && this.workflowRepositories.includes(repository)) {
      await this.view.reveal({ kind: 'conflict', repository, conflict, path: conflict.path }, { select: true, focus: false });
    }
  }

  getTreeItem(node: ConflictTreeNode): vscode.TreeItem {
    if (node.kind === 'repository') {
      const status = node.repository.snapshot.status;
      const count = unresolvedCount(status);
      const item = new vscode.TreeItem(basename(node.repository.root), vscode.TreeItemCollapsibleState.Expanded);
      item.id = `repository:${node.repository.root}`;
      item.description = count ? `${count} unresolved` : 'All conflicts resolved';
      item.tooltip = node.repository.root;
      item.iconPath = new vscode.ThemeIcon('repo');
      item.contextValue = 'git4vsc.conflictRepository';
      return item;
    }
    if (node.kind === 'continue') {
      const label = completionLabel(node.repository.snapshot.status?.phase) ?? 'Continue Git Operation';
      const item = new vscode.TreeItem(label);
      item.id = `continue:${node.repository.root}`;
      item.iconPath = new vscode.ThemeIcon('check');
      item.command = { command: 'git4vsc.continueOperation', title: label, arguments: [node] };
      item.contextValue = 'git4vsc.conflictContinue';
      return item;
    }
    const folder = dirname(node.path);
    const isActive = node.repository === this.activeRepository && node.path === this.activePath;
    const item = new vscode.TreeItem(basename(node.path), vscode.TreeItemCollapsibleState.None);
    item.id = `conflict:${node.repository.root}:${node.path}`;
    item.description = [isActive ? 'Resolving' : undefined, folder === '.' ? undefined : folder, kindLabels[node.conflict.kind]].filter(Boolean).join(' · ');
    item.tooltip = `${node.path}\nCurrent: ${node.conflict.ours ? 'modified' : 'deleted'}\nIncoming: ${node.conflict.theirs ? 'modified' : 'deleted'}`;
    item.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.warningForeground'));
    item.contextValue = 'git4vsc.conflict';
    item.command = { command: 'git4vsc.openConflict', title: 'Open Merge Editor', arguments: [node] };
    return item;
  }

  async getChildren(node?: ConflictTreeNode): Promise<ConflictTreeNode[]> {
    if (!node) {
      return this.workflowRepositories.map(repository => ({ kind: 'repository', repository }));
    }
    if (node.kind !== 'repository') return [];
    const status = node.repository.snapshot.status;
    if (!unresolvedCount(status)) return completionLabel(status?.phase) ? [{ kind: 'continue', repository: node.repository }] : [];
    return (await node.repository.git.conflicts(node.repository.location)).map(conflict => ({
      kind: 'conflict', repository: node.repository, conflict, path: conflict.path
    }));
  }

  getParent(node: ConflictTreeNode): ConflictRepositoryNode | undefined {
    return node.kind === 'repository' ? undefined : { kind: 'repository', repository: node.repository };
  }
}
