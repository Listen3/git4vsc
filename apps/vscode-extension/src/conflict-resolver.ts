import * as vscode from 'vscode';
import type { MergeConflict } from '@git4vsc/shared-types';
import type { RepositoryController } from '@git4vsc/repo-state';
import { completionLabel, unresolvedCount, type ConflictTree } from './conflict-tree.js';
import { gitResourceUri, parseGitResourceUri } from './git-uri.js';

export class ConflictResolver implements vscode.Disposable {
  private readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 101);
  private repository: RepositoryController | null = null;
  private activePath: string | null = null;
  private queue: string[] = [];
  private busy = false;

  constructor(
    private readonly tree: ConflictTree,
    private readonly openRepository: (root: string) => Promise<RepositoryController>
  ) {}

  dispose(): void { this.status.dispose(); }

  get activeRepository(): RepositoryController | null { return this.repository; }

  refresh(): void {
    const repository = this.repository;
    const path = this.activePath;
    const snapshot = repository?.snapshot;
    if (repository && path && snapshot?.status && !snapshot.operation && !snapshot.loading.has('status')
      && !snapshot.status.changes.some(change => change.conflict && change.path === path)) {
      void this.run(() => this.advance(repository, [path], true));
    }
    this.updatePresentation();
  }

  async start(repository: RepositoryController, preferredPath?: string): Promise<void> {
    await this.run(async () => {
      const conflicts = await repository.git.conflicts(repository.location);
      if (!conflicts.length && !completionLabel(repository.snapshot.status?.phase)) {
        void vscode.window.showInformationMessage('Git4VSC: No unresolved conflicts remain.');
        return;
      }
      this.setSession(repository, conflicts);
      this.updatePresentation();
      await this.tree.focus();
      const conflict = conflicts.find(candidate => candidate.path === preferredPath) ?? conflicts[0];
      if (conflict) await this.showConflict(repository, conflict);
    });
  }

  open(repository: RepositoryController, path: string): Promise<void> {
    return this.run(() => this.openPath(repository, path));
  }

  private async openPath(repository: RepositoryController, path: string): Promise<void> {
    const conflicts = await repository.git.conflicts(repository.location);
    const conflict = conflicts.find(candidate => candidate.path === path);
    if (!conflict) {
      void vscode.window.showInformationMessage(`Git4VSC: ${path} is already resolved.`);
      return;
    }
    if (this.repository !== repository) this.setSession(repository, conflicts);
    await this.showConflict(repository, conflict);
  }

  private async showConflict(repository: RepositoryController, conflict: MergeConflict): Promise<void> {
    const { path } = conflict;
    this.activePath = path;
    this.updatePresentation();
    await this.tree.reveal(repository, conflict);

    const current = { uri: gitResourceUri(repository, path, ':2'), title: 'Current', detail: repository.snapshot.status?.branch ?? 'HEAD' };
    const incoming = { uri: gitResourceUri(repository, path, ':3'), title: 'Incoming' };
    await vscode.commands.executeCommand('_open.mergeEditor', {
      base: gitResourceUri(repository, path, ':1'),
      input1: current,
      input2: incoming,
      output: resultUri(repository, path)
    });
    await vscode.commands.executeCommand('merge.columnLayout');
    await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
  }

  completeActiveFile(resource?: vscode.Uri): Promise<void> {
    return this.run(async () => {
      const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
      const input = mergeInput(tab);
      if (!input?.base || !input.result || (resource && input.result.toString() !== resource.toString())) return;
      const source = parseGitResourceUri(input.base);
      if (source?.revision !== ':1') return;
      const repository = this.repository?.root === source.root ? this.repository : await this.openRepository(source.root);
      if (!isConflictTab(vscode.window.tabGroups.activeTabGroup.activeTab, repository, source.path)) return;
      await this.resolveFile(repository, source.path);
    });
  }

  markResolved(repository = this.repository, path = this.activePath): Promise<void> {
    return repository && path ? this.run(() => this.resolveFile(repository, path)) : Promise.resolve();
  }

  private async resolveFile(repository: RepositoryController, path: string): Promise<void> {
    if (!repository.snapshot.status?.changes.some(change => change.conflict && change.path === path)) return;
    const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
    if (isConflictTab(activeTab, repository, path)) {
      // The native action also saves temporary merge results and confirms unresolved hunks.
      const result = await vscode.commands.executeCommand<{ successful: boolean }>('mergeEditor.acceptMerge');
      if (!result?.successful) return;
    } else {
      if (vscode.window.tabGroups.all.some(group => group.tabs.some(tab => isConflictTab(tab, repository, path)))) {
        await this.openPath(repository, path);
        return;
      }
      const uri = resultUri(repository, path).toString();
      const document = vscode.workspace.textDocuments.find(candidate => candidate.uri.toString() === uri);
      if (document?.isDirty && !await document.save()) return;
    }
    const conflicts = this.repository !== repository ? await repository.git.conflicts(repository.location) : null;
    await repository.markConflictResolved([path]);
    if (conflicts) this.setSession(repository, conflicts);
    await this.advance(repository, [path]);
  }

  accept(repository: RepositoryController, paths: readonly string[], side: 'ours' | 'theirs'): Promise<void> {
    return this.run(() => this.acceptSide(repository, paths, side));
  }

  private async acceptSide(repository: RepositoryController, paths: readonly string[], side: 'ours' | 'theirs'): Promise<void> {
    const label = side === 'ours' ? 'current' : 'incoming';
    const target = paths.length === 1 ? paths[0] : `${paths.length} files`;
    const confirmed = await vscode.window.showWarningMessage(`Accept ${label} version of ${target}?`, { modal: true }, `Accept ${label}`);
    if (!confirmed) return;
    await repository.acceptConflictSide(paths, side);
    await this.advance(repository, paths);
  }

  restart(repository: RepositoryController, path: string): Promise<void> {
    return this.run(() => this.restartPath(repository, path));
  }

  private async restartPath(repository: RepositoryController, path: string): Promise<void> {
    const confirmed = await vscode.window.showWarningMessage(`Restart conflict resolution for ${path}?`, { modal: true, detail: 'The current merge result in this file will be replaced with conflict markers.' }, 'Restart');
    if (!confirmed) return;
    await repository.restoreConflict([path]);
    await this.openPath(repository, path);
  }

  continue(repository: RepositoryController): Promise<void> {
    return this.run(() => this.continueGitOperation(repository));
  }

  private async continueGitOperation(repository: RepositoryController): Promise<void> {
    const conflicts = await repository.git.conflicts(repository.location);
    if (conflicts.length) {
      void vscode.window.showWarningMessage(`Resolve all ${conflicts.length} conflicts before continuing.`);
      await this.openRemaining(repository, conflicts);
      return;
    }
    const phase = repository.snapshot.status?.phase ?? 'normal';
    if (phase === 'normal' || phase === 'detached') {
      await repository.completeNonOperationConflict();
      this.finishSession();
      void vscode.window.showInformationMessage('All conflicts are resolved.');
      return;
    }
    await repository.continueOperation();
    const restoredConflicts = await repository.git.conflicts(repository.location);
    if (restoredConflicts.length) {
      await this.openRemaining(repository, restoredConflicts);
      return;
    }
    this.finishSession();
    void vscode.window.showInformationMessage(phase === 'merging' ? 'Merge completed.' : 'Git operation completed.');
  }

  abort(repository: RepositoryController): Promise<void> {
    return this.run(() => this.abortGitOperation(repository));
  }

  private async abortGitOperation(repository: RepositoryController): Promise<void> {
    const phase = repository.snapshot.status?.phase ?? 'operation';
    const confirmed = await vscode.window.showWarningMessage(`Abort the current ${phase} operation?`, { modal: true }, 'Abort');
    if (!confirmed) return;
    await repository.abortOperation();
    const restoredConflicts = await repository.git.conflicts(repository.location);
    if (restoredConflicts.length) {
      void vscode.window.showWarningMessage('The Git operation was aborted, but restoring stashed local changes caused conflicts.');
      await this.openRemaining(repository, restoredConflicts);
      return;
    }
    this.finishSession();
  }

  private async openRemaining(repository: RepositoryController, conflicts: readonly MergeConflict[]): Promise<void> {
    this.setSession(repository, conflicts);
    this.updatePresentation();
    await this.tree.focus();
    await this.showConflict(repository, conflicts[0]!);
  }

  private async advance(repository: RepositoryController, resolvedPaths: readonly string[], externalChange = false): Promise<void> {
    const conflicts = await repository.git.conflicts(repository.location);
    if (this.repository !== repository) this.setSession(repository, conflicts);
    this.activePath = null;
    const resolved = new Set(resolvedPaths);
    for (const conflict of conflicts) resolved.delete(conflict.path);
    const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs)
      .filter(tab => !tab.isDirty && [...resolved].some(path => isConflictTab(tab, repository, path)));
    if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
    if (!conflicts.length) {
      const phase = repository.snapshot.status?.phase ?? 'normal';
      if (phase === 'normal' || phase === 'detached') {
        // An external abort can also clear the index conflicts. In that case the user's stash may still need to be restored.
        if (!externalChange) await repository.completeNonOperationConflict();
        this.finishSession();
        if (!externalChange) void vscode.window.showInformationMessage('All conflicts are resolved.');
        return;
      }
      this.updatePresentation();
      await this.tree.focus();
      return;
    }
    const remaining = new Set(conflicts.map(conflict => conflict.path));
    const start = resolvedPaths.length ? this.queue.indexOf(resolvedPaths.at(-1)!) + 1 : 0;
    const next = [...this.queue.slice(start), ...this.queue.slice(0, start)].find(path => remaining.has(path));
    await this.showConflict(repository, conflicts.find(conflict => conflict.path === next) ?? conflicts[0]!);
  }

  private updatePresentation(): void {
    this.tree.refresh(this.repository, this.activePath);
    const repository = this.tree.workflowRepositories[0];
    if (!repository) { this.status.hide(); return; }
    const count = unresolvedCount(repository.snapshot.status);
    const label = completionLabel(repository.snapshot.status?.phase);
    const activePath = repository === this.repository ? this.activePath : null;
    this.status.backgroundColor = count ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    if (count && activePath) {
      this.status.text = count === 1 ? '$(check) Save Resolution · Last Conflict' : `$(check) Save & Next · ${count} Left`;
      this.status.tooltip = `${activePath}\nSave this file's resolution and move to the next step.`;
      this.status.command = 'git4vsc.markConflictResolved';
    } else if (count) {
      this.status.text = `$(warning) Resolve ${count} ${count === 1 ? 'Conflict' : 'Conflicts'}`;
      this.status.tooltip = repository.root;
      this.status.command = { command: 'git4vsc.resolveConflicts', title: 'Resolve Conflicts', arguments: [repository] };
    } else {
      this.status.text = `$(check) ${label}`;
      this.status.tooltip = `All conflicts resolved in ${repository.root}.`;
      this.status.command = { command: 'git4vsc.continueOperation', title: label!, arguments: [repository] };
    }
    this.status.show();
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await action();
    } catch (error) {
      void vscode.window.showErrorMessage(`Git4VSC: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.busy = false;
      this.updatePresentation();
    }
  }

  private setSession(repository: RepositoryController, conflicts: readonly MergeConflict[]): void {
    this.repository = repository;
    this.activePath = null;
    this.queue = conflicts.map(conflict => conflict.path);
  }

  private finishSession(): void {
    this.repository = null;
    this.activePath = null;
    this.queue = [];
  }
}

function resultUri(repository: RepositoryController, path: string): vscode.Uri {
  return vscode.Uri.joinPath(vscode.Uri.file(repository.root), path);
}

function mergeInput(tab: vscode.Tab | undefined): { base?: vscode.Uri; result?: vscode.Uri } | undefined {
  // VS Code exposes these merge inputs on Tab, but omits their class from the stable API typings.
  return tab?.input as { base?: vscode.Uri; result?: vscode.Uri } | undefined;
}

function isConflictTab(tab: vscode.Tab | undefined, repository: RepositoryController, path: string): boolean {
  const input = mergeInput(tab);
  return input?.base?.toString() === gitResourceUri(repository, path, ':1').toString()
    && input.result?.toString() === resultUri(repository, path).toString();
}
