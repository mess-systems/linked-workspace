// SPDX-License-Identifier: AGPL-3.0-only
import { mountCollabFromDocument } from './collab-app.js';
import { mountWorkspaceShell } from './shell.js';
import { mountDemoMode } from './demo.js';
import { initThemeControls } from './theme.js';
import { initI18n } from './i18n.js';
import { initIcons, initTopBarIcons } from './ui/icons.js';

const g = globalThis as unknown as {
  ArchDiagramWorkspace?: { mount: () => void };
  __linkedWorkspaceMounted?: boolean;
};

function mount(): void {
  try {
    initThemeControls();
  } catch (err) {
    console.error('[arch] theme controls failed to mount:', err);
  }
  try {
    initIcons(document);
    initTopBarIcons(document);
  } catch (err) {
    console.error('[arch] icon injection failed to mount:', err);
  }
  try {
    void initI18n();
  } catch (err) {
    console.error('[arch] i18n failed to mount:', err);
  }
  // Mount independently so a failure in one surface (e.g. canvas) does not
  // blank the other (nav/wiki), and vice versa.
  try {
    mountWorkspaceShell();
  } catch (err) {
    console.error('[arch] workspace shell failed to mount:', err);
  }
  try {
    void mountDemoMode();
  } catch (err) {
    console.error('[arch] demo mode failed to mount:', err);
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
