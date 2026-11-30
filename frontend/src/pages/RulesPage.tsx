import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Database, FileCode2, ListFilter, RefreshCw, RotateCcw, Route, Save, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { Badge, Button, Card, EmptyState, Modal, SearchInput, Skeleton } from '../components/ui';
import { cn } from '../lib/cn';
import { formatDate } from '../lib/format';
import type { Rule, RuleProvider } from '../types';
import { useI18n } from '../context/I18nContext';

const RULE_TONE: Record<string, 'accent' | 'info' | 'warning' | 'danger' | 'neutral'> = {
  Domain: 'accent',
  DomainSuffix: 'accent',
  DomainKeyword: 'accent',
  DomainRegex: 'accent',
  GeoSite: 'info',
  GeoIP: 'info',
  IPCIDR: 'info',
  SrcIPCIDR: 'info',
  IPASN: 'info',
  Process: 'warning',
  ProcessPath: 'warning',
  RuleSet: 'neutral',
  Match: 'danger',
};

const RULE_LABEL: Record<string, string> = {
  Domain: 'DOMAIN',
  DomainSuffix: 'SUFFIX',
  DomainKeyword: 'KEYWORD',
  DomainRegex: 'REGEX',
  GeoSite: 'GEOSITE',
  GeoIP: 'GEOIP',
  IPCIDR: 'IP-CIDR',
  SrcIPCIDR: 'SRC-IP',
  IPASN: 'IP-ASN',
  Process: 'PROCESS',
  ProcessPath: 'PROC-PATH',
  RuleSet: 'RULE-SET',
  Match: 'MATCH',
};

