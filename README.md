# Jharokha (झरोखा)

**An open-source OS for AI agents** — a Windows-like desktop where every window is an LLM-powered agent.

*Jharokha* is the ornate carved window of Rajput architecture. This is your window into a world of intelligent agents.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js)
![License](https://img.shields.io/badge/License-MIT-blue)
![Anthropic](https://img.shields.io/badge/LLM-Anthropic-blueviolet)
![Ollama](https://img.shields.io/badge/LLM-Ollama%2FGemma-orange)

---

## Features

- **Windows-like desktop** — taskbar, start menu, draggable windows, minimize/close
- **Every window is an agent** — each has its own LLM loop, personality, and tools
- **Pluggable LLM backends** — Anthropic (cloud) + Ollama/Gemma (local, fully private)
- **Agent superpowers:**
  - **File system** — read, write, list, search files on your machine
  - **Code execution** — run Python and JavaScript in sandboxed subprocesses
  - **Web browsing** — fetch and extract text from any URL
  - **Inter-agent messaging** — agents delegate tasks to each other

## Built-in Agents

| Agent | Sanskrit | Icon | Role | Backend |
|-------|----------|------|------|---------|
| **Saraswati** | सरस्वती | 📜 | The shell — full tool access, your primary companion | Default |
| **Akasha** | आकाश | 🗂️ | Memory & file explorer — browse and search | Default |
| **Ganesha** | गणेश | ⚙️ | Settings — remove obstacles, configure the OS | Default |
| **Vidya** | विद्या | 💎 | Local agent — runs on Gemma via Ollama, 100% private | Ollama |

## Architecture

```
Jharokha
├── Indra (इन्द्र)      — Process scheduler / agent registry
├── Atman (आत्मन्)      — Per-agent runtime (LLM loop + tool calling)
├── Akasha (आकाश)       — Memory layer (JSON store, future: vector DB)
├── Shakti (शक्ति)      — Tool system (file I/O, code exec, web, IPC)
└── Desktop Shell        — Vanilla JS frontend (Windows 11-inspired)
```

## Quick Start

### Prerequisites

- **Node.js 18+** — [nodejs.org](https://nodejs.org)
- **Ollama** (optional, for local LLM) — [ollama.com](https://ollama.com)

### Install & Run

```bash
git clone https://github.com/pradeepvonti-web/jharokha.git
cd jharokha
npm install
```

**Option A: Local only (Ollama + Gemma)**

```bash
ollama pull gemma3
npm start
```

**Option B: Cloud (Anthropic)**

```bash
# Edit .env and add your API key:
# ANTHROPIC_API_KEY=sk-ant-...
npm start
```

**Option C: Both** — Set the API key AND have Ollama running. Saraswati/Akasha/Ganesha use Claude; Vidya uses local Gemma.

Open **http://localhost:3741** in your browser.

Click **झ** (Start) to summon an agent.

## Configuration

All settings live in `.env` at the project root:

```env
# Cloud LLM (Anthropic)
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-haiku-4-5-20251001

# Local LLM (Ollama)
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=gemma3

# Server
PORT=3741
```

## Project Structure

```
jharokha/
├── server/
│   ├── index.js        # Express server + REST API
│   ├── indra.js        # Process scheduler
│   ├── atman.js        # Agent runtime (agentic tool loop)
│   ├── akasha.js       # Memory layer
│   ├── agents.js       # Built-in agent definitions
│   ├── llm.js          # LLM backend abstraction
│   └── tools.js        # Tool definitions (Shakti)
├── public/
│   ├── index.html      # Desktop shell
│   ├── jharokha.css    # Windows 11-inspired dark theme
│   └── jharokha.js     # Window manager + chat UI
├── .env.example
├── package.json
└── .gitignore
```

## How It Works

1. **Start menu** lists available agent types from the registry
2. Clicking an agent **spawns** an Atman instance via Indra (the scheduler)
3. Each message goes through the **agentic loop** in Atman:
   - Send message + tool definitions to the LLM
   - If the LLM calls a tool → Shakti executes it → results fed back
   - Loop continues until the LLM responds with text (max 10 rounds)
4. For Ollama models without native tool support, **prompt-based tool calling** injects tool descriptions into the system prompt and parses `<tool_call>` tags from the response

## Roadmap

- [ ] Window resize + maximize + snap-to-edge
- [ ] Notification system (toast popups)
- [ ] Vector memory with embeddings (Akasha upgrade)
- [ ] Persistent agent sessions (survive restarts)
- [ ] Right-click context menus
- [ ] Theming (light mode, custom accents, wallpapers)
- [ ] System tray for background agents
- [ ] Electron wrapper (.exe installer)
- [ ] Agent marketplace (install community agents)
- [ ] Multi-model switcher per window
- [ ] Voice input/output

## Contributing

Contributions welcome! Open an issue or submit a PR.

## License

MIT

---

*Built with Claude + Gemma. Named after the ornate windows of Rajasthan.*
