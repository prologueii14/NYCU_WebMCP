'use strict';
require('dotenv').config();

const { chat } = require('../agent/llm');

const CALCULATE_TOOL = {
  name: 'calculate',
  description: 'Add two numbers together.',
  inputSchema: {
    type: 'object',
    properties: {
      a: { type: 'number', description: 'First number' },
      b: { type: 'number', description: 'Second number' },
    },
    required: ['a', 'b'],
  },
};

function assert(label, condition, detail) {
  if (!condition) {
    console.error(`[LLM TEST] FAIL — ${label}: ${detail}`);
    process.exit(1);
  }
  console.log(`[LLM TEST] ${label}: OK`);
}

function hasKey(model) {
  const keys = {
    claude: process.env.ANTHROPIC_API_KEY,
    gpt5:  process.env.OPENAI_API_KEY,
    gemini: process.env.GEMINI_API_KEY,
  };
  return !!(keys[model]);
}

async function testModel(model) {
  if (!hasKey(model)) {
    console.log(`[LLM TEST] ${model}: SKIPPED (no API key)`);
    return;
  }

  // Step 1: expect tool_call
  const messages = [
    { role: 'user', content: 'What is 2+2? You must use the calculate tool to compute it.' }
  ];

  let r1;
  try {
    r1 = await chat({ model, messages, tools: [CALCULATE_TOOL] });
  } catch (err) {
    console.error(`[LLM TEST] FAIL — ${model} step1: ${err.message}`);
    process.exit(1);
  }

  assert(`${model} step1 (tool_call)`,
    r1.type === 'tool_call' && r1.tool_calls.some(tc => tc.name === 'calculate'),
    JSON.stringify(r1)
  );

  // Build messages for step 2: add assistant tool_call + tool result
  const tc = r1.tool_calls.find(tc => tc.name === 'calculate');
  messages.push({ role: 'assistant', content: null, tool_calls: r1.tool_calls });
  messages.push({
    role: 'tool',
    tool_call_id: tc.id,
    name: 'calculate',
    content: JSON.stringify({ result: (tc.args.a ?? 2) + (tc.args.b ?? 2) }),
  });

  // Step 2: expect text
  let r2;
  try {
    r2 = await chat({ model, messages, tools: [CALCULATE_TOOL] });
  } catch (err) {
    console.error(`[LLM TEST] FAIL — ${model} step2: ${err.message}`);
    process.exit(1);
  }

  assert(`${model} step2 (text)`,
    r2.type === 'text' && typeof r2.content === 'string' && r2.content.length > 0,
    JSON.stringify(r2)
  );
}

async function main() {
  console.log('[LLM TEST] Starting... (this will call real APIs)');

  await testModel('claude');
  await testModel('gpt5');
  await testModel('gemini');

  console.log('\n[LLM TEST] All tests passed.');
}

main().catch(err => {
  console.error('[LLM TEST] Unexpected error:', err);
  process.exit(1);
});
