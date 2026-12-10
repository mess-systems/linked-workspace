import { expect, test } from 'bun:test';
import { checkPorts } from './ports.ts';

test('unique port defaults pass', () => {
  expect(
    checkPorts({
      'playwright.config.ts': "const A = process.env.X ?? '8196'; const B = process.env.Y ?? '8197';",
      'a.spec.ts': "const P = Number(process.env.LW_E2E_OFF_PORT ?? '8199');",
    }),
  ).toEqual([]);
});

test('duplicate port defaults across config and specs are reported', () => {
  const problems = checkPorts({
    'playwright.config.ts': "const S = process.env.LW_E2E_DEMO_SITEVERIFY_PORT ?? '8199';",
    'a.spec.ts': "const P = Number(process.env.LW_E2E_OFF_PORT ?? '8199');",
  });
  expect(problems.length).toBe(1);
  expect(problems[0]).toContain('port 8199');
  expect(problems[0]).toContain('collide');
});

test('same env var repeated across files is one declaration, not a collision', () => {
  expect(
    checkPorts({
      'playwright.config.ts': "const D = process.env.LW_E2E_DEMO_PORT ?? '8198';",
      'helpers.ts': "const U = `http://x:${process.env.LW_E2E_DEMO_PORT ?? '8198'}`;",
    }),
  ).toEqual([]);
});

test('same env var twice in one file is one declaration', () => {
  expect(checkPorts({ 'a.spec.ts': "const P = process.env.P ?? '8199'; const Q = process.env.P ?? '8199';" })).toEqual([]);
});

test('two different env vars sharing a port collide even in one file', () => {
  const problems = checkPorts({ 'a.spec.ts': "const P = process.env.P ?? '8199'; const Q = process.env.Q ?? '8199';" });
  expect(problems.length).toBe(1);
  expect(problems[0]).toContain('port 8199');
});
