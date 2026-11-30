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

const LOG_LEVELS: { value: LogLevel; label: string }[] = [
  { value: 'debug', label: '调试' },
  { value: 'info', label: '信息' },
  { value: 'warning', label: '警告' },
  { value: 'error', label: '错误' },
  { value: 'silent', label: '静默' },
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
  const { t, mode: localeMode, setMode: setLocaleMode } = useI18n();
  const now = useNow(1000);
  const saved = status!.settings;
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
      toast(info?.hasUpdate ? `发现新版本 ${info.latestVersion}` : '已是最新版本', info?.hasUpdate ? 'info' : 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '检查更新失败', 'error');
    } finally {
      setUpdateChecking(false);
    }
  };

  const startUpdate = async () => {
    setUpdateStarting(true);
    try {
      const state = await api.post<typeof updateState>('update/start', undefined, { timeoutMs: 30000 });
      setUpdateState(state);
      toast('已开始下载更新', 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '启动更新失败', 'error');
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
      toast('代理端口必须是 1024 到 65535 之间的整数', 'error');
      return;
    }
    setSaving(true);
    try {
      const result = await api.patch<{ settings: Settings }>('settings', form, { timeoutMs: 90000 });
      setForm(result.settings);
      await refreshStatus();
      toast('设置已保存，内核已重启', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存设置失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startCore = async () => {
    setStarting(true);
    try {
      await api.post('core/start', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      toast('mihomo 内核已启动', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '启动失败', 'error');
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
      toast('mihomo 内核已停止', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '停止失败', 'error');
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
      toast('内核已重启', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '重启失败', 'error');
    } finally {
      setRestarting(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    try {
      await api.post('core/reload', undefined, { timeoutMs: 90000 });
      await refreshStatus();
      toast('配置已热重载', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '重载失败', 'error');
    } finally {
      setReloading(false);
    }
  };

  const clientAddress = useMemo(() => `http://${form.allowLan ? window.location.hostname : '127.0.0.1'}:${form.mixedPort}`, [form.allowLan, form.mixedPort]);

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
      toast('备份已下载', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '备份失败', 'error');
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
        toast('备份文件不能超过 10 MB', 'error');
        return;
      }
      try {
        const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
        if (parsed.format !== 'momo-backup') throw new Error('不是 Momo 备份文件');
        setPendingRestore(parsed);
      } catch (error) {
        toast(error instanceof Error ? error.message : '读取备份失败', 'error');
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
      toast('备份已恢复，配置已应用', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '恢复失败', 'error');
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">修改后保存，mihomo 内核会重启生效。</p>
        <div className="flex items-center gap-2">
          {dirty ? <Badge tone="warning">有未保存的修改</Badge> : null}
          <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={saving} disabled={!dirty} onClick={() => { void save(); }}>保存设置</Button>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Gauge className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">代理入口</h3>
            </div>
            <div className="pt-1">
              <SettingRow title="混合代理端口" description="HTTP 和 SOCKS5 共用端口，局域网客户端填写 NAS IP 与该端口。保存后内核会重启。">
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={form.mixedPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, mixedPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title="允许局域网连接" description="关闭后只有 NAS 本机可以连接代理端口。">
                <Switch checked={form.allowLan} onChange={(value) => setForm((prev) => ({ ...prev, allowLan: value }))} label="允许局域网连接" />
              </SettingRow>
              <SettingRow title="IPv6" description="允许 mihomo 使用 IPv6 解析和连接。">
                <Switch checked={form.ipv6} onChange={(value) => setForm((prev) => ({ ...prev, ipv6: value }))} label="IPv6" />
              </SettingRow>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line/8 bg-surface2/45 px-3 py-2 text-[11px] text-muted">
              <Wifi className="h-3.5 w-3.5 text-accent" />
              <span className="truncate">客户端代理地址</span>
              <span className="mono truncate text-ink/80">{clientAddress}</span>
              <CopyButton text={clientAddress} label="复制" />
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <ArrowRightLeft className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">端口转发</h3>
            </div>
            <div className="pt-3">
              <p className="text-[11px] leading-relaxed text-muted">把发往 NAS 端口的 TCP/UDP 流量 DNAT 到内网 IP。需要 fnOS 防火墙放行对应端口；规则会写入独立的 <code className="mono text-ink">momo_pf</code> nft 表。</p>
              <div className="mt-3 space-y-2">
                {form.portForwards.length === 0 ? <p className="rounded-lg border border-dashed border-line/10 px-3 py-3 text-center text-[11px] text-muted">还没有端口转发</p> : null}
                {form.portForwards.map((item: PortForward) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line/8 px-2.5 py-2 text-[11px]">
                    <input
                      value={item.name}
                      onChange={(event) => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.map((row) => row.id === item.id ? { ...row, name: event.target.value } : row) }))}
                      placeholder="备注"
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
                      />启用
                    </label>
                    <button type="button" onClick={() => setForm((prev) => ({ ...prev, portForwards: prev.portForwards.filter((row) => row.id !== item.id) }))} className="ml-auto text-muted hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input value={pfName} onChange={(event) => setPfName(event.target.value)} placeholder="备注" className="focus-ring h-8 w-20 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <select value={pfProtocol} onChange={(event) => setPfProtocol(event.target.value as 'tcp' | 'udp')} className="focus-ring h-8 rounded-lg border border-line/10 bg-surface2 px-1.5 text-[11px] text-ink">
                  <option value="tcp">TCP</option><option value="udp">UDP</option>
                </select>
                <input value={pfListen} onChange={(event) => setPfListen(event.target.value)} placeholder="监听端口" className="focus-ring h-8 w-20 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <span className="text-muted">→</span>
                <input value={pfTarget} onChange={(event) => setPfTarget(event.target.value)} placeholder="内网 IP" className="focus-ring h-8 w-32 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <input value={pfTargetPort} onChange={(event) => setPfTargetPort(event.target.value)} placeholder="目标端口" className="focus-ring h-8 w-20 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink" />
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    const listenPort = Number(pfListen);
                    const targetPort = Number(pfTargetPort);
                    if (!pfListen || !pfTarget || !pfTargetPort || listenPort < 1 || targetPort < 1) {
                      toast('请填写监听端口、目标 IP 和目标端口', 'error');
                      return;
                    }
                    setForm((prev) => ({ ...prev, portForwards: [...prev.portForwards, { id: crypto.randomUUID(), name: pfName.trim(), protocol: pfProtocol, listenPort, targetHost: pfTarget.trim(), targetPort, enabled: true }] }));
                    setPfName(''); setPfListen(''); setPfTarget(''); setPfTargetPort('');
                  }}
                >添加</Button>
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
              <SettingRow title="启用 DDNS" description="定时把公网 IP 更新到自定义 URL 或 Cloudflare DNS。">
                <Switch checked={form.ddnsEnabled} onChange={(value) => setForm((prev) => ({ ...prev, ddnsEnabled: value }))} label="启用 DDNS" />
              </SettingRow>
              <SettingRow title="Provider" description="URL 方式适合支持 {ip} 模板的服务；Cloudflare 需要 Zone 和 API Token。">
                <select
                  value={form.ddnsProvider}
                  onChange={(event) => setForm((prev) => ({ ...prev, ddnsProvider: event.target.value as Settings['ddnsProvider'] }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value="url">自定义 URL</option>
                  <option value="cloudflare">Cloudflare</option>
                </select>
              </SettingRow>
              <SettingRow title="记录类型" description="A 对应 IPv4，AAAA 对应 IPv6。">
                <select
                  value={form.ddnsRecordType}
                  onChange={(event) => setForm((prev) => ({ ...prev, ddnsRecordType: event.target.value as Settings['ddnsRecordType'] }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value="A">A（IPv4）</option>
                  <option value="AAAA">AAAA（IPv6）</option>
                </select>
              </SettingRow>
              <SettingRow title="更新间隔" description="单位分钟，1 到 1440。">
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
                <SettingRow title="更新 URL" description="必须包含 {ip} 占位符，GET 请求更新。">
                  <input
                    value={form.ddnsUrl}
                    onChange={(event) => setForm((prev) => ({ ...prev, ddnsUrl: event.target.value }))}
                    placeholder="https://example.com/ddns?ip={ip}"
                    className="focus-ring h-9 w-[300px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                  />
                </SettingRow>
              ) : (
                <>
                  <SettingRow title="域名" description="要更新的完整记录名，例如 home.example.com。">
                    <input
                      value={form.ddnsDomain}
                      onChange={(event) => setForm((prev) => ({ ...prev, ddnsDomain: event.target.value }))}
                      placeholder="home.example.com"
                      className="focus-ring h-9 w-[240px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title="Zone" description="根域名，例如 example.com。">
                    <input
                      value={form.ddnsZone}
                      onChange={(event) => setForm((prev) => ({ ...prev, ddnsZone: event.target.value }))}
                      placeholder="example.com"
                      className="focus-ring h-9 w-[220px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title="API Token" description="Cloudflare Token，需要有 Zone.DNS 编辑权限。">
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
                      toast(result.lastError || result.lastMessage || 'DDNS 已更新', result.lastError ? 'error' : 'success');
                    } catch (error) {
                      toast(error instanceof Error ? error.message : 'DDNS 更新失败', 'error');
                    } finally {
                      setDdnsBusy(false);
                    }
                  }}
                >
                  立即更新
                </Button>
                {ddns.data?.lastUpdatedAt ? <span className="text-[10px] text-muted/60">上次更新 {new Date(ddns.data.lastUpdatedAt).toLocaleString('zh-CN', { hour12: false })}</span> : null}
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
              <SettingRow title="启用 Bot" description="通过 Telegram 查看状态、启停内核、更新订阅。需要 Bot Token 和 Chat ID。">
                <Switch
                  checked={form.telegramEnabled}
                  onChange={(value) => setForm((prev) => ({ ...prev, telegramEnabled: value }))}
                  label="启用 Telegram Bot"
                />
              </SettingRow>
              <SettingRow title="Bot Token" description="从 @BotFather 获取。">
                <input
                  type="password"
                  value={form.telegramToken}
                  onChange={(event) => setForm((prev) => ({ ...prev, telegramToken: event.target.value }))}
                  placeholder="123456:ABC..."
                  className="focus-ring h-9 w-[280px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title="Chat ID" description="只接受这个 Chat ID 发来的命令。">
                <input
                  value={form.telegramChatId}
                  onChange={(event) => setForm((prev) => ({ ...prev, telegramChatId: event.target.value }))}
                  placeholder="例如 123456789"
                  className="focus-ring h-9 w-[220px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title="异常通知" description="内核进入异常状态时发送消息。">
                <Switch checked={form.telegramNotify} onChange={(value) => setForm((prev) => ({ ...prev, telegramNotify: value }))} label="异常通知" />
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
                      toast('测试消息已发送', 'success');
                    } catch (error) {
                      toast(error instanceof Error ? error.message : '发送测试消息失败', 'error');
                    } finally {
                      setTelegramTesting(false);
                    }
                  }}
                >
                  发送测试消息
                </Button>
                <span className="text-[10px] text-muted/60">保存后 Bot 才会使用新配置</span>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Zap className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">测速</h3>
            </div>
            <div className="pt-1">
              <SettingRow title="测速地址" description="返回 204 的地址。部分节点会拦截 Google，可改成 Cloudflare 或自建地址。">
                <input
                  value={form.testUrl}
                  onChange={(event) => setForm((prev) => ({ ...prev, testUrl: event.target.value }))}
                  placeholder="http://www.gstatic.com/generate_204"
                  className="focus-ring h-9 w-[280px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title="IP 检测接口" description="概览 IP 检测卡片使用的接口。自动模式会依次尝试多个接口。">
                <select
                  value={form.ipCheckApi}
                  onChange={(event) => setForm((prev) => ({ ...prev, ipCheckApi: event.target.value as Settings['ipCheckApi'] }))}
                  className="focus-ring h-9 w-[180px] rounded-lg border border-line/10 bg-surface2 px-2 text-xs text-ink"
                >
                  <option value="auto">自动</option>
                  <option value="ipip.net">ipip.net</option>
                  <option value="ip.sb">ip.sb</option>
                  <option value="ipwho.is">ipwho.is</option>
                  <option value="ipapi.is">ipapi.is</option>
                </select>
              </SettingRow>
              <SettingRow title="测速超时" description="单个节点/策略组的测速超时，单位毫秒。">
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
              <h3 className="text-sm font-semibold text-ink">外部控制器（zashboard）</h3>
            </div>
            <div className="pt-1">
              <SettingRow title="允许局域网连接" description="把 mihomo 控制器绑定到 0.0.0.0，供 zashboard 等外部面板直接连接。开启后会暴露 Clash API 到局域网。">
                <Switch
                  checked={form.externalController}
                  onChange={(value) => setForm((prev) => ({ ...prev, externalController: value }))}
                  label="允许局域网连接"
                />
              </SettingRow>
              <SettingRow title="端口" description="zashboard 使用的控制器端口，修改后内核会重启。">
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={form.externalControllerPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, externalControllerPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title="密钥" description="zashboard 的 Password 字段。留空保存会自动生成；开启后请只在可信局域网使用。">
                <div className="flex items-center gap-2">
                  <input
                    value={form.externalControllerSecret}
                    onChange={(event) => setForm((prev) => ({ ...prev, externalControllerSecret: event.target.value }))}
                    placeholder="留空自动生成"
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
                    生成
                  </Button>
                </div>
              </SettingRow>
              {form.externalController ? (
                <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                  启用后 Clash 控制器会监听 0.0.0.0:{form.externalControllerPort}，局域网内知道密钥的人都能管理内核。zashboard 填：类型 Clash、协议 HTTP、Host 为 NAS 的局域网 IP、Port {form.externalControllerPort}、Password 为上面的密钥。
                </p>
              ) : null}
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Network className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">透明代理</h3>
              {status!.app.transparentActive ? <Badge tone="success">已生效</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title="代理模式" description="TUN 支持 TCP/UDP；Redir 仅接管 TCP 和 DNS，UDP/QUIC 仍直连。切换后内核会重启。">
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
                  <option value="off">关闭</option>
                  <option value="tun" disabled={!status!.app.tunCapable}>TUN</option>
                  <option value="redir" disabled={!status!.app.rootMode}>Redir（TCP）</option>
                  <option value="tproxy" disabled={!status!.app.rootMode}>TProxy（局域网）</option>
                </select>
              </SettingRow>
              {form.proxyMode === 'tun' ? (
                <>
                  {!status!.app.tunCapable ? (
                    <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                      当前内核缺少 cap_net_admin 能力。请重新安装/升级 FPK，或手动执行 setcap。
                    </p>
                  ) : null}
                  <SettingRow title="TUN 栈" description="gVisor 兼容性最好；System 性能更高；Mixed 由内核选择。">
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
                  <SettingRow title="自动接管路由" description="自动设置 TUN 路由和接口检测。开启后可能影响 NAS 自身网络，请确认后再保存。">
                    <Switch checked={form.tunAutoRoute} onChange={(value) => setForm((prev) => ({ ...prev, tunAutoRoute: value }))} label="自动接管路由" />
                  </SettingRow>
                  <SettingRow title="自动检测接口" description="自动选择出口网卡；多网卡或旁路由场景关闭后可手动指定。">
                    <Switch checked={form.tunAutoDetectInterface} onChange={(value) => setForm((prev) => ({ ...prev, tunAutoDetectInterface: value }))} label="自动检测接口" />
                  </SettingRow>
                  <SettingRow title="严格路由" description="只接受从 TUN 进入的流量，防止流量绕过内核。开启后可能影响 NAS 自身访问。">
                    <Switch checked={form.tunStrictRoute} onChange={(value) => setForm((prev) => ({ ...prev, tunStrictRoute: value }))} label="严格路由" />
                  </SettingRow>
                  <SettingRow title="DNS 劫持" description="把发往 53 端口的 DNS 请求交给 mihomo DNS 处理。">
                    <Switch checked={form.tunDnsHijack} onChange={(value) => setForm((prev) => ({ ...prev, tunDnsHijack: value }))} label="DNS 劫持" />
                  </SettingRow>
                  <SettingRow title="设备名" description="TUN 网卡名称，修改后需重启内核生效。">
                    <input
                      value={form.tunDevice}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunDevice: event.target.value }))}
                      placeholder="momo0"
                      className="focus-ring h-9 w-32 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title="MTU" description="默认 9000；部分网络不兼容大包时可改为 1500。">
                    <input
                      type="number"
                      min={576}
                      max={65535}
                      value={form.tunMtu}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunMtu: Number(event.target.value) }))}
                      className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                    />
                  </SettingRow>
                  <SettingRow title="GSO" description="通用分段卸载，提升吞吐；个别网卡驱动不兼容时关闭。">
                    <Switch checked={form.tunGso} onChange={(value) => setForm((prev) => ({ ...prev, tunGso: value }))} label="启用 GSO" />
                  </SettingRow>
                  {form.tunGso ? (
                    <SettingRow title="GSO 最大分段" description="单个 GSO 分段的最大字节数。">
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
                  <SettingRow title="排除网段" description="这些网段不进 TUN，常用于局域网直连。多个用逗号分隔。">
                    <input
                      value={form.tunExcludeCidrs}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunExcludeCidrs: event.target.value }))}
                      placeholder="192.168.0.0/16, 10.0.0.0/8"
                      className="focus-ring h-9 w-[300px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  <SettingRow title="仅接管网段" description="只接管这些网段；留空表示全部接管。">
                    <input
                      value={form.tunIncludeCidrs}
                      onChange={(event) => setForm((prev) => ({ ...prev, tunIncludeCidrs: event.target.value }))}
                      placeholder="0.0.0.0/1, 128.0.0.0/1"
                      className="focus-ring h-9 w-[300px] max-w-full rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                    />
                  </SettingRow>
                  {!form.tunAutoRoute ? (
                    <p className="mt-2 rounded-lg border border-danger/20 bg-danger/6 px-3 py-2 text-[10px] leading-relaxed text-danger">
                      自动接管路由未开启：TUN 网卡已创建，但本机流量不会进入 mihomo，连接页会一直为空。需要透明代理请开启“自动接管路由”。
                    </p>
                  ) : null}
                  <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                    TUN 模式会影响整个 NAS 的网络出口；如果开启后 SSH/管理页面断开，可通过应用中心停止 Momo 后重新连接。
                  </p>
                </>
              ) : null}
              {form.proxyMode === 'tproxy' ? (
                <>
                  <SettingRow title="TProxy 端口" description="mihomo 的 tproxy-port，配合 nftables 和策略路由使用。">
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
                    TProxy 只接管经过 NAS 网关的局域网/容器 TCP + UDP 流量，并添加 fwmark 0x233 的策略路由；如果配置错误可能导致局域网断网，请确认后再开启。
                  </p>
                </>
              ) : null}
              {form.proxyMode === 'redir' ? (
                <>
                  {!status!.app.rootMode ? (
                    <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                      Redir 需要应用以 root 运行，当前安装包不是 root 模式。
                    </p>
                  ) : null}
                  <SettingRow title="接管局域网转发" description="把经过 NAS 转发的局域网/容器 TCP 和 DNS 流量重定向到 mihomo。需要客户端把网关指向 NAS。">
                    <Switch checked={form.lanTransparent} onChange={(value) => setForm((prev) => ({ ...prev, lanTransparent: value }))} label="接管局域网转发" />
                  </SettingRow>
                  <SettingRow title="Redir 端口" description="nftables 把本机新建 TCP 连接重定向到该端口；不要与其它透明代理占用同一端口。">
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
                    启用后所有本机新建 TCP 连接和 DNS 查询会被接管（mihomo 自身流量除外）。如果和 ShellCrash 同时管理透明代理，规则会冲突；请只保留一个。
                    {form.lanTransparent ? ' 局域网转发接管还会影响 Docker 容器和其它经过 NAS 网关的设备，请确认后再开启。' : ''}
                  </p>
                  {status!.app.transparentError ? <p className="mt-2 text-[10px] text-danger">{status!.app.transparentError}</p> : null}
                </>
              ) : null}
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <MonitorCog className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">运行策略</h3>
            </div>
            <div className="pt-1">
              <SettingRow title="代理模式" description="规则模式按配置文件分流；全局模式所有流量走当前节点；直连模式不经过代理。">
                <Segmented<Mode>
                  value={form.mode}
                  onChange={(mode) => setForm((prev) => ({ ...prev, mode }))}
                  size="sm"
                  options={[{ value: 'rule', label: t('mode.rule') }, { value: 'global', label: t('mode.global') }, { value: 'direct', label: t('mode.direct') }]}
                />
              </SettingRow>
              <SettingRow title="日志级别" description="调试级别会记录更多信息，可能增加日志量。">
                <select
                  value={form.logLevel}
                  onChange={(event) => setForm((prev) => ({ ...prev, logLevel: event.target.value as LogLevel }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  {LOG_LEVELS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </SettingRow>
              <SettingRow title="统一延迟" description="使用相同 URL 测速，便于比较不同节点。">
                <Switch checked={form.unifiedDelay} onChange={(value) => setForm((prev) => ({ ...prev, unifiedDelay: value }))} label="统一延迟" />
              </SettingRow>
              <SettingRow title="TCP 并发" description="并发建立 TCP 连接，降低握手等待时间。">
                <Switch checked={form.tcpConcurrent} onChange={(value) => setForm((prev) => ({ ...prev, tcpConcurrent: value }))} label="TCP 并发" />
              </SettingRow>
            </div>
            {portChanged ? <p className="mt-3 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[11px] leading-relaxed text-warning">端口已修改，保存后内核会重启，当前连接会中断。</p> : null}
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <RefreshCw className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">订阅更新</h3>
            </div>
            <div className="pt-1">
              <SettingRow title="自动更新订阅" description="定时更新所有订阅链接的配置；关闭后只能手动更新。">
                <select
                  value={form.subscriptionUpdateHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, subscriptionUpdateHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value={0}>关闭</option>
                  <option value={6}>每 6 小时</option>
                  <option value={12}>每 12 小时</option>
                  <option value={24}>每天</option>
                  <option value={48}>每 2 天</option>
                  <option value={168}>每周</option>
                </select>
              </SettingRow>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <CalendarClock className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">定时任务</h3>
            </div>
            <div className="pt-1">
              <SettingRow title="定时更新 Provider" description="定时重新下载所有 proxy provider 的节点列表。">
                <select
                  value={form.providerUpdateHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, providerUpdateHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value={0}>关闭</option>
                  <option value={6}>每 6 小时</option>
                  <option value={12}>每 12 小时</option>
                  <option value={24}>每天</option>
                  <option value={48}>每 2 天</option>
                  <option value={168}>每周</option>
                </select>
              </SettingRow>
              <SettingRow title="定时更新规则集" description="定时重新下载所有 RULE-SET 规则文件。">
                <select
                  value={form.ruleProviderUpdateHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, ruleProviderUpdateHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value={0}>关闭</option>
                  <option value={6}>每 6 小时</option>
                  <option value={12}>每 12 小时</option>
                  <option value={24}>每天</option>
                  <option value={48}>每 2 天</option>
                  <option value={168}>每周</option>
                </select>
              </SettingRow>
              <SettingRow title="定时重启内核" description="按固定间隔重启 mihomo，用于释放内存或刷新连接。">
                <select
                  value={form.coreRestartHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, coreRestartHours: Number(event.target.value) }))}
                  className="focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink"
                >
                  <option value={0}>关闭</option>
                  <option value={24}>每天</option>
                  <option value={48}>每 2 天</option>
                  <option value={72}>每 3 天</option>
                  <option value={168}>每周</option>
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
              <SettingRow title="DNS 监听端口" description="mihomo 内置 DNS 监听端口，使用 1024 以上端口避免权限问题。">
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={form.dnsPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, dnsPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title="DNS 服务器" description="留空沿用订阅配置；填写后覆盖 dns.nameserver，多个用逗号分隔。">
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
              <h3 className="text-sm font-semibold text-ink">系统代理环境变量</h3>
              {form.systemProxyEnabled ? <Badge tone="accent">已写入</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title="启用" description="把 http_proxy / https_proxy / no_proxy 写进系统文件，供命令行和各程序使用。">
                <Switch checked={form.systemProxyEnabled} onChange={(value) => setForm((prev) => ({ ...prev, systemProxyEnabled: value }))} label="启用系统代理" />
              </SettingRow>
              <SettingRow title="写入 /etc/environment" description="系统级环境变量，重新登录后生效。">
                <Switch checked={form.systemProxyEnvFile} onChange={(value) => setForm((prev) => ({ ...prev, systemProxyEnvFile: value }))} label="写入 environment" />
              </SettingRow>
              <SettingRow title="写入 profile.d" description="生成 /etc/profile.d/momo-proxy.sh，登录 shell 立即生效。">
                <Switch checked={form.systemProxyProfile} onChange={(value) => setForm((prev) => ({ ...prev, systemProxyProfile: value }))} label="写入 profile.d" />
              </SettingRow>
              <SettingRow title="代理地址" description="默认 127.0.0.1；容器或外部客户端可填 NAS 内网 IP。">
                <input
                  value={form.systemProxyHost}
                  onChange={(event) => setForm((prev) => ({ ...prev, systemProxyHost: event.target.value }))}
                  placeholder="127.0.0.1"
                  className="focus-ring h-9 w-40 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
                />
              </SettingRow>
              <SettingRow title="代理端口" description="填 0 表示跟随混合代理端口。">
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={form.systemProxyPort}
                  onChange={(event) => setForm((prev) => ({ ...prev, systemProxyPort: Number(event.target.value) }))}
                  className="focus-ring h-9 w-24 rounded-lg border border-line/10 bg-surface2 px-2.5 text-right text-sm text-ink tabular"
                />
              </SettingRow>
              <SettingRow title="NO_PROXY" description="不走代理的地址，留空使用局域网默认值。">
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
                      <span className={target.applied ? 'text-success' : 'text-muted/50'}>{target.applied ? '已写入' : '未写入'}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              <p className="mt-2 rounded-lg border border-warning/15 bg-warning/6 px-3 py-2 text-[10px] leading-relaxed text-warning">
                写入后会修改系统文件 /etc/environment 和 /etc/profile.d；取消启用会移除 Momo 写入的块，不影响文件里的其他内容。
              </p>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <ServerCog className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">内核操作</h3>
            </div>
            <div className="mt-3">
              <SettingRow title="开机自动启动内核" description="应用启动时自动启动 mihomo。关闭后，重启应用或设备时内核保持停止；修改仅下次应用启动生效。">
                <Switch checked={form.coreAutoStart} onChange={(value) => setForm((prev) => ({ ...prev, coreAutoStart: value }))} label="开机自动启动内核" />
              </SettingRow>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {running ? (
                <>
                  <Button variant="danger" size="sm" icon={<Power className="h-3.5 w-3.5" />} loading={stopping} onClick={() => setConfirmStop(true)}>停止内核</Button>
                  <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} loading={restarting} onClick={() => setConfirmRestart(true)}>重启内核</Button>
                </>
              ) : (
                <Button variant="primary" size="sm" icon={<Play className="h-3.5 w-3.5" />} loading={starting} onClick={() => { void startCore(); }}>启动内核</Button>
              )}
              <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={reloading} disabled={!running} onClick={() => { void reload(); }}>热重载配置</Button>
              <span className="text-[11px] text-muted">{running ? '停止会断开所有代理连接；重启会重新加载配置。' : '内核停止时代理端口不监听。'}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line/8 pt-4 sm:grid-cols-4">
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">状态</div><div className="mt-1 text-xs text-ink">{running ? '运行中' : status!.core.state === 'stopped' ? '已停止' : status!.core.state === 'error' ? '异常' : status!.core.state === 'starting' ? '启动中' : status!.core.state === 'stopping' ? '停止中' : '重启中'}</div></div>
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">版本</div><div className="mt-1 mono text-xs text-ink">{status!.core.version ?? '—'}</div></div>
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">运行时长</div><div className="mt-1 text-xs text-ink">{formatUptime(status!.core.startedAt, now)}</div></div>
              <div><div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">内存</div><div className="mt-1 text-xs text-ink">{formatBytes(traffic?.memory ?? 0)}</div></div>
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
              <h3 className="text-sm font-semibold text-ink">应用更新</h3>
              {updateInfo?.hasUpdate ? <Badge tone="accent">v{updateInfo.latestVersion}</Badge> : null}
            </div>
            <div className="pt-1">
              <SettingRow title="当前版本" description="从 GitHub Releases 检查更新，下载后通过应用中心原位升级。">
                <span className="mono text-xs text-ink">v{status!.app.version}</span>
              </SettingRow>
              {updateInfo?.hasUpdate ? (
                <div className="mt-1 rounded-xl border border-accent/20 bg-accent/5 px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium text-ink">发现新版本 v{updateInfo.latestVersion}</span>
                    {updateInfo.asset ? <span className="text-[10px] text-muted/70">{updateInfo.asset.name} · {(updateInfo.asset.size / 1048576).toFixed(1)} MB</span> : null}
                  </div>
                  {updateInfo.notes ? (
                    <pre className="mt-2 max-h-[160px] overflow-auto whitespace-pre-wrap rounded-lg bg-surface2/60 p-2.5 text-[10px] leading-relaxed text-muted">{updateInfo.notes.slice(0, 2000)}</pre>
                  ) : null}
                  <div className="mt-2 flex items-center gap-2">
                    <Button variant="primary" size="sm" icon={<Download className="h-3.5 w-3.5" />} loading={updateStarting || updateState?.phase === 'downloading' || updateState?.phase === 'installing'} onClick={() => { void startUpdate(); }}>下载并升级</Button>
                    <a href={updateInfo.htmlUrl} target="_blank" rel="noreferrer" className="text-[11px] text-accent hover:underline">查看 Release</a>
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
                <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={updateChecking} onClick={() => { void checkUpdate(); }}>检查更新</Button>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <Info className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">应用信息</h3>
            </div>
            <div className="mt-2 divide-y divide-line/6">
              {[
                { label: 'Momo 版本', value: status!.app.version, mono: true },
                { label: 'mihomo 内核', value: status!.core.version ?? '—', mono: true },
                { label: '运行平台', value: status!.app.platform, mono: true },
                { label: '统一网关', value: status!.app.gatewayPrefix, mono: true },
                { label: '数据目录', value: status!.app.dataDir ?? '—', mono: true, breakAll: true },
                { label: '安装形态', value: status!.app.packaged ? 'fnOS 应用包' : '本地开发', mono: false },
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
              <Link2 className="h-3 w-3" /> 查看运行日志
            </a>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <ShieldCheck className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">访问与安全</h3>
            </div>
            <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-muted">
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />面板通过飞牛 fnOS 统一网关访问，需要管理员登录态。</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />mihomo 控制器只监听 <span className="mono text-ink/80">127.0.0.1</span>，不暴露到局域网。</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />{form.allowLan ? '代理端口已允许局域网访问，请信任所在网络。' : '代理端口仅本机可用。'}</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/60" />订阅信息与配置保存在应用数据目录，不写入共享目录。</li>
            </ul>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <DatabaseBackup className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">备份与恢复</h3>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">备份包含应用设置和全部订阅内容，不包含内核二进制、日志和节点选择缓存。备份文件含订阅 token，请妥善保存。</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon={<Download className="h-3.5 w-3.5" />} loading={backupBusy} onClick={() => { void downloadBackup(); }}>下载备份</Button>
              <Button variant="secondary" size="sm" icon={<Upload className="h-3.5 w-3.5" />} loading={restoreBusy} onClick={chooseRestoreFile}>恢复备份</Button>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line/8 pb-3">
              <FolderCog className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">使用提示</h3>
            </div>
            <div className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
              <p>· 局域网设备使用混合代理端口即可同时支持 HTTP 与 SOCKS5。</p>
              <p>· 节点选择会写入 mihomo 缓存，内核重启后保持。</p>
              <p>· 若内核异常，请先在日志页查看 stderr 输出。</p>
            </div>
            <a href="https://wiki.metacubex.one/" target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1.5 text-[11px] text-accent hover:underline">
              配置文档 <ExternalLink className="h-3 w-3" />
            </a>
          </Card>
        </div>
      </div>

      <div className="flex items-center gap-2 px-1 text-[11px] text-muted/50">
        <Cpu className="h-3 w-3" /> 设置写入数据目录后由内核重启生效，配置校验失败时不会覆盖运行中的配置。
      </div>

      <ConfirmDialog
        open={confirmRestart}
        title="重启内核"
        message="重启会立即中断所有正在使用的代理连接，客户端需要重新建立连接。确定继续吗？"
        confirmText="重启"
        pending={restarting}
        onClose={() => { if (!restarting) setConfirmRestart(false); }}
        onConfirm={() => { void restart(); }}
      />

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="恢复备份"
        message="恢复会覆盖当前设置和全部订阅，并立即应用配置。确定继续吗？"
        confirmText="恢复"
        danger
        pending={restoreBusy}
        onClose={() => { if (!restoreBusy) setPendingRestore(null); }}
        onConfirm={() => { void restoreBackup(); }}
      />

      <ConfirmDialog
        open={confirmStop}
        title="停止内核"
        message="停止后代理端口将不再监听，所有客户端会立即断开。配置和订阅不会丢失，可以随时重新启动。确定停止吗？"
        confirmText="停止"
        danger
        pending={stopping}
        onClose={() => { if (!stopping) setConfirmStop(false); }}
        onConfirm={() => { void stopCore(); }}
      />
    </div>
  );
}
