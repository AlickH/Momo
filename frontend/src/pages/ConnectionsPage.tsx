import { useDeferredValue, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Cable, Eye, History, RefreshCw, SearchX, Timer, Trash2, X, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePolling } from '../hooks/usePolling';
import { useNow } from '../hooks/useNow';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, formatDuration } from '../lib/format';
import { Badge, Button, Card, ConfirmDialog, CopyButton, EmptyState, Modal, SearchInput, Skeleton } from '../components/ui';
import { cn } from '../lib/cn';
import type { Connection, ConnectionHistory, ConnectionsData } from '../types';
import { useI18n } from '../context/I18nContext';

function durationOf(start: string, now: number): number {
  const value = new Date(start).getTime();
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, (now - value) / 1000);
}

function networkTone(network: string): 'info' | 'accent' | 'neutral' {
  if (network === 'tcp') return 'info';
  if (network === 'udp') return 'accent';
  return 'neutral';
}

export function ConnectionsPage() {
  const { status, refreshStatus } = useApp();
  const { toast } = useToast();
  const { t } = useI18n();
  const connections = usePolling<ConnectionsData>(() => api.get('connections'), 1500);
  const now = useNow(1000);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [limit, setLimit] = useState(200);
  const [detail, setDetail] = useState<Connection | null>(null);
  const [historyBy, setHistoryBy] = useState('sourceIP');
  const history = usePolling<ConnectionHistory>(() => api.get(`connections/history?by=${historyBy}`), 5000);

  const filtered = useMemo(() => {
    const items = connections.data?.connections ?? [];
    const needle = deferredQuery.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => (
      item.host.toLowerCase().includes(needle)
      || item.destinationIP.includes(needle)
      || item.rule.toLowerCase().includes(needle)
      || item.chains.join(' ').toLowerCase().includes(needle)
      || item.process.toLowerCase().includes(needle)
    ));
  }, [connections.data, deferredQuery]);

  const visible = filtered.slice(0, limit);

  const closeOne = async (connection: Connection) => {
    setBusy(connection.id);
    try {
      await api.delete(`connections/${encodeURIComponent(connection.id)}`);
      await connections.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : t('connections.closeFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const closeAll = async () => {
    setBusy('__all__');
    try {
      await api.delete('connections');
      await connections.refresh();
      setConfirmAll(false);
      toast(t('connections.closedAll'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('connections.actionFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const running = status?.core.state === 'running';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput value={query} onChange={setQuery} placeholder={t('connections.searchPlaceholder')} className="w-full sm:w-[340px]" />
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-[11px] text-muted md:flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            {t('connections.liveRefresh')}
          </span>
          <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={connections.refreshing} onClick={() => { void connections.refresh(); }}>{t('common.refresh')}</Button>
          <Button variant="danger" size="sm" icon={<XCircle className="h-3.5 w-3.5" />} disabled={!filtered.length || busy !== null} onClick={() => setConfirmAll(true)}>{t('connections.closeAll')}</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('connections.active')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{connections.data?.connections.length ?? 0}</div></Card>
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('connections.downloadTotal')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{formatBytes(connections.data?.downloadTotal ?? 0)}</div></Card>
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('connections.uploadTotal')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{formatBytes(connections.data?.uploadTotal ?? 0)}</div></Card>
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('connections.filtered')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{filtered.length}</div></Card>
      </div>

      {!running ? (
        <div className="rounded-xl border border-danger/15 bg-danger/6 px-4 py-3 text-xs text-danger">{t('connections.coreNotRunning')}{status?.core.lastError ? <span className="ml-1 opacity-80">{status.core.lastError}</span> : null}<button type="button" onClick={() => { void refreshStatus(); }} className="ml-2 underline">{t('common.refresh')}</button></div>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><History className="h-4 w-4 text-accent" />{t('connections.historyTitle')}</h3>
            <p className="mt-0.5 text-[12px] text-muted">{t('connections.historyDesc')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={historyBy}
              onChange={(event) => setHistoryBy(event.target.value)}
              className="focus-ring h-8 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink"
            >
              <option value="sourceIP">{t('connections.bySource')}</option>
              <option value="destination">{t('connections.byTarget')}</option>
              <option value="process">{t('connections.byProcess')}</option>
              <option value="outbound">{t('connections.byOutbound')}</option>
              <option value="rule">{t('connections.byRule')}</option>
            </select>
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={async () => {
                try {
                  await api.delete('connections/history');
                  await history.refresh();
                  toast(t('connections.historyCleared'), 'success');
                } catch (error) {
                  toast(error instanceof Error ? error.message : t('connections.clearFailed'), 'error');
                }
              }}
            >
              {t('connections.clear')}
            </Button>
          </div>
        </div>
        {history.data && history.data.items.length > 0 ? (
          <>
            <div className="mt-3 grid grid-cols-3 gap-3 rounded-lg border border-line/6 bg-surface2/30 p-3 text-[11px]">
              <div><span className="text-muted">{t('connections.colItem')}</span><div className="mt-1 text-sm text-ink">{history.data.items.length}</div></div>
              <div><span className="text-muted">{t('connections.colDownload')}</span><div className="mt-1 text-sm text-ink">{formatBytes(history.data.totals.download)}</div></div>
              <div><span className="text-muted">{t('connections.colUpload')}</span><div className="mt-1 text-sm text-ink">{formatBytes(history.data.totals.upload)}</div></div>
            </div>
            <div className="mt-3 divide-y divide-line/5">
              {history.data.items.slice(0, 50).map((item) => (
                <div key={item.key} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1 truncate text-[11px] text-ink" title={item.key}>{item.key}</div>
                  <span className="shrink-0 text-[10px] text-muted/60">{t('connections.timesCount', { count: item.count })}</span>
                  <span className="shrink-0 text-[10px] text-muted/60">↓{formatBytes(item.download)}</span>
                  <span className="shrink-0 text-[10px] text-muted/60">↑{formatBytes(item.upload)}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-line/10 px-4 py-6 text-center text-[12px] text-muted">还没有关闭的连接记录</p>
        )}
      </Card>

      <Card padded={false} className="overflow-hidden">
        {connections.loading && !connections.data ? (
          <div className="space-y-2 p-4">{[1, 2, 3, 4, 5].map((key) => <Skeleton key={key} className="h-11" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={query ? <SearchX className="h-5 w-5" /> : <Cable className="h-5 w-5" />}
            title={query ? t('connections.noMatch') : t('connections.noActive')}
            description={query ? t('connections.noMatchHint', { query }) : t('connections.noActiveHint')}
            action={query ? <Button variant="secondary" size="sm" onClick={() => setQuery('')}>清除搜索</Button> : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line/8 text-[10px] uppercase tracking-[0.14em] text-muted/70">
                    <th className="px-4 py-2.5 font-medium">{t('connections.target')}</th>
                    <th className="px-3 py-2.5 font-medium">{t('connections.networkProcess')}</th>
                    <th className="px-3 py-2.5 font-medium">{t('connections.chain')}</th>
                    <th className="px-3 py-2.5 font-medium">{t('connections.rule')}</th>
                    <th className="px-3 py-2.5 text-right font-medium">{t('connections.traffic')}</th>
                    <th className="px-3 py-2.5 text-right font-medium">{t('connections.duration')}</th>
                    <th className="w-10 px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((connection) => (
                    <tr key={connection.id} className="group cursor-pointer border-b border-line/5 transition hover:bg-surface2/40" onClick={() => setDetail(connection)}>
                      <td className="max-w-[260px] px-4 py-2.5">
                        <div className="truncate text-[12px] font-medium text-ink">{connection.host || '—'}</div>
                        <div className="mono mt-0.5 truncate text-[10px] text-muted/60">{connection.destinationIP}:{connection.destinationPort}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <Badge tone={networkTone(connection.network)}>{connection.network || connection.type || '—'}</Badge>
                        </div>
                        {connection.process ? <div className="mt-1 max-w-[150px] truncate text-[10px] text-muted/60" title={connection.process}>{connection.process}</div> : null}
                      </td>
                      <td className="max-w-[220px] px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {connection.chains.length ? connection.chains.map((chain, index) => (
                            <span key={`${chain}-${index}`} className="flex items-center gap-1">
                              {index > 0 ? <span className="text-[8px] text-muted/40">→</span> : null}
                              <span className={cn('max-w-[100px] truncate rounded border px-1 py-0.5 text-[10px]', index === connection.chains.length - 1 ? 'border-accent/15 bg-accent/6 text-accent/90' : 'border-line/8 bg-surface3 text-muted')}>{chain}</span>
                            </span>
                          )) : <span className="text-[10px] text-muted/50">—</span>}
                        </div>
                      </td>
                      <td className="max-w-[190px] px-3 py-2.5">
                        <div className="truncate text-[11px] text-ink/80">{connection.rule || '—'}</div>
                        {connection.rulePayload ? <div className="mt-0.5 truncate text-[10px] text-muted/60">{connection.rulePayload}</div> : null}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1 text-[10px] text-accent"><ArrowUpRight className="h-2.5 w-2.5" />{formatBytes(connection.upload)}</div>
                        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-info"><ArrowDownLeft className="h-2.5 w-2.5" />{formatBytes(connection.download)}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-[11px] text-muted tabular">{formatDuration(durationOf(connection.start, now))}</td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); setDetail(connection); }}
                            className="flex h-6 w-6 items-center justify-center rounded text-muted/40 opacity-0 transition hover:bg-surface3 hover:text-ink group-hover:opacity-100"
                            title={t('connections.detail')}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); void closeOne(connection); }}
                            disabled={busy !== null}
                            className="flex h-6 w-6 items-center justify-center rounded text-muted/40 opacity-0 transition hover:bg-danger/10 hover:text-danger disabled:opacity-20 group-hover:opacity-100"
                            title={t('connections.closeConnection')}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-line/5 md:hidden">
              {visible.map((connection) => (
                <div key={connection.id} className="cursor-pointer p-3.5" onClick={() => setDetail(connection)}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-ink">{connection.host || '—'}</div>
                      <div className="mono mt-0.5 truncate text-[10px] text-muted/60">{connection.destinationIP}:{connection.destinationPort}</div>
                    </div>
                    <Badge tone={networkTone(connection.network)}>{connection.network || '—'}</Badge>
                    <button type="button" onClick={(event) => { event.stopPropagation(); void closeOne(connection); }} disabled={busy !== null} className="p-1 text-muted/50 hover:text-danger" aria-label={t('connections.closeConnection')}><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {connection.chains.map((chain, index) => <span key={`${chain}-${index}`} className="rounded border border-line/8 bg-surface3 px-1 py-0.5 text-[10px] text-muted">{chain}</span>)}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-muted">
                    <span className="truncate">{connection.rule}{connection.rulePayload ? ` · ${connection.rulePayload}` : ''}</span>
                    <span className="shrink-0 tabular"><Timer className="mr-1 inline h-2.5 w-2.5" />{formatDuration(durationOf(connection.start, now))}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[10px]">
                    <span className="text-accent">↑ {formatBytes(connection.upload)}</span>
                    <span className="text-info">↓ {formatBytes(connection.download)}</span>
                  </div>
                </div>
              ))}
            </div>
            {filtered.length > visible.length ? (
              <div className="border-t border-line/8 p-3 text-center">
                <Button variant="secondary" size="sm" onClick={() => setLimit((value) => value + 200)}>显示更多（剩余 {filtered.length - visible.length}）</Button>
              </div>
            ) : null}
          </>
        )}
      </Card>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={t('connections.detail')}
        description={detail ? `${detail.host || detail.destinationIP || t('connections.unknownTarget')} · ${formatDuration(durationOf(detail.start, now))}` : undefined}
        size="md"
        footer={detail ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>关闭</Button>
            <Button variant="danger" size="sm" icon={<X className="h-3.5 w-3.5" />} loading={busy === detail.id} onClick={() => { void closeOne(detail).then(() => setDetail(null)); }}>断开连接</Button>
          </>
        ) : undefined}
      >
        {detail ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: t('connections.targetHost'), value: detail.host || '—' },
                { label: t('connections.targetIp'), value: `${detail.destinationIP || '—'}:${detail.destinationPort || '—'}` },
                { label: t('connections.sourceIp'), value: detail.sourceIP || '—' },
                { label: t('connections.networkType'), value: `${detail.network || '—'} / ${detail.type || '—'}` },
                { label: t('connections.process'), value: detail.process || '—' },
                { label: t('connections.startTime'), value: formatDate(detail.start) },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-line/8 bg-surface2/40 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{item.label}</div>
                  <div className="mt-1 break-all text-[12px] text-ink/90">{item.value}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-line/8 bg-surface2/40 px-3 py-2">
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">上传 / 下载</div>
                <div className="mt-1 text-[12px] text-ink/90">↑ {formatBytes(detail.upload)} · ↓ {formatBytes(detail.download)}</div>
              </div>
              <div className="rounded-lg border border-line/8 bg-surface2/40 px-3 py-2">
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('connections.chain')}</div>
                <div className="mt-1 flex flex-wrap gap-1">{detail.chains.map((chain, index) => <span key={`${chain}-${index}`} className="rounded border border-line/8 bg-surface3 px-1 py-0.5 text-[10px] text-ink/80">{chain}</span>)}</div>
              </div>
            </div>
            <div className="rounded-lg border border-line/8 bg-surface2/40 px-3 py-2">
              <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">{t('connections.rule')}</div>
              <div className="mt-1 text-[12px] text-ink/90">{detail.rule || '—'}{detail.rulePayload ? ` · ${detail.rulePayload}` : ''}</div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line/8 bg-surface2/40 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-[0.12em] text-muted/60">连接 ID</div>
                <div className="mt-1 truncate font-mono text-[10px] text-muted">{detail.id}</div>
              </div>
              <CopyButton text={detail.id} />
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmAll}
        title={t('connections.closeAll')}
        message={t('connections.closeAllMessage')}
        confirmText={t('connections.closeAllConfirm')}
        danger
        pending={busy === '__all__'}
        onClose={() => { if (busy !== '__all__') setConfirmAll(false); }}
        onConfirm={() => { void closeAll(); }}
      />
    </div>
  );
}
