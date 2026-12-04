const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSettings } = require('../src/settings');

test('validateSettings applies defaults and rejects invalid values', () => {
  assert.deepEqual(validateSettings({}), {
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
  assert.equal(validateSettings({ mixedPort: 1080 }).mixedPort, 1080);
  assert.equal(validateSettings({ httpPort: 7891, socksPort: 7892 }).httpPort, 7891);
  assert.throws(() => validateSettings({ mixedPort: 7890, httpPort: 7890 }), /HTTP 端口不能与混合端口相同/);
  assert.throws(() => validateSettings({ httpPort: 7891, socksPort: 7891 }), /HTTP 端口不能与 SOCKS5 端口相同/);
  assert.throws(() => validateSettings({ socksPort: 99999 }), /SOCKS5 端口/);
  assert.throws(() => validateSettings({ mixedPort: 80 }), /端口/);
  assert.throws(() => validateSettings({ mode: 'turbo' }), /模式/);
  assert.throws(() => validateSettings({ logLevel: 'verbose' }), /日志级别/);
  assert.throws(() => validateSettings({ allowLan: 'yes' }), /allowLan/);
  assert.equal(validateSettings({ subscriptionUpdateHours: 12 }).subscriptionUpdateHours, 12);
  assert.throws(() => validateSettings({ dnsPort: 53 }), /DNS 端口/);
  assert.equal(validateSettings({ dnsNameserver: 'https://doh.pub/dns-query' }).dnsNameserver, 'https://doh.pub/dns-query');
  assert.equal(validateSettings({ dnsOverride: true, dnsEnhancedMode: 'fake-ip' }).dnsOverride, true);
  assert.throws(() => validateSettings({ dnsEnhancedMode: 'nope' }), /DNS 解析模式/);
  assert.throws(() => validateSettings({ dnsFakeIpRange: 'bad' }), /Fake-IP 网段/);
  assert.equal(validateSettings({ dnsHosts: 'a.com 1.1.1.1' }).dnsHosts, 'a.com 1.1.1.1');
  assert.equal(validateSettings({ systemProxyEnabled: true, systemProxyPort: 7890 }).systemProxyPort, 7890);
  assert.throws(() => validateSettings({ systemProxyPort: 99999 }), /系统代理端口/);
  assert.equal(validateSettings({ proxyMode: 'tun', tunStack: 'system' }).tunStack, 'system');
  assert.equal(validateSettings({ proxyMode: 'redir', redirPort: 7893 }).redirPort, 7893);
  assert.throws(() => validateSettings({ proxyMode: 'nope' }), /透明代理/);
  assert.throws(() => validateSettings({ tunStack: 'nope' }), /TUN 栈/);
  assert.equal(validateSettings({ tunMtu: 1500 }).tunMtu, 1500);
  assert.throws(() => validateSettings({ tunMtu: 100 }), /MTU/);
  assert.throws(() => validateSettings({ tunDevice: '1bad' }), /TUN 设备名/);
  assert.equal(validateSettings({ tunExcludeCidrs: '192.168.0.0/16, 10.0.0.0/8' }).tunExcludeCidrs, '192.168.0.0/16, 10.0.0.0/8');
  assert.throws(() => validateSettings({ tunIncludeCidrs: 'not-a-cidr' }), /无效网段/);
  assert.equal(validateSettings({ findProcessMode: 'always' }).findProcessMode, 'always');
  assert.throws(() => validateSettings({ findProcessMode: 'nope' }), /进程查找模式/);
  assert.equal(validateSettings({ coreMemoryLimitMb: 180 }).coreMemoryLimitMb, 180);
  assert.throws(() => validateSettings({ coreMemoryLimitMb: 32 }), /内核内存上限/);
  assert.deepEqual(validateSettings({ bypassUids: [1900, 1900, 2000] }).bypassUids, [1900, 2000]);
  assert.throws(() => validateSettings({ bypassUids: [0] }), /排除代理的用户 ID/);
  assert.throws(() => validateSettings({ bypassUids: 'x' }), /排除代理的用户/);
  assert.throws(() => validateSettings({ redirPort: 53 }), /Redir 端口/);
  assert.equal(validateSettings({ testTimeout: 3000 }).testTimeout, 3000);
  assert.throws(() => validateSettings({ testUrl: 'ftp://example.com' }), /测速地址/);
  assert.throws(() => validateSettings({ ipCheckApi: 'invalid' }), /IP 检测接口/);
  assert.equal(validateSettings({ externalController: true, externalControllerPort: 9090 }).externalControllerPort, 9090);
  assert.throws(() => validateSettings({ externalControllerPort: 80 }), /外部控制器端口/);
});
