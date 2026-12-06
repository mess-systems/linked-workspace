/**
 * Fail when a change whose proposal Status is done still sits in openspec/changes/
 * (outside archive/). Shipped changes must be archived in the implementation pull request.
 */
import { loadChanges } from './plan-next.ts';

export function runArchive(root: string): string[] {
  try {
    return loadChanges(root)
      .filter((c) => c.status === 'done')
      .map(
        (c) =>
          `${c.name}: Status is done, but the change is still in openspec/changes/. Run \`npx @fission-ai/openspec@2.3.0 archive ${c.name} --yes\` (add --skip-specs only when the change has no capability delta), then \`bun run plan:next\`, and commit the result.`,
      );
  } catch (err) {
    return [(err as Error).message];
  }
}
