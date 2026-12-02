const test = require('node:test');
const assert = require('node:assert/strict');
const YAML = require('yaml');
const { parseProfile, buildRuntimeConfig, decodeBase64Yaml } = require('../src/config-builder');

const SAMPLE = `
proxies:
  - name: node-a
    type: ss
    server: example.com
    port: 8388
    cipher: aes-128-gcm
    password: secret
proxy-groups:
  - name: Proxy
    type: select
    proxies: [node-a, DIRECT]
rules:
  - DOMAIN-SUFFIX,example.com,Proxy
  - MATCH,DIRECT
`;

const SETTINGS = {
  mixedPort: 7890,
  allowLan: true,
  mode: 'rule',
  logLevel: 'info',
  ipv6: false,
  unifiedDelay: true,
  tcpConcurrent: true,
  subscriptionUpdateHours: 0,
  dnsPort: 1053,
  dnsNameserver: '',
  proxyMode: 'off',
  redirPort: 7892,
  tunStack: 'gvisor',
  tunAutoRoute: true,
  tunDnsHijack: true,
};

test('parseProfile accepts a Clash style profile', () => {
  const parsed = parseProfile(SAMPLE);
  assert.equal(parsed.proxyCount, 1);
  assert.equal(parsed.providerCount, 0);
  assert.equal(parsed.config.proxies[0].name, 'node-a');
});

test('parseProfile decodes base64 subscriptions', () => {
  const encoded = Buffer.from(SAMPLE, 'utf8').toString('base64');
  const parsed = parseProfile(encoded);
  assert.equal(parsed.proxyCount, 1);
  assert.match(parsed.content, /proxies:/);
  assert.equal(decodeBase64Yaml(encoded)?.includes('proxies:'), true);
});

