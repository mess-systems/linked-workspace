# Design: lw-chg-023 decision logs to audit

## Decisions

- D1: endpoint `POST /api/opa-decisions`, bearer shared secret `OPA_DECISION_SECRET`; constant-time
  compare; 403 + audited denial on mismatch; never log the secret.
- D2: store only decision metadata (decision_id, principal, action, result, reason/rule, time);
  strip input bodies before append (AC-2).
- D3: app-side policy denials record the decision_id returned by OPA in the same audit line shape,
  so correlation is a single grep (AC-1).
- D4: compose plugin `decision_logs` console=false, plugin upload to the app endpoint; pinned image
  unchanged.

## Open questions

- Q1: batch size/flush interval defaults for the plugin (propose 100 events / 5 s, calibrate later).

## Risks

- Upload endpoint becomes a write surface: secret + fail-closed + rate limit via existing body cap.
- Log growth: retention stays with LW-FR-AUD-003; no new retention code here.
