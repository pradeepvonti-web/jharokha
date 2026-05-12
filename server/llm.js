// LLM backend abstraction.
// Each backend exposes: chat() for simple text, chatWithTools() for agentic tool calling.
// For models without native tool support (like Gemma), uses prompt-based tool calling.

import Anthropic from '@anthropic-ai/sdk';

const backends = {};

// ────── Anthropic backend (native tool support) ──────
if (process.env.ANTHROPIC_API_KEY) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001';
  backends.anthropic = {
    id: 'anthropic',
    name: 'Anthropic',
    model,

    async chat(system, messages, maxTokens = 1024) {
      const res = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages: toAnthropicHistory(messages),
      });
      return res.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
    },

    async chatWithTools(system, messages, tools, maxTokens = 2048) {
      const res = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages: toAnthropicHistory(messages),
        tools,
      });
      return {
        content: res.content,
        stopReason: res.stop_reason,
      };
    },
  };
}

function toAnthropicHistory(messages) {
  return messages.map((m) => {
    if (m._anthropic) return m._anthropic;
    return m;
  });
}

// ────── Ollama backend (prompt-based tool calling) ──────
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gemma3';

function buildToolSystemPrompt(baseSystem, tools) {
  const toolDescs = tools
    .map((t) => {
      const params = Object.entries(t.input_schema.properties || {})
        .map(([k, v]) => `    "${k}": ${v.description || v.type}`)
        .join('\n');
      const req = (t.input_schema.required || []).join(', ');
      return `- **${t.name}**: ${t.description}\n  Parameters:\n${params}\n  Required: ${req || 'none'}`;
    })
    .join('\n\n');

  return `${baseSystem}

## Available tools

You have the following tools. To use a tool, include EXACTLY this format in your response:

<tool_call>
{"name": "tool_name", "arguments": {"param": "value"}}
</tool_call>

You may call multiple tools by including multiple <tool_call> blocks.
After you receive tool results, use them to formulate your final answer.
If you don't need a tool, just respond normally with text.

Tools:
${toolDescs}`;
}

function parseToolCalls(text) {
  const toolCalls = [];
  const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      toolCalls.push({
        type: 'tool_use',
        id: `ollama_${Date.now()}_${toolCalls.length}`,
        name: parsed.name,
        input: parsed.arguments || parsed.input || {},
      });
    } catch {
      // malformed JSON — skip
    }
  }
  const cleanText = text.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, '').trim();
  return { toolCalls, cleanText };
}

export async function initBackends() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const data = await res.json();
      const models = (data.models || []).map((m) => m.name);
      backends.ollama = {
        id: 'ollama',
        name: 'Ollama',
        model: OLLAMA_MODEL,
        availableModels: models,

        async chat(system, messages, maxTokens = 1024) {
          const ollamaMessages = [
            { role: 'system', content: system },
            ...toOllamaHistory(messages),
          ];
          const r = await fetch(`${OLLAMA_URL}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: OLLAMA_MODEL,
              messages: ollamaMessages,
              stream: false,
              options: { num_predict: maxTokens },
            }),
          });
          if (!r.ok) throw new Error(`Ollama ${r.status}: ${await r.text()}`);
          const d = await r.json();
          return d.message?.content || '';
        },

        async chatWithTools(system, messages, tools, maxTokens = 2048) {
          const augmentedSystem = buildToolSystemPrompt(system, tools);
          const ollamaMessages = [
            { role: 'system', content: augmentedSystem },
            ...toOllamaHistory(messages),
          ];
          const r = await fetch(`${OLLAMA_URL}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: OLLAMA_MODEL,
              messages: ollamaMessages,
              stream: false,
              options: { num_predict: maxTokens },
            }),
          });
          if (!r.ok) throw new Error(`Ollama ${r.status}: ${await r.text()}`);
          const d = await r.json();
          const rawText = d.message?.content || '';
          const { toolCalls, cleanText } = parseToolCalls(rawText);

          const content = [];
          if (cleanText) {
            content.push({ type: 'text', text: cleanText });
          }
          content.push(...toolCalls);

          return {
            content,
            stopReason: toolCalls.length > 0 ? 'tool_use' : 'end_turn',
          };
        },
      };
    }
  } catch {
    // Ollama not reachable — optional.
  }
  return backends;
}

function toOllamaHistory(messages) {
  const out = [];
  for (const m of messages) {
    if (m._ollama) {
      out.push(...(Array.isArray(m._ollama) ? m._ollama : [m._ollama]));
    } else if (typeof m.content === 'string') {
      out.push({ role: m.role, content: m.content });
    }
  }
  return out;
}

export function getBackend(name) {
  if (name && backends[name]) return backends[name];
  return backends.anthropic || backends.ollama || null;
}

export function listBackends() {
  return Object.entries(backends).map(([id, b]) => ({
    id,
    name: b.name,
    model: b.model,
    availableModels: b.availableModels || [b.model],
  }));
}
