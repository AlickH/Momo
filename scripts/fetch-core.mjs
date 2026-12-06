#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'vendor');
export const BUILD = 'alpha-smart-1348c4d';
const RELEASE = 'Prerelease-Alpha';

export const BINARIES = [
  {
    name: `mihomo-darwin-arm64-${BUILD}`,
    url: `https://github.com/vernesong/mihomo/releases/download/${RELEASE}/mihomo-darwin-arm64-${BUILD}.gz`,
    gzSha256: '7b6640b583a25eb33e3c3581b59e59b421b99295b4f8531c1e18a95ec8b3d0be',
    sha256: '09c79cfbe6e1d77b4da0b203391f179e4219b747588207bbdb0df692724550b4',
  },
  {
    name: `mihomo-linux-amd64-compatible-${BUILD}`,
    url: `https://github.com/vernesong/mihomo/releases/download/${RELEASE}/mihomo-linux-amd64-compatible-${BUILD}.gz`,
    gzSha256: '766747fdbab1dad40f9a8f22dee6a89cf6ebcd50c35b0e31659d174c9e3f5aaf',
    sha256: 'bf90fc608749991a00be389d62cc083485b02f659d558af10f81a9b42ed74765',
  },
  {
    name: `mihomo-linux-arm64-${BUILD}`,
    url: `https://github.com/vernesong/mihomo/releases/download/${RELEASE}/mihomo-linux-arm64-${BUILD}.gz`,
    gzSha256: 'dcad18c01c007ad0e1f74fc05f2a044689ecd0944d7ec838bed466f22922851b',
    sha256: 'e013cef25adfbc9774c66fefb3a8cbf29f558bcb989e840aa3ae4f58684cd122',
  },
];

export const CITY_DB = {
  name: 'IP2LOCATION-LITE-DB5.BIN',
  sha256: '2468b71c29854796326074dbfedd46a782c6dac26524436dc039282ee7324482',
  url: 'https://registry.npmjs.org/db5lite/-/db5lite-1.0.0.tgz',
};

export const GEO_FILES = [
  {
    name: 'geoip.metadb',
    url: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip.metadb',
    sha256: '5ab7b7fdbffb008bb8306d1e675b51e407986e6682a7a88f3ae50d6a50f9c9af',
  },
  {
    name: 'geosite.dat',
    url: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geosite.dat',
    sha256: '96d7213b0ac12facf99e85375b02b2c719b20b931260957147fbc9f96d535e8e',
  },
  {
    name: 'Model.bin',
    url: 'https://github.com/vernesong/mihomo/releases/download/LightGBM-Model/Model.bin',
    sha256: '23633022a815fb34e510befe1c176ba50af3ced48f08b172454f4cd6b8327788',
  },
  {
    name: 'ASN.mmdb',
    url: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb',
    sha256: 'e9322ef4050acd60bb430bda847d0cf7141140a1591c3ae00a5463ad34f5b29a',
  },
];

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function download(url) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`下载失败 ${response.status}: ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function main() {
  fs.mkdirSync(VENDOR, { recursive: true });

  for (const item of BINARIES) {
    const target = path.join(VENDOR, item.name);
    if (fs.existsSync(target) && sha256(fs.readFileSync(target)) === item.sha256) {
      console.log(`✓ ${item.name}`);
      continue;
    }
    console.log(`↓ ${item.url}`);
    const archive = await download(item.url);
    if (sha256(archive) !== item.gzSha256) throw new Error(`${item.name} 压缩包校验失败`);
    const binary = gunzipSync(archive);
    if (sha256(binary) !== item.sha256) throw new Error(`${item.name} 解压后校验失败`);
    fs.writeFileSync(target, binary, { mode: 0o755 });
    console.log(`✓ ${item.name}`);
  }

  const cityTarget = path.join(VENDOR, CITY_DB.name);
  if (!fs.existsSync(cityTarget) || sha256(fs.readFileSync(cityTarget)) !== CITY_DB.sha256) {
    console.log(`↓ ${CITY_DB.url}`);
    const archive = await download(CITY_DB.url);
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-db5-'));
    try {
      const tarball = path.join(tempDir, 'db5lite.tgz');
      fs.writeFileSync(tarball, archive);
      execFileSync('tar', ['xzf', tarball, '-C', tempDir], { stdio: 'ignore' });
      const zip = path.join(tempDir, 'package', 'db5lite', 'DB5LITEBIN.zip');
      const data = execFileSync('unzip', ['-p', zip, 'DB5LITEBIN/IP2LOCATION-LITE-DB5.BIN'], { maxBuffer: 100 * 1024 * 1024 });
      if (sha256(data) !== CITY_DB.sha256) throw new Error(`${CITY_DB.name} 校验失败`);
      fs.writeFileSync(cityTarget, data);
      fs.writeFileSync(path.join(VENDOR, 'IP2LOCATION-LICENSE.txt'), execFileSync('unzip', ['-p', zip, 'DB5LITEBIN/LICENSE_LITE.TXT']));
      console.log(`✓ ${CITY_DB.name}`);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  } else {
    console.log(`✓ ${CITY_DB.name}`);
  }

  for (const item of GEO_FILES) {
    const target = path.join(VENDOR, item.name);
    if (fs.existsSync(target) && sha256(fs.readFileSync(target)) === item.sha256) {
      console.log(`✓ ${item.name}`);
      continue;
    }
    console.log(`↓ ${item.url}`);
    const data = await download(item.url);
    if (sha256(data) !== item.sha256) throw new Error(`${item.name} 校验失败（上游可能已更新，请同步更新哈希）`);
    fs.writeFileSync(target, data);
    console.log(`✓ ${item.name}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
