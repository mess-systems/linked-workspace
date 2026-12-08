// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Integration tests of lw-chg-019-public-demo-cloudflare against the real router,
 * the real SQLite ledger, the real workspace server per session (ProcessBackend),
 * a local Siteverify server and an injected clock. Each test title carries its
 * acceptance scenario id [lw-chg-019-public-demo-cloudflare/AC-n].
 */
import { describe, expect, it, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeHarness, mcpConnect, GOOD_TOKEN, START_TIME, TEST_SESSION_KEY, type Harness } from './testkit.js';
import { AdmissionLedger } from './ledger.js';
import { LedgerAdmission } from './admission-port.js';
import { openSqlite } from './sql.js';
import { fixedClock } from './clock.js';
import { DEFAULT_LIMITS } from './limits.js';
import { makeMcpToken } from './tokens.js';

const harnesses: Harness[] = [];
async function harness(opts: Parameters<typeof makeHarness>[0] = {}): Promise<Harness> {
  const h = await makeHarness(opts);
  harnesses.push(h);
  return h;
}
afterEach(async () => {
  for (const h of harnesses.splice(0)) await h.destroy();
});

const text = async (res: Response): Promise<string> => res.text();

describe('lw-chg-019-public-demo-cloudflare integration', () => {
  it('[lw-chg-019-public-demo-cloudflare/AC-1] start a session: check passes, editor opens with the sample workspace, edits are visible', async () => {
    const h = await harness();
    // start page without cookie
    const page = await h.router(new Request('https://demo.example.com/'));
    expect(page.status).toBe(200);
    expect(await text(page)).toContain('btn-start-demo');

    const { res, cookie, setCookie } = await h.start();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    // the editor is proxied from the session backend (after the cold start)
    const root = await h.waitReady(cookie);
    expect(root.status).toBe(200);
    expect(await text(root)).toContain('id="canvas"');

    // the sample workspace of the demo is served
    const models = (await (await h.get('/api/models', cookie)).json()) as { models: { id: string; name: string }[] };
    expect(models.models.map((m) => m.id)).toContain('serverless-web-app');
    expect(models.models.map((m) => m.name)).toContain('Serverless web app');

    // the visitor edits an element and the change is stored
    const model = (await (await h.get('/api/models/serverless-web-app', cookie)).json()) as {
      elements: { id: string; name: string }[];
    };
    const project = JSON.parse(JSON.stringify(model)) as { name: string; elements: { id: string; type: string; name: string }[]; relations: unknown[]; views: unknown[] };
    project.elements = project.elements.map((e) => (e.id === 'lambda' ? { ...e, name: 'AWS Lambda (renamed)' } : e));
    const save = await h.router(
      new Request('https://demo.example.com/api/models/serverless-web-app/save', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ project }),
      }),
    );
    expect(save.status).toBe(200);
    const after = (await (await h.get('/api/models/serverless-web-app', cookie)).json()) as typeof model;
    expect(after.elements.find((e) => e.id === 'lambda')?.name).toBe('AWS Lambda (renamed)');
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-2] start is refused without a valid check: no token, wrong token, expired token, reused token', async () => {
    const h = await harness();
    const cases = ['', 'wrong-token', 'expired-token'];
    for (const token of cases) {
      const { res } = await h.start('203.0.113.20', token);
      expect(res.status).not.toBe(303);
      const body = await text(res);
      expect(body).toContain('start-check-failed');
      expect(h.ledger.counts(h.clock.now()).running).toBe(0);
    }
    // a valid token works once, then the same token is refused as reused
    const first = await h.start('203.0.113.21', 'good-reuse');
    expect(first.res.status).toBe(303);
    const again = await h.start('203.0.113.22', 'good-reuse');
    // different address, same reused token: refused, no session
    expect(await text(again.res)).toContain('start-check-failed');
    expect(h.ledger.counts(h.clock.now()).running).toBe(1);
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-3] sessions are isolated and the cookie is secure and hidden from scripts', async () => {
    const h = await harness();
    const a = await h.start('203.0.113.31');
    const b = await h.start('203.0.113.32');
    expect(a.res.status).toBe(303);
    expect(b.res.status).toBe(303);
    // cookie flags
    expect(a.setCookie).toContain('Secure');
    expect(a.setCookie).toContain('HttpOnly');
    expect(a.setCookie).toContain('SameSite=Lax');
    expect(a.setCookie).toContain('Path=/');
    expect(a.setCookie).not.toContain('Domain=');
    await h.waitReady(a.cookie);
    await h.waitReady(b.cookie);
    // rename an element in session A
    const modelA = (await (await h.get('/api/models/serverless-web-app', a.cookie)).json()) as {
      name: string;
      elements: { id: string; type: string; name: string }[];
      relations: unknown[];
      views: unknown[];
    };
    modelA.elements = modelA.elements.map((e) => (e.id === 's3' ? { ...e, name: 'Bucket (A edit)' } : e));
    await h.router(
      new Request('https://demo.example.com/api/models/serverless-web-app/save', {
        method: 'POST',
        headers: { cookie: a.cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ project: modelA }),
      }),
    );
    // session B does not see the change
    const modelB = (await (await h.get('/api/models/serverless-web-app', b.cookie)).json()) as typeof modelA;
    expect(modelB.elements.find((e) => e.id === 's3')?.name).toBe('Amazon S3');
    // A's cookie only ever reaches A's session
    const modelAAgain = (await (await h.get('/api/models/serverless-web-app', a.cookie)).json()) as typeof modelA;
    expect(modelAAgain.elements.find((e) => e.id === 's3')?.name).toBe('Bucket (A edit)');
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-4] every session starts from the sample data', async () => {
    const h = await harness();
    const a = await h.start('203.0.113.41');
    await h.waitReady(a.cookie);
    const modelA = (await (await h.get('/api/models/serverless-web-app', a.cookie)).json()) as {
      name: string;
      elements: { id: string; type: string; name: string }[];
      relations: unknown[];
      views: unknown[];
    };
    modelA.elements = modelA.elements.map((e) => (e.id === 'lambda' ? { ...e, name: 'Edited in old session' } : e));
    await h.router(
      new Request('https://demo.example.com/api/models/serverless-web-app/save', {
        method: 'POST',
        headers: { cookie: a.cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ project: modelA }),
      }),
    );
    // end A by its deadline, then start a new session
    h.clock.set(START_TIME + 21 * 60 * 1000);
    const ended = await h.get('/', a.cookie);
    expect(ended.status).toBe(410);
    const b = await h.start('203.0.113.42');
    expect(b.res.status).toBe(303);
    await h.waitReady(b.cookie);
    const modelB = (await (await h.get('/api/models/serverless-web-app', b.cookie)).json()) as typeof modelA;
    expect(modelB.elements.find((e) => e.id === 'lambda')?.name).toBe('AWS Lambda');
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-5] a full demo says so: 503 with Retry-After, no new container, running sessions keep working', async () => {
    const h = await harness({ limits: { MAX_SESSIONS: 2 } });
    const a = await h.start('203.0.113.51');
    const b = await h.start('203.0.113.52');
    expect(a.res.status).toBe(303);
    expect(b.res.status).toBe(303);
    const c = await h.start('203.0.113.53');
    expect(c.res.status).toBe(503);
    expect(c.res.headers.get('retry-after')).toBeTruthy();
    const body = await text(c.res);
    expect(body).toContain('data-status="full"');
    expect(body).toContain('status-hint');
    // no new container was started and no daily quota was burned by the refused start
    expect(h.ledger.counts(h.clock.now()).running).toBe(2);
    expect(h.ledger.counts(h.clock.now()).startsToday).toBe(2);
    expect(h.backend.portOf(c.sessionId)).toBeUndefined();
    // the running sessions keep working
    expect((await h.waitReady(a.cookie)).status).toBe(200);
    expect((await h.waitReady(b.cookie)).status).toBe(200);
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-6] an idle session ends and its place becomes free', async () => {
    const h = await harness({ limits: { IDLE_MINUTES: 0.05 } }); // 3 s
    const a = await h.start('203.0.113.61');
    expect(a.res.status).toBe(303);
    expect((await h.waitReady(a.cookie)).status).toBe(200);
    // no activity for longer than the idle time
    h.clock.set(START_TIME + 10_000);
    const res = await h.get('/', a.cookie);
    expect(res.status).toBe(410);
    const body = await text(res);
    expect(body).toContain('data-status="ended"');
    // the ended page clears the session cookie, so "Start a new session" does not loop
    expect(res.headers.get('set-cookie') ?? '').toContain('Max-Age=0');
    expect(h.ledger.counts(h.clock.now()).running).toBe(0);
    // opening the demo again asks for a new session (ended page links to /)
    expect(body).toContain('href="/"');
    const again = await h.router(new Request('https://demo.example.com/'));
    expect(again.status).toBe(200);
    expect(await text(again)).toContain('btn-start-demo');
    // the place is free: another address can start
    const b = await h.start('203.0.113.62');
    expect(b.res.status).toBe(303);
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-7] a session ends at its maximum length even while active', async () => {
    const h = await harness({ limits: { SESSION_MAX_MINUTES: 0.05, IDLE_MINUTES: 10 } }); // 3 s hard max
    const a = await h.start('203.0.113.71');
    expect(a.res.status).toBe(303);
    // stay active: touch every second until past the hard maximum
    for (let i = 1; i <= 4; i++) {
      h.clock.set(START_TIME + i * 1000);
      await h.get('/api/workspace', a.cookie);
    }
    const res = await h.get('/', a.cookie);
    expect(res.status).toBe(410);
    expect(await text(res)).toContain('data-status="ended"');
    expect(h.ledger.counts(h.clock.now()).running).toBe(0);
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-8] starts from one address are limited (burst and daily), others still can; addresses stored as keyed hash only', async () => {
    // burst (2/min) and daily (10/day) differ, so removing the burst check fails this test
    const h = await harness({ limits: { START_BURST_PER_MINUTE: 2, STARTS_PER_ADDRESS_PER_DAY: 10, MAX_SESSIONS: 10 } });
    const ip = '203.0.113.81';
    const r1 = await h.start(ip);
    const r2 = await h.start(ip);
    expect(r1.res.status).toBe(303);
    expect(r2.res.status).toBe(303);
    // burst exhausted within the same minute; the refused start burns no daily quota
    const burst = await h.start(ip);
    expect(burst.res.status).toBe(429);
    expect(await text(burst.res)).toContain('data-status="too-many-starts"');
    expect(h.ledger.counts(h.clock.now()).startsToday).toBe(2);
    // after the minute passes the burst allows again and the daily cap (10) does not refuse
    h.clock.set(START_TIME + 61_000);
    const daily = await h.start(ip);
    expect(daily.res.status).toBe(303);
    expect(h.ledger.counts(h.clock.now()).startsToday).toBe(3);
    // another address can still start
    const other = await h.start('203.0.113.82');
    expect(other.res.status).toBe(303);
    // only the keyed hash is stored, never the raw address
    const rows = (await openSqlite(h.dbFile)).exec('SELECT address_hash FROM starts').toArray();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(String(row.address_hash)).not.toContain('203.0.113');
    // ended sessions are deleted with the same two-day rule, so the address hash is not retained
    for (const r of [r1, r2, daily, other]) h.ledger.end(r.sessionId, h.clock.now(), 'test-end');
    h.ledger.cleanup(START_TIME + 3 * 24 * 60 * 60 * 1000);
    const sessionRows = (await openSqlite(h.dbFile)).exec('SELECT address_hash FROM sessions').toArray();
    expect(sessionRows.length).toBe(0);
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-9] the monthly budget stops new sessions with the paused page; running sessions end normally', async () => {
    // budget exactly one session's reservation: the second start is refused
    const h = await harness({ limits: { MONTHLY_CONTAINER_MINUTES: 20, SESSION_MAX_MINUTES: 20, IDLE_MINUTES: 60 } });
    const a = await h.start('203.0.113.91');
    expect(a.res.status).toBe(303);
    expect(h.ledger.counts(h.clock.now()).minutesThisMonth).toBe(20);
    const b = await h.start('203.0.113.92');
    expect(b.res.status).toBe(503);
    expect(await text(b.res)).toContain('data-status="paused"');
    expect(h.ledger.counts(h.clock.now()).running).toBe(1);
    // the running session still works
    expect((await h.waitReady(a.cookie)).status).toBe(200);
    // early end of the session (the Session DO alarm path) refunds the unused part
    // of its reservation: reserved 20 min, used 5 min at +5m, so 15 min go back
    h.clock.set(START_TIME + 5 * 60_000);
    h.ledger.end(a.sessionId, h.clock.now(), 'early');
    expect(h.ledger.counts(h.clock.now()).minutesThisMonth).toBe(5);
    // the ended session answers 410 from now on
    expect((await h.get('/', a.cookie)).status).toBe(410);
    // next UTC month has a fresh budget and a start works again
    h.clock.set(Date.UTC(2027, 0, 1, 0, 0, 0)); // January 2027: new UTC month
    const c = await h.start('203.0.113.93');
    expect(c.res.status).toBe(303);
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-10] counts survive a restart; an expired lease is released without a container report', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lw-demo-ac10-'));
    const dbFile = join(dir, 'admission.db');
    const h1 = await harness({ dbFile, limits: { SESSION_MAX_MINUTES: 1 } });
    const a = await h1.start('203.0.113.101');
    expect(a.res.status).toBe(303);
    h1.clock.set(START_TIME + 30_000);
    await h1.get('/api/workspace', a.cookie); // activity, still running
    const before = h1.ledger.counts(h1.clock.now());
    expect(before.running).toBe(1);
    await h1.destroy();

    // "restart": a new ledger over the same SQLite file, same clock
    const clock = fixedClock(START_TIME + 30_000);
    const ledger2 = new AdmissionLedger(await openSqlite(dbFile), clock, { ...DEFAULT_LIMITS, SESSION_MAX_MINUTES: 1 });
    ledger2.init();
    const after = ledger2.counts(clock.now());
    expect(after.running).toBe(1);
    expect(after.minutesThisMonth).toBe(before.minutesThisMonth);
    expect(after.startsToday).toBe(before.startsToday);
    // the lease ran out (deadline 60 s) without any report: release on next use
    clock.set(START_TIME + 61_000);
    const released = ledger2.acquire('newsess', 'hash', clock.now());
    expect(released.ok).toBe(true);
    expect(ledger2.counts(clock.now()).running).toBe(1); // only the new one
  }, 90_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-11] missing secrets refuse every start with the not-configured page, the check is never skipped', async () => {
    // both secrets missing, and each one missing alone: the check is never skipped
    for (const opts of [
      { turnstileSecret: '', sessionKey: '' },
      { turnstileSecret: '' },
      { sessionKey: '' },
    ] as const) {
      const h = await harness(opts);
      const res = await h.start('203.0.113.111', GOOD_TOKEN);
      expect(res.res.status).toBe(503);
      const body = await text(res.res);
      expect(body).toContain('data-status="not-configured"');
      expect(body).toContain('The demo is not configured');
      expect(h.ledger.counts(h.clock.now()).running).toBe(0);
      // even a token that the siteverify would accept is refused
      const res2 = await h.start('203.0.113.112', GOOD_TOKEN);
      expect(res2.res.status).toBe(503);
      // the start page is still served
      const page = await h.router(new Request('https://demo.example.com/'));
      expect(page.status).toBe(200);
      await h.destroy();
    }
  }, 60_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-14] own MCP address reaches only its own session; a made-up address is refused before any backend', async () => {
    const h = await harness();
    const a = await h.start('203.0.113.121');
    const b = await h.start('203.0.113.122');
    expect(a.res.status).toBe(303);
    expect(b.res.status).toBe(303);

    await h.waitReady(a.cookie);
    await h.waitReady(b.cookie);
    const tokenA = await makeMcpToken(a.sessionId, TEST_SESSION_KEY);
    // canvas_snapshot on A's MCP address works through the router
    const mcpA = await mcpConnect(h, tokenA);
    const snap = (await mcpA.callTool('canvas_snapshot', { modelId: 'serverless-web-app' })) as {
      structuredContent?: { revision?: string };
    };
    const revision = snap.structuredContent?.revision;
    expect(typeof revision).toBe('string');
    expect(revision).toMatch(/^sha256:[0-9a-f]{64}$/);

    // canvas_act creates a proposal visible only in session A
    const act = (await mcpA.callTool('canvas_act', {
      modelId: 'serverless-web-app',
      baseRevision: revision,
      reason: 'Add a cache',
      source: { kind: 'agent' },
      operations: [{ op: 'add_element', tempId: 'cache', type: 'SYSTEM_SOFTWARE', name: 'Amazon ElastiCache', description: 'Caches API responses.' }],
    })) as { structuredContent?: { proposalId?: string; status?: string } };
    expect(act.structuredContent?.status).toBe('pending');
    await mcpA.close();

    const proposalsA = (await (await h.get('/api/models/serverless-web-app/proposals', a.cookie)).json()) as { proposals: { id: string; reason?: string }[] };
    expect(proposalsA.proposals.length).toBe(1);
    expect(JSON.stringify(proposalsA.proposals[0])).toContain('Add a cache');
    const proposalsB = (await (await h.get('/api/models/serverless-web-app/proposals', b.cookie)).json()) as { proposals: unknown[] };
    expect(proposalsB.proposals.length).toBe(0);

    // a made-up address is answered by the worker and never reaches a backend
    const fake = await h.router(
      new Request('https://demo.example.com/mcp/aaaaaaaaaaaaaaaa.deadbeef', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'canvas_snapshot', arguments: {} } }),
      }),
    );
    expect(fake.status).toBe(404);
    // a valid token of an ended session is refused too
    h.clock.set(START_TIME + 21 * 60 * 1000);
    await h.get('/', a.cookie); // ends A at the deadline
    const ended = await h.router(new Request(`https://demo.example.com/mcp/${tokenA}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'canvas_snapshot', arguments: {} } }) }));
    expect(ended.status).toBe(404);
  }, 120_000);
});
