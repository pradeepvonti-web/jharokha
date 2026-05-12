// Akasha (आकाश) — the cosmic ether of memory.
// v0.0.1: a JSON file on disk. Each agent gets a namespaced key bag.
// Future: vector embeddings + semantic recall.

import { promises as fs } from 'node:fs';
import path from 'node:path';

const STORE_DIR = path.resolve('akasha-store');
const STORE_FILE = path.join(STORE_DIR, 'memory.json');

export class Akasha {
  constructor() {
    this.cache = null;
  }

  async _load() {
    if (this.cache) return this.cache;
    try {
      const raw = await fs.readFile(STORE_FILE, 'utf8');
      this.cache = JSON.parse(raw);
    } catch {
      this.cache = {};
    }
    return this.cache;
  }

  async _persist() {
    await fs.mkdir(STORE_DIR, { recursive: true });
    await fs.writeFile(STORE_FILE, JSON.stringify(this.cache, null, 2));
  }

  async remember(namespace, key, value) {
    const store = await this._load();
    if (!store[namespace]) store[namespace] = {};
    store[namespace][key] = { value, at: Date.now() };
    await this._persist();
  }

  async recall(namespace, key) {
    const store = await this._load();
    return store[namespace]?.[key]?.value ?? null;
  }

  async dump(namespace) {
    const store = await this._load();
    return store[namespace] ?? {};
  }
}
