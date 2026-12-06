// SPDX-License-Identifier: AGPL-3.0-only
/** Diagram agent chat panel: streaming SSE, ghost preview, proposal apply/discard. */
import { archProjectFromYDoc, getActiveTimeLayerId, replaceProjectInYDoc } from '@linked-workspace/arch-collab';
import type { ArchProject } from '@linked-workspace/arch-core';
import { parseSyntheticCompositeDiagramId, resolveRenderModel } from '@linked-workspace/arch-render';
import { parseAgentSseLine } from '@linked-workspace/arch-agent';
import type { CollabContext } from './context.js';
import { tr } from './i18n.js';
import { agentStateFor, agentErrorKey, errorKindFor, toolChipLabel, type AgentState } from './ui/agent-state.js';

export function installAgent(collab: CollabContext): void {
  const { ui, ydoc, agent } = collab;

  function agentLogEl(): HTMLElement | null {
    return document.getElementById('agent-log');
  }

  function scrollAgentLog(): void {
    const log = agentLogEl();
    if (log) log.scrollTop = log.scrollHeight;
  }

  function agentAddMessage(role: 'user' | 'assistant', text: string): HTMLElement | null {
    const log = agentLogEl();
    if (!log) return null;
    const div = document.createElement('div');
    div.className = `agent-msg ${role}`;
    div.textContent = text;
    log.appendChild(div);
    scrollAgentLog();
    return div;
  }

  function agentAddToolChip(name: string, state: 'call' | 'result' | 'error', summary: string): void {
    const log = agentLogEl();
    if (!log) return;
    const chip = document.createElement('div');
    chip.className = `agent-tool ${state === 'result' ? 'ok' : state === 'error' ? 'fail' : ''}`;
    const label = document.createElement('span');
    label.className = 't-name';
    label.textContent = state === 'call' ? `${name}…` : name;
    chip.appendChild(label);
    if (summary) {
      const sum = document.createElement('span');
      sum.textContent = summary;
      chip.appendChild(sum);
    }
    log.appendChild(chip);
    scrollAgentLog();
  }

  function agentSetStatus(text: string): void {
    const el = document.getElementById('agent-status');
    if (el) el.textContent = text;
  }

  let agentError: string | null = null;
  let settingsAccess: 'ok' | 'forbidden' = 'ok';

  /** L-09: drive data-agent-state + section visibility. */
  function agentSetState(): void {
    const panel = document.getElementById('agent-panel');
    if (!panel) return;
    const state: AgentState = agentStateFor({
      enabled: agent.enabled,
      running: agent.running,
      hasProposal: !!agent.proposal,
      hasError: agentError !== null,
    });
    panel.setAttribute('data-agent-state', state);
    const disabled = document.getElementById('agent-disabled');
    const errBox = document.getElementById('agent-error');
    const suggest = document.getElementById('agent-suggest');
    const log = document.getElementById('agent-log');
    const composer = document.getElementById('agent-composer');
    const adminNote = document.getElementById('agent-admin-note');
    if (disabled) disabled.hidden = state !== 'unconfigured';
    if (errBox) errBox.hidden = state !== 'error';
    if (suggest) suggest.hidden = !(state === 'empty');
    if (log) log.hidden = !(state === 'thinking' || state === 'draft' || state === 'error');
    if (composer) composer.classList.toggle('disabled', state === 'unconfigured' || state === 'error');
    if (adminNote) adminNote.hidden = settingsAccess !== 'forbidden';
    // Admin sees the "Open settings" buttons in unconfigured/error states.
    for (const id of ['agent-open-settings', 'agent-error-settings']) {
      const b = document.getElementById(id);
      if (b) b.hidden = settingsAccess !== 'ok';
    }
    if (state === 'error' && agentError) {
      const kind = errorKindFor(agentError);
      const text = document.getElementById('agent-error-text');
      if (text) text.textContent = tr(agentErrorKey(kind));
      const det = document.getElementById('agent-error-detail-text');
      if (det) det.textContent = agentError.replace(/Bearer\s+\S+/gi, 'Bearer ***');
    }
    document.getElementById('agent-panel')?.classList.toggle('disabled', state === 'unconfigured');
  }

  function agentSetRunning(running: boolean): void {
    agent.running = running;
    const send = document.getElementById('agent-send') as HTMLButtonElement | null;
    const stop = document.getElementById('agent-stop') as HTMLButtonElement | null;
    const input = document.getElementById('agent-input') as HTMLTextAreaElement | null;
    if (send) {
      send.disabled = running;
      send.style.display = running ? 'none' : '';
    }
    if (stop) stop.style.display = running ? '' : 'none';
    if (input) input.disabled = running;
    agentSetState();
  }

  function agentUpdatePreviewToggle(): void {
    const btn = document.getElementById('agent-preview-toggle');
    if (btn) btn.textContent = tr(agent.previewOn ? 'agent.previewOn' : 'agent.previewOff');
  }

  function agentShowProposalBar(): void {
    const bar = document.getElementById('agent-proposal-bar');
    const summary = document.getElementById('agent-proposal-summary');
    if (!bar) return;
    if (agent.proposal) {
      bar.classList.add('visible');
      if (summary) {
        summary.textContent = tr('agent.proposalSummary', {
          name: agent.proposal.name,
          elements: agent.proposal.elements.length,
          relations: agent.proposal.relations.length,
          views: agent.proposal.views.length,
        });
      }
      agentUpdatePreviewToggle();
    } else {
      bar.classList.remove('visible');
    }
  }

  /** Render the proposal as a ghost overlay so the user can compare before applying. */
  function agentBuildPreview(): void {
    agent.proposalSpec = null;
    if (!agent.proposal) {
      ui.dirty = true;
      return;
    }
    try {
      agent.proposalSpec = resolveRenderModel(agent.proposal, ui.activeViewId);
    } catch {
      agent.proposalSpec = null;
    }
    ui.dirty = true;
  }

  function agentSetProposal(project: ArchProject | null): void {
    agent.proposal = project;
    agentBuildPreview();
    agentShowProposalBar();
    agentSetState();
  }

  function agentApplyProposal(): void {
    if (!agent.proposal) return;
    if (!collab.requireWriteAccess()) return;
    replaceProjectInYDoc(ydoc, agent.proposal);
    ui.selected.clear();
    agentSetProposal(null);
    agentSetStatus(tr('agent.applied'));
    agentAddMessage('assistant', 'Applied the proposed diagram to the room. (Undo with Ctrl+Z.)');
    collab.fitView();
  }

  function agentDiscardProposal(): void {
    agentSetProposal(null);
    agentSetStatus('');
    agentSetState();
  }

  function selectedElementIdsForAgent(): string[] {
    const ids: string[] = [];
    for (const id of ui.selected) {
      // Synthetic frame/bundle ids are view artifacts, not elements.
      if (parseSyntheticCompositeDiagramId(id) !== null) continue;
      ids.push(id);
    }
    return [...new Set(ids)];
  }

  async function agentSend(): Promise<void> {
    if (!collab.requireWriteAccess() || agent.running) return;
    if (!agent.enabled) {
      agentSetStatus(tr('agent.unconfigured'));
      return;
    }
    const input = document.getElementById('agent-input') as HTMLTextAreaElement | null;
    const prompt = input?.value.trim() ?? '';
    if (!prompt) return;
    if (input) input.value = '';

    agentAddMessage('user', prompt);
    agent.assistantText = '';
    agent.assistantEl = agentAddMessage('assistant', '');
    agentError = null;
    agentSetRunning(true);
    agentSetStatus(tr('agent.queued'));
    agentSetProposal(null);

    const ac = new AbortController();
    agent.abort = ac;

    try {
      const currentProject = archProjectFromYDoc(ydoc);
      const res = await fetch(`${window.location.origin}/api/agent/diagram`, {
        method: 'POST',
        credentials: 'include',
        signal: ac.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          prompt,
          room: collab.getRoomName(),
          currentProject,
          sessionId: agent.sessionId,
          context: {
            activeViewId: ui.activeViewId,
            activeTimeLayerId: getActiveTimeLayerId(ydoc),
            selectedElementIds: selectedElementIdsForAgent(),
          },
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({})) as { message?: string };
        throw new Error(data.message ?? `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const handleEvent = (line: string): void => {
        const ev = parseAgentSseLine(line);
        if (!ev) return;
        if (ev.type === 'status') {
          if (ev.phase === 'queued') agentSetStatus(tr('agent.queued'));
          else if (ev.phase === 'running') agentSetStatus(tr('agent.working'));
          else if (ev.phase === 'done' && !agent.proposal) agentSetStatus(agent.assistantText ? '' : tr('agent.finished'));
        } else if (ev.type === 'text') {
          agent.assistantText += ev.delta;
          if (agent.assistantEl) agent.assistantEl.textContent = agent.assistantText;
          scrollAgentLog();
        } else if (ev.type === 'tool') {
          agentAddToolChip(toolChipLabel(ev.name), ev.state, ev.summary ?? '');
        } else if (ev.type === 'proposal') {
          agentSetProposal(ev.archProject);
          agentSetStatus(
            tr('agent.proposalReady', { apply: tr('apply.button'), discard: tr('reject.button') }),
          );
        } else if (ev.type === 'error') {
          // L-09: keep the first (root-cause) error; later events are fallout.
          agentError = agentError ?? ev.message;
          // B-05: the status line shows the localized error-kind phrase; the
          // raw message stays in the log and the collapsible detail block.
          agentSetStatus(tr('agent.errorPrefix') + ' ' + tr(agentErrorKey(errorKindFor(ev.message))));
          agentAddMessage('assistant', `${tr('agent.errorPrefix')} ${ev.message}`);
        }
      };

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (line) handleEvent(line);
        }
      }
      if (buffer.trim()) handleEvent(buffer.trim());
      // L-09: an SSE error event already set agentError — do not wipe it here.
      if (!agent.proposal && !agent.assistantText && !agentError) {
        agentSetStatus(tr('agent.finishedNoProposal'));
      }
      agentSetState();
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        agentSetStatus(tr('agent.stopped'));
        agentError = null;
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        agentError = msg;
        agentSetStatus(`${tr('agent.errorPrefix')} ${msg}`);
        if (agent.assistantEl) agent.assistantEl.textContent = agent.assistantText || `${tr('agent.errorPrefix')} ${msg}`;
      }
      agentSetState();
    } finally {
      agentSetRunning(false);
      agent.abort = null;
      agent.assistantEl = null;
      agent.assistantText = '';
    }
  }

  function setAgentPanelOpen(open: boolean): void {
    agent.open = open;
    if (open) {
      if (ui.libraryOpen) {
        ui.libraryOpen = false;
        if (collab.dockTab() === 'library') collab.closeDock();
      }
      collab.openDock('agent');
    } else if (collab.dockTab() === 'agent') {
      collab.closeDock();
    }
    collab.syncSidePanels();
    if (open) {
      void refreshAgentEnabled();
      (document.getElementById('agent-input') as HTMLTextAreaElement | null)?.focus();
    }
  }

  async function refreshAgentEnabled(): Promise<void> {
    try {
      const res = await fetch('/api/workspace');
      const data = (await res.json()) as { agentEnabled?: boolean; agentModel?: string | null };
      agent.enabled = Boolean(data.agentEnabled);
      agent.modelId = data.agentModel?.trim() || null;
    } catch {
      agent.enabled = false;
      agent.modelId = null;
    }
    document.getElementById('agent-panel')?.classList.toggle('disabled', !agent.enabled);
    const llm = agent.enabled && agent.modelId ? agent.modelId : 'off';
    const bar = document.getElementById('agent-model-label');
    if (bar) {
      bar.textContent = llm === 'off' ? tr('status.llmOff') : `llm: ${llm}`;
      bar.title = agent.enabled
        ? `Diagram agent model: ${llm}`
        : 'Diagram agent is not configured (AGENT_MODEL unset)';
    }
    const panel = document.getElementById('agent-panel-model');
    if (panel) panel.textContent = agent.enabled && agent.modelId ? agent.modelId : '';
    if (!agent.enabled) {
      agentSetStatus('');
    }
    // L-08/L-09: non-admins see the admin note; drives data-agent-state.
    const { probeSettingsAccess } = await import('./settings.js');
    settingsAccess = await probeSettingsAccess();
    const note = document.getElementById('agent-admin-note');
    if (note && settingsAccess === 'forbidden') note.textContent = tr('agent.adminOnly');
    agentSetState();
  }

  document.getElementById('btn-agent')?.addEventListener('click', () => {
    if (!collab.requireWriteAccess()) return;
    setAgentPanelOpen(!agent.open);
  });
  document.getElementById('agent-close')?.addEventListener('click', () => setAgentPanelOpen(false));
  document.getElementById('agent-send')?.addEventListener('click', () => void agentSend());
  document.getElementById('agent-stop')?.addEventListener('click', () => agent.abort?.abort());
  document.getElementById('agent-apply')?.addEventListener('click', () => agentApplyProposal());
  document.getElementById('agent-discard')?.addEventListener('click', () => agentDiscardProposal());
  document.getElementById('agent-preview-toggle')?.addEventListener('click', () => {
    agent.previewOn = !agent.previewOn;
    agentUpdatePreviewToggle();
    ui.dirty = true;
  });
  document.getElementById('agent-input')?.addEventListener('keydown', (e) => {
    // L-09: Enter sends, Shift+Enter newline, IME composition Enter does not send.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void agentSend();
    }
  });
  document.getElementById('agent-retry')?.addEventListener('click', () => {
    agentError = null;
    agentSetState();
    void agentSend();
  });
  for (const id of ['agent-open-settings', 'agent-error-settings']) {
    document.getElementById(id)?.addEventListener('click', () =>
      window.dispatchEvent(new Event('lw:open-settings')),
    );
  }
  // Localize chip prompts on language change.
  const syncChipPrompts = (): void => {
    document.querySelectorAll<HTMLButtonElement>('.agent-chip[data-prompt-key]').forEach((chip) => {
      const key = chip.getAttribute('data-prompt-key');
      if (key) chip.setAttribute('data-prompt', tr(`agent.prompt.${key.split('.').pop()}`));
    });
  };
  document.addEventListener('linked-workspace:lang-changed', () => {
    syncChipPrompts();
    agentSetState();
  });
  syncChipPrompts();
  document.querySelectorAll('.agent-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const input = document.getElementById('agent-input') as HTMLTextAreaElement | null;
      if (input) {
        input.value = chip.getAttribute('data-prompt') ?? '';
        input.focus();
      }
    });
  });

  collab.setAgentPanelOpen = setAgentPanelOpen;
  collab.refreshAgentEnabled = refreshAgentEnabled;
  window.addEventListener('lw:agent-settings-changed', () => void refreshAgentEnabled());
}
