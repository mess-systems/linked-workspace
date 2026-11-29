// SPDX-License-Identifier: AGPL-3.0-only
import { mountCollabFromDocument } from './collab-app.js';
import { mountWorkspaceShell } from './shell.js';

const g = globalThis as unknown as {
  ArchDiagramWorkspace?: { mount: () => void };
  __linkedWorkspaceMounted?: boolean;
};

function mount(): void {
  // Mount independently so a failure in one surface (e.g. canvas) does not
  // blank the other (nav/wiki), and vice versa.
  try {
    mountWorkspaceShell();
  } catch (err) {
    console.error('[arch] workspace shell failed to mount:', err);
  }
  try {
    mountCollabFromDocument();
  } catch (err) {
    console.error('[arch] collab canvas failed to mount:', err);
  }
}

g.ArchDiagramWorkspace = { mount };

if (!g.__linkedWorkspaceMounted) {
  g.__linkedWorkspaceMounted = true;
  mount();
}
