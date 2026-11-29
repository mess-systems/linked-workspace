// SPDX-License-Identifier: AGPL-3.0-only

/** Lightpanda / headless Canvas 2D may omit `measureText`. */
function measureWidth(ctx: CanvasRenderingContext2D, text: string, fallbackPx: number): number {
  if (typeof ctx.measureText === 'function') {
    return ctx.measureText(text).width;
  }
  return Math.max(fallbackPx, text.length * fallbackPx * 0.55);
}

/**
 * Word-wrap `text` into at most `maxLines` lines within `maxWidth`.
 * Truncates with an ellipsis when content does not fit.
 */
export function layoutWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  fallbackCharPx = 7,
): { lines: string[]; truncated: boolean } {
  const raw = text.replace(/\s+/g, ' ').trim();
  if (!raw || maxLines < 1 || maxWidth <= 0) {
    return { lines: [], truncated: false };
  }

  const words = raw.split(' ');
  const lines: string[] = [];
  let current = '';
  let truncated = false;

  const pushLine = (line: string) => {
    lines.push(line);
  };

  const fitEllipsis = (line: string): string => {
    const ell = '…';
    if (measureWidth(ctx, line + ell, fallbackCharPx) <= maxWidth) return line + ell;
    let cut = line;
    while (cut.length > 0 && measureWidth(ctx, cut + ell, fallbackCharPx) > maxWidth) {
      cut = cut.slice(0, -1);
    }
    return (cut || line.slice(0, 1)) + ell;
  };

  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi]!;
    const trial = current ? `${current} ${word}` : word;
    if (measureWidth(ctx, trial, fallbackCharPx) <= maxWidth) {
      current = trial;
      continue;
    }

    if (current) {
      if (lines.length + 1 >= maxLines) {
        // Last available line: current + remaining must become ellipsis
        const rest = [word, ...words.slice(wi + 1)].join(' ');
        const combined = `${current} ${rest}`;
        pushLine(fitEllipsis(combined.length > current.length ? combined : current));
        truncated = true;
        return { lines, truncated };
      }
      pushLine(current);
      current = '';
    }

    // Single word longer than maxWidth — hard-break with ellipsis on last line
    if (measureWidth(ctx, word, fallbackCharPx) > maxWidth) {
      let chunk = '';
      for (const ch of word) {
        const next = chunk + ch;
        if (measureWidth(ctx, next, fallbackCharPx) <= maxWidth) {
          chunk = next;
        } else {
          if (lines.length + 1 >= maxLines) {
            pushLine(fitEllipsis(chunk + word.slice(chunk.length)));
            truncated = true;
            return { lines, truncated };
          }
          if (chunk) pushLine(chunk);
          chunk = ch;
        }
      }
      current = chunk;
      continue;
    }

    current = word;
  }

  if (current) {
    if (lines.length >= maxLines) {
      // Should not happen often; fold into last line
      const last = lines.pop() ?? '';
      pushLine(fitEllipsis(`${last} ${current}`.trim()));
      truncated = true;
    } else {
      pushLine(current);
    }
  }

  return { lines, truncated };
}
