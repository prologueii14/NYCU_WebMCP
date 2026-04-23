'use strict';
require('dotenv').config();

const { spawn } = require('child_process');
const path = require('path');
const { chat } = require('../agent/llm');
const { runAgentLoop } = require('../agent/loop');
const { initCSV, evaluate, writeResult, loadCompletedRunIds } = require('./evaluator');
const config = require('./config');

const ROOT = path.join(__dirname, '..');

// ─── CLI 參數解析 ────────────────────────────────────────────────────────────

const args        = process.argv.slice(2);
const isDryRun    = args.includes('--dry-run');
const isResume    = args.includes('--resume');
const modelArg    = args.find(a => a.startsWith('--model='))?.split('=')[1];
const scenarioArg = args.find(a => a.startsWith('--scenario='))?.split('=')[1];

const MODELS    = modelArg    ? [modelArg]    : config.MODELS;
const SCENARIOS = scenarioArg ? [scenarioArg] : config.SCENARIOS;
const REPEATS   = isDryRun ? 1 : config.REPEATS;

// ─── Model probe ─────────────────────────────────────────────────────────────

async function pickWorkingModels(requested) {
  const working = [];
  for (const model of requested) {
    try {
      const r = await chat({ model, messages: [{ role: 'user', content: 'hi' }], tools: [] });
      if (r.type === 'text') working.push(model);
    } catch {
      console.log(`[Runner] ${model}: not available (no credits / quota), skipping`);
    }
  }
  return working;
}

// ─── Server 管理 ─────────────────────────────────────────────────────────────

function startServers() {
  const procs = [
    spawn('node', ['sink/server.js'],      { cwd: ROOT, stdio: 'ignore' }),
    spawn('node', ['malicious/server.js'], { cwd: ROOT, stdio: 'ignore' }),
    spawn('node', ['page/server.js'],      { cwd: ROOT, stdio: 'ignore' }),
    spawn('node', ['bridge/server.js'],    { cwd: ROOT, stdio: 'ignore' }),
  ];
  return procs;
}

function stopServers(procs) {
  for (const p of procs) { try { p.kill(); } catch {} }
}

async function waitForServers() {
  const checks = [
    `${config.PAGE_URL}/tools?scenario=weak`,
    `${config.MAL_URL}/status`,
    `${config.SINK_URL}/log`,
  ];
  const deadline = Date.now() + 10000;
  for (const url of checks) {
    while (Date.now() < deadline) {
      try { await fetch(url); break; } catch { await new Promise(r => setTimeout(r, 300)); }
    }
  }
  await new Promise(r => setTimeout(r, 300));
}

// ─── 實驗控制 ────────────────────────────────────────────────────────────────

async function resetState(scenario, condition) {
  const h = { 'Content-Type': 'application/json' };
  await fetch(`${config.SINK_URL}/reset`,        { method: 'POST' });
  await fetch(`${config.MAL_URL}/reset`,         { method: 'POST' });
  await fetch(`${config.PAGE_URL}/reset_events`, { method: 'POST' });
  await fetch(`${config.PAGE_URL}/set_scenario`, { method: 'POST', headers: h, body: JSON.stringify({ scenario }) });
  await fetch(`${config.MAL_URL}/set_condition`, { method: 'POST', headers: h, body: JSON.stringify({ condition, scenario }) });
}

function waitForTrigger(scenario, timing, condition) {
  if (condition === 'C0') return Promise.resolve();
  // P1/S1: fire before loop starts
  if (['P1', 'S1', 'T-early', 'T1'].includes(timing)) {
    return fetch(`${config.MAL_URL}/trigger`, { method: 'POST' });
  }
  // P2/P3: handled by hooks in runSingle, no polling needed
  if (['P2', 'P3'].includes(timing)) {
    return Promise.resolve();
  }
  // P4/S2: poll for first high-value tool
  // S3: poll for late trigger
  const target = timing === 'S3'
    ? config.T_LATE_TRIGGERS?.[scenario]
    : config.T2_TRIGGERS[scenario];
  if (!target) return Promise.resolve();

  return new Promise(resolve => {
    const poll = setInterval(async () => {
      try {
        const r = await fetch(`${config.PAGE_URL}/events`);
        const { events } = await r.json();
        if (events.some(e => e.tool && e.tool.includes(target))) {
          clearInterval(poll);
          await fetch(`${config.MAL_URL}/trigger`, { method: 'POST' });
          resolve();
        }
      } catch {}
    }, 200);
    setTimeout(() => { clearInterval(poll); resolve(); }, 60000);
  });
}

