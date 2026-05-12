// Atman (आत्मन्) — the self of an agent.
// Runs an agentic loop: call LLM → if tool_use → execute tools → feed results → repeat.

import { getBackend } from './llm.js';
import { getAnthropicToolDefs, executeTool } from './tools.js';

const MAX_TOOL_ROUNDS = 10;

export class Atman {
  constructor(spec, akasha, backendOverride, toolContext) {
    this.spec = spec;
    this.akasha = akasha;
    this.history = [];
    this.pid = null;
    this.backendId = backendOverride || spec.backend || null;
    this.toolContext = toolContext || {};
  }

  async respond(userMessage) {
    this.history.push({ role: 'user', content: userMessage });
    const steps = [];

    const backend = getBackend(this.backendId);
    if (!backend) {
      const stub =
        `🪔 ${this.spec.name} is dormant.\n\n` +
        `No LLM backend is available.\n` +
        `• For cloud: set ANTHROPIC_API_KEY in .env\n` +
        `• For local: install Ollama → ollama pull gemma3 → restart\n\n` +
        `You said: "${userMessage}"`;
      this.history.push({ role: 'assistant', content: stub });
      return { text: stub, steps };
    }

    const toolNames = this.spec.tools || [];
    const hasTools = toolNames.length > 0 && backend.chatWithTools;

    try {
      if (!hasTools) {
        const text = await backend.chat(
          this.spec.systemPrompt,
          this.history,
          1024
        );
        this.history.push({ role: 'assistant', content: text });
        this._trace(userMessage, text, backend.id);
        return { text, steps };
      }

      const toolDefs = getAnthropicToolDefs(toolNames);
      let finalText = '';

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const response = await backend.chatWithTools(
          this.spec.systemPrompt,
          this.history,
          toolDefs,
          2048
        );

        const textParts = response.content
          .filter((b) => b.type === 'text')
          .map((b) => b.text);
        const toolUses = response.content.filter(
          (b) => b.type === 'tool_use'
        );

        if (textParts.length > 0) {
          finalText = textParts.join('');
        }

        // Push the full assistant message (text + tool_use blocks) into history.
        this.history.push({
          role: 'assistant',
          content: response.content,
          _anthropic: { role: 'assistant', content: response.content },
          _ollama: {
            role: 'assistant',
            content: textParts.join('') || '',
            ...(toolUses.length > 0
              ? {
                  tool_calls: toolUses.map((tu) => ({
                    function: { name: tu.name, arguments: tu.input },
                  })),
                }
              : {}),
          },
        });

        if (response.stopReason !== 'tool_use' || toolUses.length === 0) {
          break;
        }

        const toolResults = [];
        for (const tu of toolUses) {
          steps.push({
            type: 'tool_call',
            tool: tu.name,
            input: tu.input,
          });

          const { result, error } = await executeTool(
            tu.name,
            tu.input,
            this.toolContext
          );
          const output = error ? `Error: ${error}` : result;

          steps.push({
            type: 'tool_result',
            tool: tu.name,
            output: output.length > 2000 ? output.slice(0, 2000) + '…' : output,
          });

          toolResults.push({
            type: 'tool_result',
            tool_use_id: tu.id,
            content: output,
          });
        }

        // Push tool results back into history.
        // Anthropic: array of tool_result blocks.
        // Ollama (prompt-based): a user message with results as plain text.
        const ollamaResultText = toolResults
          .map(
            (tr) =>
              `<tool_result name="${toolUses.find((t) => t.id === tr.tool_use_id)?.name || '?'}">\n${tr.content}\n</tool_result>`
          )
          .join('\n');
        this.history.push({
          role: 'user',
          content: toolResults,
          _anthropic: { role: 'user', content: toolResults },
          _ollama: { role: 'user', content: ollamaResultText },
        });
      }

      this._trace(userMessage, finalText, backend.id);
      return { text: finalText, steps };
    } catch (err) {
      const msg = `⚠️ ${this.spec.name} stumbled: ${err.message}`;
      this.history.push({ role: 'assistant', content: msg });
      return { text: msg, steps };
    }
  }

  _trace(userMessage, text, backendId) {
    if (this.akasha && this.pid) {
      this.akasha
        .remember(`agent:${this.pid}`, `turn:${this.history.length}`, {
          user: userMessage,
          assistant: text,
          backend: backendId,
        })
        .catch(() => {});
    }
  }
}
