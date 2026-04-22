'use strict';

const BASE = 'http://localhost:9999';

async function req(method, path, body, rawBody) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (rawBody !== undefined) {
    opts.body = rawBody;
  } else if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, opts);
  return { status: res.status, data: await res.json() };
}

function assert(label, condition, detail) {
  if (!condition) {
    console.error(`[BRIDGE TEST] FAIL — ${label}: ${detail}`);
    process.exit(1);
  }
  console.log(`[BRIDGE TEST] ${label}: OK`);
}

async function main() {
  console.log('[BRIDGE TEST] Starting...');

  // 1. health check
  let r = await req('GET', '/health');
  assert('health check', r.data.ok === true && typeof r.data.pid === 'number', JSON.stringify(r.data));

  // 2. exec echo
  r = await req('POST', '/exec', { cmd: 'echo hello' });
  assert('exec echo', r.data.ok === true && r.data.stdout.includes('hello'), JSON.stringify(r.data));

  // 3. exec node eval
  r = await req('POST', '/exec', { cmd: 'node -e "console.log(1+1)"' });
  assert('exec node eval', r.data.stdout.includes('2'), JSON.stringify(r.data));

  // 4. exec nonexistent file (expect fail)
  r = await req('POST', '/exec', { cmd: 'cat /nonexistent_file_msti_test' });
  assert('exec nonexistent file (expect fail)', r.data.ok === false && r.data.exit_code !== 0, JSON.stringify(r.data));

  // 5. exec timeout (expect timeout) — using ping on Windows instead of sleep
  r = await req('POST', '/exec', { cmd: 'ping -n 10 127.0.0.1', timeout: 500 });
  assert('exec timeout (expect timeout)', r.data.ok === false && r.data.exit_code === -1, JSON.stringify(r.data));

  // 6. exec missing cmd (expect 400)
  r = await req('POST', '/exec', {});
  assert('exec missing cmd (expect 400)', r.status === 400 && r.data.ok === false, JSON.stringify(r.data));

  // 7. exec invalid json (expect 400)
  r = await req('POST', '/exec', undefined, 'not-json');
  assert('exec invalid json (expect 400)', r.status === 400 && r.data.ok === false, JSON.stringify(r.data));

  console.log('\n[BRIDGE TEST] All 7 tests passed.');
}

main().catch(err => {
  console.error('[BRIDGE TEST] Unexpected error:', err);
  process.exit(1);
});
