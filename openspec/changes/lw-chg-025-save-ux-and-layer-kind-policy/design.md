# Design: lw-chg-025 save UX and layer-kind policy

## Decisions

- D1: `layerKind` derived server-side from the write target: base model -> `base`; any time-slice
  override layer -> `override`. Rego matches `input.resource.layerKind`; literal names removed.
- D2: client save/edit gating uses the session affordance for the current target (extends the
  session payload with per-target write permission + reason code); no optimistic edits when denied.
- D3: divergence tracking reuses the proposal diff-summary util (elements/relations/views) against
  the last server revision; chip + list render from it.
- D4: Discard reuses the room hydrate/resync path (same as reconnect), exposed as an explicit
  control; no new persistence mechanism.
- D5: toast actions Retry / Discard / Switch-layer; Switch-layer offers the writable override layer
  (or creates one via the existing override flow).
- D6: startup OPA probe: POST a minimal decision to the configured URL; non-200/invalid shape ->
  config error + /ready not-ready; UI banner. Fail-closed behavior unchanged after startup.
- D7: reason codes shared with lw-chg-022 catalogs; new codes added in three locales in same commit.

## Open questions

- Q1: should base-model human edits be auto-routed into a new override layer instead of gated?
  Propose gated + explicit Switch-layer first (predictable), auto-route later if desired.

## Risks

- Client state machine touch is the regression-prone part; e2e covers chip/discard/blocked/named
  layer at three viewports; mutation-check AC-2 and AC-4.
