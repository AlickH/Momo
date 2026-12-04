const path = require('node:path');
const crypto = require('node:crypto');
const { AppError } = require('./errors');
const { readJson, writeJson, isPlainObject } = require('./util');

const DEFAULTS = Object.freeze({
  mixedPort: 7890,
  httpPort: 0,
  socksPort: 0,
  allowLan: true,
  mode: 'rule',
  logLevel: 'info',
  ipv6: false,
  unifiedDelay: true,
  tcpConcurrent: true,
  subscriptionUpdateHours: 0,
  coreAutoStart: true,
  providerUpdateHours: 0,
  ruleProviderUpdateHours: 0,
  coreRestartHours: 0,
  dnsPort: 1053,
  dnsNameserver: '',
  dnsOverride: false,
  dnsFallback: '',
  dnsDefaultNameserver: '',
  dnsEnhancedMode: 'fake-ip',
  dnsFakeIpRange: '198.18.0.1/16',
  dnsFakeIpFilter: '',
  dnsUseHosts: true,
  dnsRespectRules: false,
  dnsHosts: '',
  proxyMode: 'off',
  redirPort: 7892,
  lanTransparent: false,
  tproxyPort: 7893,
  testUrl: 'http://www.gstatic.com/generate_204',
  ipCheckApi: 'auto',
  testTimeout: 5000,
  tunStack: 'gvisor',
  tunAutoRoute: true,
  tunDnsHijack: true,
  tunDevice: 'momo0',
  tunMtu: 9000,
  tunStrictRoute: false,
  tunAutoDetectInterface: true,
  tunGso: true,
  tunGsoMaxSize: 65536,
  tunExcludeCidrs: '',
  tunIncludeCidrs: '',
  findProcessMode: 'off',
  coreMemoryLimitMb: 256,
  externalController: false,
  externalControllerPort: 9090,
  externalControllerSecret: '',
  telegramEnabled: false,
  telegramToken: '',
  telegramChatId: '',
  telegramNotify: true,
  ddnsEnabled: false,
  ddnsProvider: 'url',
  ddnsDomain: '',
  ddnsZone: '',
  ddnsToken: '',
  ddnsUrl: '',
  ddnsRecordType: 'A',
  ddnsIntervalMinutes: 5,
  systemProxyEnabled: false,
  systemProxyEnvFile: false,
  systemProxyProfile: true,
  systemProxyHost: '127.0.0.1',
  systemProxyPort: 0,
  systemProxyNoProxy: '',
  customRules: '',
  portForwards: [],
  bypassUids: [],
});

const TUN_STACKS = new Set(['gvisor', 'system', 'mixed']);
const PROXY_MODES = new Set(['off', 'tun', 'redir', 'tproxy']);

const MODES = new Set(['rule', 'global', 'direct']);
const IP_CHECK_APIS = new Set(['auto', 'ipip.net', 'ip.sb', 'ipwho.is', 'ipapi.is']);
const LOG_LEVELS = new Set(['debug', 'info', 'warning', 'error', 'silent']);
const DNS_ENHANCED_MODES = new Set(['fake-ip', 'redir-host', 'normal']);
const FIND_PROCESS_MODES = new Set(['off', 'strict', 'always']);

function splitList(value) {
  return String(value || '').split(/[\s,]+/).map((item) => item.trim()).filter(Boolean);
}

