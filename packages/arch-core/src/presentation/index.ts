// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Presentation module (ADR-022 layer L2): vocabulary, presentation profile
 * schema and resolver, built-in profiles. Created in lw-chg-032 P7.
 *
 * Import direction: this module may import from `../schema/` (L0 model);
 * model modules under `schema/` and behaviour packages must not import from
 * here (enforced by scripts/check-boundaries.ts, AC-51).
 */
export * from './vocabulary.js';
export * from './profiles.js';
