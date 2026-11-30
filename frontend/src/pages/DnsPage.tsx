import { useEffect, useState } from 'react';
import { CheckCircle2, Database, Globe, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { Badge, Button, Card, Skeleton, Switch } from '../components/ui';
import { cn } from '../lib/cn';
import { useI18n } from '../context/I18nContext';

interface DnsSettings {
  dnsOverride: boolean;
  dnsPort: number;
  dnsNameserver: string;
  dnsFallback: string;
  dnsDefaultNameserver: string;
  dnsEnhancedMode: 'fake-ip' | 'redir-host' | 'normal';
  dnsFakeIpRange: string;
  dnsFakeIpFilter: string;
  dnsUseHosts: boolean;
  dnsRespectRules: boolean;
  dnsHosts: string;
}

const ENHANCED_MODES: Array<{ value: DnsSettings['dnsEnhancedMode']; labelKey: string; descKey: string }> = [
  { value: 'fake-ip', labelKey: 'dns.modeFakeIp', descKey: 'dns.modeFakeIpDesc' },
  { value: 'redir-host', labelKey: 'dns.modeRedirHost', descKey: 'dns.modeRedirHostDesc' },
  { value: 'normal', labelKey: 'dns.modeNormal', descKey: 'dns.modeOff' },
];

function Row({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/6 py-3.5 last:border-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-ink">{title}</div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const inputClass = 'focus-ring h-9 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50';
const areaClass = 'focus-ring w-full resize-y rounded-lg border border-line/10 bg-surface2 px-3 py-2 mono text-[11px] leading-relaxed text-ink placeholder:text-muted/40';

export function DnsPage() {
  const { refreshStatus } = useApp();
  const { toast } = useToast();
  const { t } = useI18n();
  const [form, setForm] = useState<DnsSettings | null>(null);
  const [saved, setSaved] = useState<DnsSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.get<{ settings: DnsSettings }>('dns/settings')
      .then((data) => {
        if (cancelled) return;
        setForm(data.settings);
        setSaved(data.settings);
      })
      .catch((error) => { if (!cancelled) toast(error instanceof Error ? error.message : t('dns.loadFailed'), 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [toast]);

  const dirty = Boolean(form && saved && JSON.stringify(form) !== JSON.stringify(saved));

  const patch = <K extends keyof DnsSettings>(key: K, value: DnsSettings[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setResult(null);
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const data = await api.patch<{ settings: DnsSettings }>('dns/settings', form, { timeoutMs: 120000 });
      setForm(data.settings);
      setSaved(data.settings);
      setResult({ ok: true, message: t('dns.saved') });
      await refreshStatus();
      toast(t('dns.saved'), 'success');
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : t('dns.saveFailed') });
      toast(error instanceof Error ? error.message : t('dns.saveFailedToast'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10" />
        <Skeleton className="h-[420px]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">{t('dns.pageIntro')}</p>
        <div className="flex items-center gap-2">
          {dirty ? <Badge tone="warning">未保存</Badge> : null}
          <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!dirty || saving} onClick={() => { if (saved) { setForm(saved); setResult(null); } }}>{t('rules.restore')}</Button>
          <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={saving} disabled={!dirty} onClick={() => { void save(); }}>{t('dns.saveApply')}</Button>
        </div>
      </div>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <Globe className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">{t('dns.overrideTitle')}</h3>
          <Badge tone={form.dnsOverride ? 'accent' : 'neutral'}>{form.dnsOverride ? t('dns.enabled') : t('dns.fromSubscription')}</Badge>
        </div>
        <div className="pt-1">
          <Row title={t('dns.enableOverride')} description={t('dns.enableOverrideDesc')}>
            <Switch checked={form.dnsOverride} onChange={(value) => patch('dnsOverride', value)} label={t('dns.enableOverride')} />
          </Row>
          <Row title={t('dns.port')} description={t('dns.portDesc')}>
            <input
              type="number"
              min={1024}
              max={65535}
              value={form.dnsPort}
              onChange={(event) => patch('dnsPort', Number(event.target.value))}
              className={cn(inputClass, 'w-24 text-right tabular')}
            />
          </Row>
          <Row title={t('dns.nameserver')} description={t('dns.nameserverDesc')}>
            <input
              value={form.dnsNameserver}
              onChange={(event) => patch('dnsNameserver', event.target.value)}
              placeholder="https://doh.pub/dns-query, 223.5.5.5"
              className={cn(inputClass, 'w-[300px] max-w-full')}
            />
          </Row>
          <Row title={t('dns.fallback')} description={t('dns.fallbackDesc')}>
            <input
              value={form.dnsFallback}
              onChange={(event) => patch('dnsFallback', event.target.value)}
              placeholder="https://cloudflare-dns.com/dns-query, 8.8.8.8"
              className={cn(inputClass, 'w-[300px] max-w-full')}
            />
          </Row>
          <Row title={t('dns.defaultNameserver')} description={t('dns.defaultNameserverDesc')}>
            <input
              value={form.dnsDefaultNameserver}
              onChange={(event) => patch('dnsDefaultNameserver', event.target.value)}
              placeholder="223.5.5.5, 119.29.29.29"
              className={cn(inputClass, 'w-[300px] max-w-full')}
            />
          </Row>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <Database className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">{t('dns.modeTitle')}</h3>
        </div>
        <div className="space-y-2 pt-3">
          {ENHANCED_MODES.map((mode) => (
            <label
              key={mode.value}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition',
                form.dnsEnhancedMode === mode.value ? 'border-accent/30 bg-accent/5' : 'border-line/10 hover:border-line/20',
              )}
            >
              <input
                type="radio"
                name="dns-enhanced-mode"
                checked={form.dnsEnhancedMode === mode.value}
                onChange={() => patch('dnsEnhancedMode', mode.value)}
                disabled={!form.dnsOverride}
                className="mt-0.5 h-3.5 w-3.5 accent-[rgb(var(--accent))]"
              />
              <span className="min-w-0">
                <span className="block text-[12px] font-medium text-ink">{t(mode.labelKey)}</span>
                <span className="mt-0.5 block text-[11px] text-muted">{t(mode.descKey)}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="pt-2">
          <Row title={t('dns.fakeIpRange')} description={t('dns.fakeIpRangeDesc')}>
            <input
              value={form.dnsFakeIpRange}
              onChange={(event) => patch('dnsFakeIpRange', event.target.value)}
              disabled={!form.dnsOverride || form.dnsEnhancedMode !== 'fake-ip'}
              placeholder="198.18.0.1/16"
              className={cn(inputClass, 'w-40 disabled:opacity-50')}
            />
          </Row>
          <Row title={t('dns.hostsToggle')} description={t('dns.hostsToggleDesc')}>
            <Switch checked={form.dnsUseHosts} onChange={(value) => patch('dnsUseHosts', value)} label={t('dns.enableHosts')} />
          </Row>
          <Row title={t('dns.respectRules')} description={t('dns.respectRulesDesc')}>
            <Switch checked={form.dnsRespectRules} onChange={(value) => patch('dnsRespectRules', value)} label={t('dns.respectRules')} />
          </Row>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <ShieldAlert className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">{t('dns.fakeIpFilter')}</h3>
          <span className="text-[10px] text-muted/60">{t('dns.fakeIpFilterHint')}</span>
        </div>
        <div className="pt-3">
          <textarea
            value={form.dnsFakeIpFilter}
            onChange={(event) => patch('dnsFakeIpFilter', event.target.value)}
            rows={5}
            disabled={!form.dnsOverride || form.dnsEnhancedMode !== 'fake-ip'}
            placeholder={'+.lan\n+.local\n+.msftconnecttest.com'}
            className={cn(areaClass, 'disabled:opacity-50')}
          />
          <p className="mt-1.5 text-[10px] text-muted/60">{t('dns.fakeIpFilterNote')}</p>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <Database className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">{t('dns.hosts')}</h3>
        </div>
        <div className="pt-3">
          <textarea
            value={form.dnsHosts}
            onChange={(event) => patch('dnsHosts', event.target.value)}
            rows={6}
            disabled={!form.dnsOverride || !form.dnsUseHosts}
            placeholder={'router.lan 192.168.1.1\nnas.lan 192.168.1.2 192.168.1.3'}
            className={cn(areaClass, 'disabled:opacity-50')}
          />
          <p className="mt-1.5 text-[10px] text-muted/60">{t('dns.hostsNote')}</p>
        </div>
      </Card>

      {result ? (
        <Card className={cn(result.ok ? 'border-success/25' : 'border-danger/25')}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className={cn('h-4 w-4', result.ok ? 'text-success' : 'text-danger')} />
            <span className="text-[12px] font-medium text-ink">{result.ok ? t('dns.applied') : t('dns.applyFailed')}</span>
          </div>
          <p className="mt-1.5 text-[11px] text-muted">{result.message}</p>
        </Card>
      ) : null}
    </div>
  );
}
