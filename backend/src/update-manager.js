const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { AppError, conflict, badRequest } = require('./errors');

const execFileAsync = promisify(execFile);

const REPO = 'AlickH/Momo';
const FEED_URL = `https://github.com/${REPO}/releases.atom`;
const ARCH_ASSET = { x64: 'x86', arm64: 'arm' };
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;

function decodeEntities(text) {
  return String(text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseVersion(tag) {
  return String(tag || '').replace(/^v/i, '').split('.').map((part) => Number(part) || 0);
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

class UpdateManager {
  constructor({ logger, currentVersion, arch = process.arch, stagingDir, appcenterBin = 'appcenter-cli' }) {
    this.logger = logger;
    this.currentVersion = currentVersion;
    this.arch = arch;
    this.stagingDir = stagingDir;
    this.appcenterBin = appcenterBin;
    this.state = { phase: 'idle', progress: 0, message: '', error: null, release: null, file: null };
    this.running = false;
  }

  assetSuffix() {
    const suffix = ARCH_ASSET[this.arch];
    if (!suffix) throw new AppError(`不支持的架构：${this.arch}`, { status: 400, code: 'unsupported_arch' });
    return suffix;
  }

  snapshot() {
    return { ...this.state, currentVersion: this.currentVersion, arch: this.arch };
  }

  async fetchFeed() {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      try {
        const response = await fetch(FEED_URL, {
          headers: { 'User-Agent': 'momo-updater', 'Cache-Control': 'no-cache' },
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.text();
      } catch (error) {
        lastError = error;
      }
    }
    throw new AppError(`检查更新失败：${lastError?.message || '网络错误'}`, { status: 502, code: 'update_check_failed' });
  }

  async check() {
    const xml = await this.fetchFeed();
    const entry = xml.match(/<entry>([\s\S]*?)<\/entry>/);
    const href = entry?.[1].match(/href="(https:\/\/github\.com\/[^"]+\/releases\/tag\/[^"]+)"/)?.[1];
    const tag = href?.split('/releases/tag/')[1];
    if (!tag) {
      throw new AppError('检查更新失败：无法获取最新版本号', { status: 502, code: 'update_check_failed' });
    }
    const notes = entry?.[1].match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] || '';
    const version = decodeURIComponent(tag).replace(/^v/i, '');
    const suffix = this.assetSuffix();
    const base = `https://github.com/${REPO}/releases/download/${tag}`;
    const fileName = `momo_${version}_${suffix}.fpk`;
    return {
      currentVersion: this.currentVersion,
      latestVersion: version,
      hasUpdate: compareVersions(version, this.currentVersion) > 0,
      notes: decodeEntities(notes).replace(/<[^>]+>/g, '').trim().slice(0, 4000),
      htmlUrl: href,
      asset: { name: fileName, size: 0, url: `${base}/${fileName}` },
      checksumsUrl: `${base}/SHA256SUMS`,
    };
  }

  async download(url, target) {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'momo-updater' },
      redirect: 'follow',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new AppError(`下载失败：HTTP ${response.status}`, { status: 502, code: 'update_download_failed' });
    const total = Number(response.headers.get('content-length')) || 0;
    const hash = crypto.createHash('sha256');
    let received = 0;
    const handle = await fs.open(target, 'w');
    try {
      const stream = handle.createWriteStream();
      for await (const chunk of response.body) {
        hash.update(chunk);
        received += chunk.length;
        if (!stream.write(chunk)) {
          await new Promise((resolve) => stream.once('drain', resolve));
        }
        if (total) {
          this.state.progress = Math.min(95, Math.round((received / total) * 90));
          this.state.message = `已下载 ${(received / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`;
        }
      }
      await new Promise((resolve, reject) => {
        stream.end((error) => (error ? reject(error) : resolve()));
      });
    } finally {
      await handle.close();
    }
    return { digest: hash.digest('hex'), size: received };
  }

  async start() {
    if (this.running) throw conflict('已有更新任务在进行中');
    this.running = true;
    this.state = { phase: 'checking', progress: 0, message: '正在检查更新', error: null, release: null, file: null };
    void this.run().catch((error) => {
      this.state = { ...this.state, phase: 'error', error: error.message, message: error.message };
      this.logger.error('update', `更新失败：${error.message}`);
    }).finally(() => {
      this.running = false;
    });
    return this.snapshot();
  }

  async run() {
    const info = await this.check();
    this.state.release = info;
    if (!info.hasUpdate) {
      this.state = { ...this.state, phase: 'done', progress: 100, message: `已是最新版本 ${this.currentVersion}` };
      return;
    }
    if (!info.asset) throw new AppError(`Release 中没有 ${this.assetSuffix()} 架构的安装包`, { status: 502, code: 'update_asset_missing' });

    await fs.mkdir(this.stagingDir, { recursive: true });
    const target = path.join(this.stagingDir, info.asset.name);
    this.state = { ...this.state, phase: 'downloading', progress: 0, message: '开始下载' };
    const downloaded = await this.download(info.asset.url, target);

    this.state = { ...this.state, phase: 'verifying', progress: 95, message: '正在校验' };
    if (info.checksumsUrl) {
      const sums = await fetch(info.checksumsUrl, {
        headers: { 'User-Agent': 'momo-updater' },
        signal: AbortSignal.timeout(20000),
      }).then((response) => (response.ok ? response.text() : ''));
      const expected = sums
        .split('\n')
        .map((line) => line.trim().split(/\s+/))
        .find((parts) => parts[1] === info.asset.name)?.[0];
      if (expected && downloaded.digest !== expected) {
        await fs.rm(target, { force: true });
        throw new AppError('安装包校验失败', { status: 500, code: 'update_checksum_failed' });
      }
    }

    this.state = { ...this.state, phase: 'installing', progress: 98, message: '正在调用应用中心升级', file: target };
    await this.install(target);
    this.state = { ...this.state, phase: 'done', progress: 100, message: '升级任务已提交，应用会自动重启' };
    this.logger.info('update', `已提交升级：${info.latestVersion}`);
  }

  async install(file) {
    if (!/\.fpk$/.test(file)) throw badRequest('安装包路径无效');
    const args = ['install-fpk', file];
    if (process.getuid?.() === 0 && process.env.MOMO_UPDATE_DETACH !== '0') {
      await execFileAsync('systemd-run', ['--collect', '--unit', `momo-update-${Date.now()}`, this.appcenterBin, ...args], { timeout: 60000 });
      return;
    }
    await execFileAsync(this.appcenterBin, args, { timeout: 600000 });
  }
}

module.exports = { UpdateManager, compareVersions, parseVersion, decodeEntities, ARCH_ASSET };