function parseHosts(value) {
  const hosts = {};
  for (const line of String(value || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [domain, ...addresses] = trimmed.split(/[\s,]+/);
    if (!domain || !addresses.length) continue;
    hosts[domain] = addresses.length === 1 ? addresses[0] : addresses;
  }
  return hosts;
}

function validateSettings(input) {
  if (!isPlainObject(input)) {
    throw new AppError('设置格式无效', { status: 400, code: 'invalid_settings' });
  }
  const errors = [];
  const result = { ...DEFAULTS };

  if (input.mixedPort !== undefined) {
    const port = Number(input.mixedPort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      errors.push('代理端口必须是 1024 到 65535 之间的整数');
    } else {
      result.mixedPort = port;
    }
  }
  for (const key of ['httpPort', 'socksPort']) {
    if (input[key] === undefined) continue;
    const port = Number(input[key]);
    if (!Number.isInteger(port) || port < 0 || port > 65535) errors.push(`${key === 'httpPort' ? 'HTTP' : 'SOCKS5'} 端口必须是 0 到 65535 的整数`);
    else result[key] = port;
  }
  if (input.allowLan !== undefined) {
    if (typeof input.allowLan !== 'boolean') errors.push('allowLan 必须是布尔值');
    else result.allowLan = input.allowLan;
  }
  if (input.mode !== undefined) {
    if (!MODES.has(input.mode)) errors.push('模式必须是 rule、global 或 direct');
    else result.mode = input.mode;
  }
  if (input.logLevel !== undefined) {
    if (!LOG_LEVELS.has(input.logLevel)) errors.push('日志级别无效');
    else result.logLevel = input.logLevel;
  }
  for (const key of ['ipv6', 'unifiedDelay', 'tcpConcurrent']) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'boolean') errors.push(`${key} 必须是布尔值`);
      else result[key] = input[key];
    }
  }
  if (input.coreAutoStart !== undefined) {
    if (typeof input.coreAutoStart !== 'boolean') errors.push('coreAutoStart 必须是布尔值');
    else result.coreAutoStart = input.coreAutoStart;
  }
  for (const key of ['providerUpdateHours', 'ruleProviderUpdateHours', 'coreRestartHours']) {
    if (input[key] !== undefined) {
      const hours = Number(input[key]);
      if (!Number.isInteger(hours) || hours < 0 || hours > 168) errors.push(`${key} 必须在 0 到 168 小时之间`);
      else result[key] = hours;
    }
  }
  if (input.subscriptionUpdateHours !== undefined) {
    const hours = Number(input.subscriptionUpdateHours);
    if (!Number.isInteger(hours) || hours < 0 || hours > 168) errors.push('订阅更新间隔必须在 0 到 168 小时之间');
    else result.subscriptionUpdateHours = hours;
  }
  if (input.dnsPort !== undefined) {
    const port = Number(input.dnsPort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) errors.push('DNS 端口必须是 1024 到 65535 之间的整数');
    else result.dnsPort = port;
  }
  if (input.proxyMode !== undefined) {
    if (!PROXY_MODES.has(input.proxyMode)) errors.push('透明代理模式无效');
    else result.proxyMode = input.proxyMode;
  }
  if (input.ipCheckApi !== undefined) {
    if (!IP_CHECK_APIS.has(input.ipCheckApi)) errors.push('IP 检测接口无效');
    else result.ipCheckApi = input.ipCheckApi;
  }
  if (input.testUrl !== undefined) {
    if (typeof input.testUrl !== 'string' || !/^https?:\/\//i.test(input.testUrl.trim())) {
      errors.push('测速地址必须是 HTTP 或 HTTPS URL');
    } else {
      result.testUrl = input.testUrl.trim();
    }
  }
  if (input.testTimeout !== undefined) {
    const timeout = Number(input.testTimeout);
    if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 10000) errors.push('测速超时必须在 1000 到 10000 毫秒之间');
    else result.testTimeout = timeout;
  }
  if (input.tproxyPort !== undefined) {
    const port = Number(input.tproxyPort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) errors.push('TProxy 端口必须是 1024 到 65535 之间的整数');
    else result.tproxyPort = port;
  }
  if (input.lanTransparent !== undefined) {
    if (typeof input.lanTransparent !== 'boolean') errors.push('lanTransparent 必须是布尔值');
    else result.lanTransparent = input.lanTransparent;
  }
  if (input.redirPort !== undefined) {
    const port = Number(input.redirPort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) errors.push('Redir 端口必须是 1024 到 65535 之间的整数');
    else result.redirPort = port;
  }
  if (input.tunStack !== undefined) {
    if (!TUN_STACKS.has(input.tunStack)) errors.push('TUN 栈必须是 gvisor、system 或 mixed');
    else result.tunStack = input.tunStack;
  }
  if (input.findProcessMode !== undefined) {
    if (!FIND_PROCESS_MODES.has(input.findProcessMode)) errors.push('进程查找模式无效');
    else result.findProcessMode = input.findProcessMode;
  }
  if (input.coreMemoryLimitMb !== undefined) {
    const limit = Number(input.coreMemoryLimitMb);
    if (!Number.isInteger(limit) || limit < 64 || limit > 4096) errors.push('内核内存上限必须在 64 到 4096 MB 之间');
    else result.coreMemoryLimitMb = limit;
  }
  for (const key of ['tunAutoRoute', 'tunDnsHijack', 'tunStrictRoute', 'tunAutoDetectInterface', 'tunGso']) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'boolean') errors.push(`${key} 必须是布尔值`);
      else result[key] = input[key];
    }
  }
  if (input.tunDevice !== undefined) {
    const device = String(input.tunDevice).trim();
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,14}$/.test(device)) errors.push('TUN 设备名必须以字母开头，最多 15 个字符');
    else result.tunDevice = device;
  }
  if (input.tunMtu !== undefined) {
    const mtu = Number(input.tunMtu);
    if (!Number.isInteger(mtu) || mtu < 576 || mtu > 65535) errors.push('MTU 必须在 576 到 65535 之间');
    else result.tunMtu = mtu;
  }
  if (input.tunGsoMaxSize !== undefined) {
    const size = Number(input.tunGsoMaxSize);
    if (!Number.isInteger(size) || size < 1024 || size > 65536) errors.push('GSO 最大分段必须在 1024 到 65536 之间');
    else result.tunGsoMaxSize = size;
  }
  for (const key of ['tunExcludeCidrs', 'tunIncludeCidrs']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'string') { errors.push(`${key} 必须是字符串`); continue; }
    const items = input[key].split(/[\s,]+/).map((item) => item.trim()).filter(Boolean);
    const invalid = items.find((item) => !/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(item) && !/^[0-9a-fA-F:]+\/\d{1,3}$/.test(item));
    if (invalid) errors.push(`${key} 中有无效网段：${invalid}`);
    else result[key] = input[key];
  }
  if (input.portForwards !== undefined) {
    if (!Array.isArray(input.portForwards) || input.portForwards.length > 20) {
      errors.push('端口转发最多 20 条');
    } else {
      const forwards = [];
      for (const item of input.portForwards) {
        if (!isPlainObject(item)) {
          errors.push('端口转发格式无效');
          break;
        }
        const protocol = item.protocol === 'udp' ? 'udp' : 'tcp';
        const listenPort = Number(item.listenPort);
        const targetPort = Number(item.targetPort);
        const targetHost = String(item.targetHost || '').trim();
        if (!Number.isInteger(listenPort) || listenPort < 1 || listenPort > 65535) errors.push('端口转发监听端口无效');
        if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535) errors.push('端口转发目标端口无效');
        if (!targetHost || targetHost.length > 255 || !/^[0-9a-fA-F:.]+$/.test(targetHost)) errors.push('端口转发目标地址必须是 IP');
        forwards.push({
          id: String(item.id || crypto.randomUUID()),
          name: String(item.name || '').slice(0, 60),
          protocol,
          listenPort,
          targetHost,
          targetPort,
          enabled: item.enabled !== false,
        });
      }
      result.portForwards = forwards;
    }
  }
  if (input.bypassUids !== undefined) {
    if (!Array.isArray(input.bypassUids) || input.bypassUids.length > 20) {
      errors.push('排除代理的用户最多 20 条');
    } else {
      const uids = [];
      for (const item of input.bypassUids) {
        const uid = Number(item);
        if (!Number.isInteger(uid) || uid < 1 || uid > 65535) {
          errors.push('排除代理的用户 ID 必须在 1 到 65535 之间');
          continue;
        }
        if (!uids.includes(uid)) uids.push(uid);
      }
      result.bypassUids = uids;
    }
  }
  if (input.customRules !== undefined) {
    if (typeof input.customRules !== 'string') errors.push('customRules 必须是字符串');
    else if (input.customRules.length > 65536) errors.push('自定义规则不能超过 64 KB');
    else result.customRules = input.customRules;
  }
  if (input.ddnsEnabled !== undefined) {
    if (typeof input.ddnsEnabled !== 'boolean') errors.push('ddnsEnabled 必须是布尔值');
    else result.ddnsEnabled = input.ddnsEnabled;
  }
  if (input.ddnsProvider !== undefined) {
    if (!['url', 'cloudflare'].includes(input.ddnsProvider)) errors.push('DDNS Provider 必须是 url 或 cloudflare');
    else result.ddnsProvider = input.ddnsProvider;
  }
  if (input.ddnsDomain !== undefined) {
    if (typeof input.ddnsDomain !== 'string' || input.ddnsDomain.length > 255) errors.push('DDNS 域名无效');
    else result.ddnsDomain = input.ddnsDomain.trim();
  }
  if (input.ddnsZone !== undefined) {
    if (typeof input.ddnsZone !== 'string' || input.ddnsZone.length > 255) errors.push('DDNS Zone 无效');
    else result.ddnsZone = input.ddnsZone.trim();
  }
  if (input.ddnsToken !== undefined) {
    if (typeof input.ddnsToken !== 'string' || input.ddnsToken.length > 512) errors.push('DDNS Token 无效');
    else result.ddnsToken = input.ddnsToken.trim();
  }
  if (input.ddnsUrl !== undefined) {
    if (typeof input.ddnsUrl !== 'string' || input.ddnsUrl.length > 2048) errors.push('DDNS URL 无效');
    else result.ddnsUrl = input.ddnsUrl.trim();
  }
  if (input.ddnsRecordType !== undefined) {
    if (!['A', 'AAAA'].includes(input.ddnsRecordType)) errors.push('DDNS 记录类型必须是 A 或 AAAA');
    else result.ddnsRecordType = input.ddnsRecordType;
  }
  if (input.ddnsIntervalMinutes !== undefined) {
    const minutes = Number(input.ddnsIntervalMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) errors.push('DDNS 更新间隔必须在 1 到 1440 分钟之间');
    else result.ddnsIntervalMinutes = minutes;
  }
  if (input.telegramEnabled !== undefined) {
    if (typeof input.telegramEnabled !== 'boolean') errors.push('telegramEnabled 必须是布尔值');
    else result.telegramEnabled = input.telegramEnabled;
  }
  if (input.telegramNotify !== undefined) {
    if (typeof input.telegramNotify !== 'boolean') errors.push('telegramNotify 必须是布尔值');
    else result.telegramNotify = input.telegramNotify;
  }
  if (input.telegramToken !== undefined) {
    if (typeof input.telegramToken !== 'string' || input.telegramToken.trim().length > 200) errors.push('Telegram Token 无效');
    else result.telegramToken = input.telegramToken.trim();
  }
  if (input.telegramChatId !== undefined) {
    if (typeof input.telegramChatId !== 'string' || input.telegramChatId.trim().length > 64) errors.push('Telegram Chat ID 无效');
    else result.telegramChatId = input.telegramChatId.trim();
  }
  if (input.externalController !== undefined) {
    if (typeof input.externalController !== 'boolean') errors.push('externalController 必须是布尔值');
    else result.externalController = input.externalController;
  }
  if (input.externalControllerPort !== undefined) {
    const port = Number(input.externalControllerPort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) errors.push('外部控制器端口必须是 1024 到 65535 之间的整数');
    else result.externalControllerPort = port;
  }
  if (input.externalControllerSecret !== undefined) {
    if (typeof input.externalControllerSecret !== 'string') errors.push('外部控制器密钥必须是字符串');
    else {
      const secret = input.externalControllerSecret.trim();
      if (secret.length > 0 && (secret.length < 16 || secret.length > 128)) errors.push('外部控制器密钥长度必须在 16 到 128 之间');
      else result.externalControllerSecret = secret;
    }
  }
  if (input.dnsNameserver !== undefined) {
    if (typeof input.dnsNameserver !== 'string') errors.push('DNS 服务器必须是字符串');
    else {
      const nameserver = input.dnsNameserver.trim();
      if (nameserver.length > 1024) errors.push('DNS 服务器列表过长');
      else result.dnsNameserver = nameserver;
    }
  }

  if (input.dnsOverride !== undefined) {
    if (typeof input.dnsOverride !== 'boolean') errors.push('DNS 覆盖必须是布尔值');
    else result.dnsOverride = input.dnsOverride;
  }
  for (const key of ['dnsFallback', 'dnsDefaultNameserver']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'string') errors.push(`${key} 必须是字符串`);
    else if (input[key].length > 2048) errors.push('DNS 服务器列表过长');
    else result[key] = input[key];
  }
  if (input.dnsEnhancedMode !== undefined) {
    if (!DNS_ENHANCED_MODES.has(input.dnsEnhancedMode)) errors.push('DNS 解析模式无效');
    else result.dnsEnhancedMode = input.dnsEnhancedMode;
  }
  if (input.dnsFakeIpRange !== undefined) {
    const range = String(input.dnsFakeIpRange).trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(range)) errors.push('Fake-IP 网段格式无效');
    else result.dnsFakeIpRange = range;
  }
  if (input.dnsFakeIpFilter !== undefined) {
    if (typeof input.dnsFakeIpFilter !== 'string') errors.push('Fake-IP 过滤规则必须是字符串');
    else if (input.dnsFakeIpFilter.length > 20000) errors.push('Fake-IP 过滤规则过长');
    else result.dnsFakeIpFilter = input.dnsFakeIpFilter;
  }
  for (const key of ['systemProxyEnabled', 'systemProxyEnvFile', 'systemProxyProfile']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'boolean') errors.push(`${key} 必须是布尔值`);
    else result[key] = input[key];
  }
  if (input.systemProxyHost !== undefined) {
    const host = String(input.systemProxyHost).trim();
    if (!host || host.length > 64) errors.push('系统代理地址无效');
    else result.systemProxyHost = host;
  }
  if (input.systemProxyPort !== undefined) {
    const port = Number(input.systemProxyPort);
    if (!Number.isInteger(port) || port < 0 || port > 65535) errors.push('系统代理端口必须是 0 到 65535 的整数');
    else result.systemProxyPort = port;
  }
  if (input.systemProxyNoProxy !== undefined) {
    if (typeof input.systemProxyNoProxy !== 'string') errors.push('NO_PROXY 必须是字符串');
    else if (input.systemProxyNoProxy.length > 4096) errors.push('NO_PROXY 内容过长');
    else result.systemProxyNoProxy = input.systemProxyNoProxy;
  }
  for (const key of ['dnsUseHosts', 'dnsRespectRules']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'boolean') errors.push(`${key} 必须是布尔值`);
    else result[key] = input[key];
  }
  if (input.dnsHosts !== undefined) {
    if (typeof input.dnsHosts !== 'string') errors.push('Hosts 必须是字符串');
    else if (input.dnsHosts.length > 20000) errors.push('Hosts 内容过长');
    else result.dnsHosts = input.dnsHosts;
  }

  if (result.httpPort && result.httpPort === result.mixedPort) errors.push('HTTP 端口不能与混合端口相同');
  if (result.socksPort && result.socksPort === result.mixedPort) errors.push('SOCKS5 端口不能与混合端口相同');
  if (result.httpPort && result.httpPort === result.socksPort) errors.push('HTTP 端口不能与 SOCKS5 端口相同');

  if (errors.length) {
    throw new AppError(errors[0], { status: 400, code: 'invalid_settings', details: errors });
  }
  return result;
}

class SettingsStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'settings.json');
    this.value = { ...DEFAULTS };
  }

  async load() {
    const stored = await readJson(this.file, null);
    if (!stored) {
      this.value = { ...DEFAULTS };
      return this.value;
    }
    const merged = { ...DEFAULTS, ...stored };
    if (stored.proxyMode === undefined && stored.tunEnabled === true) merged.proxyMode = 'tun';
    this.value = validateSettings(merged);
    return this.value;
  }

  get() {
    return { ...this.value };
  }

  preview(patch) {
    const next = { ...this.value, ...patch };
    if (next.externalController && !next.externalControllerSecret) {
      next.externalControllerSecret = crypto.randomBytes(24).toString('hex');
    }
    return validateSettings(next);
  }

  async apply(validated) {
    await this.save(validated);
    this.value = validated;
    return this.get();
  }

  async update(patch) {
    const merged = this.preview(patch);
    return this.apply(merged);
  }

  async save(next) {
    await writeJson(this.file, next, 0o600);
  }
}

module.exports = { SettingsStore, DEFAULTS, MODES, LOG_LEVELS, validateSettings, splitList, parseHosts };
