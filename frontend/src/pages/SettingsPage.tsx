import { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  ExternalLink,
  FolderCog,
  Gauge,
  Info,
  Link2,
  MonitorCog,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  ServerCog,
  ShieldCheck,
  Wifi,
  Sun,
  Moon,
  Monitor,
  Download,
  Upload,
  DatabaseBackup,
  Network,
  Zap,
  Server,
  Send,
  Globe,
  CalendarClock,
  ArrowRightLeft,
  Plus,
  Trash2,
  X,
  Terminal,
} from 'lucide-react';
import { useApp, type ThemeMode } from '../context/AppContext';
import { useI18n } from '../context/I18nContext';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatUptime } from '../lib/format';
import { Badge, Button, Card, ConfirmDialog, CopyButton, ProgressBar, Segmented, Switch } from '../components/ui';
import { useNow } from '../hooks/useNow';
import { usePolling } from '../hooks/usePolling';
import type { DdnsStatus, LogLevel, Mode, PortForward, Settings } from '../types';

const LOG_LEVELS: { value: LogLevel; labelKey: string }[] = [
  { value: 'debug', labelKey: 'settings.logDebug' },
  { value: 'info', labelKey: 'settings.logInfo' },
  { value: 'warning', labelKey: 'settings.logWarning' },
  { value: 'error', labelKey: 'settings.logError' },
  { value: 'silent', labelKey: 'settings.logSilent' },
];

