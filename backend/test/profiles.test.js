const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ProfileManager, parseUserInfo } = require('../src/profiles');
const { RuleStateStore, disabledSignatures, buildRestorePatch } = require('../src/rule-state');
const { parseProfile } = require('../src/config-builder');

const YAML = `
proxies:
  - {name: a, type: ss, server: example.com, port: 1, cipher: aes-128-gcm, password: x}
rules:
  - MATCH,DIRECT
`;

test('parseUserInfo parses subscription headers', () => {
  assert.deepEqual(parseUserInfo('upload=1; download=2; total=3; expire=4'), {
    upload: 1, download: 2, total: 3, expire: 4,
  });
  assert.equal(parseUserInfo(''), null);
});

test('ProfileManager stores, activates and removes local profiles', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-profiles-'));
  const logger = { info() {}, warn() {}, error() {} };
  const manager = new ProfileManager({ dataDir: dir, logger });
  await manager.init();
  const profile = await manager.addFromContent({ name: 'Test', content: YAML });
  assert.equal(profile.name, 'Test');
  assert.equal(profile.active, false);
  assert.equal((await manager.readContent(profile.id)).includes('proxies:'), true);
  await manager.setActive(profile.id);
  assert.equal(manager.list()[0].active, true);
  assert.equal((await manager.active())?.id, profile.id);
  await manager.rename(profile.id, 'Renamed');
  assert.equal(manager.list()[0].name, 'Renamed');
  await manager.remove(profile.id);
  assert.equal(manager.list().length, 0);
  assert.equal(manager.activeId, null);
});

test('ProfileManager keeps per-subscription user agent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-profiles-ua-'));
  const manager = new ProfileManager({ dataDir: dir, logger: { info() {}, warn() {}, error() {} } });
  await manager.init();
  const profile = await manager.addFromContent({ name: 'Local', content: YAML });
  assert.equal(profile.userAgent, undefined);
  const item = manager.get(profile.id);
  item.source = 'url';
  item.url = 'https://example.com/sub';
  const updated = await manager.setUserAgent(profile.id, 'mihomo/1.19.34');
  assert.equal(updated.userAgent, 'mihomo/1.19.34');
  const fallback = await manager.setUserAgent(profile.id, '  ');
  assert.equal(fallback.userAgent, 'clash.meta');
});

test('RuleStateStore restores disabled rules by signature', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-rules-'));
  const store = new RuleStateStore({ dataDir: dir });
  await store.init();
  assert.deepEqual(store.disabledFor('p_aaaaaaaaaaaa'), []);
  await store.save('p_aaaaaaaaaaaa', ['Domain\u0001example.com\u0001PROXY']);
  const reloaded = new RuleStateStore({ dataDir: dir });
  await reloaded.init();
  assert.deepEqual(reloaded.disabledFor('p_aaaaaaaaaaaa'), ['Domain\u0001example.com\u0001PROXY']);
  const rules = [
    { index: 0, type: 'Domain', payload: 'example.com', proxy: 'PROXY', extra: { disabled: false } },
    { index: 1, type: 'Match', payload: '', proxy: 'DIRECT' },
  ];
  const patch = buildRestorePatch(rules, reloaded.disabledFor('p_aaaaaaaaaaaa'));
  assert.deepEqual(patch, { 0: true });
  assert.deepEqual(buildRestorePatch(rules, []), {});
  const disabled = [
    { index: 0, type: 'Domain', payload: 'example.com', proxy: 'PROXY', extra: { disabled: true } },
    { index: 1, type: 'Match', payload: '', proxy: 'DIRECT' },
  ];
  assert.deepEqual(disabledSignatures(disabled), ['Domain\u0001example.com\u0001PROXY']);
  await reloaded.remove('p_aaaaaaaaaaaa');
  assert.deepEqual(reloaded.disabledFor('p_aaaaaaaaaaaa'), []);
});

test('parseProfile keeps editor content and rejects invalid YAML', () => {
  const parsed = parseProfile(YAML);
  assert.equal(parsed.proxyCount, 1);
  assert.throws(() => parseProfile('proxies: ['), /YAML 解析失败/);
});
