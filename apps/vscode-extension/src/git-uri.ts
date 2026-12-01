import * as vscode from 'vscode';
import type { RepositoryController } from '@git4vsc/repo-state';

interface GitResource {
  root: string;
  path: string;
  revision: string | null;
}

export function parseGitResourceUri(uri: vscode.Uri): GitResource | undefined {
  if (uri.scheme !== 'git4vsc') return;
  try {
    const value = JSON.parse(decodeURIComponent(uri.query)) as Partial<GitResource> | null;
    if (typeof value?.root !== 'string' || typeof value.path !== 'string') return;
    if (value.revision !== null && typeof value.revision !== 'string') return;
    return { root: value.root, path: value.path, revision: value.revision };
  } catch {
    return undefined;
  }
}

export function gitResourceUri(repository: RepositoryController, path: string, revision: string | null): vscode.Uri {
  return vscode.Uri.from({
    scheme: 'git4vsc',
    path: `/${path.replaceAll('\\', '/')}`,
    query: encodeURIComponent(JSON.stringify({ root: repository.root, path, revision }))
  });
}
