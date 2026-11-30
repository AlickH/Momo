const path = require('node:path');
const { readJson, writeJson, isPlainObject } = require('./util');

const SEPARATOR = '\u0001';

function signature(rule) {
  return [rule.type ?? '', rule.payload ?? '', rule.proxy ?? ''].join(SEPARATOR);
}

class RuleStateStore {
  constructor({ dataDir }) {
    this.file = path.join(dataDir, 'rules-state.json');
    this.profiles = {};
  }

  async init() {
    const stored = await readJson(this.file, null);
    if (!isPlainObject(stored) || !isPlainObject(stored.profiles)) return;
    for (const [profileId, entries] of Object.entries(stored.profiles)) {
      if (!Array.isArray(entries)) continue;
      this.profiles[profileId] = entries.filter((entry) => typeof entry === 'string');
    }
  }

  disabledFor(profileId) {
    return this.profiles[profileId] ?? [];
  }

  async save(profileId, entries) {
    if (entries.length) this.profiles[profileId] = entries;
    else delete this.profiles[profileId];
    await writeJson(this.file, { profiles: this.profiles }, 0o600);
  }

  snapshot() {
    return { profiles: this.profiles };
  }

  async replace(profiles) {
    this.profiles = {};
    if (isPlainObject(profiles)) {
      for (const [profileId, entries] of Object.entries(profiles)) {
        if (!Array.isArray(entries)) continue;
        this.profiles[profileId] = entries.filter((entry) => typeof entry === 'string');
      }
    }
    await writeJson(this.file, { profiles: this.profiles }, 0o600);
  }

  async remove(profileId) {
    if (!(profileId in this.profiles)) return;
    delete this.profiles[profileId];
    await writeJson(this.file, { profiles: this.profiles }, 0o600);
  }
}

function disabledSignatures(rules) {
  return rules
    .filter((rule) => rule.extra?.disabled)
    .map((rule) => signature(rule));
}

function buildRestorePatch(rules, entries) {
  const pending = new Map();
  for (const entry of entries) pending.set(entry, (pending.get(entry) ?? 0) + 1);
  const patch = {};
  for (const rule of rules) {
    const key = signature(rule);
    const remaining = pending.get(key) ?? 0;
    if (remaining <= 0) continue;
    pending.set(key, remaining - 1);
    if (!rule.extra?.disabled) patch[rule.index] = true;
  }
  return patch;
}

module.exports = { RuleStateStore, signature, disabledSignatures, buildRestorePatch };
