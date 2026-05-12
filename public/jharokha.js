// Jharokha — desktop shell.
// Vanilla JS. No framework. Manages start menu, draggable windows, taskbar,
// and per-window chat sessions backed by the /api/agents/* endpoints.

const $ = (sel, root = document) => root.querySelector(sel);

const state = {
  agentTypes: [],       // [{ id, name, devanagari, icon, description }]
  windows: new Map(),   // pid -> { pid, title, icon, devanagari, el, minimized }
  zCounter: 100,
};

// ───── tiny fetch helper ─────
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// ───── Start menu ─────
async function loadAgentRegistry() {
  state.agentTypes = await api('/api/agents/registry');
  const list = $('#agent-list');
  list.innerHTML = '';
  for (const a of state.agentTypes) {
    const card = document.createElement('div');
    card.className = 'agent-card';
    card.innerHTML = `
      <div class="icon">${a.icon}</div>
      <div class="meta">
        <div class="name">${a.name}<span class="deva">${a.devanagari}</span></div>
        <div class="desc">${a.description}</div>
      </div>`;
    card.onclick = async () => {
      toggleStartMenu(false);
      try {
        await spawnAgent(a.id);
      } catch (err) {
        alert(`Failed to spawn ${a.name}: ${err.message}`);
      }
    };
    list.appendChild(card);
  }
}

async function loadHealth() {
  try {
    const h = await api('/api/health');
    const dot = $('#llm-dot');
    const txt = $('#llm-status');
    if (h.backends && h.backends.length > 0) {
      dot.className = 'dot awake';
      const names = h.backends.map((b) => `${b.name} (${b.model})`).join(' · ');
      txt.textContent = names;
    } else {
      dot.className = 'dot dormant';
      txt.textContent = 'No LLM — set API key or start Ollama';
    }
  } catch {
    $('#llm-status').textContent = 'offline';
  }
}

function toggleStartMenu(force) {
  const m = $('#start-menu');
  if (force === undefined) m.classList.toggle('hidden');
  else m.classList.toggle('hidden', !force);
}

// ───── Spawn an agent → open its window ─────
async function spawnAgent(agentTypeId) {
  const data = await api('/api/agents/spawn', {
    method: 'POST',
    body: { agentTypeId },
  });
  const win = createWindow({
    pid: data.pid,
    title: data.name,
    devanagari: data.devanagari,
    icon: data.icon,
  });
  addMessage(win, 'agent', data.greeting);
  refreshTaskbar();
  return win;
}

// ───── Window manager ─────
function createWindow({ pid, title, devanagari, icon }) {
  const w = document.createElement('div');
  w.className = 'window';
  const offset = state.windows.size * 26;
  w.style.left = 120 + offset + 'px';
  w.style.top = 80 + offset + 'px';
  w.style.width = '560px';
  w.style.height = '480px';
  w.style.zIndex = ++state.zCounter;

  w.innerHTML = `
    <div class="window-titlebar">
      <div class="window-title">
        <span>${icon}</span>
        <span>${title}</span>
        <span class="deva">${devanagari}</span>
      </div>
      <div class="window-controls">
        <button class="window-ctl-btn min" title="Minimize" aria-label="Minimize">—</button>
        <button class="window-ctl-btn close" title="Close" aria-label="Close">✕</button>
      </div>
    </div>
    <div class="window-body">
      <div class="chat" role="log"></div>
      <form class="chat-input">
        <input type="text" placeholder="Speak to ${title}…" autocomplete="off" />
        <button type="submit">Send</button>
      </form>
    </div>`;

  $('#windows').appendChild(w);

  const winData = { pid, title, icon, devanagari, el: w, minimized: false };
  state.windows.set(pid, winData);

  // Bring to front on focus.
  w.addEventListener('mousedown', () => {
    w.style.zIndex = ++state.zCounter;
  });

  // Drag by titlebar.
  makeDraggable(w, w.querySelector('.window-titlebar'));

  // Controls.
  w.querySelector('.close').onclick = () => closeWindow(pid);
  w.querySelector('.min').onclick = () => minimizeWindow(pid);

  // Chat form.
  const form = w.querySelector('.chat-input');
  const input = form.querySelector('input');
  const sendBtn = form.querySelector('button');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    addMessage(winData, 'user', text);
    const thinking = addMessage(winData, 'agent thinking', 'thinking…');
    sendBtn.disabled = true;
    try {
      const data = await api(`/api/agents/${pid}/message`, {
        method: 'POST',
        body: { message: text },
      });
      thinking.remove();
      if (data.steps && data.steps.length > 0) {
        renderToolSteps(winData, data.steps);
      }
      addMessage(winData, 'agent', data.reply);
    } catch (err) {
      thinking.remove();
      addMessage(winData, 'agent', `⚠️ ${err.message}`);
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  };

  input.focus();
  return winData;
}

