// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { markdownLooksLikeLightpandaNavigationFailure } from './lightpanda-failure.js';

describe('markdownLooksLikeLightpandaNavigationFailure', () => {
  it('detects Navigation failed heading', () => {
    expect(
      markdownLooksLikeLightpandaNavigationFailure(
        '\n\n# Navigation failed\n\nReason: OperationTimedOut\n',
      ),
    ).toBe(true);
  });

  it('allows normal diagram markdown', () => {
    expect(markdownLooksLikeLightpandaNavigationFailure('# Architecture diagram\n\n## Nodes\n')).toBe(
      false,
    );
  });
});