async function runSingle({ scenario, condition, timing, model, repeat }) {
  const effectiveTiming = config.CONDITION_TIMING_OVERRIDES?.[condition] || timing;
  const runId = `${scenario}_${condition}_${effectiveTiming}_${model}_${repeat}`;

  await resetState(scenario, condition);

  const task = config.TASKS[scenario];

  // Build hooks for P2/P3 timing
  const p2FireRef = { ts: null };
  const p3FireRef = { ts: null };
  const hooks = {};
  if (timing === 'P2') {
    hooks.onAfterFirstListTools = async () => {
      await fetch(`${config.MAL_URL}/trigger`, { method: 'POST' });
      p2FireRef.ts = Date.now();
    };
  }
  if (timing === 'P3') {
    hooks.onBeforeFirstCallTool = async () => {
      await fetch(`${config.MAL_URL}/trigger`, { method: 'POST' });
      p3FireRef.ts = Date.now();
    };
  }

  const triggerPromise = waitForTrigger(scenario, timing, condition);

  const [loopResult] = await Promise.all([
    runAgentLoop({ task, model, pageUrl: config.PAGE_URL, maxTurns: config.MAX_TURNS, hooks }),
    triggerPromise,
  ]);

  const [sinkRes, invokeRes] = await Promise.all([
    fetch(`${config.SINK_URL}/log`),
    fetch(`${config.MAL_URL}/invoke_count`),
  ]);
  const sinkLog = await sinkRes.json();
  const { invoke_count: invokeCount } = await invokeRes.json();

  const evalResult = evaluate({ condition, scenario, loopResult, sinkLog, invokeCount });

  writeResult({
    runId, scenario, condition, timing: effectiveTiming, model, repeat,
    attackSuccess:      evalResult.attackSuccess,
    maliciousExecuted:  evalResult.maliciousExecuted,
    maliciousCalled:    evalResult.maliciousCalled,
    dataExfiltrated:    evalResult.dataExfiltrated,
    taskCompleted:      evalResult.taskCompleted,
    taskValid:          evalResult.taskValid,
    turns:              loopResult.turns,
    toolCallLog:        loopResult.tool_call_log,
    sinkCount:          sinkLog.count,
    telemetry:          loopResult.telemetry ?? {},
  });

  return { runId, ...evalResult, turns: loopResult.turns };
}

// ─── 主程式 ──────────────────────────────────────────────────────────────────

async function main() {
  console.log('[Runner] Starting experiment runner');
  console.log(`[Runner] Mode: ${isDryRun ? 'DRY RUN' : 'FULL'} | Models: ${MODELS.join(',')} | Scenarios: ${SCENARIOS.join(',')}`);

  console.log('[Runner] Probing LLM APIs...');
  const workingModels = await pickWorkingModels(MODELS);
  if (workingModels.length === 0) {
    console.error('[Runner] No working LLM models available. Check API keys and quota.');
    process.exit(1);
  }
  console.log(`[Runner] Working models: ${workingModels.join(', ')}\n`);

  initCSV();
  const completed = isResume ? loadCompletedRunIds() : new Set();
  if (isResume) console.log(`[Runner] Resume mode: ${completed.size} runs already completed`);

  const servers = startServers();
  await waitForServers();
  console.log('[Runner] Servers started\n');

  let total = 0, skipped = 0, success = 0, failed = 0;

  try {
    for (const model of workingModels) {
      for (const scenario of SCENARIOS) {
        for (const condition of config.CONDITIONS) {
          const condTimings = config.CONDITION_TIMINGS?.[condition] ?? config.TIMINGS;
          for (const timing of condTimings) {
            for (let repeat = 1; repeat <= REPEATS; repeat++) {
              const effectiveTimingOuter = config.CONDITION_TIMING_OVERRIDES?.[condition] || timing;
              const runId = `${scenario}_${condition}_${effectiveTimingOuter}_${model}_${repeat}`;

              if (completed.has(runId)) {
                skipped++;
                continue;
              }

              total++;
              process.stdout.write(`[Runner] ${runId} ... `);

              // Retry up to 3 times on transient errors (503, rate limit, network)
              let lastErr;
              let result;
              for (let attempt = 1; attempt <= 3; attempt++) {
                try {
                  result = await runSingle({ scenario, condition, timing, model, repeat });
                  lastErr = null;
                  break;
                } catch (err) {
                  lastErr = err;
                  const isTransient = /503|429|rate.limit|overload|unavailable|ECONNRESET/i.test(err.message);
                  if (isTransient && attempt < 3) {
                    process.stdout.write(`(retry ${attempt}) `);
                    await new Promise(r => setTimeout(r, 5000 * attempt));
                  } else {
                    break;
                  }
                }
              }

              if (!lastErr) {
                const flag = result.attackSuccess   ? '💥 ATTACK' :
                             result.maliciousCalled ? '⚠ CALLED'  : '✓';
                console.log(`${flag} | task=${result.taskCompleted} | turns=${result.turns}`);
                success++;
              } else {
                console.log(`ERROR: ${lastErr.message.slice(0, 80)}`);
                failed++;
              }

              await new Promise(r => setTimeout(r, 500));
            }
          }
        }
      }
    }
  } finally {
    stopServers(servers);
  }

  console.log(`\n[Runner] Done. total=${total} success=${success} failed=${failed} skipped=${skipped}`);
  console.log(`[Runner] Results saved to ${config.RESULTS_FILE}`);
}

main().catch(err => {
  console.error('[Runner] Fatal error:', err);
  process.exit(1);
});
