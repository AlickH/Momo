import { tGlobal } from './i18n';
export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? value.toFixed(0) : value.toFixed(digits)} ${units[index]}`;
}

export function formatRate(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatNumber(value: number, locale = 'zh-CN'): string {
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US').format(value || 0);
}

export function formatDuration(
  input: number,
  t?: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const seconds = Math.max(0, Math.floor(input));
  if (!t) {
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ${minutes % 60}m`;
    return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  }
  if (seconds < 60) return t('time.seconds', { count: seconds });
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('time.minutes', { count: minutes, seconds: seconds % 60 });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('time.hours', { count: hours, minutes: minutes % 60 });
  return t('time.days', { count: Math.floor(hours / 24), hours: hours % 24 });
}

export function shortCoreVersion(version: string | null | undefined): string {
  if (!version) return '—';
  return version.replace(/-[0-9a-f]{7,}$/i, '');
}

export function formatUptime(
  startedAt: number | null,
  now = Date.now(),
  t?: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (!startedAt) return '—';
  return formatDuration((now - startedAt) / 1000, t);
}

export function formatDate(timestamp: number | string | null | undefined, locale = 'zh'): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatClock(timestamp: number, locale = 'zh'): string {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(timestamp);
}

export function timeAgo(timestamp: number | string | null | undefined, now = Date.now()): string {
  if (!timestamp) return '—';
  const value = typeof timestamp === 'string' ? new Date(timestamp).getTime() : timestamp;
  if (!Number.isFinite(value)) return '—';
  const diff = Math.max(0, now - value) / 1000;
  if (diff < 60) return tGlobal('time.justNow');
  if (diff < 3600) return tGlobal('time.minutesAgo', { count: Math.floor(diff / 60) });
  if (diff < 86400) return tGlobal('time.hoursAgo', { count: Math.floor(diff / 3600) });
  if (diff < 86400 * 30) return tGlobal('time.daysAgo', { count: Math.floor(diff / 86400) });
  return formatDate(value);
}

export function formatTimeAgo(
  timestamp: number | string | null | undefined,
  t: (key: string, vars?: Record<string, string | number>) => string,
  now = Date.now(),
): string {
  if (!timestamp) return '—';
  const value = typeof timestamp === 'string' ? new Date(timestamp).getTime() : timestamp;
  if (!Number.isFinite(value)) return '—';
  const diff = Math.max(0, now - value) / 1000;
  if (diff < 60) return t('time.justNow');
  if (diff < 3600) return t('time.minutesAgo', { count: Math.floor(diff / 60) });
  if (diff < 86400) return t('time.hoursAgo', { count: Math.floor(diff / 3600) });
  if (diff < 86400 * 30) return t('time.daysAgo', { count: Math.floor(diff / 86400) });
  return formatDate(value);
}

export function formatExpiry(expireSeconds: number): { text: string; expired: boolean; days: number } {
  if (!expireSeconds) return { text: tGlobal('profiles.neverExpires'), expired: false, days: Number.POSITIVE_INFINITY };
  const expire = expireSeconds * 1000;
  const days = Math.ceil((expire - Date.now()) / 86400000);
  if (days <= 0) return { text: tGlobal('profiles.expired'), expired: true, days: 0 };
  if (days === 1) return { text: tGlobal('profiles.tomorrow'), expired: false, days };
  return { text: tGlobal('profiles.daysLeft', { days }), expired: false, days };
}

export function delayTone(delay: number | null | undefined): 'good' | 'ok' | 'bad' | 'none' {
  if (delay === null || delay === undefined || delay <= 0) return 'none';
  if (delay <= 200) return 'good';
  if (delay <= 600) return 'ok';
  return 'bad';
}

export function percent(value: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.max(0, (value / total) * 100));
}

export function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'M';
  return trimmed.slice(0, 1).toUpperCase();
}
