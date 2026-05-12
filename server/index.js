// Jharokha — server entry.
// Serves the desktop UI and exposes a REST API for spawning/messaging agents.

import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Indra } from './indra.js';
import { Akasha } from './akasha.js';
import { Atman } from './atman.js';
import { AGENT_REGISTRY } from './agents.js';
import { initBackends, listBackends } from './llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const indra = new Indra();
const akasha = new Akasha();

async function askAgent(agentTypeId, message) {
  const spec = AGENT_REGISTRY.find((a) => a.id === agentTypeId);
  if (!spec) throw new Error(`Unknown agent: ${agentTypeId}`);
  const tempAtman = new Atman(spec, akasha, undefined, toolContext);
  const pid = indra.spawn(tempAtman);
  try {
    const { text } = await tempAtman.respond(message);
    return `[${spec.name}]: ${text}`;
  } finally {
    indra.kill(pid);
  }
}

const toolContext = { indra, akasha, askAgent };

const app = express();
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

app.get('/api/agents/registry', (_req, res) => {
  res.json(
    AGENT_REGISTRY.map((a) => ({
      id: a.id,
      name: a.name,
      devanagari: a.devanagari,
      icon: a.icon,
      description: a.description,
      backend: a.backend || null,
      tools: a.tools || [],
    }))
  );
});

app.post('/api/agents/spawn', (req, res) => {
  const { agentTypeId, backend } = req.body || {};
  const spec = AGENT_REGISTRY.find((a) => a.id === agentTypeId);
  if (!spec) return res.status(404).json({ error: 'Unknown agent type' });
  const atman = new Atman(spec, akasha, backend || undefined, toolContext);
  const pid = indra.spawn(atman);
  res.json({
    pid,
    name: spec.name,
    devanagari: spec.devanagari,
    icon: spec.icon,
    greeting: spec.greeting,
  });
});

app.get('/api/agents/running', (_req, res) => {
  res.json(indra.list());
});

app.post('/api/agents/:pid/message', async (req, res) => {
  const { pid } = req.params;
  const { message } = req.body || {};
  const atman = indra.get(pid);
  if (!atman) return res.status(404).json({ error: 'Agent not running' });
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Empty message' });
  }
  const { text, steps } = await atman.respond(message);
  res.json({ reply: text, steps });
});

app.delete('/api/agents/:pid', (req, res) => {
  const ok = indra.kill(req.params.pid);
  res.json({ ok });
});

app.get('/api/health', (_req, res) => {
  const backs = listBackends();
  res.json({
    ok: true,
    backends: backs,
    agents: indra.list().length,
  });
});

const PORT = Number(process.env.PORT) || 3741;

async function start() {
  await initBackends();
  const backs = listBackends();
  app.listen(PORT, () => {
    console.log('');
    console.log('  🪔 Jharokha · झरोखा');
    console.log(`     http://localhost:${PORT}`);
    if (backs.length === 0) {
      console.log('     LLM: dormant (no backends configured)');
    } else {
      for (const b of backs) {
        console.log(`     LLM: ${b.name} · ${b.model}`);
      }
    }
    console.log(`     Tools: file I/O, code exec, web fetch, inter-agent IPC`);
    console.log('');
  });
}

start();
