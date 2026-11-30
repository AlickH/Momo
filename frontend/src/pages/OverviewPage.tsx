import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Cable,
  Cpu,
  Layers,
  ListFilter,
  Power,
  Radio,
  ServerCog,
  Play,
  RotateCcw,
  ShieldCheck,
  Timer,
  Waypoints,
  Activity,
  Globe2,
  RefreshCw,
  ScrollText,
  Sparkles,
  Database,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePolling } from '../hooks/usePolling';
import { useNow } from '../hooks/useNow';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, formatExpiry, formatNumber, formatRate, formatTimeAgo, formatUptime, percent, shortCoreVersion } from '../lib/format';
import { readIpCache, writeIpCache, type IpCheckResult } from '../lib/ip-cache';
import { TrafficChart } from '../components/TrafficChart';
import { MiniChart } from '../components/MiniChart';
import { Badge, Button, Card, ConfirmDialog, Modal, ProgressBar, Skeleton, StatusDot } from '../components/ui';
import { cn } from '../lib/cn';
import type { LogEntry, ProxiesData, Provider, SmartWeight } from '../types';
import { useI18n } from '../context/I18nContext';

const OVERVIEW_CARDS = [
  { key: 'traffic', labelKey: 'overview.cardTraffic' },
  { key: 'stats', labelKey: 'overview.cardStats' },
  { key: 'trends', labelKey: 'overview.cardTrends' },
  { key: 'providerTraffic', labelKey: 'overview.cardProviderTraffic' },
  { key: 'groups', labelKey: 'overview.cardGroups' },
  { key: 'core', labelKey: 'overview.cardCore' },
  { key: 'profile', labelKey: 'overview.cardProfile' },
  { key: 'ip', labelKey: 'overview.cardIp' },
  { key: 'smart', labelKey: 'overview.cardSmart' },
  { key: 'logs', labelKey: 'overview.cardLogs' },
] as const;

type OverviewCardKey = typeof OVERVIEW_CARDS[number]['key'];

const CARD_COLUMN: Record<OverviewCardKey, 'left' | 'right'> = {
  traffic: 'left',
  stats: 'left',
  trends: 'left',
  providerTraffic: 'left',
  groups: 'left',
  core: 'right',
  profile: 'right',
  ip: 'right',
  smart: 'right',
  logs: 'right',
};

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-[0.15em] text-muted">{label}</span>
        <span className="text-muted/70">{icon}</span>
      </div>
      <div className="mt-2 text-[22px] font-semibold leading-none tracking-tight text-ink tabular">{value}</div>
      {sub ? <div className="mt-1.5 text-[11px] text-muted/70">{sub}</div> : null}
    </div>
  );
}

function CoreRing({ state, version }: { state: string; version: string | null }) {
  const { t } = useI18n();
  const active = state === 'running';
  const tone = active ? 'rgb(var(--success))' : state === 'error' ? 'rgb(var(--danger))' : 'rgb(var(--warning))';
  return (
    <div className="relative mx-auto h-[132px] w-[132px]">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="rgb(var(--line))" strokeOpacity="0.08" strokeWidth="6" />
        <circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke={tone}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="326.7"
          strokeDashoffset={active ? 0 : 70}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <StatusDot tone={active ? 'success' : state === 'error' ? 'danger' : 'warning'} pulse={active || state === 'starting'} />
        <span className="mt-1.5 text-sm font-semibold text-ink">{t(`core.${state}`)}</span>
        <span className="mt-0.5 max-w-[96px] truncate mono text-[10px] text-muted" title={version ?? ''}>{version ? shortCoreVersion(version) : 'mihomo'}</span>
      </div>
    </div>
  );
}

