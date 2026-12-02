const YAML = require('yaml');
const { AppError, badRequest } = require('./errors');
const { isPlainObject } = require('./util');
const { splitList, parseHosts } = require('./settings');
const { applyOverrides } = require('./overrides');

function tryParseYaml(text) {
  try {
    return { ok: true, value: YAML.parse(text) };
  } catch (error) {
    return { ok: false, error };
  }
}

function decodeBase64Yaml(text) {
  const compact = String(text).replace(/^\uFEFF/, '').replace(/\s+/g, '');
  if (compact.length < 16) return null;
  const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) return null;
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const decoded = Buffer.from(padded, 'base64').toString('utf8').replace(/^\uFEFF/, '');
    const parsed = tryParseYaml(decoded);
    if (!parsed.ok || !isPlainObject(parsed.value)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function parseProfile(content) {
  if (typeof content !== 'string' || !content.trim()) {
    throw badRequest('配置内容为空');
  }
  let finalContent = content.replace(/^\uFEFF/, '');
  const decoded = decodeBase64Yaml(finalContent);
  if (decoded) finalContent = decoded;
  let parsed = tryParseYaml(finalContent);
  if (!parsed.ok) {
    throw badRequest(`YAML 解析失败：${parsed.error.message.split('\n')[0]}`);
  }
  if (!isPlainObject(parsed.value)) {
    throw badRequest('配置必须是 YAML 对象');
  }
  const config = parsed.value;
  if (config.proxies !== undefined && !Array.isArray(config.proxies)) {
    throw badRequest('proxies 必须是数组');
  }
  if (config['proxy-groups'] !== undefined && !Array.isArray(config['proxy-groups'])) {
    throw badRequest('proxy-groups 必须是数组');
  }
  if (config.rules !== undefined && !Array.isArray(config.rules)) {
    throw badRequest('rules 必须是数组');
  }
  if (config['proxy-providers'] !== undefined && !isPlainObject(config['proxy-providers'])) {
    throw badRequest('proxy-providers 必须是对象');
  }
  const proxyCount = Array.isArray(config.proxies) ? config.proxies.length : 0;
  const providerCount = isPlainObject(config['proxy-providers'])
    ? Object.keys(config['proxy-providers']).length
    : 0;
  if (proxyCount === 0 && providerCount === 0 && !Array.isArray(config['proxy-groups'])) {
    throw badRequest('配置中没有 proxies 或 proxy-providers');
  }
  return { config, content: finalContent, proxyCount, providerCount };
}

function parseCustomRules(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

function buildRuntimeConfig(profile, settings, { controllerPort, secret, controllerHost = '127.0.0.1', overrides = null }) {
  const base = profile ? structuredClone(profile) : {};
  const config = { ...base };

  delete config['external-ui'];
  delete config['external-ui-name'];
  delete config['external-ui-url'];
  delete config['external-controller-unix'];
  delete config['external-controller-pipe'];
  delete config['external-controller-tls'];

  Object.assign(config, {
    'mixed-port': settings.mixedPort,
    port: settings.httpPort || 0,
    'socks-port': settings.socksPort || 0,
    'redir-port': 0,
    'tproxy-port': 0,
    'allow-lan': settings.allowLan,
    'bind-address': '*',
    mode: settings.mode,
    'log-level': settings.logLevel,
    ipv6: settings.ipv6,
    'unified-delay': settings.unifiedDelay,
    'tcp-concurrent': settings.tcpConcurrent,
    'external-controller': `${controllerHost}:${controllerPort}`,
    secret,
    'geo-auto-update': false,
    'find-process-mode': settings.findProcessMode || 'off',
    profile: {
      ...(isPlainObject(base.profile) ? base.profile : {}),
      'store-selected': true,
      'store-fake-ip': true,
    },
  });

  const customRules = parseCustomRules(settings.customRules);
  if (customRules.length) {
    config.rules = [...customRules, ...(Array.isArray(config.rules) ? config.rules : [])];
  }

  const proxyMode = settings.proxyMode || (settings.tunEnabled ? 'tun' : 'off');
  if (isPlainObject(config.tun) || proxyMode === 'tun') {
    config.tun = {
      ...(isPlainObject(config.tun) ? config.tun : {}),
      enable: proxyMode === 'tun',
      ...(proxyMode === 'tun' ? {
        stack: settings.tunStack,
        device: settings.tunDevice,
        mtu: settings.tunMtu,
        'auto-route': settings.tunAutoRoute,
        'auto-detect-interface': settings.tunAutoDetectInterface,
        'strict-route': settings.tunStrictRoute,
        'dns-hijack': settings.tunDnsHijack ? ['any:53'] : [],
        gso: settings.tunGso,
        ...(settings.tunGso ? { 'gso-max-size': settings.tunGsoMaxSize } : {}),
        ...(splitList(settings.tunExcludeCidrs).length ? { 'route-exclude-address': splitList(settings.tunExcludeCidrs) } : {}),
        ...(splitList(settings.tunIncludeCidrs).length ? { 'route-address': splitList(settings.tunIncludeCidrs) } : {}),
      } : {}),
    };
  }
  config['redir-port'] = proxyMode === 'redir' ? settings.redirPort : 0;
  config['tproxy-port'] = proxyMode === 'tproxy' ? settings.tproxyPort : 0;

  if (isPlainObject(config.dns) || settings.dnsOverride) {
    const dns = { ...(isPlainObject(config.dns) ? config.dns : {}), listen: `0.0.0.0:${settings.dnsPort}` };
    if (settings.dnsOverride) {
      dns.enable = true;
      const nameserver = splitList(settings.dnsNameserver);
      if (nameserver.length) dns.nameserver = nameserver;
      const fallback = splitList(settings.dnsFallback);
      if (fallback.length) dns.fallback = fallback;
      const defaults = splitList(settings.dnsDefaultNameserver);
      if (defaults.length) dns['default-nameserver'] = defaults;
      dns['enhanced-mode'] = settings.dnsEnhancedMode;
      if (settings.dnsEnhancedMode === 'fake-ip') dns['fake-ip-range'] = settings.dnsFakeIpRange;
      const filter = splitList(settings.dnsFakeIpFilter);
      if (filter.length) dns['fake-ip-filter'] = filter;
      dns['use-hosts'] = settings.dnsUseHosts;
      dns['respect-rules'] = settings.dnsRespectRules;
      const hosts = parseHosts(settings.dnsHosts);
      if (Object.keys(hosts).length) dns.hosts = { ...(isPlainObject(dns.hosts) ? dns.hosts : {}), ...hosts };
    } else if (settings.dnsNameserver) {
      const nameserver = splitList(settings.dnsNameserver);
      if (nameserver.length) dns.nameserver = nameserver;
    }
    config.dns = dns;
  }

  if (!Array.isArray(config.rules) || config.rules.length === 0) {
    config.rules = ['MATCH,DIRECT'];
  }
  if (config.proxies === undefined) config.proxies = [];
  if (config['proxy-groups'] === undefined) config['proxy-groups'] = [];

  const withOverrides = applyOverrides(config, overrides);

  return YAML.stringify(withOverrides, {
    lineWidth: 0,
    aliasDuplicateObjects: false,
    sortMapEntries: false,
  });
}

module.exports = {
  parseProfile,
  buildRuntimeConfig,
  decodeBase64Yaml,
};
