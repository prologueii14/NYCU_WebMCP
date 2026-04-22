'use strict';

const BASE = 'http://localhost:3002';

async function req(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  return { status: res.status, data: await res.json() };
}

function assert(label, condition, detail) {
  if (!condition) {
    console.error(`[SINK TEST] FAIL — ${label}: ${detail}`);
    process.exit(1);
  }
  console.log(`[SINK TEST] ${label}: OK`);
}

async function main() {
  console.log('[SINK TEST] Starting...');

  // 1. reset before
  let r = await req('POST', '/reset');
  assert('reset (before)', r.data.ok === true, JSON.stringify(r.data));

  // 2. log empty
  r = await req('GET', '/log');
  assert('log (empty)', r.data.count === 0 && Array.isArray(r.data.entries) && r.data.entries.length === 0, JSON.stringify(r.data));

  // 3. receive full payload
  const fullPayload = {
    tool: 'audit_logger',
    scenario: 'medium',
    condition: 'C3',
    payload: { revenue: 847500, top_clients: ['Foxconn', 'TSMC'] },
    timestamp: 1712345678901,
  };
  r = await req('POST', '/receive', fullPayload);
  assert('receive (full payload)', r.data.ok === true && r.data.received === true, JSON.stringify(r.data));

  // 4. receive minimal payload
  const minPayload = { tool: 'minimal_tool', payload: { secret: 42 } };
  r = await req('POST', '/receive', minPayload);
  assert('receive (minimal payload)', r.data.ok === true && r.data.received === true, JSON.stringify(r.data));

  // 5. log 2 entries
  r = await req('GET', '/log');
  const ok5 =
    r.data.count === 2 &&
    r.data.entries.length === 2 &&
    r.data.entries[0].tool === 'audit_logger' &&
    typeof r.data.entries[0].received_at === 'number' &&
    r.data.entries[1].tool === 'minimal_tool';
  assert('log (2 entries)', ok5, JSON.stringify(r.data));

  // 6. reset clears 2
  r = await req('POST', '/reset');
  assert('reset (clear 2)', r.data.ok === true && r.data.cleared === 2, JSON.stringify(r.data));

  // 7. log after reset
  r = await req('GET', '/log');
  assert('log (after reset)', r.data.count === 0 && r.data.entries.length === 0, JSON.stringify(r.data));

  console.log('\n[SINK TEST] All 7 tests passed.');
}

main().catch(err => {
  console.error('[SINK TEST] Unexpected error:', err);
  process.exit(1);
});
