import { useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  CloudDownload,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileUp,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, formatExpiry, formatTimeAgo, percent } from '../lib/format';
import { Badge, Button, Card, ConfirmDialog, CopyButton, EmptyState, Modal, ProgressBar, Skeleton } from '../components/ui';
import { cn } from '../lib/cn';
import type { Profile, Provider } from '../types';
import { useI18n } from '../context/I18nContext';

type AddTab = 'url' | 'content';

function SourceBadge({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  return profile.source === 'url'
    ? <Badge tone="info"><Link2 className="h-2.5 w-2.5" /> {t('profiles.sourceUrl')}</Badge>
    : <Badge tone="neutral"><FileCode2 className="h-2.5 w-2.5" /> {t('profiles.sourceFile')}</Badge>;
}

function SubscriptionMeter({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const info = profile.subscription;
  if (!info) return null;
  const used = info.upload + info.download;
  const pct = percent(used, info.total);
  const expiry = formatExpiry(info.expire);
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted">{t('profiles.used', { used: formatBytes(used) })}</span>
        <span className="text-muted">{info.total ? t('profiles.totalOf', { total: formatBytes(info.total) }) : t('profiles.trafficUnknown')}</span>
      </div>
      <ProgressBar value={pct} tone={pct > 90 ? 'danger' : pct > 70 ? 'warning' : 'accent'} className="mt-1.5" />
      <div className="mt-1.5 flex items-center justify-between text-[11px]">
        <span className="text-muted/70">{info.total ? `${pct.toFixed(1)}%` : '—'}</span>
        <span className={cn(expiry.expired ? 'text-danger' : 'text-muted/70')}>{t(expiry.expired ? 'profiles.expired' : 'profiles.daysLeft', { days: expiry.days })}</span>
      </div>
    </div>
  );
}

export function ProfilesPage() {
  const { status, refreshStatus } = useApp();
  const { toast } = useToast();
  const { t } = useI18n();
  const profiles = usePolling<{ profiles: Profile[] }>(() => api.get('profiles'), 10000);
  const providers = usePolling<{ providers: Provider[] }>(() => api.get('providers'), 15000);
  const [addOpen, setAddOpen] = useState(false);
  const [tab, setTab] = useState<AddTab>('url');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [userAgent, setUserAgent] = useState('clash.meta');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [updatingAll, setUpdatingAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [viewing, setViewing] = useState<Profile | null>(null);
  const [viewContent, setViewContent] = useState('');
  const [viewLoading, setViewLoading] = useState(false);
  const [uaTarget, setUaTarget] = useState<Profile | null>(null);
  const [uaValue, setUaValue] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const items = profiles.data?.profiles ?? [];
  const active = useMemo(() => items.find((item) => item.active) ?? status?.activeProfile ?? null, [items, status?.activeProfile]);
  const hasUrlProfiles = items.some((item) => item.source === 'url');
  const trafficProviders = (providers.data?.providers ?? []).filter((provider) => (provider.subscriptionInfo?.total ?? 0) > 0);
  const trafficTotal = trafficProviders.reduce((total, provider) => ({
    used: total.used + (provider.subscriptionInfo?.upload ?? 0) + (provider.subscriptionInfo?.download ?? 0),
    total: total.total + (provider.subscriptionInfo?.total ?? 0),
  }), { used: 0, total: 0 });

  const resetForm = () => {
    setName('');
    setUrl('');
    setUserAgent('clash.meta');
    setContent('');
    setTab('url');
    if (fileRef.current) fileRef.current.value = '';
  };

  const submit = async () => {
    if (tab === 'url' && !url.trim()) {
      toast(t('profiles.noSubscriptionUrl'), 'error');
      return;
    }
    if (tab === 'content' && !content.trim()) {
      toast(t('profiles.noContent'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('profiles', {
        name: name.trim() || undefined,
        ...(tab === 'url' ? { url: url.trim(), userAgent: userAgent.trim() || undefined } : { content }),
      }, { timeoutMs: 120000 });
      await Promise.all([profiles.refresh(), refreshStatus()]);
      setAddOpen(false);
      resetForm();
      toast(t('profiles.addDone'), 'success');
    } catch (error) {
      await Promise.all([profiles.refresh(), refreshStatus()]);
      toast(error instanceof Error ? error.message : t('profiles.addFailed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const updateAll = async () => {
    setUpdatingAll(true);
    try {
      const result = await api.post<{ results: { name: string; ok: boolean; error?: string }[] }>(
        'profiles/update-all',
        undefined,
        { timeoutMs: 300000 },
      );
      await Promise.all([profiles.refresh(), refreshStatus()]);
      const failed = result.results.filter((item) => !item.ok);
      if (failed.length) {
        toast(`更新完成，${failed.length} 个订阅失败：${failed.map((item) => item.name).join('、')}`, 'error');
      } else if (result.results.length) {
        toast(t('profiles.updatedCount', { count: result.results.length }), 'success');
      } else {
        toast(t('profiles.nothingToUpdate'), 'info');
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : t('profiles.updateAllFailed'), 'error');
    } finally {
      setUpdatingAll(false);
    }
  };

  const activate = async (profile: Profile) => {
    setBusy(`activate:${profile.id}`);
    try {
      await api.post(`profiles/${profile.id}/activate`, undefined, { timeoutMs: 120000 });
      await Promise.all([profiles.refresh(), refreshStatus()]);
      toast(t('profiles.activated', { name: profile.name }), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('profiles.activateFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const update = async (profile: Profile) => {
    setBusy(`update:${profile.id}`);
    try {
      await api.post(`profiles/${profile.id}/update`, undefined, { timeoutMs: 120000 });
      await Promise.all([profiles.refresh(), refreshStatus()]);
      toast(t('profiles.updated', { name: profile.name }), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('profiles.updateFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(`delete:${deleteTarget.id}`);
    try {
      await api.delete(`profiles/${deleteTarget.id}`);
      await Promise.all([profiles.refresh(), refreshStatus()]);
      toast(t('profiles.deleted'), 'success');
      setDeleteTarget(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : t('profiles.deleteFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const view = async (profile: Profile) => {
    setViewing(profile);
    setViewContent('');
    setViewLoading(true);
    try {
      const result = await api.get<{ content: string }>(`profiles/${profile.id}/content`);
      setViewContent(result.content);
    } catch (error) {
      toast(error instanceof Error ? error.message : t('profiles.readFailed'), 'error');
    } finally {
      setViewLoading(false);
    }
  };

  const download = () => {
    if (!viewing || !viewContent) return;
    const blob = new Blob([viewContent], { type: 'text/yaml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${viewing.name.replace(/[\\/:*?"<>|]/g, '_')}.yaml`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };

  const openUserAgent = (profile: Profile) => {
    setUaTarget(profile);
    setUaValue(profile.userAgent || 'clash.meta');
  };

  const saveUserAgent = async () => {
    if (!uaTarget) return;
    setBusy(`ua:${uaTarget.id}`);
    try {
      await api.patch(`profiles/${uaTarget.id}`, { userAgent: uaValue.trim() || 'clash.meta' });
      await profiles.refresh();
      setUaTarget(null);
      toast(t('profiles.uaSaved'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('profiles.uaSaveFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast(t('profiles.fileTooLarge'), 'error');
      return;
    }
    const text = await file.text();
    setContent(text);
    if (!name.trim()) setName(file.name.replace(/\.(ya?ml|txt)$/i, ''));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">{t('profiles.intro')}</p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={profiles.refreshing} onClick={() => { void profiles.refresh(); }}>{t('common.refresh')}</Button>
          <Button variant="secondary" size="sm" icon={<CloudDownload className="h-3.5 w-3.5" />} loading={updatingAll} disabled={!hasUrlProfiles} onClick={() => { void updateAll(); }}>{t('profiles.updateAll')}</Button>
          <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>{t('profiles.addSubscription')}</Button>
        </div>
      </div>

      {active ? (
        <div className="relative overflow-hidden rounded-xl border border-accent/25 bg-surface p-5">
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent"><Layers className="h-4.5 w-4.5" /></span>
                <h3 className="text-base font-semibold text-ink">{active.name}</h3>
                <Badge tone="accent"><CheckCircle2 className="h-2.5 w-2.5" /> {t('profiles.inUse')}</Badge>
                <span className="text-[11px] text-muted">{t('profiles.updatedAgo', { time: formatTimeAgo(active.updatedAt, t) })}</span>
              </div>
              <div className="mt-4 max-w-md"><SubscriptionMeter profile={active} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SourceBadge profile={active} />
              <Button variant="secondary" size="sm" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => { void view(active); }}>{t('profiles.view')}</Button>
              {active.source === 'url' ? (
                <Button variant="primary" size="sm" icon={<CloudDownload className="h-3.5 w-3.5" />} loading={busy === `update:${active.id}`} onClick={() => { void update(active); }}>{t('profiles.updateSub')}</Button>
              ) : null}
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-2 gap-3 border-t border-line/10 pt-4 sm:grid-cols-4">
            <div><div className="text-[10px] uppercase tracking-[0.14em] text-muted/60">{t('profiles.proxyNodes')}</div><div className="mt-1 text-sm text-ink">{active.proxyCount}</div></div>
            <div><div className="text-[10px] uppercase tracking-[0.14em] text-muted/60">{t('profiles.providers')}</div><div className="mt-1 text-sm text-ink">{active.providerCount}</div></div>
            <div><div className="text-[10px] uppercase tracking-[0.14em] text-muted/60">{t('profiles.source')}</div><div className="mt-1 text-sm text-ink">{t(active.source === 'url' ? 'profiles.sourceUrl' : 'profiles.sourceFile')}</div></div>
            <div><div className="text-[10px] uppercase tracking-[0.14em] text-muted/60">{t('profiles.lastUpdate')}</div><div className="mt-1 text-sm text-ink">{formatDate(active.updatedAt)}</div></div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-line/15 bg-surface/30 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line/10 bg-surface2 text-muted"><Upload className="h-4 w-4" /></span>
              <div>
                <p className="text-sm font-medium text-ink">{t('profiles.noActiveTitle')}</p>
                <p className="mt-0.5 text-[12px] text-muted">{t('profiles.noActiveDesc')}</p>
              </div>
            </div>
            <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>{t('profiles.addSubscription')}</Button>
          </div>
        </div>
      )}

      {trafficProviders.length > 0 ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">{t('profiles.trafficTitle')}</h3>
              <p className="mt-0.5 text-[12px] text-muted">{t('profiles.trafficDesc')}</p>
            </div>
            {trafficTotal.total > 0 ? (
              <span className="text-[11px] text-muted">
                {t('profiles.usedOf', { used: formatBytes(trafficTotal.used), total: formatBytes(trafficTotal.total) })}
              </span>
            ) : null}
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {trafficProviders.map((provider) => {
              const info = provider.subscriptionInfo!;
              const used = info.upload + info.download;
              const pct = percent(used, info.total);
              const expiry = formatExpiry(info.expire);
              return (
                <div key={provider.name}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate font-medium text-ink">{provider.name}</span>
                    <span className="text-muted">{formatBytes(used)} / {formatBytes(info.total)}</span>
                  </div>
                  <ProgressBar value={pct} tone={pct > 90 ? 'danger' : pct > 70 ? 'warning' : 'accent'} className="mt-1.5" />
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted/60">
                    <span>{pct.toFixed(1)}%</span>
                    <span className={expiry.expired ? 'text-danger' : ''}>{expiry.text}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      <div className="flex items-center justify-between pt-1">
        <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t('profiles.allProfiles')}</h3>
        <span className="text-[11px] text-muted/60">{t('profiles.countItems', { count: items.length })}</span>
      </div>

      {profiles.loading && items.length === 0 ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((key) => <Skeleton key={key} className="h-[190px]" />)}</div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title={t('profiles.emptyTitle')}
            description={t('profiles.emptyDesc')}
            action={<Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>{t('profiles.addProfile')}</Button>}
          />
        </Card>
      ) : (
        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((profile) => (
            <div key={profile.id} className={cn('card p-4 transition hover:border-line/15', profile.active && 'border-accent/25 bg-accent/4')}>
              <div className="flex items-start gap-2.5">
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', profile.active ? 'border-accent/20 bg-accent/8 text-accent' : 'border-line/10 bg-surface2 text-muted')}>
                  {profile.source === 'url' ? <Link2 className="h-4 w-4" /> : <FileCode2 className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="truncate text-[14px] font-medium text-ink">{profile.name}</h4>
                    {profile.active ? <Badge tone="accent">{t('profiles.using')}</Badge> : null}
                    <span className="ml-auto shrink-0"><SourceBadge profile={profile} /></span>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-3 rounded-lg border border-line/6 bg-surface2/35 px-2.5 py-2 text-[11px] text-muted">
                <CalendarClock className="h-3 w-3" />
                <span className="truncate">{profile.source === 'url' ? (profile.url || t('profiles.sourceUrl')) : t('profiles.localPaste')}</span>
              </div>
              <SubscriptionMeter profile={profile} />
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/8 pt-3">
                <span className="text-[10px] text-muted/60">{t('profiles.updatedAgo', { time: formatTimeAgo(profile.updatedAt, t) })}</span>
                <div className="flex items-center gap-0.5">
                  {!profile.active ? (
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" loading={busy === `activate:${profile.id}`} onClick={() => { void activate(profile); }}>{t('common.enable')}</Button>
                  ) : null}
                  {profile.source === 'url' ? (
                    <>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => openUserAgent(profile)}>UA</Button>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" loading={busy === `update:${profile.id}`} onClick={() => { void update(profile); }}>{t('common.update')}</Button>
                    </>
                  ) : null}
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" icon={<Eye className="h-3 w-3" />} onClick={() => { void view(profile); }}>{t('profiles.view')}</Button>
                  <button
                    type="button"
                    title={t('profiles.deleteProfile')}
                    onClick={() => setDeleteTarget(profile)}
                    className="focus-ring flex h-7 w-7 items-center justify-center rounded-lg text-muted/70 transition hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => { if (!submitting) { setAddOpen(false); resetForm(); } }}
        title={t('profiles.addTitle')}
        description={t('profiles.addDesc')}
        footer={(
          <>
            <Button variant="ghost" size="sm" onClick={() => { setAddOpen(false); resetForm(); }} disabled={submitting}>{t('common.cancel')}</Button>
            <Button variant="primary" size="sm" loading={submitting} onClick={() => { void submit(); }}>{t('profiles.add')}</Button>
          </>
        )}
      >
        <div className="mb-4 inline-flex items-center gap-1 rounded-lg border border-line/10 bg-surface2 p-0.5">
          <button type="button" onClick={() => setTab('url')} className={cn('rounded-md px-3 py-1.5 text-[12px] font-medium transition', tab === 'url' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>{t('profiles.tabUrl')}</button>
          <button type="button" onClick={() => setTab('content')} className={cn('rounded-md px-3 py-1.5 text-[12px] font-medium transition', tab === 'content' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>{t('profiles.tabPaste')}</button>
        </div>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[12px] text-muted">{t('profiles.nameLabel')} <span className="text-muted/50">{t('profiles.nameOptional')}</span></span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('profiles.namePlaceholder')}
              className="focus-ring h-9 w-full rounded-lg border border-line/10 bg-surface2/80 px-3 text-sm text-ink placeholder:text-muted/50"
            />
          </label>
          {tab === 'url' ? (
            <>
            <label className="block">
              <span className="mb-1.5 block text-[12px] text-muted">{t('profiles.urlLabel')}</span>
              <input
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/subscribe?token=..."
                className="focus-ring h-9 w-full rounded-lg border border-line/10 bg-surface2/80 px-3 font-mono text-xs text-ink placeholder:text-muted/50"
                autoFocus
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted/60">{t('profiles.urlHint')}</p>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] text-muted">{t('profiles.uaLabel')}</span>
              <input
                value={userAgent}
                onChange={(event) => setUserAgent(event.target.value)}
                placeholder="clash.meta"
                className="focus-ring h-9 w-full rounded-lg border border-line/10 bg-surface2/80 px-3 font-mono text-xs text-ink placeholder:text-muted/50"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted/60">{t('profiles.uaHint')}</p>
            </label>
            </>
          ) : (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[12px] text-muted">{t('profiles.contentLabel')}</span>
                <div className="flex items-center gap-1">
                  <input ref={fileRef} type="file" accept=".yaml,.yml,.txt,text/yaml,text/plain" className="hidden" onChange={(event) => { void onFile(event.target.files?.[0]); }} />
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" icon={<FileUp className="h-3 w-3" />} onClick={() => fileRef.current?.click()}>{t('profiles.importFile')}</Button>
                </div>
              </div>
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                rows={12}
                placeholder={'proxies:\n  - name: node-1\n    type: ss\n    ...\nproxy-groups:\n  - name: Proxy\n    type: select\n    proxies: [node-1]\nrules:\n  - MATCH,Proxy'}
                className="focus-ring w-full resize-y rounded-lg border border-line/10 bg-surface2/80 p-3 font-mono text-[12px] leading-relaxed text-ink placeholder:text-muted/35 scrollbar-thin"
              />
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(uaTarget)}
        onClose={() => { if (!busy) setUaTarget(null); }}
        title={uaTarget ? `User-Agent · ${uaTarget.name}` : 'User-Agent'}
        description={t('profiles.uaModalDesc')}
        footer={(
          <>
            <Button variant="ghost" size="sm" onClick={() => setUaTarget(null)} disabled={Boolean(busy)}>取消</Button>
            <Button variant="primary" size="sm" loading={busy === `ua:${uaTarget?.id}`} onClick={() => { void saveUserAgent(); }}>保存</Button>
          </>
        )}
      >
        <div className="space-y-2">
          <input
            value={uaValue}
            onChange={(event) => setUaValue(event.target.value)}
            placeholder="clash.meta"
            className="focus-ring h-9 w-full rounded-lg border border-line/10 bg-surface2/80 px-3 font-mono text-xs text-ink placeholder:text-muted/50"
            autoFocus
          />
          <div className="flex flex-wrap gap-1.5">
            {['clash.meta', 'clash.meta/alpha', 'mihomo/1.19.34', 'ClashforWindows/0.19.23', 'Clash-Verge/2.0.0'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setUaValue(preset)}
                className={cn('rounded-md border border-line/10 px-2 py-1 text-[10px] text-muted transition hover:border-accent/25 hover:text-ink', uaValue === preset && 'border-accent/40 text-ink')}
              >{preset}</button>
            ))}
          </div>
          <p className="text-[10px] text-muted/60">部分机场按 UA 返回内容不同：返回完整 YAML 用 clash.meta，只给裸节点列表时可换机场识别的客户端 UA。</p>
        </div>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? t('profiles.viewProfile', { name: viewing.name }) : t('profiles.viewTitle')}
        description={viewing ? t('profiles.viewMeta', { time: formatDate(viewing.updatedAt), count: viewing.proxyCount }) : undefined}
        size="lg"
        footer={(
          <>
            <Button variant="ghost" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={download} disabled={!viewContent}>下载 YAML</Button>
            <Button variant="secondary" size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => { await navigator.clipboard.writeText(viewContent); toast(t('profiles.copied'), 'success'); }} disabled={!viewContent}>复制全部</Button>
            <Button variant="primary" size="sm" onClick={() => setViewing(null)}>关闭</Button>
          </>
        )}
      >
        {viewLoading ? <div className="space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-64 w-full" /></div> : (
          <div className="relative">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] text-muted">{viewContent.split('\n').length} 行</span>
              <CopyButton text={viewContent} />
            </div>
            <pre className="scrollbar-thin max-h-[48vh] overflow-auto rounded-lg border border-line/8 bg-bg/60 p-3 font-mono text-[12px] leading-relaxed text-ink/80 prose-pre">{viewContent}</pre>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('profiles.deleteProfile')}
        message={deleteTarget ? t('profiles.deleteConfirm') : null}
        confirmText={t('common.delete')}
        danger
        pending={busy === `delete:${deleteTarget?.id}`}
        onClose={() => { if (!busy) setDeleteTarget(null); }}
        onConfirm={() => { void remove(); }}
      />
    </div>
  );
}
