const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { badRequest, notFound, AppError } = require('./errors');
const { ensureDir, writeFileAtomic, readJson, writeJson, cleanName, safePathSegment } = require('./util');
const { parseProfile } = require('./config-builder');

const MAX_SUBSCRIPTION_BYTES = 8 * 1024 * 1024;
const DEFAULT_USER_AGENT = 'clash.meta';

function parseUserInfo(header) {
  if (!header) return null;
  const result = {};
  for (const part of String(header).split(';')) {
    const [rawKey, rawValue] = part.split('=');
    const key = rawKey?.trim();
    const value = Number(rawValue);
    if (key && Number.isFinite(value)) result[key] = value;
  }
  if (!result.upload && !result.download && !result.total) return null;
  return {
    upload: result.upload || 0,
    download: result.download || 0,
    total: result.total || 0,
    expire: result.expire || 0,
  };
}

function filenameFromDisposition(header) {
  if (!header) return null;
  const utf8 = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      return null;
    }
  }
  const plain = header.match(/filename="?([^";]+)"?/i);
  return plain ? plain[1] : null;
}

function trimProfileName(name) {
  return String(name)
    .replace(/\.(ya?ml|txt)$/i, '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function normalizeUserAgent(value) {
  const ua = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return ua.slice(0, 120);
}

async function fetchSubscription(url, userAgent) {
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw badRequest('订阅地址无效');
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw badRequest('订阅地址必须是 HTTP 或 HTTPS');
  }
  let response;
  try {
    response = await fetch(parsedUrl, {
      headers: {
        'User-Agent': normalizeUserAgent(userAgent) || DEFAULT_USER_AGENT,
        Accept: 'text/yaml, application/yaml, text/plain, */*',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new AppError('订阅下载超时', { status: 504, code: 'subscription_timeout' });
    throw new AppError(`订阅下载失败：${error.message}`, { status: 502, code: 'subscription_failed' });
  }
  if (!response.ok) {
    throw new AppError(`订阅服务器返回 HTTP ${response.status}`, { status: 502, code: 'subscription_status' });
  }
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_SUBSCRIPTION_BYTES) {
    throw badRequest('订阅内容超过 8 MB');
  }
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_SUBSCRIPTION_BYTES) {
    throw badRequest('订阅内容超过 8 MB');
  }
  const profile = parseProfile(text);
  const headerName = filenameFromDisposition(response.headers.get('content-disposition'));
  const pathName = decodeURIComponent(parsedUrl.pathname.split('/').filter(Boolean).pop() || '');
  const name = trimProfileName(headerName || pathName || parsedUrl.hostname || '订阅');
  return {
    name: name || '订阅',
    content: profile.content,
    proxyCount: profile.proxyCount,
    providerCount: profile.providerCount,
    subscription: parseUserInfo(response.headers.get('subscription-userinfo')),
  };
}

class ProfileManager {
  constructor({ dataDir, logger }) {
    this.dataDir = dataDir;
    this.dir = path.join(dataDir, 'profiles');
    this.indexFile = path.join(dataDir, 'profiles.json');
    this.logger = logger;
    this.items = [];
    this.activeId = null;
  }

  async init() {
    await ensureDir(this.dir);
    const stored = await readJson(this.indexFile, null);
    if (!stored) {
      await this.persist();
      return;
    }
    if (!Array.isArray(stored.items)) {
      throw new AppError('profiles.json 格式无效', { status: 500, code: 'profiles_corrupt' });
    }
    this.items = stored.items.filter((item) => item && typeof item.id === 'string');
    this.activeId = this.items.some((item) => item.id === stored.activeId) ? stored.activeId : null;
  }

  fileFor(id) {
    if (!/^p_[a-f0-9]{12}$/.test(id)) throw notFound('订阅不存在');
    return path.join(this.dir, `${safePathSegment(id)}.yaml`);
  }

  async persist() {
    await writeJson(this.indexFile, { activeId: this.activeId, items: this.items }, 0o600);
  }

  summary(item) {
    return {
      ...item,
      userAgent: item.source === 'url' ? item.userAgent || DEFAULT_USER_AGENT : undefined,
      active: item.id === this.activeId,
    };
  }

  list() {
    return this.items.map((item) => this.summary(item));
  }

  get(id) {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) throw notFound('订阅不存在');
    return item;
  }

  async readContent(id) {
    try {
      return await fs.readFile(this.fileFor(id), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw notFound('订阅文件不存在');
      throw error;
    }
  }

  async addFromUrl({ name, url, userAgent }) {
    const agent = normalizeUserAgent(userAgent);
    const fetched = await fetchSubscription(url, agent);
    const item = {
      id: `p_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName(name, 60) || fetched.name,
      source: 'url',
      url,
      userAgent: agent || DEFAULT_USER_AGENT,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      proxyCount: fetched.proxyCount,
      providerCount: fetched.providerCount,
      subscription: fetched.subscription,
    };
    await writeFileAtomic(this.fileFor(item.id), fetched.content, 0o600);
    this.items.push(item);
    await this.persist();
    this.logger.info('profiles', `已添加订阅 ${item.name}`);
    return this.summary(item);
  }

  async addFromContent({ name, content }) {
    const profile = parseProfile(content);
    const item = {
      id: `p_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName(name, 60) || '本地配置',
      source: 'manual',
      url: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      proxyCount: profile.proxyCount,
      providerCount: profile.providerCount,
      subscription: null,
    };
    await writeFileAtomic(this.fileFor(item.id), profile.content, 0o600);
    this.items.push(item);
    await this.persist();
    this.logger.info('profiles', `已添加本地配置 ${item.name}`);
    return this.summary(item);
  }

  async replaceContent(id, parsed, subscription) {
    const item = this.get(id);
    await writeFileAtomic(this.fileFor(id), parsed.content, 0o600);
    item.updatedAt = Date.now();
    item.proxyCount = parsed.proxyCount;
    item.providerCount = parsed.providerCount;
    item.subscription = subscription ?? item.subscription;
    await this.persist();
    return this.summary(item);
  }


  async replaceContentFromEditor(id, parsed) {
    const item = this.get(id);
    await writeFileAtomic(this.fileFor(id), parsed.content, 0o600);
    item.updatedAt = Date.now();
    item.proxyCount = parsed.proxyCount;
    item.providerCount = parsed.providerCount;
    await this.persist();
    return this.summary(item);
  }

  async exportAll() {
    const items = [];
    for (const item of this.items) {
      items.push({ ...this.summary(item), content: await this.readContent(item.id) });
    }
    return { activeId: this.activeId, items };
  }

  async importAll({ activeId, items }) {
    if (!Array.isArray(items)) throw badRequest('备份中的配置列表无效');
    const prepared = [];
    const seen = new Set();
    for (const entry of items) {
      if (!entry || typeof entry.content !== 'string') throw badRequest('备份中的配置内容无效');
      const parsed = parseProfile(entry.content);
      let id = typeof entry.id === 'string' ? entry.id : '';
      if (!/^p_[a-f0-9]{12}$/.test(id) || seen.has(id)) id = `p_${crypto.randomBytes(6).toString('hex')}`;
      while (seen.has(id)) id = `p_${crypto.randomBytes(6).toString('hex')}`;
      seen.add(id);
      prepared.push({
        item: {
          id,
          name: cleanName(entry.name, 60) || '恢复的配置',
          source: entry.source === 'url' ? 'url' : 'manual',
          url: typeof entry.url === 'string' ? entry.url : null,
          userAgent: normalizeUserAgent(entry.userAgent) || DEFAULT_USER_AGENT,
          createdAt: Number(entry.createdAt) || Date.now(),
          updatedAt: Number(entry.updatedAt) || Date.now(),
          proxyCount: parsed.proxyCount,
          providerCount: parsed.providerCount,
          subscription: entry.subscription && typeof entry.subscription === 'object' ? entry.subscription : null,
        },
        content: parsed.content,
      });
    }
    const existing = [...this.items];
    for (const item of existing) await fs.rm(this.fileFor(item.id), { force: true });
    for (const entry of prepared) await writeFileAtomic(this.fileFor(entry.item.id), entry.content, 0o600);
    this.items = prepared.map((entry) => entry.item);
    this.activeId = this.items.some((item) => item.id === activeId) ? activeId : null;
    await this.persist();
    return this.list();
  }

  async setUserAgent(id, userAgent) {
    const item = this.get(id);
    if (item.source !== 'url') throw badRequest('只有订阅链接配置可以设置 User-Agent');
    item.userAgent = normalizeUserAgent(userAgent) || DEFAULT_USER_AGENT;
    await this.persist();
    return this.summary(item);
  }

  async rename(id, name) {
    const item = this.get(id);
    const next = cleanName(name, 60);
    if (!next) throw badRequest('名称不能为空');
    item.name = next;
    await this.persist();
    return this.summary(item);
  }

  async remove(id) {
    const item = this.get(id);
    await fs.rm(this.fileFor(id), { force: true });
    this.items = this.items.filter((entry) => entry.id !== id);
    if (this.activeId === id) this.activeId = null;
    await this.persist();
    this.logger.info('profiles', `已删除配置 ${item.name}`);
  }

  async setActive(id) {
    if (id !== null && !this.items.some((item) => item.id === id)) throw notFound('订阅不存在');
    this.activeId = id;
    await this.persist();
  }

  active() {
    if (!this.activeId) return null;
    return this.items.find((item) => item.id === this.activeId) || null;
  }

  async activeContent() {
    const item = this.active();
    if (!item) return null;
    return this.readContent(item.id);
  }
}

module.exports = { ProfileManager, fetchSubscription, parseUserInfo, normalizeUserAgent, DEFAULT_USER_AGENT };
