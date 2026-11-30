import { useEffect, useState } from 'react';
import { CheckCircle2, Database, Globe, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { Badge, Button, Card, Skeleton, Switch } from '../components/ui';
import { cn } from '../lib/cn';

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

const ENHANCED_MODES: Array<{ value: DnsSettings['dnsEnhancedMode']; label: string; description: string }> = [
  { value: 'fake-ip', label: 'Fake-IP', description: '客户端拿到虚拟 IP，由 mihomo 按域名分流，兼容性最好。' },
  { value: 'redir-host', label: 'Redir-Host', description: '返回真实解析结果，部分应用需要，TUN 下可能变慢。' },
  { value: 'normal', label: 'Normal', description: '不做增强解析，直接返回上游结果。' },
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
      .catch((error) => { if (!cancelled) toast(error instanceof Error ? error.message : '读取 DNS 设置失败', 'error'); })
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
      setResult({ ok: true, message: 'DNS 配置已保存并应用' });
      await refreshStatus();
      toast('DNS 配置已保存并应用', 'success');
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : '保存失败' });
      toast(error instanceof Error ? error.message : '保存 DNS 配置失败', 'error');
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
        <p className="text-[12px] text-muted">保存前用 mihomo 校验，应用失败会自动回滚到上一份配置。</p>
        <div className="flex items-center gap-2">
          {dirty ? <Badge tone="warning">未保存</Badge> : null}
          <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!dirty || saving} onClick={() => { if (saved) { setForm(saved); setResult(null); } }}>还原</Button>
          <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={saving} disabled={!dirty} onClick={() => { void save(); }}>保存并应用</Button>
        </div>
      </div>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <Globe className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">DNS 覆盖</h3>
          <Badge tone={form.dnsOverride ? 'accent' : 'neutral'}>{form.dnsOverride ? '已启用' : '沿用订阅'}</Badge>
        </div>
        <div className="pt-1">
          <Row title="启用 DNS 覆盖" description="关闭时沿用订阅里的 dns 配置，只覆盖监听端口。">
            <Switch checked={form.dnsOverride} onChange={(value) => patch('dnsOverride', value)} label="启用 DNS 覆盖" />
          </Row>
          <Row title="监听端口" description="mihomo 内置 DNS 监听端口，使用 1024 以上端口避免权限问题。">
            <input
              type="number"
              min={1024}
              max={65535}
              value={form.dnsPort}
              onChange={(event) => patch('dnsPort', Number(event.target.value))}
              className={cn(inputClass, 'w-24 text-right tabular')}
            />
          </Row>
          <Row title="上游 DNS" description="主解析服务器，多个用逗号分隔。支持 DoH / DoT / 普通 UDP 地址。">
            <input
              value={form.dnsNameserver}
              onChange={(event) => patch('dnsNameserver', event.target.value)}
              placeholder="https://doh.pub/dns-query, 223.5.5.5"
              className={cn(inputClass, 'w-[300px] max-w-full')}
            />
          </Row>
          <Row title="回退 DNS" description="主 DNS 返回污染结果时使用的备用服务器。">
            <input
              value={form.dnsFallback}
              onChange={(event) => patch('dnsFallback', event.target.value)}
              placeholder="https://cloudflare-dns.com/dns-query, 8.8.8.8"
              className={cn(inputClass, 'w-[300px] max-w-full')}
            />
          </Row>
          <Row title="默认 DNS" description="解析 nameserver / fallback 里的域名时使用的纯 IP DNS。">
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
          <h3 className="text-sm font-semibold text-ink">解析模式</h3>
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
                <span className="block text-[12px] font-medium text-ink">{mode.label}</span>
                <span className="mt-0.5 block text-[11px] text-muted">{mode.description}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="pt-2">
          <Row title="Fake-IP 网段" description="Fake-IP 模式使用的虚拟网段，避免和局域网冲突。">
            <input
              value={form.dnsFakeIpRange}
              onChange={(event) => patch('dnsFakeIpRange', event.target.value)}
              disabled={!form.dnsOverride || form.dnsEnhancedMode !== 'fake-ip'}
              placeholder="198.18.0.1/16"
              className={cn(inputClass, 'w-40 disabled:opacity-50')}
            />
          </Row>
          <Row title="Hosts" description="格式：域名 空格 IP，一行一条；多个 IP 用空格分隔。">
            <Switch checked={form.dnsUseHosts} onChange={(value) => patch('dnsUseHosts', value)} label="启用 Hosts" />
          </Row>
          <Row title="遵循规则" description="解析 provider 域名时也走规则分流，适合订阅域名被墙的情况。">
            <Switch checked={form.dnsRespectRules} onChange={(value) => patch('dnsRespectRules', value)} label="遵循规则" />
          </Row>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <ShieldAlert className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">Fake-IP 过滤</h3>
          <span className="text-[10px] text-muted/60">不返回 Fake-IP 的域名</span>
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
          <p className="mt-1.5 text-[10px] text-muted/60">一行一条，支持 `+` 通配前缀和域名后缀匹配。</p>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2 border-b border-line/8 pb-3">
          <Database className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-ink">Hosts 映射</h3>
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
          <p className="mt-1.5 text-[10px] text-muted/60">一行一条，域名后跟一个或多个 IP；`#` 开头为注释。</p>
        </div>
      </Card>

      {result ? (
        <Card className={cn(result.ok ? 'border-success/25' : 'border-danger/25')}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className={cn('h-4 w-4', result.ok ? 'text-success' : 'text-danger')} />
            <span className="text-[12px] font-medium text-ink">{result.ok ? '已应用' : '应用失败'}</span>
          </div>
          <p className="mt-1.5 text-[11px] text-muted">{result.message}</p>
        </Card>
      ) : null}
    </div>
  );
}