test('parseProfile decodes URL-safe and unpadded base64 subscriptions', () => {
  const encoded = Buffer.from(SAMPLE, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const parsed = parseProfile(`\n${encoded.slice(0, 40)}\n${encoded.slice(40)}\n`);
  assert.equal(parsed.proxyCount, 1);
  assert.match(parsed.content, /proxies:/);
});

test('parseProfile rejects empty and malformed configs', () => {
  assert.throws(() => parseProfile(''), /配置内容为空/);
  assert.throws(() => parseProfile('{'), /YAML 解析失败/);
  assert.throws(() => parseProfile('foo: bar'), /没有 proxies/);
});

test('buildRuntimeConfig overrides runtime fields and strips controller UI', () => {
  const base = YAML.parse(SAMPLE);
  base['external-controller'] = '0.0.0.0:9090';
  base['external-ui'] = './ui';
  const text = buildRuntimeConfig(base, SETTINGS, { controllerPort: 19090, secret: 'top-secret' });
  const config = YAML.parse(text);
  assert.equal(config['mixed-port'], 7890);
  assert.equal(config['external-controller'], '127.0.0.1:19090');
  assert.equal(config.secret, 'top-secret');
  assert.equal(config.port, 0);
  assert.equal(config['socks-port'], 0);
  assert.equal(config['external-ui'], undefined);
  assert.equal(config['allow-lan'], true);
  assert.equal(config.profile['store-selected'], true);
  assert.deepEqual(config.rules, base.rules);
});

test('buildRuntimeConfig applies configured DNS listen and nameservers', () => {
  const base = YAML.parse(SAMPLE);
  base.dns = { enable: true, listen: '0.0.0.0:53', 'enhanced-mode': 'fake-ip' };
  const config = YAML.parse(buildRuntimeConfig(base, { ...SETTINGS, dnsPort: 1053, dnsNameserver: 'https://doh.pub/dns-query, 223.5.5.5' }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(config.dns.listen, '0.0.0.0:1053');
  assert.deepEqual(config.dns.nameserver, ['https://doh.pub/dns-query', '223.5.5.5']);
});

test('buildRuntimeConfig enables and disables TUN/Redir from app settings', () => {
  const enabled = YAML.parse(buildRuntimeConfig(null, { ...SETTINGS, proxyMode: 'tun', tunStack: 'system' }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(enabled.tun.enable, true);
  assert.equal(enabled.tun.stack, 'system');
  assert.deepEqual(enabled.tun['dns-hijack'], ['any:53']);
  assert.equal(enabled['redir-port'], 0);

  const advanced = YAML.parse(buildRuntimeConfig(null, {
    ...SETTINGS,
    proxyMode: 'tun',
    tunDevice: 'momo9',
    tunMtu: 1500,
    tunStrictRoute: true,
    tunAutoDetectInterface: false,
    tunGso: false,
    tunExcludeCidrs: '192.168.0.0/16, 10.0.0.0/8',
    tunIncludeCidrs: '0.0.0.0/1',
  }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(advanced.tun.device, 'momo9');
  assert.equal(advanced.tun.mtu, 1500);
  assert.equal(advanced.tun['strict-route'], true);
  assert.equal(advanced.tun['auto-detect-interface'], false);
  assert.equal(advanced.tun.gso, false);
  assert.equal(advanced.tun['gso-max-size'], undefined);
  assert.deepEqual(advanced.tun['route-exclude-address'], ['192.168.0.0/16', '10.0.0.0/8']);
  assert.deepEqual(advanced.tun['route-address'], ['0.0.0.0/1']);

  const redir = YAML.parse(buildRuntimeConfig(null, { ...SETTINGS, proxyMode: 'redir', redirPort: 7892 }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(redir.tun, undefined);
  assert.equal(redir['redir-port'], 7892);

  const disabled = YAML.parse(buildRuntimeConfig({ tun: { enable: true, stack: 'gvisor' } }, SETTINGS, { controllerPort: 19090, secret: 'x' }));
  assert.equal(disabled.tun.enable, false);
  assert.equal(disabled['redir-port'], 0);
  assert.equal(disabled['tproxy-port'], 0);

  const tproxy = YAML.parse(buildRuntimeConfig(null, { ...SETTINGS, proxyMode: 'tproxy', tproxyPort: 7893 }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(tproxy['tproxy-port'], 7893);
  assert.equal(tproxy['redir-port'], 0);
});

test('buildRuntimeConfig applies DNS override settings', () => {
  const settings = {
    ...SETTINGS,
    dnsOverride: true,
    dnsNameserver: 'https://doh.pub/dns-query, 223.5.5.5',
    dnsFallback: '8.8.8.8',
    dnsDefaultNameserver: '1.1.1.1',
    dnsEnhancedMode: 'fake-ip',
    dnsFakeIpRange: '198.18.0.1/16',
    dnsFakeIpFilter: '+.lan, +.local',
    dnsUseHosts: false,
    dnsRespectRules: true,
    dnsHosts: 'router.lan 192.168.1.1\n# comment\nmulti.lan 10.0.0.1 10.0.0.2',
  };
  const config = YAML.parse(buildRuntimeConfig(null, settings, { controllerPort: 19090, secret: 'x' }));
  assert.equal(config.dns.enable, true);
  assert.equal(config.dns.listen, '0.0.0.0:1053');
  assert.deepEqual(config.dns.nameserver, ['https://doh.pub/dns-query', '223.5.5.5']);
  assert.deepEqual(config.dns.fallback, ['8.8.8.8']);
  assert.deepEqual(config.dns['default-nameserver'], ['1.1.1.1']);
  assert.equal(config.dns['enhanced-mode'], 'fake-ip');
  assert.equal(config.dns['fake-ip-range'], '198.18.0.1/16');
  assert.deepEqual(config.dns['fake-ip-filter'], ['+.lan', '+.local']);
  assert.equal(config.dns['use-hosts'], false);
  assert.equal(config.dns['respect-rules'], true);
  assert.equal(config.dns.hosts['router.lan'], '192.168.1.1');
  assert.deepEqual(config.dns.hosts['multi.lan'], ['10.0.0.1', '10.0.0.2']);
});

test('buildRuntimeConfig writes find-process-mode and TUN memory friendly defaults', () => {
  const off = YAML.parse(buildRuntimeConfig(null, { ...SETTINGS, findProcessMode: 'off' }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(off['find-process-mode'], 'off');

  const strict = YAML.parse(buildRuntimeConfig(null, { ...SETTINGS, findProcessMode: 'strict' }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(strict['find-process-mode'], 'strict');

  const fallback = YAML.parse(buildRuntimeConfig(null, SETTINGS, { controllerPort: 19090, secret: 'x' }));
  assert.equal(fallback['find-process-mode'], 'off');
});

test('buildRuntimeConfig prepends custom rules', () => {
  const config = YAML.parse(buildRuntimeConfig({ rules: ['MATCH,DIRECT'] }, { ...SETTINGS, customRules: 'DOMAIN-SUFFIX,example.com,PROXY\n# comment\n' }, { controllerPort: 19090, secret: 'x' }));
  assert.deepEqual(config.rules, ['DOMAIN-SUFFIX,example.com,PROXY', 'MATCH,DIRECT']);
});

test('buildRuntimeConfig supplies a minimal direct config when no profile exists', () => {
  const text = buildRuntimeConfig(null, { ...SETTINGS, mode: 'global', logLevel: 'warning' }, { controllerPort: 12345, secret: 'x' });
  const config = YAML.parse(text);
  assert.equal(config.mode, 'global');
  assert.equal(config['log-level'], 'warning');
  assert.deepEqual(config.proxies, []);
  assert.deepEqual(config['proxy-groups'], []);
  assert.deepEqual(config.rules, ['MATCH,DIRECT']);
});

test('applyOverrides prepends and appends profile entries', () => {
  const { applyOverrides } = require('../src/overrides');
  const base = {
    proxies: [{ name: 'orig' }],
    'proxy-groups': [{ name: 'G', proxies: ['orig'] }],
    rules: ['MATCH,DIRECT'],
  };
  const result = applyOverrides(base, {
    prependProxies: [{ name: 'pre' }],
    appendProxies: [{ name: 'post' }],
    prependRules: ['DOMAIN,a.com,DIRECT'],
    appendRules: ['DOMAIN,b.com,REJECT'],
    prependProxyGroups: [{ name: 'PG' }],
    overrideObjects: [{ mode: 'global', 'log-level': 'warning' }],
  });
  assert.deepEqual(result.proxies.map((item) => item.name), ['pre', 'orig', 'post']);
  assert.deepEqual(result.rules, ['DOMAIN,a.com,DIRECT', 'MATCH,DIRECT', 'DOMAIN,b.com,REJECT']);
  assert.deepEqual(result['proxy-groups'].map((item) => item.name), ['PG', 'G']);
  assert.equal(result.mode, 'global');
  assert.equal(result['log-level'], 'warning');
});

test('applyOverrides merges nested objects and replaces scalars', () => {
  const { applyOverrides } = require('../src/overrides');
  const base = { dns: { enable: true, listen: '0.0.0.0:1053', nameserver: ['1.1.1.1'] }, mode: 'rule' };
  const result = applyOverrides(base, { overrideObjects: [{ dns: { listen: '0.0.0.0:5353' }, mode: 'direct' }] });
  assert.equal(result.dns.listen, '0.0.0.0:5353');
  assert.equal(result.dns.enable, true);
  assert.deepEqual(result.dns.nameserver, ['1.1.1.1']);
  assert.equal(result.mode, 'direct');
});

test('buildRuntimeConfig applies overrides after settings', () => {
  const config = YAML.parse(buildRuntimeConfig(
    YAML.parse(SAMPLE),
    SETTINGS,
    { controllerPort: 19090, secret: 'x', overrides: { prependRules: ['DOMAIN,extra.com,DIRECT'], overrideObjects: [{ 'log-level': 'debug' }] } },
  ));
  assert.equal(config.rules[0], 'DOMAIN,extra.com,DIRECT');
  assert.equal(config['log-level'], 'debug');
});

test('buildRuntimeConfig exposes separate http and socks ports', () => {
  const config = YAML.parse(buildRuntimeConfig(null, { ...SETTINGS, httpPort: 7891, socksPort: 7892 }, { controllerPort: 19090, secret: 'x' }));
  assert.equal(config['mixed-port'], 7890);
  assert.equal(config.port, 7891);
  assert.equal(config['socks-port'], 7892);

  const defaults = YAML.parse(buildRuntimeConfig(null, SETTINGS, { controllerPort: 19090, secret: 'x' }));
  assert.equal(defaults.port, 0);
  assert.equal(defaults['socks-port'], 0);
});
