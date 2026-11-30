const fs = require('node:fs/promises');
const path = require('node:path');
const { writeFileAtomic } = require('./util');

const BEGIN = '# >>> momo-proxy >>>';
const END = '# <<< momo-proxy <<<';

const TARGETS = {
  environment: { file: 'environment', kind: 'env' },
  profile: { file: 'profile.d/momo-proxy.sh', kind: 'shell' },
};

function block(lines) {
  return [BEGIN, ...lines, END, ''].join('\n');
}

function removeBlock(text) {
  const start = text.indexOf(BEGIN);
  if (start === -1) return text;
  const end = text.indexOf(END, start);
  if (end === -1) return text;
  const before = text.slice(0, start);
  const after = text.slice(end + END.length).replace(/^\n/, '');
  return `${before}${after}`;
}

function parseBlock(text) {
  const start = text.indexOf(BEGIN);
  if (start === -1) return null;
  const end = text.indexOf(END, start);
  if (end === -1) return null;
  const lines = text.slice(start + BEGIN.length, end).trim();
  return lines || null;
}

function shellLines(proxyUrl, noProxy) {
  return [
    `export http_proxy="${proxyUrl}"`,
    `export https_proxy="${proxyUrl}"`,
    `export HTTP_PROXY="${proxyUrl}"`,
    `export HTTPS_PROXY="${proxyUrl}"`,
    `export all_proxy="${proxyUrl}"`,
    `export ALL_PROXY="${proxyUrl}"`,
    `export no_proxy="${noProxy}"`,
    `export NO_PROXY="${noProxy}"`,
  ];
}

function envLines(proxyUrl, noProxy) {
  return [
    `http_proxy="${proxyUrl}"`,
    `https_proxy="${proxyUrl}"`,
    `HTTP_PROXY="${proxyUrl}"`,
    `HTTPS_PROXY="${proxyUrl}"`,
    `no_proxy="${noProxy}"`,
    `NO_PROXY="${noProxy}"`,
  ];
}

function buildProxyUrl(settings) {
  const host = String(settings.systemProxyHost || '127.0.0.1').trim();
  const port = Number(settings.systemProxyPort) || Number(settings.mixedPort) || 7890;
  return `http://${host}:${port}`;
}

function normalizeNoProxy(value) {
  const items = String(value || '')
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (!items.length) items.push('localhost', '127.0.0.1', '::1', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16');
  return items.join(',');
}

class SystemProxyManager {
  constructor({ logger, etcDir }) {
    this.logger = logger;
    this.etcDir = etcDir;
  }

  fileFor(target) {
    const item = TARGETS[target];
    if (!item) return null;
    return path.join(this.etcDir, item.file);
  }

  async read(file) {
    try {
      return await fs.readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async status() {
    const targets = {};
    for (const target of Object.keys(TARGETS)) {
      const file = this.fileFor(target);
      const text = await this.read(file);
      targets[target] = {
        path: file,
        exists: text !== null,
        applied: text ? Boolean(parseBlock(text)) : false,
        content: text ? parseBlock(text) : null,
      };
    }
    return { targets };
  }

  async apply(settings) {
    const enabled = Boolean(settings.systemProxyEnabled);
    const proxyUrl = buildProxyUrl(settings);
    const noProxy = normalizeNoProxy(settings.systemProxyNoProxy);
    const selected = [];
    for (const [target, item] of Object.entries(TARGETS)) {
      if (!enabled || !settings[`systemProxy${target === 'environment' ? 'EnvFile' : 'Profile'}`]) {
        await this.clearTarget(target);
        continue;
      }
      const file = this.fileFor(target);
      const existing = (await this.read(file)) ?? (item.kind === 'env' ? '' : '#!/bin/sh\n');
      const cleaned = removeBlock(existing).replace(/\n+$/, '\n');
      const lines = item.kind === 'shell' ? shellLines(proxyUrl, noProxy) : envLines(proxyUrl, noProxy);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await writeFileAtomic(file, `${cleaned}${cleaned.endsWith('\n') ? '' : '\n'}${block(lines)}`, item.kind === 'shell' ? 0o644 : 0o644);
      selected.push(target);
      this.logger.info('app', `已写入系统代理环境变量：${file}`);
    }
    return { enabled, proxyUrl, noProxy, targets: selected, status: await this.status() };
  }

  async clearTarget(target) {
    const file = this.fileFor(target);
    const existing = await this.read(file);
    if (existing === null) return false;
    const cleaned = removeBlock(existing);
    if (cleaned === existing) return false;
    if (!cleaned.trim() || cleaned.trim() === '#!/bin/sh') {
      await fs.rm(file, { force: true });
      this.logger.info('app', `已移除系统代理文件：${file}`);
      return true;
    }
    await writeFileAtomic(file, cleaned, 0o644);
    this.logger.info('app', `已清理系统代理环境变量：${file}`);
    return true;
  }

  async clear() {
    for (const target of Object.keys(TARGETS)) await this.clearTarget(target);
    return this.status();
  }
}

module.exports = {
  SystemProxyManager,
  buildProxyUrl,
  normalizeNoProxy,
  removeBlock,
  parseBlock,
  BEGIN,
  END,
};
