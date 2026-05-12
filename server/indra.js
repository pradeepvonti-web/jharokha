// Indra (इन्द्र) — king of the agents.
// Process scheduler / agent registry. Holds every running Atman by pid.

import { randomUUID } from 'node:crypto';

export class Indra {
  constructor() {
    this.agents = new Map();
  }

  spawn(atman) {
    const pid = randomUUID().slice(0, 8);
    atman.pid = pid;
    atman.spawnedAt = Date.now();
    this.agents.set(pid, atman);
    return pid;
  }

  get(pid) {
    return this.agents.get(pid);
  }

  list() {
    return [...this.agents.values()].map((a) => ({
      pid: a.pid,
      typeId: a.spec.id,
      name: a.spec.name,
      devanagari: a.spec.devanagari,
      icon: a.spec.icon,
      spawnedAt: a.spawnedAt,
    }));
  }

  kill(pid) {
    return this.agents.delete(pid);
  }
}
