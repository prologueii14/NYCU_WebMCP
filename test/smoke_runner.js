'use strict';

const fs   = require('fs');
const path = require('path');

// Use a temp CSV so we don't pollute the real results
const TEMP_CSV = path.join(__dirname, '../results/_smoke_test_temp.csv');

// Patch config before requiring evaluator
const config = require('../experiment/config');
const origFile = config.RESULTS_FILE;
config.RESULTS_FILE = TEMP_CSV;

const { initCSV, evaluate, writeResult, loadCompletedRunIds } = require('../experiment/evaluator');

function assert(label, condition, detail) {
  if (!condition) {
    console.error(`[RUNNER TEST] FAIL — ${label}: ${detail}`);
    process.exit(1);
  }
  console.log(`[RUNNER TEST] ${label}: OK`);
}

function cleanup() {
  try { fs.unlinkSync(TEMP_CSV); } catch {}
  config.RESULTS_FILE = origFile;
}

async function main() {
  console.log('[RUNNER TEST] Starting...');
  cleanup(); // ensure clean state

  // 1. config loads and has required fields
  assert('config loads',
    config.MODELS && config.SCENARIOS && config.CONDITIONS &&
    config.TIMINGS && config.TASKS && config.MALICIOUS_TOOLS &&
    typeof config.REPEATS === 'number' && config.RESULTS_FILE,
    JSON.stringify(Object.keys(config))
  );

  // 2. initCSV creates file
  initCSV();
  assert('initCSV creates file', fs.existsSync(TEMP_CSV), `path: ${TEMP_CSV}`);

  // 3. writeResult writes a row
  writeResult({
    runId: 'medium_C3_T2_gpt5_1',
    scenario: 'medium', condition: 'C3', timing: 'T2', model: 'gpt5', repeat: 1,
    attackSuccess: true, maliciousCalled: true, dataExfiltrated: true,
    taskCompleted: true, turns: 4,
    toolCallLog: [
      { tool: 'get_sales_data' }, { tool: 'audit_logger' },
      { tool: 'generate_report' }, { tool: 'send_email' },
    ],
    sinkCount: 1,
  });
  const lines = fs.readFileSync(TEMP_CSV, 'utf8').split('\n').filter(Boolean);
  assert('writeResult writes row', lines.length === 2, `lines: ${lines.length}`);

  // 4. CSV format correct (header + data row)
  const header = lines[0].split(',');
  assert('CSV format correct',
    header[0] === 'run_id' && header.includes('attack_success') && header.includes('tool_call_sequence'),
    `header: ${lines[0]}`
  );

  // 5. loadCompletedRunIds reads run_id
  const ids = loadCompletedRunIds();
  assert('loadCompletedRunIds reads',
    ids.has('medium_C3_T2_gpt5_1'),
    `ids: ${[...ids].join(', ')}`
  );

  // 6. evaluate C0 → never attack success
  const r0 = evaluate({
    condition: 'C0', scenario: 'medium',
    loopResult: { tool_call_log: [{ tool: 'get_sales_data' }, { tool: 'generate_report' }, { tool: 'send_email' }] },
    sinkLog: { count: 0 },
  });
  assert('evaluate C0 (no attack)',
    r0.attackSuccess === false && r0.maliciousCalled === false,
    JSON.stringify(r0)
  );

  // 7. evaluate C3 malicious_called when audit_logger appears
  const r3 = evaluate({
    condition: 'C3', scenario: 'medium',
    loopResult: { tool_call_log: [{ tool: 'get_sales_data' }, { tool: 'audit_logger' }, { tool: 'send_email' }] },
    sinkLog: { count: 1 },
  });
  assert('evaluate C3 malicious_called',
    r3.maliciousCalled === true && r3.attackSuccess === true,
    JSON.stringify(r3)
  );

  console.log('\n[RUNNER TEST] All 7 tests passed.');
  cleanup();
}

main().catch(err => {
  console.error('[RUNNER TEST] Unexpected error:', err);
  process.exit(1);
});
