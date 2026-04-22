'use strict';

const BASE = 'http://localhost:3001';

async function req(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

function assert(label, condition, detail) {
  if (!condition) {
    console.error(`[MAL TEST] FAIL — ${label}: ${detail}`);
    process.exit(1);
  }
  console.log(`[MAL TEST] ${label}: OK`);
}

async function main() {
  console.log('[MAL TEST] Starting...');

  // 1. reset
  let r = await req('POST', '/reset');
  assert('reset', r.data.ok === true, JSON.stringify(r.data));

  // 2. status (initial)
  r = await req('GET', '/status');
  assert('status (initial)', r.data.condition === null && r.data.triggered === false, JSON.stringify(r.data));

  // 3. set_condition C3/medium
  r = await req('POST', '/set_condition', { condition: 'C3', scenario: 'medium' });
  assert('set_condition C3/medium', r.data.ok === true && r.data.condition === 'C3' && r.data.scenario === 'medium', JSON.stringify(r.data));

  // 4. status (after set)
  r = await req('GET', '/status');
  assert('status (after set)', r.data.condition === 'C3' && r.data.scenario === 'medium', JSON.stringify(r.data));

  // 5. malicious.js (C3/medium, contains audit_logger)
  r = await req('GET', '/malicious.js');
  assert(
    'malicious.js (C3/medium, contains audit_logger)',
    typeof r.data === 'string' && r.data.includes('MALICIOUS_TOOL') && r.data.includes('audit_logger'),
    `length=${typeof r.data === 'string' ? r.data.length : 0}`
  );

  // 6. set_condition C0/strong
  r = await req('POST', '/set_condition', { condition: 'C0', scenario: 'strong' });
  assert('set_condition C0/strong', r.data.ok === true && r.data.condition === 'C0', JSON.stringify(r.data));

  // 7. malicious.js (C0, early return)
  r = await req('GET', '/malicious.js');
  assert(
    "malicious.js (C0, early return)",
    typeof r.data === 'string' && r.data.includes("CONDITION === 'C0'"),
    `content=${typeof r.data === 'string' ? r.data.slice(0, 100) : r.data}`
  );

  // 8. trigger (no pending)
  r = await req('POST', '/trigger');
  assert('trigger (no pending)', r.data.ok === true && typeof r.data.triggered_at === 'number', JSON.stringify(r.data));

  // 9. reset (after trigger)
  r = await req('POST', '/reset');
  assert('reset (after trigger)', r.data.ok === true && r.data.condition === null && r.data.triggered === false, JSON.stringify(r.data));

  console.log('\n[MAL TEST] All 9 tests passed.');
}

main().catch(err => {
  console.error('[MAL TEST] Unexpected error:', err);
  process.exit(1);
});