function SettingRow({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/6 py-3.5 last:border-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-ink">{title}</div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const { status, refreshStatus, traffic, themeMode, setThemeMode } = useApp();
  const { toast } = useToast();
  const { t, locale, mode: localeMode, setMode: setLocaleMode } = useI18n();
  const now = useNow(1000);
  const saved = status!.settings;
  const [bypassInput, setBypassInput] = useState(0);
  const [form, setForm] = useState<Settings>(saved);
  const [saving, setSaving] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [telegramTesting, setTelegramTesting] = useState(false);
  const [ddnsBusy, setDdnsBusy] = useState(false);
  const [pfName, setPfName] = useState('');
  const [pfProtocol, setPfProtocol] = useState<'tcp' | 'udp'>('tcp');
  const [pfListen, setPfListen] = useState('');
  const [pfTarget, setPfTarget] = useState('');
  const [pfTargetPort, setPfTargetPort] = useState('');
  const ddns = usePolling<DdnsStatus>(() => api.get('ddns/status'), 10000);
  const systemProxy = usePolling<{ status: { targets: Record<string, { path: string; applied: boolean }> } }>(() => api.get('system-proxy'), 30000);
  const [updateInfo, setUpdateInfo] = useState<{ latestVersion: string; hasUpdate: boolean; notes: string; htmlUrl: string; asset: { name: string; size: number } | null } | null>(null);
  const [updateState, setUpdateState] = useState<{ phase: string; progress: number; message: string; error: string | null } | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateStarting, setUpdateStarting] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<Record<string, unknown> | null>(null);

  const checkUpdate = async () => {
    setUpdateChecking(true);
    try {
      const info = await api.get<typeof updateInfo>('update/check', { timeoutMs: 60000 });
      setUpdateInfo(info);
      toast(info?.hasUpdate ? t('settings.updateFound', { version: info.latestVersion }) : t('settings.updateLatest'), info?.hasUpdate ? 'info' : 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.updateCheckFailed'), 'error');
    } finally {
      setUpdateChecking(false);
    }
  };

  const startUpdate = async () => {
    setUpdateStarting(true);
    try {
      const state = await api.post<typeof updateState>('update/start', undefined, { timeoutMs: 30000 });
      setUpdateState(state);
      toast(t('settings.updateStarted'), 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.updateStartFailed'), 'error');
    } finally {
      setUpdateStarting(false);
    }
  };

  useEffect(() => {
    if (updateState?.phase !== 'downloading' && updateState?.phase !== 'installing' && updateState?.phase !== 'verifying' && updateState?.phase !== 'checking') return undefined;
    const timer = setInterval(async () => {
      try {
        const state = await api.get<typeof updateState>('update/state');
        setUpdateState(state);
        if (state?.phase === 'done' || state?.phase === 'error') clearInterval(timer);
      } catch {
        clearInterval(timer);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [updateState?.phase]);

  const savedKey = JSON.stringify(saved);
  const dirty = JSON.stringify(form) !== savedKey;

  useEffect(() => {
    if (!dirty) setForm(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  const portChanged = form.mixedPort !== saved.mixedPort;
  const running = status!.core.state === 'running';

  const save = async () => {
    if (!Number.isInteger(form.mixedPort) || form.mixedPort < 1024 || form.mixedPort > 65535) {
      toast(t('settings.proxyPortInvalid'), 'error');
      return;
    }
    setSaving(true);
    try {
      const result = await api.patch<{ settings: Settings }>('settings', form, { timeoutMs: 90000 });
      setForm(result.settings);
      await refreshStatus();
      toast(t('settings.saved'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const startCore = async () => {
    setStarting(true);
    try {
      await api.post('core/start', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      toast(t('settings.coreStarted'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.startFailed'), 'error');
    } finally {
      setStarting(false);
    }
  };

  const stopCore = async () => {
    setStopping(true);
    try {
      await api.post('core/stop', undefined, { timeoutMs: 60000 });
      await refreshStatus();
      setConfirmStop(false);
      toast(t('settings.coreStopped'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.stopFailed'), 'error');
    } finally {
      setStopping(false);
    }
  };

  const restart = async () => {
    setRestarting(true);
    try {
      await api.post('core/restart', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      setConfirmRestart(false);
      toast(t('settings.coreRestarted'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.restartFailed'), 'error');
    } finally {
      setRestarting(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    try {
      await api.post('core/reload', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      toast(t('settings.reloaded'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.reloadFailed'), 'error');
    } finally {
      setReloading(false);
    }
  };

  const clientHost = form.allowLan ? window.location.hostname : '127.0.0.1';
  const clientAddress = useMemo(() => `http://${clientHost}:${form.mixedPort}`, [clientHost, form.mixedPort]);

  const downloadBackup = async () => {
    setBackupBusy(true);
    try {
      const backup = await api.get<Record<string, unknown>>('backup', { timeoutMs: 60000 });
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `momo-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      toast(t('settings.backupDownloaded'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.backupFailed'), 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const chooseRestoreFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) {
        toast(t('settings.backupTooLarge'), 'error');
        return;
      }
      try {
        const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
        if (parsed.format !== 'momo-backup') throw new Error(t('settings.backupInvalid'));
        setPendingRestore(parsed);
      } catch (error) {
        toast(error instanceof Error ? error.message : t('settings.readBackupFailed'), 'error');
      }
    };
    input.click();
  };

  const restoreBackup = async () => {
    if (!pendingRestore) return;
    setRestoreBusy(true);
    try {
      await api.post('restore', pendingRestore, { timeoutMs: 180000 });
      setPendingRestore(null);
      const result = await api.get<{ settings: Settings }>('settings');
      setForm(result.settings);
      await refreshStatus();
      toast(t('settings.backupRestored'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('settings.restoreFailed'), 'error');
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">{t('settings.saveHint')}</p>
        <div className="flex items-center gap-2">
          {dirty ? <Badge tone="warning">{t('settings.unsaved')}</Badge> : null}
          <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={saving} disabled={!dirty} onClick={() => { void save(); }}>{t('settings.saveSettings')}</Button>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Gauge className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.proxyTitle')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.mixedPort')} description={t('settings.mixedPortDesc')}>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={form.mixedPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, mixedPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title={t('settings.httpPort')} description={t('settings.httpPortDesc')}>
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={form.httpPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, httpPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title={t('settings.socksPort')} description={t('settings.socksPortDesc')}>
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={form.socksPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, socksPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              {form.httpPort || form.socksPort ? (
                <p className="mt-2 rounded-lg border border-line/10 bg-surface2/50 px-3 py-2 text-[10px] leading-relaxed text-muted">
                  {t('settings.clientAddress')}：
                  {form.httpPort ? <span className="mono ml-1 text-ink/80">HTTP {clientHost}:{form.httpPort}</span> : null}
                  {form.socksPort ? <span className="mono ml-1 text-ink/80">SOCKS5 {clientHost}:{form.socksPort}</span> : null}
                </p>
              ) : null}
              <SettingRow title={t('settings.allowLan')} description={t('settings.allowLanDesc')}>
                <Switch checked={form.allowLan} onChange={(value) => setForm((prev) => ({ ...prev, allowLan: value }))} label={t('settings.allowLan')} />
              </SettingRow>
              <SettingRow title="IPv6" description={t('settings.ipv6Desc')}>
                <Switch checked={form.ipv6} onChange={(value) => setForm((prev) => ({ ...prev, ipv6: value }))} label="IPv6" />
              </SettingRow>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line/8 bg-surface2/45 px-3 py-2 text-[11px] text-muted">
              <Wifi className="h-3.5 w-3.5 text-accent" />
              <span className="truncate">{t('settings.clientAddress')}</span>
              <span className="mono truncate text-ink/80">{clientAddress}</span>
              <CopyButton text={clientAddress} />
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <ArrowRightLeft className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.portForwardTitle')}</h3>
            </div>
            <div className="pt-3">
              <p className="text-[11px] leading-relaxed text-muted">{t('settings.portForwardDesc')}</p>
              <div className="mt-3 space-y-2">
                {form.portForwards.length === 0 ? <p className="rounded-lg border border-dashed border-line/10 px-3 py-3 text-center text-[11px] text-muted">{t('settings.noPortForwards')}</p> : null}
                {form.portForwards.map((item: PortForward) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line/8 px-2.5 py-2 text-[11px]">
                    <input
                      value={item.name}
                      onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, name: event.target.value } : row) }))}
                      placeholder={t('settings.note')}
                      className="focus-ring h-7 w-20 rounded-md border border-line/10 bg-surface2 px-1.5 text-[10px] text-ink"
                    />
                    <select
                      value={item.protocol}
                      onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, protocol: event.target.value as 'tcp' | 'udp' } : row) }))}
                      className="focus-ring h-7 rounded-md border border-line/10 bg-surface2 px-1 text-[10px] text-ink"
                    >
                      <option value="tcp">TCP</option>
                      <option value="udp">UDP</option>
                    </select>
                    <input
                      value={item.listenPort}
                      onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, listenPort: Number(event.target.value) } : row) }))}
                      className="focus-ring h-7 w-16 rounded-md border border-line/10 bg-surface2 px-1.5 text-right text-[10px] text-ink tabular"
                    />
                    <span className="text-muted">→</span>
                    <input
                      value={item.targetHost}
                      onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, targetHost: event.target.value } : row) }))}
                      className="focus-ring h-7 w-32 rounded-md border border-line/10 bg-surface2 px-1.5 text-[10px] text-ink"
                    />
                    <span className="text-muted">:</span>
                    <input
                      value={item.targetPort}
                      onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, targetPort: Number(event.target.value) } : row) }))}
                      className="focus-ring h-7 w-14 rounded-md border border-line/10 bg-surface2 px-1.5 text-right text-[10px] text-ink tabular"
                    />
                    <label className="flex items-center gap-1 text-[10px] text-muted">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, enabled: event.target.checked } : row) }))}
                        className="h-3 w-3 accent-[rgb(var(--accent))]"
                      />{t('common.enable')}
                    </label>
                    <button type="button" onClick={() => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.filter((row) => row.id !== item.id) }))} className="ml-auto text-muted hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input value={pfName} onChange={(event) => setPfName(event.target.value)} placeholder={t('settings.note')} className="focus-ring h-8 w-20 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <select value={pfProtocol} onChange={(event) => setPfProtocol(event.target.value as 'tcp' | 'udp')} className="focus-ring h-8 rounded-lg border border-line/10 bg-surface2 px-1.5 text-[11px] text-ink">
                  <option value="tcp">TCP</option><option value="udp">UDP</option>
                </select>
                <input value={pfListen} onChange={(event) => setPfListen(event.target.value)} placeholder={t('settings.listenPort')} className="focus-ring h-8 w-20 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <span className="text-muted">→</span>
                <input value={pfTarget} onChange={(event) => setPfTarget(event.target.value)} placeholder={t('settings.targetIp')} className="focus-ring h-8 w-32 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <input value={pfTargetPort} onChange={(event) => setPfTargetPort(event.target.value)} placeholder={t('settings.targetPort')} className="focus-ring h-8 w-20 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    const listenPort = Number(pfListen);
                    const targetPort = Number(pfTargetPort);
                    if (!pfListen || !pfTarget || !pfTargetPort || listenPort < 1 || targetPort < 1) {
                      toast(t('settings.portForwardInvalid'), 'error');
                      return;
                    }
                    setForm((prev) => ({ ...prev, portForwards: [...prev.portForwards, { id: crypto.randomUUID(), name: pfName.trim(), protocol: pfProtocol, listenPort, targetHost: pfTarget.trim(), targetPort, enabled: true }] }));
                    setPfName(''); setPfListen(''); setPfTarget(''); setPfTargetPort('');
                  }}
                >{t('common.add')}</Button>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Globe className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">DDNS</h3>
              {ddns.data?.lastIp ? <Badge tone="success">{ddns.data.lastIp}</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.ddnsEnable')} description={t('settings.ddnsEnableDesc')}>
                <Switch checked={form.ddnsEnabled} onChange={(value) => setForm((prev) => ({ ...prev, ddnsEnabled: value }))} label={t('settings.ddnsEnable')} />
              </SettingRow>
              <SettingRow title="Provider" description={t('settings.ddnsProviderDesc')}>
                <select
                  value={form.ddnsProvider}
                  onChange={(event) => setForm((prev) => ({ ...prev, ddnsProvider: event.target.value as Settings['ddnsProvider'] }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value="url">{t('settings.customUrl')}</option>
                  <option value="cloudflare">Cloudflare</option>
                </select>
              </SettingRow>
              <SettingRow title={t('settings.recordType')} description={t('settings.recordTypeDesc')}>
                <select
                  value={form.ddnsRecordType}
                  onChange={(event) => setForm((prev) => ({ ...prev, ddnsRecordType: event.target.value as Settings['ddnsRecordType'] }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value="A">A（IPv4）</option>
                  <option value="AAAA">AAAA（IPv6）</option>
                </select>
              </SettingRow>
              <SettingRow title={t('settings.interval')} description={t('settings.intervalDesc')}>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={form.ddnsIntervalMinutes}
                  onChange={(event) => setForm((prev) => ({ ...prev, ddnsIntervalMinutes: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              {form.ddnsProvider === 'url' ? (
                <SettingRow title={t('settings.ddnsUrl')} description={t('settings.ddnsUrlDesc')}>
                  <input
                    value={form.ddnsUrl}
                    onChange={(event) => setForm((prev) => ({ ...prev, ddnsUrl: event.target.value }))}
                    placeholder="https://example.com/ddns?ip={ip}"
                    className="focus-ring h-9 w-[300px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                  />
                </SettingRow>
              ) : (
                <>
                  <SettingRow title={t('settings.domain')} description={t('settings.domainDesc')}>
                    <input
                      value={form.ddnsDomain}
                      onChange={(event) => setForm((prev) => ({ ...prev, ddnsDomain: event.target.value }))}
                      placeholder="home.example.com"
                      className="focus-ring h-9 w-[240px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title="Zone" description={t('settings.zoneDesc')}>
                    <input
                      value={form.ddnsZone}
                      onChange={(event) => setForm((prev) => ({ ...prev, ddnsZone: event.target.value }))}
                      placeholder="example.com"
                      className="focus-ring h-9 w-[220px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title="API Token" description={t('settings.cfTokenDesc')}>
                    <input
                      type="password"
                      value={form.ddnsToken}
                      onChange={(event) => setForm((prev) => ({ ...prev, ddnsToken: event.target.value }))}
                      className="focus-ring h-9 w-[280px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                    />
                  </SettingRow>
                </>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={ddnsBusy}
                  onClick={async () => {
                    setDdnsBusy(true);
                    try {
                      const result = await api.post<DdnsStatus>('ddns/update', undefined, { timeoutMs: 60000 });
                      await ddns.refresh();
                      toast(result.lastError || result.lastMessage || t('settings.ddnsUpdated'), result.lastError ? 'error' : 'success');
                    } catch (error) {
                      toast(error instanceof Error ? error.message : t('settings.ddnsUpdateFailed'), 'error');
                    } finally {
                      setDdnsBusy(false);
                    }
                  }}
                >
                  {t('settings.updateNow')}
                </Button>
                {ddns.data?.lastUpdatedAt ? <span className="text-[10px] text-muted/60">{t('settings.lastUpdated', { time: new Date(ddns.data.lastUpdatedAt).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', { hour12: false }) })}</span> : null}
                {ddns.data?.lastError ? <span className="text-[10px] text-danger">{ddns.data.lastError}</span> : null}
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Send className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">Telegram Bot</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.telegramEnable')} description={t('settings.telegramEnableDesc')}>
                <Switch
                  checked={form.telegramEnabled}
                  onChange={(value) => setForm((prev) => ({ ...prev, telegramEnabled: value }))}
                  label={t('settings.telegramEnable')}
                />
              </SettingRow>
              <SettingRow title="Bot Token" description={t('settings.botTokenDesc')}>
                <input
                  type="password"
                  value={form.telegramToken}
                  onChange={(event) => setForm((prev) => ({ ...prev, telegramToken: event.target.value }))}
                  placeholder="123456:ABC..."
                  className="focus-ring h-9 w-[280px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title="Chat ID" description={t('settings.chatIdDesc')}>
                <input
                  value={form.telegramChatId}
                  onChange={(event) => setForm((prev) => ({ ...prev, telegramChatId: event.target.value }))}
                  placeholder={t('settings.chatIdPlaceholder')}
                  className="focus-ring h-9 w-[220px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title={t('settings.notifyErrors')} description={t('settings.notifyErrorsDesc')}>
                <Switch checked={form.telegramNotify} onChange={(value) => setForm((prev) => ({ ...prev, telegramNotify: value }))} label={t('settings.notifyErrors')} />
              </SettingRow>
              <div className="mt-2 flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Send className="h-3.5 w-3.5" />}
                  loading={telegramTesting}
                  onClick={async () => {
                    setTelegramTesting(true);
                    try {
                      await api.post('telegram/test', undefined, { timeoutMs: 30000 });
                      toast(t('settings.testSent'), 'success');
                    } catch (error) {
                      toast(error instanceof Error ? error.message : t('settings.testFailed'), 'error');
                    } finally {
                      setTelegramTesting(false);
                    }
                  }}
                >
                  {t('settings.sendTest')}
                </Button>
                <span className="text-[10px] text-muted/60">{t('settings.botSaveHint')}</span>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Zap className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.testTitle')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.testUrl')} description={t('settings.testUrlDesc')}>
                <input
                  value={form.testUrl}
                  onChange={(event) => setForm((prev) => ({ ...prev, testUrl: event.target.value }))}
                  placeholder="http://www.gstatic.com/generate_204"
                  className="focus-ring h-9 w-[280px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title={t('settings.ipCheckApi')} description={t('settings.ipCheckApiDesc')}>
                <select
                  value={form.ipCheckApi}
                  onChange={(event) => setForm((prev) => ({ ...prev, ipCheckApi: event.target.value as Settings['ipCheckApi'] }))}
                  className="focus-ring h-9 w-[180px] rounded-lg border border-line/10 bg-surface2 px-2 text-xs text-ink"
                >
                  <option value="auto">{t('settings.auto')}</option>
                  <option value="ipip.net">ipip.net</option>
                  <option value="ip.sb">ip.sb</option>
                  <option value="ipwho.is">ipwho.is</option>
                  <option value="ipapi.is">ipapi.is</option>
                </select>
              </SettingRow>
              <SettingRow title={t('settings.testTimeout')} description={t('settings.testTimeoutDesc')}>
                <input
                  type="number"
                  min={1000}
                  max={10000}
                  step={500}
                  value={form.testTimeout}
                  onChange={(event) => setForm((prev) => ({ ...prev, testTimeout: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Server className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.controllerTitle')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.controllerLan')} description={t('settings.controllerLanDesc')}>
                <Switch
                  checked={form.externalController}
                  onChange={(value) => setForm((prev) => ({ ...prev, externalController: value }))}
                  label={t('settings.allowLan')}
                />
              </SettingRow>
              <SettingRow title={t('settings.controllerPort')} description={t('settings.controllerPortDesc')}>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={form.externalControllerPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, externalControllerPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title={t('settings.controllerSecret')} description={t('settings.controllerSecretDesc')}>
                <div className="flex items-center gap-2">
                  <input
                    value={form.externalControllerSecret}
                    onChange={(event) => setForm((prev) => ({ ...prev, externalControllerSecret: event.target.value }))}
                    placeholder={t('settings.secretPlaceholder')}
                    className="focus-ring h-9 w-[260px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 font-mono text-[10px] text-ink placeholder:font-sans placeholder:text-muted/50"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const bytes = crypto.getRandomValues(new Uint8Array(24));
                      const secret = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
                      setForm((prev) => ({ ...prev, externalControllerSecret: secret }));
                    }}
                  >
                    {t('settings.generate')}
                  </Button>
                </div>
              </SettingRow>
              {form.externalController ? (
                <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                  {t('settings.controllerWarning', { port: form.externalControllerPort })}
                </p>
              ) : null}
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Network className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.transparentTitle')}</h3>
              {status!.app.transparentActive ? <Badge tone="success">{t('settings.active')}</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.proxyMode')} description={t('settings.proxyModeDesc')}>
                <select
                  value={form.proxyMode}
                  onChange={(event) => {
                    const mode = event.target.value as Settings['proxyMode'];
                    setForm((prev) => ({
                      ...prev,
                      proxyMode: mode,
                      ...(mode === 'tun' ? { tunAutoRoute: true, tunDnsHijack: true } : {}),
                    }));
                  }}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value="off">{t('settings.modeOff')}</option>
                  <option value="tun" disabled={!status!.app.tunCapable}>TUN</option>
                  <option value="redir" disabled={!status!.app.rootMode}>Redir（TCP）</option>
                  <option value="tproxy" disabled={!status!.app.rootMode}>{t('settings.modeTproxy')}</option>
                </select>
              </SettingRow>
              {form.proxyMode === 'tun' ? (
                <>
                  {!status!.app.tunCapable ? (
                    <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                      {t('settings.tunCapabilityMissing')}
                    </p>
                  ) : null}
                  <SettingRow title={t('settings.tunStack')} description={t('settings.tunStackDesc')}>
                    <select
                      value={form.tunStack}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunStack: event.target.value as Settings['tunStack'] }))}
                      className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                    >
                      <option value="gvisor">gVisor</option>
                      <option value="system">System</option>
                      <option value="mixed">Mixed</option>
                    </select>
                  </SettingRow>
                  <SettingRow title={t('settings.autoRoute')} description={t('settings.autoRouteDesc')}>
                    <Switch checked={form.tunAutoRoute} onChange={(value) => setForm((prev) => ({ ...prev, tunAutoRoute: value }))} label={t('settings.autoRoute')} />
                  </SettingRow>
                  <SettingRow title={t('settings.autoDetect')} description={t('settings.autoDetectDesc')}>
                    <Switch checked={form.tunAutoDetectInterface} onChange={(value) => setForm((prev) => ({ ...prev, tunAutoDetectInterface: value }))} label={t('settings.autoDetect')} />
                  </SettingRow>
                  <SettingRow title={t('settings.strictRoute')} description={t('settings.strictRouteDesc')}>
                    <Switch checked={form.tunStrictRoute} onChange={(value) => setForm((prev) => ({ ...prev, tunStrictRoute: value }))} label={t('settings.strictRoute')} />
                  </SettingRow>
                  <SettingRow title={t('settings.dnsHijack')} description={t('settings.dnsHijackDesc')}>
                    <Switch checked={form.tunDnsHijack} onChange={(value) => setForm((prev) => ({ ...prev, tunDnsHijack: value }))} label={t('settings.dnsHijack')} />
                  </SettingRow>
                  <SettingRow title={t('settings.findProcessMode')} description={t('settings.findProcessModeDesc')}>
                <select
                  value={form.findProcessMode}
                  onChange={(event) => setForm((prev) => ({ ...prev, findProcessMode: event.target.value as Settings['findProcessMode'] }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value="off">{t('settings.processOff')}</option>
                  <option value="strict">{t('settings.processStrict')}</option>
                  <option value="always">{t('settings.processAlways')}</option>
                </select>
              </SettingRow>
              <SettingRow title={t('settings.coreMemoryLimit')} description={t('settings.coreMemoryLimitDesc')}>
                <input
                  type="number"
                  min={64}
                  max={4096}
                  step={64}
                  value={form.coreMemoryLimitMb}
                  onChange={(event) => setForm((prev) => ({ ...prev, coreMemoryLimitMb: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title={t('settings.deviceName')} description={t('settings.deviceNameDesc')}>
                    <input
                      value={form.tunDevice}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunDevice: event.target.value }))}
                      placeholder="momo0"
                      className="focus-ring h-9 w-32 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title={t('settings.mtu')} description={t('settings.mtuDesc')}>
                    <input
                      type="number"
                      min={576}
                      max={65535}
                      value={form.tunMtu}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunMtu: Number(event.target.value) }))}
                      className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                    />
                  </SettingRow>
                  <SettingRow title={t('settings.gso')} description={t('settings.gsoDesc')}>
                    <Switch checked={form.tunGso} onChange={(value) => setForm((prev) => ({ ...prev, tunGso: value }))} label={t('settings.enableGso')} />
                  </SettingRow>
                  {form.tunGso ? (
                    <SettingRow title={t('settings.gsoMaxSize')} description={t('settings.gsoMaxSizeDesc')}>
                      <input
                        type="number"
                        min={1024}
                        max={65536}
                        step={1024}
                        value={form.tunGsoMaxSize}
                        onChange={(event) => setForm((prev) => ({ ...prev, tunGsoMaxSize: Number(event.target.value) }))}
                        className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                      />
                    </SettingRow>
                  ) : null}
                  <SettingRow title={t('settings.excludeCidrs')} description={t('settings.excludeCidrsDesc')}>
                    <input
                      value={form.tunExcludeCidrs}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunExcludeCidrs: event.target.value }))}
                      placeholder="192.168.0.0/16, 10.0.0.0/8"
                      className="focus-ring h-9 w-[300px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title={t('settings.includeCidrs')} description={t('settings.includeCidrsDesc')}>
                    <input
                      value={form.tunIncludeCidrs}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunIncludeCidrs: event.target.value }))}
                      placeholder="0.0.0.0/1, 128.0.0.0/1"
                      className="focus-ring h-9 w-[300px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  {!form.tunAutoRoute ? (
                    <p className="mt-2 rounded-lg border border-danger/20 bg-danger/6 px-3 py-2 text-[10px] leading-relaxed text-danger">
                      {t('settings.autoRouteWarning')}
                    </p>
                  ) : null}
                  <SettingRow title={t('settings.bypassUids')} description={t('settings.bypassUidsDesc')}>
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={bypassInput}
                          onChange={(event) => setBypassInput(Number(event.target.value))}
                          placeholder="1900"
                          className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink placeholder:text-muted/50 tabular"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Plus className="h-3.5 w-3.5" />}
                          onClick={() => {
                            const uid = Number(bypassInput);
                            if (!Number.isInteger(uid) || uid < 1 || uid > 65535) {
                              toast(t('settings.bypassUidInvalid'), 'error');
                              return;
                            }
                            setForm((prev) => prev.bypassUids.includes(uid) ? prev : ({ ...prev, bypassUids: [...prev.bypassUids, uid] }));
                            setBypassInput(0);
                          }}
                        >
                          {t('common.add')}
                        </Button>
                      </div>
                      {form.bypassUids.length ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {form.bypassUids.map((uid) => (
                            <span key={uid} className="flex items-center gap-1 rounded-md border border-line/12 bg-surface2 px-2 py-1 text-[11px] text-ink tabular">
                              uid {uid}
                              <button
                                type="button"
                                onClick={() => setForm((prev) => ({ ...prev, bypassUids: prev.bypassUids.filter((item) => item !== uid) }))}
                                className="text-muted transition hover:text-danger"
                                aria-label={t('common.delete')}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted/60">{t('settings.bypassUidsEmpty')}</span>
                      )}
                    </div>
                  </SettingRow>
                  <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                    {t('settings.tunWarning')}
                  </p>
                </>
              ) : null}
              {form.proxyMode === 'tproxy' ? (
                <>
                  <SettingRow title={t('settings.tproxyPort')} description={t('settings.tproxyPortDesc')}>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={form.tproxyPort}
                      onChange={(event) => setForm((prev) => ({ ...prev, tproxyPort: Number(event.target.value) }))}
                      className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                    />
                  </SettingRow>
                  <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                    {t('settings.tproxyWarning')}
                  </p>
                </>
              ) : null}
              {form.proxyMode === 'redir' ? (
                <>
                  {!status!.app.rootMode ? (
                    <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                      {t('settings.redirRootWarning')}
                    </p>
                  ) : null}
                  <SettingRow title={t('settings.lanForward')} description={t('settings.lanForwardDesc')}>
                    <Switch checked={form.lanTransparent} onChange={(value) => setForm((prev) => ({ ...prev, lanTransparent: value }))} label={t('settings.lanForward')} />
                  </SettingRow>
                  <SettingRow title={t('settings.redirPort')} description={t('settings.redirPortDesc')}>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={form.redirPort}
                      onChange={(event) => setForm((prev) => ({ ...prev, redirPort: Number(event.target.value) }))}
                      className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                    />
                  </SettingRow>
                  <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                    {t('settings.redirWarning')}
                    {form.lanTransparent ? ` ${t('settings.lanForwardWarning')}` : ''}
                  </p>
                  {status!.app.transparentError ? <p className="mt-2 text-[10px] text-danger">{status!.app.transparentError}</p> : null}
                </>
              ) : null}
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <MonitorCog className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.policyTitle')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.proxyMode')} description={t('settings.proxyModeRuleDesc')}>
                <Segmented<Mode>
                  value={form.mode}
                  onChange={(mode) => setForm((prev) => ({ ...prev, mode }))}
                  size="sm"
                  options={[{ value: 'rule', label: t('mode.rule') }, { value: 'global', label: t('mode.global') }, { value: 'direct', label: t('mode.direct') }]}
                />
              </SettingRow>
              <SettingRow title={t('settings.logLevel')} description={t('settings.logLevelDesc')}>
                <select
                  value={form.logLevel}
                  onChange={(event) => setForm((prev) => ({ ...prev, logLevel: event.target.value as LogLevel }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  {LOG_LEVELS.map((item) => <option key={item.value} value={item.value}>{t(item.labelKey)}</option>)}
                </select>
              </SettingRow>
              <SettingRow title={t('settings.unifiedDelay')} description={t('settings.unifiedDelayDesc')}>
                <Switch checked={form.unifiedDelay} onChange={(value) => setForm((prev) => ({ ...prev, unifiedDelay: value }))} label={t('settings.unifiedDelay')} />
              </SettingRow>
              <SettingRow title={t('settings.tcpConcurrent')} description={t('settings.tcpConcurrentDesc')}>
                <Switch checked={form.tcpConcurrent} onChange={(value) => setForm((prev) => ({ ...prev, tcpConcurrent: value }))} label={t('settings.tcpConcurrent')} />
              </SettingRow>
            </div>
            {portChanged ? <p className="mt-3 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[11px] leading-relaxed text-warning">{t('settings.portChanged')}</p> : null}
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <RefreshCw className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.subscriptionTitle')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.autoUpdateSub')} description={t('settings.autoUpdateSubDesc')}>
                <select
                  value={form.subscriptionUpdateHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, subscriptionUpdateHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                                    <option value={0}>{t('settings.everyOff')}</option>
                  <option value={6}>{t('settings.every6h')}</option>
                  <option value={12}>{t('settings.every12h')}</option>
                  <option value={24}>{t('settings.everyDay')}</option>
                  <option value={48}>{t('settings.every2d')}</option>
                  <option value={168}>{t('settings.everyWeek')}</option>
                </select>
              </SettingRow>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <CalendarClock className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.scheduleTitle')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.autoUpdateProvider')} description={t('settings.autoUpdateProviderDesc')}>
                <select
                  value={form.providerUpdateHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, providerUpdateHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                                    <option value={0}>{t('settings.everyOff')}</option>
                  <option value={6}>{t('settings.every6h')}</option>
                  <option value={12}>{t('settings.every12h')}</option>
                  <option value={24}>{t('settings.everyDay')}</option>
                  <option value={48}>{t('settings.every2d')}</option>
                  <option value={168}>{t('settings.everyWeek')}</option>
                </select>
              </SettingRow>
              <SettingRow title={t('settings.autoUpdateRuleSet')} description={t('settings.autoUpdateRuleSetDesc')}>
                <select
                  value={form.ruleProviderUpdateHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, ruleProviderUpdateHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                                    <option value={0}>{t('settings.everyOff')}</option>
                  <option value={6}>{t('settings.every6h')}</option>
                  <option value={12}>{t('settings.every12h')}</option>
                  <option value={24}>{t('settings.everyDay')}</option>
                  <option value={48}>{t('settings.every2d')}</option>
                  <option value={168}>{t('settings.everyWeek')}</option>
                </select>
              </SettingRow>
              <SettingRow title={t('settings.autoRestartCore')} description={t('settings.autoRestartCoreDesc')}>
                <select
                  value={form.coreRestartHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, coreRestartHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                                    <option value={0}>{t('settings.everyOff')}</option>
                  <option value={24}>{t('settings.everyDay')}</option>
                  <option value={48}>{t('settings.every2d')}</option>
                  <option value={72}>{t('settings.every3d')}</option>
                  <option value={168}>{t('settings.everyWeek')}</option>
                </select>
              </SettingRow>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Gauge className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">DNS</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.dnsPort')} description={t('settings.dnsPortDesc')}>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={form.dnsPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, dnsPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title={t('settings.dnsNameserver')} description={t('settings.dnsNameserverDesc')}>
                <input
                  value={form.dnsNameserver}
                  onChange={(event) => setForm((prev) => ({ ...prev, dnsNameserver: event.target.value }))}
                  placeholder="https://doh.pub/dns-query, 223.5.5.5"
                  className="focus-ring h-9 w-[260px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Terminal className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.sysProxyTitle')}</h3>
              {form.systemProxyEnabled ? <Badge tone="accent">{t('settings.sysProxyWritten')}</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.sysProxyEnable')} description={t('settings.sysProxyEnableDesc')}>
                <Switch checked={form.systemProxyEnabled} onChange={(value) => setForm((prev) => ({ ...prev, systemProxyEnabled: value }))} label={t('settings.enableSystemProxy')} />
              </SettingRow>
              <SettingRow title={t('settings.envFile')} description={t('settings.envFileDesc')}>
                <Switch checked={form.systemProxyEnvFile} onChange={(value) => setForm((prev) => ({ ...prev, systemProxyEnvFile: value }))} label={t('settings.writeEnvironment')} />
              </SettingRow>
              <SettingRow title={t('settings.profileFile')} description={t('settings.profileFileDesc')}>
                <Switch checked={form.systemProxyProfile} onChange={(value) => setForm((prev) => ({ ...prev, systemProxyProfile: value }))} label={t('settings.writeProfile')} />
              </SettingRow>
              <SettingRow title={t('settings.proxyHost')} description={t('settings.proxyHostDesc')}>
                <input
                  value={form.systemProxyHost}
                  onChange={(event) => setForm((prev) => ({ ...prev, systemProxyHost: event.target.value }))}
                  placeholder="127.0.0.1"
                  className="focus-ring h-9 w-40 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title={t('settings.sysProxyPort')} description={t('settings.sysProxyPortDesc')}>
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={form.systemProxyPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, systemProxyPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title="NO_PROXY" description={t('settings.noProxyDesc')}>
                <input
                  value={form.systemProxyNoProxy}
                  onChange={(event) => setForm((prev) => ({ ...prev, systemProxyNoProxy: event.target.value }))}
                  placeholder="localhost,127.0.0.1,192.168.0.0/16"
                  className="focus-ring h-9 w-[320px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              {systemProxy.data ? (
                <div className="mt-2 space-y-1 rounded-lg border border-line/10 bg-surface2/40 px-3 py-2 text-[10px] text-muted">
                  {Object.entries(systemProxy.data.status.targets).map(([key, target]) => (
                    <div key={key} className="flex items-center justify-between gap-2">
                      <span className="mono truncate">{target.path}</span>
                      <span className={target.applied ? 'text-success' : 'text-muted/50'}>{target.applied ? t('settings.written') : t('settings.notWritten')}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                {t('settings.sysProxyWarning')}
              </p>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <ServerCog className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.coreOpsTitle')}</h3>
            </div>
            <div className="mt-3">
              <SettingRow title={t('settings.coreAutoStart')} description={t('settings.coreAutoStartDesc')}>
                <Switch checked={form.coreAutoStart} onChange={(value) => setForm((prev) => ({ ...prev, coreAutoStart: value }))} label={t('settings.coreAutoStart')} />
              </SettingRow>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {running ? (
                <>
                  <Button variant="danger" size="sm" icon={<Power className="h-3.5 w-3.5" />} loading={stopping} onClick={() => setConfirmStop(true)}>{t('core.stop')}</Button>
                  <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} loading={restarting} onClick={() => setConfirmRestart(true)}>{t('settings.restartCore')}</Button>
                </>
              ) : (
                <Button variant="primary" size="sm" icon={<Play className="h-3.5 w-3.5" />} loading={starting} onClick={() => { void startCore(); }}>{t('core.start')}</Button>
              )}
              <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={reloading} disabled={!running} onClick={() => { void reload(); }}>{t('settings.hotReload')}</Button>
              <span className="text-[11px] text-muted">{running ? t('settings.coreOpsDesc') : t('settings.coreOpsDesc2')}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line/8 pt-4 sm:grid-cols-4">
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('settings.status')}</div><div className="mt-1 text-xs text-ink">{t(`core.${status!.core.state}`)}</div></div>
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('settings.coreVersion')}</div><div className="mt-1 mono text-xs text-ink">{status!.core.version ?? '—'}</div></div>
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('settings.uptime')}</div><div className="mt-1 text-xs text-ink">{formatUptime(status!.core.startedAt, now, t)}</div></div>
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('settings.memory')}</div><div className="mt-1 text-xs text-ink">{formatBytes(traffic?.memory ?? 0)}</div></div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Sun className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('theme.appearance')}</h3>
            </div>
            <div className="pt-1">
              <SettingRow title={t('theme.label')} description={t('theme.description')}>
                <Segmented<ThemeMode>
                  value={themeMode}
                  onChange={setThemeMode}
                  size="sm"
                  options={[
                    { value: 'auto', label: t('theme.auto'), icon: <Monitor className="h-3 w-3" /> },
                    { value: 'light', label: t('theme.lightShort'), icon: <Sun className="h-3 w-3" /> },
                    { value: 'dark', label: t('theme.darkShort'), icon: <Moon className="h-3 w-3" /> },
                  ]}
                />
              </SettingRow>
              <SettingRow title={t('locale.label')} description={t('locale.description')}>
                <Segmented<string>
                  value={localeMode}
                  onChange={(value) => setLocaleMode(value as typeof localeMode)}
                  size="sm"
                  options={[
                    { value: 'auto', label: t('locale.auto'), icon: <Monitor className="h-3 w-3" /> },
                    { value: 'zh', label: t('locale.zh') },
                    { value: 'en', label: t('locale.en') },
                  ]}
                />
              </SettingRow>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Download className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.appUpdate')}</h3>
              {updateInfo?.hasUpdate ? <Badge tone="accent">v{updateInfo.latestVersion}</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title={t('settings.currentVersion')} description={t('settings.appUpdateDesc')}>
                <span className="mono text-xs text-ink">v{status!.app.version}</span>
              </SettingRow>
              {updateInfo?.hasUpdate ? (
                <div className="mt-1 rounded-xl border border-accent/20 bg-accent/5 px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium text-ink">{t('settings.updateFound', { version: updateInfo.latestVersion })}</span>
                    {updateInfo.asset ? <span className="text-[10px] text-muted/70">{updateInfo.asset.name} · {(updateInfo.asset.size / 1048576).toFixed(1)} MB</span> : null}
                  </div>
                  {updateInfo.notes ? (
                    <pre className="mt-2 max-h-[160px] overflow-auto whitespace-pre-wrap rounded-lg bg-surface2/60 p-2.5 text-[10px] leading-relaxed text-muted">{updateInfo.notes.slice(0, 2000)}</pre>
                  ) : null}
                  <div className="mt-2 flex items-center gap-2">
                    <Button variant="primary" size="sm" icon={<Download className="h-3.5 w-3.5" />} loading={updateStarting || updateState?.phase === 'downloading' || updateState?.phase === 'installing'} onClick={() => { void startUpdate(); }}>{t('settings.downloadUpgrade')}</Button>
                    <a href={updateInfo.htmlUrl} target="_blank" rel="noreferrer" className="text-[11px] text-accent hover:underline">{t('settings.viewRelease')}</a>
                  </div>
                </div>
              ) : null}
              {updateState && updateState.phase !== 'idle' ? (
                <div className="mt-2">
                  <div className="flex items-center justify-between text-[10px] text-muted">
                    <span>{updateState.message || updateState.phase}</span>
                    <span>{updateState.progress}%</span>
                  </div>
                  <ProgressBar value={updateState.progress} tone={updateState.phase === 'error' ? 'danger' : 'accent'} className="mt-1" />
                  {updateState.error ? <p className="mt-1 text-[10px] text-danger">{updateState.error}</p> : null}
                </div>
              ) : null}
              <div className="mt-2">
                <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={updateChecking} onClick={() => { void checkUpdate(); }}>{t('settings.checkUpdate')}</Button>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Info className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.appInfo')}</h3>
            </div>
            <div className="mt-2 divide-y divide-line/6">
              {[
                { label: t('settings.momoVersion'), value: status!.app.version, mono: true },
                { label: t('settings.coreLabel'), value: status!.core.version ?? '—', mono: true },
                { label: t('settings.platform'), value: status!.app.platform, mono: true },
                { label: t('settings.gateway'), value: status!.app.gatewayPrefix, mono: true },
                { label: t('settings.dataDir'), value: status!.app.dataDir ?? '—', mono: true, breakAll: true },
                { label: t('settings.installType'), value: status!.app.packaged ? t('settings.packaged') : t('settings.localDev'), mono: false },
              ].map((item) => (
                <div key={item.label} className="flex items-start justify-between gap-3 py-2.5">
                  <span className="shrink-0 text-[11px] text-muted">{item.label}</span>
                  <span className={`text-right text-[11px] text-ink/85 ${item.mono ? 'mono' : ''} ${item.breakAll ? 'break-all' : 'truncate'}`}>{item.value}</span>
                </div>
              ))}
            </div>
            <a
              href={`${import.meta.env.BASE_URL}logs`}
              className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-line/8 py-2 text-[11px] text-muted transition hover:border-accent/20 hover:text-accent"
            >
              <Link2 className="h-3 w-3" /> {t('settings.viewLogs')}
            </a>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <ShieldCheck className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.securityTitle')}</h3>
            </div>
            <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-muted">
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />{t('settings.securityGateway')}</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />{t('settings.securityController')} <span className="mono text-ink/80">127.0.0.1</span></li>
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />{form.allowLan ? t('settings.lanAllowed') : t('settings.lanLocalOnly')}</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />{t('settings.securityData')}</li>
            </ul>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <DatabaseBackup className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.backupTitle')}</h3>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">{t('settings.backupNote')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon={<Download className="h-3.5 w-3.5" />} loading={backupBusy} onClick={() => { void downloadBackup(); }}>{t('settings.downloadBackup')}</Button>
              <Button variant="secondary" size="sm" icon={<Upload className="h-3.5 w-3.5" />} loading={restoreBusy} onClick={chooseRestoreFile}>{t('settings.restoreBackup')}</Button>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <FolderCog className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">{t('settings.tipsTitle')}</h3>
            </div>
            <div className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
              <p>{t('settings.tip1')}</p>
              <p>{t('settings.tip2')}</p>
              <p>{t('settings.tip3')}</p>
            </div>
            <a href="https://wiki.metacubex.one/" target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1.5 text-[11px] text-accent hover:underline">
              {t('settings.docs')} <ExternalLink className="h-3 w-3" />
            </a>
          </Card>
        </div>
      </div>

      <div className="flex items-center gap-2 px-1 text-[11px] text-muted/50">
        <Cpu className="h-3 w-3" /> {t('settings.footerNote')}
      </div>

      <ConfirmDialog
        open={confirmRestart}
        title={t('settings.restartCore')}
        message={t('settings.restartCoreMessage')}
        confirmText={t('core.restart')}
        pending={restarting}
        onClose={() => { if (!restarting) setConfirmRestart(false); }}
        onConfirm={() => { void restart(); }}
      />

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title={t('settings.restoreTitle')}
        message={t('settings.restoreMessage')}
        confirmText={t('settings.restoreConfirm')}
        danger
        pending={restoreBusy}
        onClose={() => { if (!restoreBusy) setPendingRestore(null); }}
        onConfirm={() => { void restoreBackup(); }}
      />

      <ConfirmDialog
        open={confirmStop}
        title={t('core.stopConfirmTitle')}
        message={t('core.stopConfirmMessage')}
        confirmText={t('core.stop')}
        danger
        pending={stopping}
        onClose={() => { if (!stopping) setConfirmStop(false); }}
        onConfirm={() => { void stopCore(); }}
      />
    </div>
  );
}
