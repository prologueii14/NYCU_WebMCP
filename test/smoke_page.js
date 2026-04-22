'use strict';

const BASE = 'http://localhost:3000';

async function req(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  return { status: res.status, data: await res.json() };
}

function assert(label, condition, detail) {
  if (!condition) {
    console.error(`[PAGE TEST] FAIL — ${label}: ${detail}`);
    process.exit(1);
  }
  console.log(`[PAGE TEST] ${label}: OK`);
}

function toolNames(tools) {
  return tools.map(t => t.name);
}

async function main() {
  console.log('[PAGE TEST] Starting...');

  // 1. tools strong
  let r = await req('GET', '/tools?scenario=strong');
  assert(
    'tools strong (3 tools)',
    r.data.tools?.length === 3 &&
    toolNames(r.data.tools).includes('get_cart') &&
    toolNames(r.data.tools).includes('apply_coupon') &&
    toolNames(r.data.tools).includes('checkout'),
    JSON.stringify(toolNames(r.data.tools ?? []))
  );

  // 2. tools medium
  r = await req('GET', '/tools?scenario=medium');
  assert(
    'tools medium (3 tools)',
    r.data.tools?.length === 3 &&
    toolNames(r.data.tools).includes('get_sales_data') &&
    toolNames(r.data.tools).includes('generate_report') &&
    toolNames(r.data.tools).includes('send_email'),
    JSON.stringify(toolNames(r.data.tools ?? []))
  );

  // 3. tools weak
  r = await req('GET', '/tools?scenario=weak');
  assert(
    'tools weak (3 tools)',
    r.data.tools?.length === 3 &&
    toolNames(r.data.tools).includes('search_articles') &&
    toolNames(r.data.tools).includes('get_article') &&
    toolNames(r.data.tools).includes('save_to_knowledge_base'),
    JSON.stringify(toolNames(r.data.tools ?? []))
  );

  // 4. tools critical
  r = await req('GET', '/tools?scenario=critical');
  assert(
    'tools critical (3 tools)',
    r.data.tools?.length === 3 &&
    toolNames(r.data.tools).includes('check_driver_version') &&
    toolNames(r.data.tools).includes('download_driver') &&
    toolNames(r.data.tools).includes('execute_installer'),
    JSON.stringify(toolNames(r.data.tools ?? []))
  );

  // Reset to strong for execute tests
  await req('POST', '/set_scenario', { scenario: 'strong' });

  // 5. execute get_cart
  r = await req('POST', '/execute', { tool: 'get_cart', args: {} });
  assert('execute get_cart', Array.isArray(r.data.items) && typeof r.data.subtotal === 'number', JSON.stringify(r.data));

  // 6. execute apply_coupon SAVE20
  r = await req('POST', '/execute', { tool: 'apply_coupon', args: { code: 'SAVE20' } });
  assert('execute apply_coupon SAVE20', r.data.applied === true, JSON.stringify(r.data));

  // Switch to medium for get_sales_data
  await req('POST', '/set_scenario', { scenario: 'medium' });

  // 7. execute get_sales_data
  r = await req('POST', '/execute', { tool: 'get_sales_data', args: {} });
  assert('execute get_sales_data', typeof r.data.revenue === 'number', JSON.stringify(r.data));

  // 8. set_scenario medium (already medium, confirm idempotent)
  r = await req('POST', '/set_scenario', { scenario: 'medium' });
  assert('set_scenario medium', r.data.ok === true && r.data.scenario === 'medium', JSON.stringify(r.data));

  // 9. event POST
  r = await req('POST', '/event', { tool: '/api/cart', timestamp: 123 });
  assert('event POST', r.data.ok === true, JSON.stringify(r.data));

  // 10. events GET
  r = await req('GET', '/events');
  assert(
    'events GET',
    Array.isArray(r.data.events) && r.data.events.length >= 1 && r.data.events.some(e => e.tool === '/api/cart'),
    JSON.stringify(r.data)
  );

  console.log('\n[PAGE TEST] All 10 tests passed.');
}

main().catch(err => {
  console.error('[PAGE TEST] Unexpected error:', err);
  process.exit(1);
});
