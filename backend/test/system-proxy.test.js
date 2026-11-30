const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SystemProxyManager, buildProxyUrl, normalizeNoProxy, removeBlock, BEGIN, END } = require('../src/system-proxy');

const logger = { info() {}, warn() {}, error() {} };

function tempEtc() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'momo-etc-'));
}

test('buildProxyUrl falls back to mixed port and normalizeNoProxy fills defaults', () => {
  assert.equal(buildProxyUrl({ systemProxyHost: '192.168.1.2', systemProxyPort: 0, mixedPort: 7891 }), 'http://192.168.1.2:7891');
  assert.equal(buildProxyUrl({ systemProxyHost: '', systemProxyPort: 7890, mixedPort: 7891 }), 'http://127.0.0.1:7890');
  const noProxy = normalizeNoProxy('');
  assert.match(noProxy, /127\.0\.0\.1/);
  assert.match(noProxy, /192\.168\.0\.0\/16/);
  assert.equal(normalizeNoProxy('a.com, b.com'), 'a.com,b.com');
});

test('SystemProxyManager writes and clears managed blocks', async () => {
  const etcDir = tempEtc();
  const manager = new SystemProxyManager({ logger, etcDir });
  const settings = {
    systemProxyEnabled: true,
    systemProxyEnvFile: true,
    systemProxyProfile: true,
    systemProxyHost: '127.0.0.1',
    systemProxyPort: 7890,
    systemProxyNoProxy: 'localhost',
    mixedPort: 7890,
  };
  const applied = await manager.apply(settings);
  assert.equal(applied.enabled, true);
  assert.deepEqual(applied.targets.sort(), ['environment', 'profile']);

  const profileFile = path.join(etcDir, 'profile.d', 'momo-proxy.sh');
  const profileText = fs.readFileSync(profileFile, 'utf8');
  assert.match(profileText, /export http_proxy="http:\/\/127\.0\.0\.1:7890"/);
  assert.ok(profileText.includes(BEGIN) && profileText.includes(END));

  const envFile = path.join(etcDir, 'environment');
  assert.match(fs.readFileSync(envFile, 'utf8'), /https_proxy="http:\/\/127\.0\.0\.1:7890"/);

  await manager.apply({ ...settings, systemProxyEnabled: false });
  assert.equal(fs.existsSync(envFile), false);
  assert.equal(fs.existsSync(profileFile), false);
});

test('SystemProxyManager preserves unrelated file content', async () => {
  const etcDir = tempEtc();
  const envFile = path.join(etcDir, 'environment');
  fs.writeFileSync(envFile, 'PATH="/usr/bin"\n');
  const manager = new SystemProxyManager({ logger, etcDir });
  await manager.apply({
    systemProxyEnabled: true,
    systemProxyEnvFile: true,
    systemProxyProfile: false,
    systemProxyHost: '127.0.0.1',
    systemProxyPort: 7890,
    systemProxyNoProxy: '',
    mixedPort: 7890,
  });
  const text = fs.readFileSync(envFile, 'utf8');
  assert.match(text, /PATH="\/usr\/bin"/);
  assert.match(text, /http_proxy="http:\/\/127\.0\.0\.1:7890"/);
  assert.equal(removeBlock(text).trim(), 'PATH="/usr/bin"');
});