export function RulesPage() {
  const { status, refreshStatus } = useApp();
  const { toast } = useToast();
  const { t } = useI18n();
  const rules = usePolling<{ rules: Rule[] }>(() => api.get('rules'), 0);
  const ruleProviders = usePolling<{ providers: RuleProvider[] }>(() => api.get('rule-providers'), 0);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [limit, setLimit] = useState(300);
  const [providerBusy, setProviderBusy] = useState<string | null>(null);
  const [customRules, setCustomRules] = useState(status?.settings.customRules ?? '');
  const [rulesSaving, setRulesSaving] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [ruleBusy, setRuleBusy] = useState<number | null>(null);

  const items = rules.data?.rules ?? [];
  const filtered = useMemo(() => {
    const needle = deferred.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((rule) => (
      rule.type.toLowerCase().includes(needle)
      || rule.payload.toLowerCase().includes(needle)
      || rule.proxy.toLowerCase().includes(needle)
    ));
  }, [items, deferred]);
  const visible = filtered.slice(0, limit);
  const hits = items.reduce((total, rule) => total + (rule.extra?.hitCount ?? 0), 0);
  const running = status?.core.state === 'running';
  const providers = ruleProviders.data?.providers ?? [];
  const savedRules = status?.settings.customRules ?? '';
  const rulesDirty = customRules !== savedRules;

  useEffect(() => {
    setCustomRules(savedRules);
  }, [savedRules]);

  const saveCustomRules = async () => {
    setRulesSaving(true);
    try {
      await api.patch('settings', { customRules }, { timeoutMs: 120000 });
      await refreshStatus();
      setCustomOpen(false);
      toast(t('rules.saved'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('rules.saveFailed'), 'error');
    } finally {
      setRulesSaving(false);
    }
  };

  const toggleRule = async (rule: Rule) => {
    setRuleBusy(rule.index);
    try {
      await api.patch('rules/disable', { [rule.index]: !rule.extra?.disabled }, { timeoutMs: 15000 });
      await rules.refresh();
      toast(rule.extra?.disabled ? t('rules.ruleEnabled') : t('rules.ruleDisabled'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('rules.toggleFailed'), 'error');
    } finally {
      setRuleBusy(null);
    }
  };

  const updateProvider = async (name: string) => {
    setProviderBusy(name);
    try {
      await api.post('rule-providers/update', { name }, { timeoutMs: 90000 });
      await Promise.all([ruleProviders.refresh(), rules.refresh()]);
      toast(t('rules.ruleSetUpdated'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('rules.ruleSetUpdateFailed'), 'error');
    } finally {
      setProviderBusy(null);
    }
  };

  const updateAllProviders = async () => {
    setProviderBusy('__all__');
    try {
      await api.post('rule-providers/update-all', undefined, { timeoutMs: 300000 });
      await Promise.all([ruleProviders.refresh(), rules.refresh()]);
      toast(t('rules.allRuleSetsUpdated'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('rules.ruleSetUpdateFailed'), 'error');
    } finally {
      setProviderBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput value={query} onChange={setQuery} placeholder={t('rules.searchPlaceholder')} className="w-full sm:w-[340px]" />
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[11px] text-muted md:inline">{t('rules.countAndHits', { count: items.length, hits })}</span>
          <Button variant="ghost" size="sm" icon={<FileCode2 className="h-3.5 w-3.5" />} onClick={() => setCustomOpen(true)}>
            {t('rules.customRules')}{rulesDirty ? <span className="ml-1 h-1.5 w-1.5 rounded-full bg-warning" /> : null}
          </Button>
          <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={rules.refreshing} onClick={() => { void rules.refresh(); }}>{t('common.refresh')}</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('rules.totalRules')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{items.length}</div></Card>
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('rules.filtered')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{filtered.length}</div></Card>
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('rules.hitCount')}</div><div className="mt-1.5 text-xl font-semibold text-ink tabular">{hits}</div></Card>
        <Card className="!p-4"><div className="text-[11px] uppercase tracking-[0.14em] text-muted">{t('rules.finalRule')}</div><div className="mt-1.5 text-xl font-semibold text-ink">{items.some((rule) => rule.type === 'Match') ? 'MATCH' : t('rules.defaultRule')}</div></Card>
      </div>

      {!running ? (
        <div className="rounded-xl border border-danger/15 bg-danger/6 px-4 py-3 text-xs text-danger">{t('rules.coreNotRunning')}</div>
      ) : null}

      <Card padded={false} className="overflow-hidden">
        {rules.loading && !rules.data ? (
          <div className="space-y-2 p-4">{[1, 2, 3, 4, 5, 6].map((key) => <Skeleton key={key} className="h-10" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={query ? <SearchX className="h-5 w-5" /> : <Route className="h-5 w-5" />}
            title={query ? t('rules.noMatch') : t('rules.noRules')}
            description={query ? t('rules.noMatchHint', { query }) : t('rules.noRulesHint')}
            action={query ? <Button variant="secondary" size="sm" onClick={() => setQuery('')}>{t('rules.clearSearch')}</Button> : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line/8 text-[10px] uppercase tracking-[0.14em] text-muted/70">
                    <th className="w-14 px-4 py-2.5 font-medium">#</th>
                    <th className="w-32 px-3 py-2.5 font-medium">{t('rules.colType')}</th>
                    <th className="px-3 py-2.5 font-medium">{t('rules.colPayload')}</th>
                    <th className="w-56 px-3 py-2.5 font-medium">{t('rules.colProxy')}</th>
                    <th className="w-16 px-3 py-2.5 text-center font-medium">{t('rules.colEnabled')}</th>
                    <th className="w-24 px-3 py-2.5 text-right font-medium">{t('rules.colHits')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((rule) => (
                    <tr key={rule.index} className={cn('border-b border-line/5 transition hover:bg-surface2/40', rule.extra?.disabled && 'opacity-50')}>
                      <td className="px-4 py-2.5 mono text-[10px] text-muted/50">{String(rule.index + 1).padStart(3, '0')}</td>
                      <td className="px-3 py-2.5"><Badge tone={RULE_TONE[rule.type] ?? 'neutral'}>{RULE_LABEL[rule.type] ?? rule.type.toUpperCase()}</Badge></td>
                      <td className="max-w-[360px] px-3 py-2.5"><span className="mono block truncate text-[11px] text-ink/85" title={rule.payload}>{rule.payload || '—'}</span></td>
                      <td className="px-3 py-2.5"><span className="flex items-center gap-1.5 text-[11px] text-muted"><ArrowRight className="h-3 w-3 text-muted/40" /><span className="truncate text-ink/80">{rule.proxy}</span></span></td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={!rule.extra?.disabled}
                          disabled={!running || ruleBusy === rule.index}
                          onChange={() => { void toggleRule(rule); }}
                          className="h-4 w-4 accent-[rgb(var(--accent))]"
                          title={rule.extra?.disabled ? t('rules.enableRule') : t('rules.disableRule')}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right mono text-[11px] text-muted tabular">{rule.extra?.hitCount ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line/5 md:hidden">
              {visible.map((rule) => (
                <div key={rule.index} className={cn('flex items-start gap-2.5 px-4 py-3', rule.extra?.disabled && 'opacity-50')}>
                  <span className="mono w-8 shrink-0 pt-0.5 text-[10px] text-muted/50">{String(rule.index + 1).padStart(3, '0')}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={RULE_TONE[rule.type] ?? 'neutral'}>{RULE_LABEL[rule.type] ?? rule.type}</Badge>
                      <span className="mono truncate text-[11px] text-ink/80">{rule.payload || '—'}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-muted"><span>{t('rules.colProxy')}</span><ArrowRight className="h-2.5 w-2.5" /><span className="truncate text-ink/70">{rule.proxy}</span></div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <input
                      type="checkbox"
                      checked={!rule.extra?.disabled}
                      disabled={!running || ruleBusy === rule.index}
                      onChange={() => { void toggleRule(rule); }}
                      className="h-4 w-4 accent-[rgb(var(--accent))]"
                      title={rule.extra?.disabled ? t('rules.enableRule') : t('rules.disableRule')}
                    />
                    <span className="mono text-[10px] text-muted/50">{rule.extra?.hitCount ?? 0}</span>
                  </div>
                </div>
              ))}
            </div>
            {filtered.length > visible.length ? (
              <div className="border-t border-line/8 p-3 text-center"><Button variant="secondary" size="sm" onClick={() => setLimit((value) => value + 300)}>{t('rules.showMore', { count: filtered.length - visible.length })}</Button></div>
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Database className="h-4 w-4 text-accent" />{t('rules.ruleSets')}</h3>
            <p className="mt-0.5 text-[12px] text-muted">{t('rules.ruleSetsDesc')}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted">{t('rules.ruleSetCount', { count: providers.length })}</span>
            <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={providerBusy === '__all__'} disabled={!running || providers.length === 0} onClick={() => { void updateAllProviders(); }}>{t('profiles.updateAll')}</Button>
          </div>
        </div>
        {providers.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line/10 px-4 py-6 text-center text-[12px] text-muted">{t('rules.noRuleSets')}</p>
        ) : (
          <div className="mt-3 divide-y divide-line/5">
            {providers.map((provider) => (
              <div key={provider.name} className="flex items-center gap-3 py-2.5">
                <Badge tone="neutral">{provider.behavior || provider.type}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-ink">{provider.name}</div>
                  <div className="mt-0.5 text-[10px] text-muted/60">{t('rules.ruleSetMeta', { count: provider.ruleCount, time: provider.updatedAt ? formatDate(provider.updatedAt) : t('rules.neverUpdated') })}</div>
                </div>
                <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3 w-3" />} loading={providerBusy === provider.name} disabled={!running || Boolean(providerBusy)} onClick={() => { void updateProvider(provider.name); }}>{t('common.update')}</Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="flex items-center justify-between px-1 text-[11px] text-muted/50">
        <span className="flex items-center gap-1.5"><ListFilter className="h-3 w-3" /> {t('rules.footer')}</span>
        <Link to="/proxies" className={cn('flex items-center gap-1 hover:text-accent', !running && 'pointer-events-none opacity-40')}>{t('rules.goProxies')} <ArrowRight className="h-3 w-3" /></Link>
      </div>
      <Modal
        open={customOpen}
        onClose={() => { if (!rulesSaving) setCustomOpen(false); }}
        title={t('rules.customTitle')}
        description={t('rules.customDesc')}
        footer={(
          <>
            <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!rulesDirty || rulesSaving} onClick={() => setCustomRules(savedRules)}>{t('rules.restore')}</Button>
            <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={rulesSaving} disabled={!rulesDirty} onClick={() => { void saveCustomRules(); }}>{t('common.save')}</Button>
          </>
        )}
      >
        <div>
          <p className="text-[11px] leading-relaxed text-muted">
            {t('rules.customExample')}
            <code className="mono ml-1 rounded bg-surface2 px-1 py-0.5 text-[10px] text-ink">DOMAIN-SUFFIX,example.com,PROXY</code>
          </p>
          <textarea
            value={customRules}
            onChange={(event) => setCustomRules(event.target.value)}
            rows={10}
            placeholder={'DOMAIN-SUFFIX,example.com,PROXY\nIP-CIDR,1.2.3.0/24,DIRECT,no-resolve'}
            className="focus-ring mt-2 w-full resize-y rounded-lg border border-line/10 bg-surface2 px-3 py-2 mono text-[11px] leading-relaxed text-ink placeholder:text-muted/40"
          />
          <p className="mt-1.5 text-[10px] text-muted/60">{t('rules.customHint')}</p>
        </div>
      </Modal>

    </div>
  );
}
