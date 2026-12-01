const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const vscode = require('vscode');

function git(...args) {
  const cwd = vscode.workspace.workspaceFolders[0].uri.fsPath;
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

async function acceptMergeSide(tab, side, expected) {
  const file = tab.input.result.fsPath;
  for (let attempt = 0; attempt < 100; attempt++) {
    await vscode.commands.executeCommand(`merge.acceptAllInput${side}`);
    const result = vscode.workspace.textDocuments.find(document =>
      (document.uri.scheme === 'file' || document.uri.scheme === 'merge-result')
      && document.uri.fsPath === file && document.getText().trim() === expected);
    if (result) return;
    await delay(50);
  }
  assert.fail(`Merge editor did not accept the resolution for ${tab.label}`);
}

async function activeMergeTab(path) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    if (tab?.label.includes(path) && tab.input?.base?.scheme === 'git4vsc') return tab;
    await delay(50);
  }
  assert.fail(`The merge editor for ${path} did not open`);
}

async function restoreMergeTab(path) {
  const root = git('rev-parse', '--show-toplevel');
  const stage = revision => vscode.Uri.from({
    scheme: 'git4vsc',
    path: `/${path}`,
    query: encodeURIComponent(JSON.stringify({ root, path, revision }))
  });
  await vscode.commands.executeCommand('_open.mergeEditor', {
    base: stage(':1'),
    input1: { uri: stage(':2') },
    input2: { uri: stage(':3') },
    output: vscode.Uri.joinPath(vscode.Uri.file(root), path)
  });
  return activeMergeTab(path);
}

suite('Git4VSC Extension Host', () => {
  test('activates and registers public commands', async () => {
    const extension = vscode.extensions.all.find(candidate => candidate.packageJSON.name === 'git4vsc' && candidate.packageJSON.publisher === 'Listen');
    assert.ok(extension, 'extension should be installed in the development host');
    await extension.activate();
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes('git4vsc.refresh'));
    assert.ok(commands.includes('git4vsc.openLog'));
    assert.ok(commands.includes('git4vsc.showFileHistory'));
    assert.ok(commands.includes('git4vsc.toggleBlameAnnotations'));
    assert.ok(commands.includes('git4vsc.showBlameCommit'));
    assert.ok(commands.includes('git4vsc.openWorktrees'));
    assert.ok(commands.includes('git4vsc.newWorktree'));
    assert.ok(commands.includes('git4vsc.worktrees.focus'));
    assert.ok(commands.includes('git4vsc.openSettings'));
    assert.ok(commands.includes('git4vsc.toggleLog'));
    assert.ok(commands.includes('git4vsc.openCommitView'));
    assert.ok(commands.includes('git4vsc.showBranchMenu'));
    assert.ok(commands.includes('git4vsc.updateCurrentBranch'));
    assert.ok(commands.includes('git4vsc.pushCurrentBranch'));
    assert.ok(commands.includes('git4vsc.stashChanges'));
    assert.ok(commands.includes('git4vsc.manageStashes'));
    assert.ok(commands.includes('git4vsc.justifyPanel'));
    assert.ok(commands.includes('git4vsc.repositories.focus'));
    assert.ok(commands.includes('git4vsc.resolveConflicts'));
    assert.ok(commands.includes('git4vsc.openConflict'));
    assert.ok(commands.includes('git4vsc.markConflictResolved'));
    assert.ok(commands.includes('git4vsc.completeConflictFile'));
    assert.ok(commands.includes('git4vsc.continueOperation'));
    assert.ok(commands.includes('git4vsc.abortOperation'));
  });

  test('advances from a restored merge tab and a terminal resolution, then leaves the merge ready to complete', async function () {
    this.timeout(20_000);
    const unrelated = await vscode.workspace.openTextDocument({ content: 'Keep this editor open' });
    const unrelatedEditor = await vscode.window.showTextDocument(unrelated);
    const initialHead = git('rev-parse', 'HEAD');
    // Restore the editor input directly, before Git4VSC has an in-memory conflict session.
    const first = await restoreMergeTab('first.txt');

    await acceptMergeSide(first, 1, 'current first.txt');
    const otherFile = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'second.txt');
    await vscode.commands.executeCommand('git4vsc.completeConflictFile', otherFile);
    assert.ok(git('ls-files', '-u', '--', 'first.txt'), 'a different editor toolbar must not resolve the active file');
    await vscode.commands.executeCommand('git4vsc.completeConflictFile', first.input.result);
    const second = await activeMergeTab('second.txt');
    assert.ok(!vscode.window.tabGroups.all.flatMap(group => group.tabs).some(tab => tab.label === first.label));
    assert.equal(git('ls-files', '-u', '--', 'first.txt'), '');
    assert.equal(git('show', ':first.txt'), 'current first.txt');

    await acceptMergeSide(second, 2, 'incoming second.txt');
    await vscode.commands.executeCommand('workbench.action.files.save');
    // Allow the worktree change to refresh first, then stage while the index watcher used to be suppressed.
    await delay(420);
    git('add', '--', 'second.txt');
    const third = await activeMergeTab('third.txt');
    assert.ok(!vscode.window.tabGroups.all.flatMap(group => group.tabs).some(tab => tab.label === second.label));
    assert.equal(git('show', ':second.txt'), 'incoming second.txt');

    await acceptMergeSide(third, 2, 'incoming third.txt');
    await vscode.commands.executeCommand('git4vsc.markConflictResolved');
    const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs);
    assert.ok(!tabs.some(tab => tab.label === third.label));
    assert.ok(tabs.some(tab => tab.input?.uri?.toString() === unrelatedEditor.document.uri.toString()));
    assert.equal(git('ls-files', '-u'), '');
    assert.equal(git('show', ':third.txt'), 'incoming third.txt');
    assert.equal(git('rev-parse', 'HEAD'), initialHead);
    assert.ok(git('rev-parse', '--verify', 'MERGE_HEAD'));

    await vscode.commands.executeCommand('git4vsc.continueOperation', { view: 'git4vsc.conflicts' });
    assert.equal(git('rev-list', '--parents', '-1', 'HEAD').split(' ').length, 3);
  });
});
