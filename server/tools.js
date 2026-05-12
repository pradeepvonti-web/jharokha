// Shakti (शक्ति) — the power of tools.
// Every tool an agent can invoke: file I/O, code execution, web, inter-agent messaging.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const HOME = process.env.USERPROFILE || process.env.HOME || '.';
const ALLOWED_ROOT = path.resolve(process.env.JHAROKHA_FS_ROOT || HOME);
const EXEC_TIMEOUT = 15000;

function safePath(inputPath) {
  const resolved = path.resolve(ALLOWED_ROOT, inputPath);
  if (!resolved.startsWith(ALLOWED_ROOT)) {
    throw new Error(`Access denied: path outside allowed root`);
  }
  return resolved;
}

export const TOOLS = {
  read_file: {
    name: 'read_file',
    description: 'Read the contents of a file at the given path.',
    input_schema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'File path (relative to home directory, or absolute)',
        },
      },
      required: ['path'],
    },
    async execute({ path: filePath }) {
      const safe = safePath(filePath);
      const content = await fs.readFile(safe, 'utf8');
      if (content.length > 15000)
        return content.slice(0, 15000) + '\n…[truncated at 15 KB]';
      return content;
    },
  },

  write_file: {
    name: 'write_file',
    description:
      'Write content to a file. Creates parent directories if needed.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path' },
        content: { type: 'string', description: 'Content to write' },
      },
      required: ['path', 'content'],
    },
    async execute({ path: filePath, content }) {
      const safe = safePath(filePath);
      await fs.mkdir(path.dirname(safe), { recursive: true });
      await fs.writeFile(safe, content, 'utf8');
      return `✓ Written ${content.length} bytes → ${filePath}`;
    },
  },

  list_directory: {
    name: 'list_directory',
    description: 'List files and subdirectories at a path.',
    input_schema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Directory path (default: home)',
        },
      },
      required: [],
    },
    async execute({ path: dirPath } = {}) {
      const safe = safePath(dirPath || '.');
      const entries = await fs.readdir(safe, { withFileTypes: true });
      const lines = entries
        .slice(0, 200)
        .map((e) => `${e.isDirectory() ? '📁' : '📄'} ${e.name}`);
      if (entries.length > 200) lines.push(`…and ${entries.length - 200} more`);
      return lines.join('\n');
    },
  },

  search_files: {
    name: 'search_files',
    description:
      'Search for text inside files recursively. Returns matching lines.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to search for' },
        path: {
          type: 'string',
          description: 'Directory to search (default: home)',
        },
      },
      required: ['query'],
    },
    async execute({ query, path: searchPath }) {
      const safe = safePath(searchPath || '.');
      const isWin = process.platform === 'win32';
      try {
        const args = isWin
          ? ['/s', '/n', '/i', query, path.join(safe, '*.*')]
          : ['-r', '-n', '-i', '-l', '--include=*.*', query, safe];
        const { stdout } = await execFileAsync(
          isWin ? 'findstr' : 'grep',
          args,
          { timeout: EXEC_TIMEOUT, maxBuffer: 256 * 1024 }
        );
        const lines = stdout.split('\n').filter(Boolean).slice(0, 60);
        return lines.join('\n') || 'No matches found.';
      } catch (err) {
        if (err.code === 1 || err.status === 1) return 'No matches found.';
        return `Search error: ${err.message}`;
      }
    },
  },

  run_python: {
    name: 'run_python',
    description:
      'Execute Python code in a subprocess. Returns stdout/stderr.',
    input_schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Python code to run' },
      },
      required: ['code'],
    },
    async execute({ code }) {
      try {
        const { stdout, stderr } = await execFileAsync('python', ['-c', code], {
          timeout: EXEC_TIMEOUT,
          maxBuffer: 256 * 1024,
          cwd: HOME,
        });
        let out = stdout.trim();
        if (stderr) out += `\nSTDERR: ${stderr.trim()}`;
        return out || '(no output)';
      } catch (err) {
        return `Error: ${err.stderr?.trim() || err.message}`;
      }
    },
  },

  run_javascript: {
    name: 'run_javascript',
    description:
      'Execute JavaScript (Node.js) code in a subprocess. Returns stdout/stderr.',
    input_schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JavaScript code to run' },
      },
      required: ['code'],
    },
    async execute({ code }) {
      try {
        const { stdout, stderr } = await execFileAsync('node', ['-e', code], {
          timeout: EXEC_TIMEOUT,
          maxBuffer: 256 * 1024,
          cwd: HOME,
        });
        let out = stdout.trim();
        if (stderr) out += `\nSTDERR: ${stderr.trim()}`;
        return out || '(no output)';
      } catch (err) {
        return `Error: ${err.stderr?.trim() || err.message}`;
      }
    },
  },

  fetch_url: {
    name: 'fetch_url',
    description:
      'Fetch a URL and return its text content. Works with web pages, APIs, docs.',
    input_schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The URL to fetch' },
      },
      required: ['url'],
    },
    async execute({ url }) {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(20000),
        headers: { 'User-Agent': 'Jharokha/0.0.1' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const ct = res.headers.get('content-type') || '';
      let text;
      if (ct.includes('json')) {
        text = JSON.stringify(await res.json(), null, 2);
      } else {
        text = await res.text();
        text = text
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
      }
      if (text.length > 15000) text = text.slice(0, 15000) + '\n…[truncated]';
      return text;
    },
  },

  ask_agent: {
    name: 'ask_agent',
    description:
      'Send a message to another agent and get their reply. Delegates work or gets a second opinion from a different agent.',
    input_schema: {
      type: 'object',
      properties: {
        agent_type: {
          type: 'string',
          description:
            'Agent type ID: "saraswati", "vidya", "akasha", or "ganesha"',
        },
        message: { type: 'string', description: 'The message to send' },
      },
      required: ['agent_type', 'message'],
    },
    async execute({ agent_type, message }, context) {
      if (!context?.askAgent) {
        throw new Error('Inter-agent messaging not available');
      }
      return await context.askAgent(agent_type, message);
    },
  },
};

export function getAnthropicToolDefs(toolNames) {
  return toolNames
    .filter((n) => TOOLS[n])
    .map((n) => ({
      name: n,
      description: TOOLS[n].description,
      input_schema: TOOLS[n].input_schema,
    }));
}

export function getOllamaToolDefs(toolNames) {
  return toolNames
    .filter((n) => TOOLS[n])
    .map((n) => ({
      type: 'function',
      function: {
        name: n,
        description: TOOLS[n].description,
        parameters: TOOLS[n].input_schema,
      },
    }));
}

export async function executeTool(name, input, context = {}) {
  const tool = TOOLS[name];
  if (!tool) return { error: `Unknown tool: ${name}` };
  try {
    const result = await tool.execute(input, context);
    return { result: String(result) };
  } catch (err) {
    return { error: err.message };
  }
}
