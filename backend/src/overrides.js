const YAML = require('yaml');
const { badRequest } = require('./errors');
const { isPlainObject } = require('./util');

const APPEND_KEYS = new Set(['proxies', 'proxy-groups', 'rules', 'rule-providers', 'proxy-providers', 'listeners']);

function parseOverride(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  let parsed;
  try {
    parsed = YAML.parse(text);
  } catch (error) {
    throw badRequest(`覆写配置解析失败：${error.message.split('\n')[0]}`);
  }
  if (!isPlainObject(parsed)) throw badRequest('覆写配置必须是 YAML 对象');
  return parsed;
}

function parseAppend(text, key) {
  if (typeof text !== 'string' || !text.trim()) return [];
  let parsed;
  try {
    parsed = YAML.parse(text);
  } catch (error) {
    throw badRequest(`${key} 追加内容解析失败：${error.message.split('\n')[0]}`);
  }
  if (!Array.isArray(parsed)) throw badRequest(`${key} 追加内容必须是 YAML 数组`);
  return parsed;
}

function deepMerge(target, patch) {
  const result = isPlainObject(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (APPEND_KEYS.has(key) && Array.isArray(value)) {
      result[key] = [...(Array.isArray(result[key]) ? result[key] : []), ...value];
      continue;
    }
    if (isPlainObject(value) && isPlainObject(result[key])) {
      result[key] = deepMerge(result[key], value);
      continue;
    }
    result[key] = value;
  }
  return result;
}

function applyOverrides(config, overrides) {
  let next = isPlainObject(config) ? config : {};
  if (!isPlainObject(overrides)) return next;

  const prependRules = overrides.prependRules ?? [];
  const appendRules = overrides.appendRules ?? [];
  if (prependRules.length || appendRules.length) {
    const rules = Array.isArray(next.rules) ? next.rules : [];
    next = { ...next, rules: [...prependRules, ...rules, ...appendRules] };
  }

  const prependProxies = overrides.prependProxies ?? [];
  const appendProxies = overrides.appendProxies ?? [];
  if (prependProxies.length || appendProxies.length) {
    const proxies = Array.isArray(next.proxies) ? next.proxies : [];
    next = { ...next, proxies: [...prependProxies, ...proxies, ...appendProxies] };
  }

  const prependGroups = overrides.prependProxyGroups ?? [];
  const appendGroups = overrides.appendProxyGroups ?? [];
  if (prependGroups.length || appendGroups.length) {
    const groups = Array.isArray(next['proxy-groups']) ? next['proxy-groups'] : [];
    next = { ...next, 'proxy-groups': [...prependGroups, ...groups, ...appendGroups] };
  }

  for (const object of overrides.overrideObjects ?? []) {
    next = deepMerge(next, object);
  }
  return next;
}

module.exports = {
  applyOverrides,
  deepMerge,
  parseOverride,
  parseAppend,
  parseAppendedProxies: (text) => parseAppend(text, 'proxies'),
  parseAppendedGroups: (text) => parseAppend(text, 'proxy-groups'),
  parseAppendedRules: (text) => parseAppend(text, 'rules'),
  APPEND_KEYS,
};
