const path = require('node:path');
const { badRequest } = require('./errors');
const { readJson, writeJson, isPlainObject } = require('./util');
const { parseOverride, parseAppendedProxies, parseAppendedGroups, parseAppendedRules } = require('./overrides');

const TEXT_FIELDS = ['overrideYaml', 'prependProxies', 'appendProxies', 'prependProxyGroups', 'appendProxyGroups', 'prependRules', 'appendRules'];
const ARRAY_FIELDS = ['prependProxies', 'appendProxies', 'prependProxyGroups', 'appendProxyGroups', 'prependRules', 'appendRules'];

function emptyOverride() {
  return Object.fromEntries(TEXT_FIELDS.map((field) => [field, '']));
}

function cleanEntry(raw) {
  const entry = emptyOverride();
  if (!isPlainObject(raw)) return entry;
  for (const field of TEXT_FIELDS) {
    if (typeof raw[field] === 'string') entry[field] = raw[field];
  }
  return entry;
}

class OverrideStore {
  constructor({ dataDir }) {
    this.file = path.join(dataDir, 'overrides.json');
    this.global = emptyOverride();
    this.profiles = {};
  }

  async init() {
    const stored = await readJson(this.file, null);
    if (!isPlainObject(stored)) return;
    this.global = cleanEntry(stored.global);
    if (isPlainObject(stored.profiles)) {
      for (const [profileId, entry] of Object.entries(stored.profiles)) {
        this.profiles[profileId] = cleanEntry(entry);
      }
    }
  }

  async persist() {
    await writeJson(this.file, { global: this.global, profiles: this.profiles }, 0o600);
  }

  getGlobal() {
    return { ...this.global };
  }

  getProfile(profileId) {
    return { ...(this.profiles[profileId] ?? emptyOverride()) };
  }

  async saveGlobal(patch) {
    this.global = cleanEntry({ ...this.global, ...patch });
    await this.persist();
    return this.getGlobal();
  }

  async saveProfile(profileId, patch) {
    this.profiles[profileId] = cleanEntry({ ...(this.profiles[profileId] ?? emptyOverride()), ...patch });
    await this.persist();
    return this.getProfile(profileId);
  }

  async removeProfile(profileId) {
    if (!(profileId in this.profiles)) return;
    delete this.profiles[profileId];
    await this.persist();
  }

  resolveWith(target, patch) {
    const global = target ? this.global : cleanEntry({ ...this.global, ...patch });
    const profile = target ? cleanEntry({ ...(this.profiles[target] ?? emptyOverride()), ...patch }) : emptyOverride();
    return this.resolveEntries(global, profile);
  }

  resolve(profileId) {
    const profile = profileId ? (this.profiles[profileId] ?? emptyOverride()) : emptyOverride();
    return this.resolveEntries(this.global, profile);
  }

  resolveEntries(global, profile) {
    const arrays = {};
    for (const field of ARRAY_FIELDS) arrays[field] = [];
    for (const entry of [global, profile]) {
      arrays.prependProxies.push(...parseAppendedProxies(entry.prependProxies));
      arrays.appendProxies.push(...parseAppendedProxies(entry.appendProxies));
      arrays.prependProxyGroups.push(...parseAppendedGroups(entry.prependProxyGroups));
      arrays.appendProxyGroups.push(...parseAppendedGroups(entry.appendProxyGroups));
      arrays.prependRules.push(...parseAppendedRules(entry.prependRules));
      arrays.appendRules.push(...parseAppendedRules(entry.appendRules));
    }
    const overrideObjects = [];
    for (const entry of [global, profile]) {
      const parsed = parseOverride(entry.overrideYaml);
      if (parsed) overrideObjects.push(parsed);
    }
    return { ...arrays, overrideObjects };
  }

  snapshot() {
    return { global: this.global, profiles: this.profiles };
  }

  async replace(snapshot) {
    if (!isPlainObject(snapshot)) return;
    this.global = cleanEntry(snapshot.global);
    this.profiles = {};
    if (isPlainObject(snapshot.profiles)) {
      for (const [profileId, entry] of Object.entries(snapshot.profiles)) {
        this.profiles[profileId] = cleanEntry(entry);
      }
    }
    await this.persist();
  }

  validateText(patch) {
    if (!isPlainObject(patch)) throw badRequest('覆写配置参数无效');
    for (const [field, value] of Object.entries(patch)) {
      if (!TEXT_FIELDS.includes(field)) throw badRequest(`未知的覆写字段：${field}`);
      if (typeof value !== 'string') throw badRequest(`${field} 必须是字符串`);
      if (value.length > 200000) throw badRequest(`${field} 内容过长`);
    }
    if (typeof patch.overrideYaml === 'string') parseOverride(patch.overrideYaml);
    if (typeof patch.prependProxies === 'string') parseAppendedProxies(patch.prependProxies);
    if (typeof patch.appendProxies === 'string') parseAppendedProxies(patch.appendProxies);
    if (typeof patch.prependProxyGroups === 'string') parseAppendedGroups(patch.prependProxyGroups);
    if (typeof patch.appendProxyGroups === 'string') parseAppendedGroups(patch.appendProxyGroups);
    if (typeof patch.prependRules === 'string') parseAppendedRules(patch.prependRules);
    if (typeof patch.appendRules === 'string') parseAppendedRules(patch.appendRules);
  }
}

module.exports = { OverrideStore, TEXT_FIELDS };