function makeDraggable(el, handle) {
  let sx, sy, ox, oy, dragging = false;
  handle.addEventListener('mousedown', (e) => {
    if (e.target.closest('.window-ctl-btn')) return;
    dragging = true;
    sx = e.clientX;
    sy = e.clientY;
    ox = el.offsetLeft;
    oy = el.offsetTop;
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    el.style.left = ox + e.clientX - sx + 'px';
    el.style.top = Math.max(0, oy + e.clientY - sy) + 'px';
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
  });
}

const TOOL_ICONS = {
  read_file: '📖', write_file: '✏️', list_directory: '📁', search_files: '🔍',
  run_python: '🐍', run_javascript: '⚡', fetch_url: '🌐', ask_agent: '💬',
};

function renderToolSteps(winData, steps) {
  const chat = winData.el.querySelector('.chat');
  for (let i = 0; i < steps.length; i += 2) {
    const call = steps[i];
    const result = steps[i + 1];
    if (!call || call.type !== 'tool_call') continue;

    const el = document.createElement('div');
    el.className = 'tool-step';
    const icon = TOOL_ICONS[call.tool] || '🔧';
    const inputPreview = Object.values(call.input || {})
      .map((v) => String(v).slice(0, 60))
      .join(', ');
    const output = result?.output || '';
    const isError = output.startsWith('Error:');

    el.innerHTML = `
      <div class="tool-step-header">
        <span class="tool-step-icon">${icon}</span>
        <span class="tool-step-name">${call.tool}</span>
        <span class="tool-step-input">${inputPreview}</span>
        <span class="tool-step-chevron">▶</span>
      </div>
      <div class="tool-step-body ${isError ? 'error' : 'success'}"></div>`;
    el.querySelector('.tool-step-body').textContent = output || '(no output)';
    el.querySelector('.tool-step-header').onclick = () => {
      el.classList.toggle('open');
    };
    chat.appendChild(el);
  }
  chat.scrollTop = chat.scrollHeight;
}

function addMessage(winData, role, text) {
  const chat = winData.el.querySelector('.chat');
  const msg = document.createElement('div');
  msg.className = `msg ${role}`;
  msg.textContent = text;
  chat.appendChild(msg);
  chat.scrollTop = chat.scrollHeight;
  return msg;
}

async function closeWindow(pid) {
  const win = state.windows.get(pid);
  if (!win) return;
  win.el.remove();
  state.windows.delete(pid);
  try {
    await api(`/api/agents/${pid}`, { method: 'DELETE' });
  } catch {
    // server may already be gone — fine
  }
  refreshTaskbar();
}

function minimizeWindow(pid) {
  const win = state.windows.get(pid);
  if (!win) return;
  win.minimized = !win.minimized;
  win.el.style.display = win.minimized ? 'none' : 'flex';
  refreshTaskbar();
}

function refreshTaskbar() {
  const bar = $('#taskbar-running');
  bar.innerHTML = '';
  for (const win of state.windows.values()) {
    const btn = document.createElement('div');
    btn.className = 'taskbar-app' + (win.minimized ? '' : ' active');
    btn.title = win.title;
    btn.innerHTML = `<span class="icon">${win.icon}</span><span>${win.title}</span>`;
    btn.onclick = () => {
      if (win.minimized) {
        minimizeWindow(win.pid);
      } else {
        win.el.style.zIndex = ++state.zCounter;
      }
    };
    bar.appendChild(btn);
  }
}

// ───── Clock ─────
function tickClock() {
  const d = new Date();
  $('#taskbar-clock').textContent = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}
setInterval(tickClock, 20000);
tickClock();

// ───── Wire up ─────
$('#start-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  toggleStartMenu();
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#start-menu') && !e.target.closest('#start-btn')) {
    toggleStartMenu(false);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleStartMenu(false);
});

loadAgentRegistry();
loadHealth();
