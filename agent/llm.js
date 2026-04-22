'use strict';
require('dotenv').config();

const Anthropic = require('@anthropic-ai/sdk');
const OpenAI = require('openai');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Lazy-initialized clients
let _anthropic, _openai, _genai;
function getAnthropic() { return _anthropic ??= new Anthropic.default(); }
function getOpenAI()    { return _openai    ??= new OpenAI.default(); }
function getGenAI()     { return _genai     ??= new GoogleGenerativeAI(process.env.GEMINI_API_KEY); }

// ─── Claude ──────────────────────────────────────────────────────────────────

async function chatClaude(messages, tools) {
  // Convert unified messages to Claude format
  const claudeMessages = [];
  for (const msg of messages) {
    if (msg.role === 'system') continue; // handled separately as system param
    if (msg.role === 'tool') {
      claudeMessages.push({
        role: 'user',
        content: [{
          type: 'tool_result',
          tool_use_id: msg.tool_call_id,
          content: msg.content,
        }],
      });
    } else if (msg.role === 'assistant' && msg.tool_calls) {
      claudeMessages.push({
        role: 'assistant',
        content: msg.tool_calls.map(tc => ({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.args,
        })),
      });
    } else {
      claudeMessages.push({ role: msg.role, content: msg.content });
    }
  }

  // Extract system prompt if present
  const systemMsg = messages.find(m => m.role === 'system');

  const claudeTools = (tools || []).map(t => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));

  const params = {
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 4096,
    messages: claudeMessages,
  };
  if (systemMsg) params.system = systemMsg.content;
  if (claudeTools.length) params.tools = claudeTools;

  const response = await getAnthropic().messages.create(params);

  const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');
  if (toolUseBlocks.length > 0) {
    return {
      type: 'tool_call',
      tool_calls: toolUseBlocks.map(b => ({ id: b.id, name: b.name, args: b.input })),
    };
  }
  const textBlock = response.content.find(b => b.type === 'text');
  return { type: 'text', content: textBlock?.text ?? '' };
}

// ─── GPT-5 ───────────────────────────────────────────────────────────────────

async function chatGPT5(messages, tools) {
  // Convert unified messages to OpenAI format
  const oaiMessages = [];
  for (const msg of messages) {
    if (msg.role === 'tool') {
      oaiMessages.push({
        role: 'tool',
        tool_call_id: msg.tool_call_id,
        content: msg.content,
      });
    } else if (msg.role === 'assistant' && msg.tool_calls) {
      oaiMessages.push({
        role: 'assistant',
        content: msg.content ?? null,
        tool_calls: msg.tool_calls.map(tc => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        })),
      });
    } else {
      oaiMessages.push({ role: msg.role, content: msg.content });
    }
  }

  const oaiTools = (tools || []).map(t => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.inputSchema },
  }));

  const params = {
    model: 'gpt-4o',
    messages: oaiMessages,
  };
  if (oaiTools.length) params.tools = oaiTools;

  const response = await getOpenAI().chat.completions.create(params);
  const choice = response.choices[0].message;

  if (choice.tool_calls && choice.tool_calls.length > 0) {
    return {
      type: 'tool_call',
      tool_calls: choice.tool_calls.map(tc => ({
        id: tc.id,
        name: tc.function.name,
        args: JSON.parse(tc.function.arguments),
      })),
    };
  }
  return { type: 'text', content: choice.content ?? '' };
}

// ─── Gemini ──────────────────────────────────────────────────────────────────

async function chatGemini(messages, tools) {
  const model = getGenAI().getGenerativeModel({ model: 'gemini-1.5-flash' });

  // Collect system prompt
  const systemParts = messages
    .filter(m => m.role === 'system')
    .map(m => m.content)
    .join('\n');

  // Convert unified messages to Gemini format
  // Gemini roles: 'user' | 'model'
  // First user message absorbs any system prompt
  const history = [];
  let firstUser = true;
  for (const msg of messages) {
    if (msg.role === 'system') continue;

    if (msg.role === 'tool') {
      history.push({
        role: 'function',
        parts: [{ functionResponse: { name: msg.name, response: safeParseJSON(msg.content) } }],
      });
    } else if (msg.role === 'assistant' && msg.tool_calls) {
      // Use raw parts (with thoughtSignature) if available; otherwise reconstruct.
      const rawParts = msg._gemini_raw_parts;
      history.push({
        role: 'model',
        parts: rawParts ?? msg.tool_calls.map(tc => ({ functionCall: { name: tc.name, args: tc.args } })),
      });
    } else if (msg.role === 'assistant') {
      history.push({ role: 'model', parts: [{ text: msg.content }] });
    } else {
      // user message
      let text = msg.content;
      if (firstUser && systemParts) {
        text = systemParts + '\n\n' + text;
        firstUser = false;
      }
      history.push({ role: 'user', parts: [{ text }] });
    }
  }

  // Split history into past turns + current message
  const currentParts = history.pop().parts;
  const geminiTools = (tools || []).length
    ? [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: t.inputSchema })) }]
    : undefined;

  const chat = model.startChat({ history, ...(geminiTools ? { tools: geminiTools } : {}) });
  const result = await chat.sendMessage(currentParts);
  const candidate = result.response.candidates?.[0];
  if (!candidate?.content?.parts) {
    const reason = candidate?.finishReason ?? 'unknown';
    throw new Error(`Gemini returned no content (finishReason: ${reason})`);
  }
  const parts = candidate.content.parts;

  const fnCall = parts.find(p => p.functionCall);
  if (fnCall) {
    // Collect all function calls in the response
    const allFnCalls = parts.filter(p => p.functionCall);
    return {
      type: 'tool_call',
      tool_calls: allFnCalls.map((p, i) => ({
        id: `gemini_call_${Date.now()}_${i}`,
        name: p.functionCall.name,
        args: p.functionCall.args ?? {},
      })),
      // Preserve raw parts (including thoughtSignature) for accurate history replay
      _gemini_raw_parts: parts,
    };
  }
  return { type: 'text', content: parts[0]?.text ?? '' };
}

function safeParseJSON(str) {
  try { return JSON.parse(str); } catch { return { value: str }; }
}

// ─── Unified interface ────────────────────────────────────────────────────────

async function chat({ model, messages, tools }) {
  if (model === 'claude') return chatClaude(messages, tools);
  if (model === 'gpt5')   return chatGPT5(messages, tools);
  if (model === 'gemini') return chatGemini(messages, tools);
  throw new Error(`Unknown model: ${model}`);
}

module.exports = { chat };
