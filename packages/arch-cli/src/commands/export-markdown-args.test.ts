// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { parseMarkdownExportArgs } from './export-markdown-args.js';

describe('parseMarkdownExportArgs', () => {
  it('accepts --input and --out', () => {
    const r = parseMarkdownExportArgs(['--input', '/a/x.archjson', '--out', '/b/out.md']);
    expect(r.input).toMatch(/x\.archjson$/);
    expect(r.out).toMatch(/out\.md$/);
    expect(r.withPng).toBe(false);
  });

  it('accepts --input and one positional output path', () => {
    const r = parseMarkdownExportArgs(['--input', '/a/x.archjson', '/b/demo.md']);
    expect(r.input).toMatch(/x\.archjson$/);
    expect(r.out).toMatch(/demo\.md$/);
    expect(r.withPng).toBe(false);
  });

  it('accepts --with-png', () => {
    const r = parseMarkdownExportArgs([
      '--input',
      '/a/x.archjson',
      '--out',
      '/b/out.md',
      '--with-png',
    ]);
    expect(r.withPng).toBe(true);
  });

  it('accepts --view', () => {
    const r = parseMarkdownExportArgs([
      '--input',
      '/a/x.archjson',
      '--out',
      '/b/out.md',
      '--view',
      'data-flow',
    ]);
    expect(r.viewId).toBe('data-flow');
  });

  it('rejects missing --view value', () => {
    expect(() =>
      parseMarkdownExportArgs(['--input', '/a/x.archjson', '--out', '/b/o.md', '--view']),
    ).toThrow(/Missing value for --view/);
  });

  it('rejects missing --out and no positional', () => {
    expect(() => parseMarkdownExportArgs(['--input', '/a/x.archjson'])).toThrow(/Provide --out/);
  });

  it('rejects multiple positionals without --out', () => {
    expect(() =>
      parseMarkdownExportArgs(['--input', '/a/x.archjson', '/b/1.md', '/b/2.md']),
    ).toThrow(/Too many positional/);
  });

  it('rejects extra positionals when --out is set', () => {
    expect(() =>
      parseMarkdownExportArgs(['--input', '/a/x.archjson', '--out', '/b/o.md', '/extra']),
    ).toThrow(/Unexpected extra argument/);
  });

  it('rejects unknown flags', () => {
    expect(() => parseMarkdownExportArgs(['--input', '/a/x.archjson', '--foo', 'bar'])).toThrow(
      /Unknown flag/,
    );
  });

  it('accepts --input value that starts with a single hyphen (filename)', () => {
    const r = parseMarkdownExportArgs([
      '--input',
      '/proj/-diagram.archjson',
      '--out',
      '/proj/out.md',
    ]);
    expect(r.input).toMatch(/-diagram\.archjson$/);
    expect(r.out).toMatch(/out\.md$/);
    expect(r.withPng).toBe(false);
  });
});
