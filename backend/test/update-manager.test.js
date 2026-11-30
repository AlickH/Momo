const test = require('node:test');
const assert = require('node:assert/strict');
const { compareVersions, parseVersion, ARCH_ASSET } = require('../src/update-manager');

test('compareVersions handles prefixes and numeric ordering', () => {
  assert.equal(compareVersions('1.0.90', '1.0.88'), 1);
  assert.equal(compareVersions('v1.0.88', '1.0.88'), 0);
  assert.equal(compareVersions('1.0.9', '1.0.10'), -1);
  assert.equal(compareVersions('1.2', '1.2.0'), 0);
  assert.deepEqual(parseVersion('v2.1.3'), [2, 1, 3]);
});

test('ARCH_ASSET maps node arch to release suffix', () => {
  assert.equal(ARCH_ASSET.x64, 'x86');
  assert.equal(ARCH_ASSET.arm64, 'arm');
  assert.equal(ARCH_ASSET.ia32, undefined);
});

test('decodeEntities unescapes release note HTML', () => {
  const { decodeEntities } = require('../src/update-manager');
  assert.equal(decodeEntities('&lt;h2&gt;A &amp; B&lt;/h2&gt;'), '<h2>A & B</h2>');
});