export function OverviewPage() {
  const { status, traffic, refreshStatus } = useApp();
  const { toast } = useToast();
  const { t, locale } = useI18n();
  const now = useNow(1000);
  const [coreBusy, setCoreBusy] = useState(false);
  const [ipBusy, setIpBusy] = useState(false);
  const [ipResult, setIpResult] = useState<IpCheckResult | null>(() => readIpCache());
  const [cardsOpen, setCardsOpen] = useState(false);

  useEffect(() => {
    const openCards = () => setCardsOpen(true);
    window.addEventListener('momo:overview-cards', openCards);
    return () => window.removeEventListener('momo:overview-cards', openCards);
  }, []);
  const [visibleCards, setVisibleCards] = useState<Record<OverviewCardKey, boolean>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('momo-overview-cards') || '{}');
      return Object.fromEntries(OVERVIEW_CARDS.map((card) => [card.key, stored[card.key] !== false])) as Record<OverviewCardKey, boolean>;
    } catch {
      return Object.fromEntries(OVERVIEW_CARDS.map((card) => [card.key, true])) as Record<OverviewCardKey, boolean>;
    }
  });

  const [cardOrder, setCardOrder] = useState<OverviewCardKey[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('momo-overview-order') || '[]') as OverviewCardKey[];
      const known = new Set(OVERVIEW_CARDS.map((card) => card.key));
      const valid = stored.filter((key) => known.has(key));
      const missing = OVERVIEW_CARDS.map((card) => card.key).filter((key) => !valid.includes(key));
      return [...valid, ...missing];
    } catch {
      return OVERVIEW_CARDS.map((card) => card.key);
    }
  });

  const toggleCard = (key: OverviewCardKey, value: boolean) => {
    setVisibleCards((previous) => {
      const next = { ...previous, [key]: value };
      localStorage.setItem('momo-overview-cards', JSON.stringify(next));
      return next;
    });
  };
  const moveCard = (key: OverviewCardKey, direction: -1 | 1) => {
    setCardOrder((previous) => {
      const column = CARD_COLUMN[key];
      const columnKeys = previous.filter((item) => CARD_COLUMN[item] === column);
      const index = columnKeys.indexOf(key);
      const targetKey = columnKeys[index + direction];
      if (!targetKey) return previous;
      const next = [...previous];
      const from = next.indexOf(key);
      const to = next.indexOf(targetKey);
      [next[from], next[to]] = [next[to], next[from]];
      localStorage.setItem('momo-overview-order', JSON.stringify(next));
      return next;
    });
  };
  const cardStyle = (key: OverviewCardKey) => ({ order: cardOrder.indexOf(key) });
  const cardClass = (key: OverviewCardKey, base?: string) => cn(base, !visibleCards[key] && 'hidden');
  const [confirmStop, setConfirmStop] = useState(false);
  const proxies = usePolling<ProxiesData>(() => api.get('proxies'), 5000);
  const logs = usePolling<{ logs: LogEntry[] }>(() => api.get('logs?since=0&limit=6'), 8000);
  const smart = usePolling<{ weights: Record<string, SmartWeight[]> }>(() => api.get('smart/weights'), 10000);
  const providers = usePolling<{ providers: Provider[] }>(() => api.get('providers'), 30000);
  const core = status!.core;
  const settings = status!.settings;
  const profile = status!.activeProfile;

  const subscription = useMemo(() => {
    if (!profile?.subscription) return null;
    const used = profile.subscription.upload + profile.subscription.download;
    const total = profile.subscription.total;
    const pct = percent(used, total);
    const expiry = formatExpiry(profile.subscription.expire);
    return { used, total, pct, expiry };
  }, [profile]);

  const groups = proxies.data?.groups ?? [];
  const recentLogs = (logs.data?.logs ?? []).filter((entry) => entry.source === 'core').slice(-6);

  const startCore = async () => {
    setCoreBusy(true);
    try {
      await api.post('core/start', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      toast(t('core.startDone'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('core.startFailed'), 'error');
    } finally {
      setCoreBusy(false);
    }
  };

  const stopCore = async () => {
    setCoreBusy(true);
    try {
      await api.post('core/stop', undefined, { timeoutMs: 60000 });
      await refreshStatus();
      setConfirmStop(false);
      toast(t('core.stopDone'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('core.stopFailed'), 'error');
    } finally {
      setCoreBusy(false);
    }
  };

  const restartCore = async () => {
    setCoreBusy(true);
    try {
      await api.post('core/restart', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      toast(t('core.restartDone'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('core.restartFailed'), 'error');
    } finally {
      setCoreBusy(false);
    }
  };
  const activeState = core.state;
  const running = activeState === 'running';

  const trafficProviders = (providers.data?.providers ?? []).filter((provider) => (provider.subscriptionInfo?.total ?? 0) > 0);
  const providerTotals = trafficProviders.reduce((total, provider) => ({
    used: total.used + (provider.subscriptionInfo?.upload ?? 0) + (provider.subscriptionInfo?.download ?? 0),
    total: total.total + (provider.subscriptionInfo?.total ?? 0),
  }), { used: 0, total: 0 });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 min-[880px]:grid-cols-[minmax(0,1.62fr)_minmax(320px,1fr)]">
        <div className="space-y-4">
          <Card className={cardClass('traffic', 'overflow-hidden !p-0')}>
            <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Radio className="h-4 w-4 text-accent" />
                  {t('overview.cardTraffic')}
                </h3>
                <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted">
                      <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--chart-up))]" />
                      {t('overview.upstream')}
                    </div>
                    <div className="mt-1 text-[28px] font-semibold leading-none tracking-tight text-ink tabular">{formatRate(traffic?.up ?? 0)}</div>
                    <div className="mt-1.5 text-[11px] text-muted/70">{t('overview.totalUp', { value: formatBytes(traffic?.upTotal ?? 0) })}</div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted">
                      <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--chart-down))]" />
                      {t('overview.downstream')}
                    </div>
                    <div className="mt-1 text-[28px] font-semibold leading-none tracking-tight text-ink tabular">{formatRate(traffic?.down ?? 0)}</div>
                    <div className="mt-1.5 text-[11px] text-muted/70">{t('overview.totalDown', { value: formatBytes(traffic?.downTotal ?? 0) })}</div>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-muted">
                <span className="flex items-center gap-1.5"><span className="h-1.5 w-5 rounded-full bg-[rgb(var(--chart-up))]" />{t('overview.legendUp')}</span>
                <span className="flex items-center gap-1.5"><span className="h-1.5 w-5 rounded-full bg-[rgb(var(--chart-down))]" />{t('overview.legendDown')}</span>
              </div>
            </div>
            <div className="mt-2 px-2 pb-3">
              <TrafficChart history={traffic?.history ?? []} />
            </div>
          </Card>

          <div style={cardStyle('stats')} className={cardClass('stats', 'grid grid-cols-2 gap-3 sm:grid-cols-4')}>
            <StatCard icon={<ArrowDownToLine className="h-4 w-4" />} label={t('overview.downloadTotal')} value={formatBytes(traffic?.downTotal ?? 0)} sub={t('overview.thisRun')} />
            <StatCard icon={<ArrowUpFromLine className="h-4 w-4" />} label={t('overview.uploadTotal')} value={formatBytes(traffic?.upTotal ?? 0)} sub={t('overview.thisRun')} />
            <StatCard icon={<Cable className="h-4 w-4" />} label={t('overview.activeConnections')} value={formatNumber(status!.connections, locale)} sub={running ? t('overview.realtimeConnections') : t('overview.coreNotRunning')} />
            <StatCard icon={<Cpu className="h-4 w-4" />} label={t('overview.memoryUsage')} value={formatBytes(traffic?.memory ?? 0)} sub={t('overview.mihomoProcess')} />
          </div>

          <Card style={cardStyle('trends')} className={cardClass('trends')}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Activity className="h-4 w-4 text-accent" />{t('overview.trends')}</h3>
                <p className="mt-0.5 text-[12px] text-muted">{t('overview.trendsDesc')}</p>
              </div>
            </div>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted">{t('overview.memoryUsage')}</span>
                  <span className="text-ink">{formatBytes(traffic?.memory ?? 0)}</span>
                </div>
                <div className="mt-2 h-[52px]">
                  <MiniChart history={traffic?.memoryHistory ?? []} colorVar="--chart-down" floor={64 * 1024 * 1024} format={formatBytes} />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted">{t('overview.connectionsLabel')}</span>
                  <span className="text-ink">{formatNumber(status!.connections, locale)}</span>
                </div>
                <div className="mt-2 h-[52px]">
                  <MiniChart history={traffic?.connectionsHistory ?? []} colorVar="--accent" floor={10} format={formatNumber} />
                </div>
              </div>
            </div>
          </Card>

          <Card style={cardStyle('providerTraffic')} className={cardClass('providerTraffic')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Database className="h-4 w-4 text-accent" />{t('overview.cardProviderTraffic')}</h3>
                <p className="mt-0.5 text-[12px] text-muted">{t('overview.providerTrafficDesc')}</p>
              </div>
              {providerTotals.total > 0 ? (
                <span className="text-[11px] text-muted">已用 {formatBytes(providerTotals.used)} / {formatBytes(providerTotals.total)}</span>
              ) : null}
            </div>
            {trafficProviders.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line/10 px-4 py-5 text-center text-[12px] text-muted">{t('overview.noProviderTraffic')}</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {trafficProviders.map((provider) => {
                  const info = provider.subscriptionInfo!;
                  const used = info.upload + info.download;
                  const pct = percent(used, info.total);
                  const expiry = formatExpiry(info.expire);
                  return (
                    <div key={provider.name}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate font-medium text-ink">{provider.name}</span>
                        <span className="shrink-0 text-muted">{formatBytes(used)} / {formatBytes(info.total)}</span>
                      </div>
                      <ProgressBar value={pct} tone={pct > 90 ? 'danger' : pct > 70 ? 'warning' : 'accent'} className="mt-1.5" />
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted/60">
                        <span>{pct.toFixed(1)}%</span>
                        <span className={expiry.expired ? 'text-danger' : ''} title={t('overview.planExpiresTooltip')}>
                          {expiry.expired ? t('overview.expired') : Number.isFinite(expiry.days) ? t('overview.planExpires', { days: expiry.days }) : t('overview.neverExpires')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card style={cardStyle('groups')} className={cardClass('groups')}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Waypoints className="h-4 w-4 text-accent" />{t('overview.cardGroups')}</h3>
                <p className="mt-0.5 text-[12px] text-muted">{t('overview.groupsDesc')}</p>
              </div>
              <Link to="/proxies" className="flex items-center gap-1 text-[12px] font-medium text-accent hover:underline">
                {t('overview.allProxies')} <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {proxies.loading && groups.length === 0 ? (
                <><Skeleton className="h-[86px]" /><Skeleton className="h-[86px]" /></>
              ) : groups.length === 0 ? (
                <div className="col-span-full rounded-xl border border-dashed border-line/10 px-4 py-6 text-center text-[12px] text-muted">
                  {t('overview.noGroups')}
                </div>
              ) : groups.slice(0, 4).map((group) => (
                <Link key={group.name} to="/proxies" className="group rounded-xl border border-line/8 bg-surface2/45 px-3.5 py-3 transition hover:border-accent/20 hover:bg-surface2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <Waypoints className="h-3.5 w-3.5 shrink-0 text-muted" />
                      <span className="truncate text-xs font-medium text-ink">{group.name}</span>
                    </span>
                    <Badge tone={group.type === 'Selector' ? 'accent' : group.type === 'URLTest' ? 'info' : 'neutral'}>{group.type}</Badge>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] text-muted">{group.now || t('overview.notSelected')}</span>
                    <span className="shrink-0 text-[11px] text-muted/60">{t('overview.nodeCount', { count: group.all.length })}</span>
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card style={cardStyle('core')} className={cardClass('core')}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Cpu className="h-4 w-4 text-accent" />{t('overview.coreTitle')}</h3>
                <p className="mt-0.5 text-[12px] text-muted">{t('overview.coreDesc')}</p>
              </div>
              <Link to="/settings" className="rounded-lg p-1.5 text-muted transition hover:bg-surface2 hover:text-ink" aria-label={t('overview.coreSettings')}>
                <ServerCog className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-4"><CoreRing state={activeState} version={core.version} /></div>
            {core.lastError ? (
              <div className="mt-3 rounded-lg border border-danger/15 bg-danger/6 px-3 py-2 text-[11px] leading-relaxed text-danger/90">
                <p className="line-clamp-3 break-all">{core.lastError}</p>
                <button type="button" onClick={() => { void refreshStatus(); }} className="mt-1.5 font-medium text-danger hover:underline">刷新状态</button>
              </div>
            ) : null}
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line/8 pt-3">
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('overview.uptime')}</div>
                <div className="mt-1 text-xs text-ink">{formatUptime(core.startedAt, now, t)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('overview.mixedPort')}</div>
                <div className="mt-1 text-xs text-ink tabular">{settings.mixedPort}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">PID</div>
                <div className="mt-1 text-xs text-ink tabular">{core.pid ?? '—'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('overview.lan')}</div>
                <div className="mt-1 text-xs text-ink">{settings.allowLan ? t('overview.allowed') : t('overview.disabled')}</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/8 pt-3">
              {running ? (
                <>
                  <Button variant="danger" size="sm" icon={<Power className="h-3.5 w-3.5" />} loading={coreBusy} onClick={() => setConfirmStop(true)}>{t('core.stop')}</Button>
                  <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={coreBusy} onClick={() => { void restartCore(); }}>{t('core.restart')}</Button>
                </>
              ) : (
                <Button variant="primary" size="sm" icon={<Play className="h-3.5 w-3.5" />} loading={coreBusy} disabled={activeState === 'starting' || activeState === 'restarting'} onClick={() => { void startCore(); }}>{t('core.start')}</Button>
              )}
              <span className="ml-auto flex items-center gap-1 text-[11px] text-muted"><ListFilter className="h-3 w-3" /> {settings.mode === 'rule' ? t('overview.modeRule') : settings.mode === 'global' ? t('overview.modeGlobal') : t('overview.modeDirect')}</span>
            </div>
            <div className="mt-2 flex items-center gap-1 text-[11px] text-muted/60"><ShieldCheck className="h-3 w-3" /> {t('overview.adminOnly')}</div>
          </Card>

          <Card style={cardStyle('profile')} className={cardClass('profile')}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Layers className="h-4 w-4 text-accent" />{t('overview.cardProfile')}</h3>
                <p className="mt-0.5 text-[12px] text-muted">{t('overview.currentlyInUse')}</p>
              </div>
              <Link to="/profiles" className="flex items-center gap-1 text-[12px] text-accent hover:underline">{t('overview.manage')} <ArrowRight className="h-3 w-3" /></Link>
            </div>
            {profile ? (
              <div className="mt-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/15 bg-accent/8 text-accent"><Layers className="h-4 w-4" /></span>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-ink">{profile.name}</div>
                    <div className="text-[11px] text-muted">{t(profile.source === 'url' ? 'profiles.sourceUrl' : 'profiles.sourceFile')} · {t('profiles.updatedAgo', { time: formatTimeAgo(profile.updatedAt, t) })}</div>
                  </div>
                </div>
                {subscription ? (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted">流量使用</span>
                      <span className="text-ink/90">{formatBytes(subscription.used)} / {formatBytes(subscription.total)}</span>
                    </div>
                    <ProgressBar value={subscription.pct} tone={subscription.pct > 90 ? 'danger' : subscription.pct > 70 ? 'warning' : 'accent'} className="mt-1.5" />
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted/70">
                      <span>{subscription.pct.toFixed(1)}%</span>
                      <span className={subscription.expiry.expired ? 'text-danger' : ''}>{subscription.expiry.text}</span>
                    </div>
                  </div>
                ) : null}
                <div className="mt-4 flex items-center gap-4 border-t border-line/8 pt-3 text-[11px] text-muted">
                  <span className="flex items-center gap-1"><Waypoints className="h-3 w-3" /> {t('overview.proxyCount', { count: profile.proxyCount })}</span>
                  <span className="flex items-center gap-1"><ListFilter className="h-3 w-3" /> {t('overview.groupCount', { count: proxies.data?.groups.length ?? 0 })}</span>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-line/12 px-4 py-6 text-center">
                <p className="text-xs text-muted">还没有启用任何配置</p>
                <Link to="/profiles" className="mt-3 inline-flex"><Button variant="primary" size="sm">添加订阅</Button></Link>
              </div>
            )}
          </Card>

          <Card style={cardStyle('ip')} className={cardClass('ip')}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Globe2 className="h-4 w-4 text-accent" />{t('overview.cardIp')}</h3>
                <p className="mt-0.5 text-[12px] text-muted">{t('overview.ipDesc')}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                loading={ipBusy}
                onClick={async () => {
                  setIpBusy(true);
                  try {
                    const result = await api.post<IpCheckResult>('ip-check', undefined, { timeoutMs: 30000 });
                    setIpResult(result);
                    writeIpCache(result);
                  } catch (error) {
                    toast(error instanceof Error ? error.message : t('overview.ipFailed'), 'error');
                  } finally {
                    setIpBusy(false);
                  }
                }}
              >
                {t('overview.checkNow')}
              </Button>
            </div>
            <div className="mt-3 space-y-2">
              {ipResult ? (
                <>
                  <div className="flex items-center justify-between text-[11px]"><span className="text-muted">{t('overview.ipProxy')}</span><span className="mono text-ink">{ipResult.proxyIp || '—'}</span></div>
                  <div className="flex items-center justify-between text-[11px]"><span className="text-muted">{t('overview.ipDirect')}</span><span className="mono text-ink">{ipResult.directIp || '—'}</span></div>
                  <div className="flex items-center justify-between text-[11px]"><span className="text-muted">{t('overview.ipStatus')}</span><span className={ipResult.same ? 'text-warning' : 'text-success'}>{ipResult.same ? t('overview.ipSame') : t('overview.ipProxied')}</span></div>
                  <div className="text-right text-[9px] text-muted/50">{t('overview.checkedAt', { time: new Date(ipResult.checkedAt).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', { hour12: false }) })}</div>
                </>
              ) : <p className="py-2 text-center text-[11px] text-muted">{t('overview.ipIdle')}</p>}
            </div>
          </Card>

          {Object.keys(smart.data?.weights ?? {}).length > 0 ? (
            <Card style={cardStyle('smart')} className={cardClass('smart')}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-accent" />{t('overview.cardSmart')}</h3>
                  <p className="mt-0.5 text-[12px] text-muted">{t('overview.smartDesc')}</p>
                </div>
                <Badge tone="info">Smart</Badge>
              </div>
              <div className="mt-3 space-y-3">
                {Object.entries(smart.data!.weights).slice(0, 3).map(([group, weights]) => (
                  <div key={group}>
                    <div className="truncate text-[11px] font-medium text-ink">{group}</div>
                    <div className="mt-1 space-y-1">
                      {(weights ?? []).slice(0, 3).map((weight) => (
                        <div key={weight.Name} className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="truncate text-muted">{weight.Name}</span>
                          <span className="shrink-0 mono text-muted/60">{weight.Rank} · {Number(weight.Weight).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          <Card style={cardStyle('logs')} className={cardClass('logs')}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><ScrollText className="h-4 w-4 text-accent" />{t('overview.cardLogs')}</h3>
              <Link to="/logs" className="text-[12px] text-accent hover:underline">{t('overview.viewAll')}</Link>
            </div>
            <div className="mt-3 space-y-2">
              {recentLogs.length === 0 ? (
                <p className="py-4 text-center text-[12px] text-muted">暂无日志</p>
              ) : recentLogs.slice(-6).map((entry) => (
                <div key={entry.id} className="flex items-start gap-2 text-[11px]">
                  <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${entry.level === 'error' ? 'bg-danger' : entry.level === 'warning' ? 'bg-warning' : 'bg-accent/60'}`} />
                  <span className="mono shrink-0 text-muted/60">{new Date(entry.time).toLocaleTimeString('zh-CN', { hour12: false })}</span>
                  <span className="line-clamp-1 min-w-0 text-muted">{entry.message}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted/50">
        <span className="flex items-center gap-1.5"><Timer className="h-3 w-3" /> {t('overview.realtimePush')} · {core.version ?? '—'}</span>
        <span>{t('profiles.updatedAgo', { time: formatDate(proxies.lastUpdated ?? Date.now()) })}</span>
      </div>

      <Modal open={cardsOpen} onClose={() => setCardsOpen(false)} title={t('overview.cardsTitle')} description={t('overview.cardsDesc')}>
        <div className="space-y-4">
          {(['left', 'right'] as const).map((column) => {
            const columnKeys = cardOrder.filter((key) => CARD_COLUMN[key] === column);
            return (
              <div key={column}>
                <div className="mb-1 px-2 text-[10px] uppercase tracking-[0.14em] text-muted/50">{t(column === 'left' ? 'overview.leftColumn' : 'overview.rightColumn')}</div>
                <div className="space-y-1">
                  {columnKeys.map((key) => {
                    const card = OVERVIEW_CARDS.find((item) => item.key === key)!;
                    const index = columnKeys.indexOf(key);
                    return (
              <div key={card.key} className="flex items-center justify-between rounded-lg px-2 py-2 text-[12px] text-ink hover:bg-surface2/50">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={visibleCards[card.key]}
                    onChange={(event) => toggleCard(card.key, event.target.checked)}
                    className="h-4 w-4 accent-[rgb(var(--accent))]"
                  />
                  <span>{t(card.labelKey)}</span>
                </label>
                <div className="flex items-center gap-0.5">
                  <button type="button" disabled={index === 0} onClick={() => moveCard(key, -1)} className="rounded p-1 text-muted transition hover:bg-surface3 hover:text-ink disabled:opacity-25" title={t('overview.moveUp')}><ChevronUp className="h-3.5 w-3.5" /></button>
                  <button type="button" disabled={index === columnKeys.length - 1} onClick={() => moveCard(key, 1)} className="rounded p-1 text-muted transition hover:bg-surface3 hover:text-ink disabled:opacity-25" title={t('overview.moveDown')}><ChevronDown className="h-3.5 w-3.5" /></button>
                </div>
              </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmStop}
        title={t('core.stopConfirmTitle')}
        message={t('core.stopConfirmMessage')}
        confirmText={t('core.stop')}
        danger
        pending={coreBusy}
        onClose={() => { if (!coreBusy) setConfirmStop(false); }}
        onConfirm={() => { void stopCore(); }}
      />
    </div>
  );
}
