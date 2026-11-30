import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, FileCode2, Globe, Layers, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui';
import { cn } from '../lib/cn';
import type { Profile } from '../types';

interface OverrideEntry {
  overrideYaml: string;
  prependProxies: string;
  appendProxies: string;
  prependProxyGroups: string;
  appendProxyGroups: string;
  prependRules: string;
  appendRules: string;
}

type OverrideField = keyof OverrideEntry;

const FIELDS: Array<{ key: OverrideField; title: string; description: string; placeholder: string; rows: number }> = [
  {
    key: 'prependRules',
    title: '前置规则',
    description: '插入到订阅规则最前面，在 MATCH 之前生效。',
    placeholder: '- DOMAIN-SUFFIX,example.com,PROXY\n- IP-CIDR,1.2.3.0/24,DIRECT,no-resolve',
    rows: 4,
  },
  {
    key: 'appendRules',
    title: '后置规则',
    description: '追加到订阅规则最后；如果已有 MATCH，后面的规则不会命中。',
    placeholder: '- DOMAIN-SUFFIX,corp.lan,DIRECT',
    rows: 3,
  },
  {
    key: 'prependProxies',
    title: '前置节点',
    description: '追加自建节点，放在订阅节点之前。',
    placeholder: '- {name: my-node, type: ss, server: example.com, port: 8388, cipher: aes-128-gcm, password: x}',
    rows: 3,
  },
  {
    key: 'prependProxyGroups',
    title: '前置策略组',
    description: '添加自己的策略组，可引用订阅节点和自定义节点。',
    placeholder: '- name: 自建\n  type: select\n  proxies: [my-node, DIRECT]',
    rows: 4,
  },
  {
    key: 'overrideYaml',
    title: '覆写配置',
    description: '整段 YAML 深度合并；对象递归合并，proxies / rules 等数组会追加。',
    placeholder: 'dns:\n  enhanced-mode: fake-ip\n  nameserver: [223.5.5.5]\ntun:\n  mtu: 9000',
    rows: 6,
  },
];

function emptyEntry(): OverrideEntry {
  return FIELDS.reduce((acc, field) => ({ ...acc, [field.key]: '' }), {} as OverrideEntry);
}

function normalize(raw: Partial<OverrideEntry> | null | undefined): OverrideEntry {
  const entry = emptyEntry();
  if (!raw) return entry;
  for (const field of FIELDS) {
    const value = raw[field.key];
    if (typeof value === 'string') entry[field.key] = value;
  }
  return entry;
}

function changedCount(entry: OverrideEntry) {
  return FIELDS.filter((field) => entry[field.key].trim()).length;
}

export function OverridesPage() {
  const { refreshStatus } = useApp();
  const { toast } = useToast();
  const profiles = usePolling<{ profiles: Profile[] }>(() => api.get('profiles'), 0);
  const [scope, setScope] = useState<'global' | 'profile'>('global');
  const [globalEntry, setGlobalEntry] = useState<OverrideEntry>(emptyEntry());
  const [globalSaved, setGlobalSaved] = useState<OverrideEntry>(emptyEntry());
  const [profileEntry, setProfileEntry] = useState<OverrideEntry>(emptyEntry());
  const [profileSaved, setProfileSaved] = useState<OverrideEntry>(emptyEntry());
  const [profileId, setProfileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'validate' | 'save' | null>(null);
  const [result, setResult] = useState<{ ok: boolean; output: string } | null>(null);
  const [openFields, setOpenFields] = useState<Record<string, boolean>>({ prependRules: true });

  const activeProfile = useMemo(
    () => (profiles.data?.profiles ?? []).find((item) => item.id === profileId) ?? null,
    [profiles.data, profileId],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get<{ global: OverrideEntry; profile: OverrideEntry | null; profileId: string | null }>('overrides')
      .then((data) => {
        if (cancelled) return;
        const global = normalize(data.global);
        const profile = normalize(data.profile);
        setGlobalEntry(global);
        setGlobalSaved(global);
        setProfileEntry(profile);
        setProfileSaved(profile);
        setProfileId(data.profileId);
      })
      .catch((error) => { if (!cancelled) toast(error instanceof Error ? error.message : '读取覆写配置失败', 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [toast]);

  const entry = scope === 'global' ? globalEntry : profileEntry;
  const savedEntry = scope === 'global' ? globalSaved : profileSaved;
  const dirty = JSON.stringify(entry) !== JSON.stringify(savedEntry);
  const hasProfile = Boolean(profileId);

  const patch = (key: OverrideField, value: string) => {
    if (scope === 'global') setGlobalEntry((prev) => ({ ...prev, [key]: value }));
    else setProfileEntry((prev) => ({ ...prev, [key]: value }));
    setResult(null);
  };

  const reset = () => {
    if (scope === 'global') setGlobalEntry(globalSaved);
    else setProfileEntry(profileSaved);
    setResult(null);
  };

  const validate = async (): Promise<boolean> => {
    setBusy('validate');
    try {
      const data = await api.post<{ ok: boolean; output: string }>('overrides/preview', { scope, patch: entry }, { timeoutMs: 60000 });
      setResult(data);
      toast(data.ok ? '覆写校验通过' : '覆写校验失败', data.ok ? 'success' : 'error');
      return data.ok;
    } catch (error) {
      toast(error instanceof Error ? error.message : '校验失败', 'error');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    try {
      const data = await api.put<{ saved: Partial<OverrideEntry> }>(`overrides/${scope}`, entry, { timeoutMs: 120000 });
      const next = normalize(data.saved);
      if (scope === 'global') {
        setGlobalEntry(next);
        setGlobalSaved(next);
      } else {
        setProfileEntry(next);
        setProfileSaved(next);
      }
      setResult({ ok: true, output: '已保存并应用' });
      await refreshStatus();
      toast('覆写配置已保存并应用', 'success');
    } catch (error) {
      setResult({ ok: false, output: error instanceof Error ? error.message : '保存失败' });
      toast(error instanceof Error ? error.message : '保存覆写失败', 'error');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10" />
        <Skeleton className="h-[480px]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">
          覆写独立保存，订阅更新后仍会重新合并。生效顺序：订阅 → 全局覆写 → 当前配置覆写 → 应用设置。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <Badge tone="warning">未保存</Badge> : null}
          <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!dirty || Boolean(busy)} onClick={reset}>还原</Button>
          <Button variant="secondary" size="sm" icon={<ShieldAlert className="h-3.5 w-3.5" />} loading={busy === 'validate'} disabled={Boolean(busy)} onClick={() => { void validate(); }}>校验</Button>
          <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={busy === 'save'} disabled={Boolean(busy) || !dirty} onClick={() => { void save(); }}>保存并应用</Button>
        </div>
      </div>

      <div className="flex items-center gap-0.5 self-start rounded-lg border border-line/10 bg-surface2 p-0.5">
        <button
          type="button"
          onClick={() => { setScope('global'); setResult(null); }}
          className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-medium transition', scope === 'global' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
        >
          <Globe className="h-3 w-3" />全局
          {changedCount(globalSaved) ? <span className="rounded bg-accent/15 px-1 text-[9px] text-accent">{changedCount(globalSaved)}</span> : null}
        </button>
        <button
          type="button"
          onClick={() => { setScope('profile'); setResult(null); }}
          disabled={!hasProfile}
          className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-medium transition disabled:opacity-40', scope === 'profile' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
        >
          <Layers className="h-3 w-3" />{activeProfile ? activeProfile.name : '当前配置'}
          {changedCount(profileSaved) ? <span className="rounded bg-accent/15 px-1 text-[9px] text-accent">{changedCount(profileSaved)}</span> : null}
        </button>
      </div>

      {!hasProfile ? (
        <Card>
          <EmptyState
            icon={<FileCode2 className="h-5 w-5" />}
            title="还没有启用配置"
            description="全局覆写会应用到任意订阅；启用一个配置后还可以为它单独添加覆写。"
          />
        </Card>
      ) : null}

      {scope === 'profile' && !hasProfile ? null : (
        <div className="space-y-3">
          {FIELDS.map((field) => {
            const open = Boolean(openFields[field.key]);
            const value = entry[field.key];
            const savedValue = savedEntry[field.key];
            const modified = value !== savedValue;
            return (
              <Card key={field.key} padded={false} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFields((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                  className="flex w-full items-center gap-2 px-4 py-3 text-left transition hover:bg-surface2/40"
                >
                  <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted transition', !open && '-rotate-90')} />
                  <span className="text-[12px] font-medium text-ink">{field.title}</span>
                  {modified ? <Badge tone="warning">已修改</Badge> : null}
                  {value.trim() ? <span className="rounded bg-surface2 px-1.5 py-0.5 text-[9px] text-muted">{value.split('\n').length} 行</span> : null}
                  <span className="ml-auto hidden max-w-[420px] truncate text-[10px] text-muted/60 sm:block">{field.description}</span>
                </button>
                {open ? (
                  <div className="border-t border-line/8 px-4 py-3">
                    <textarea
                      value={value}
                      onChange={(event) => patch(field.key, event.target.value)}
                      rows={field.rows}
                      placeholder={field.placeholder}
                      spellCheck={false}
                      className="focus-ring w-full resize-y rounded-lg border border-line/10 bg-surface2 px-3 py-2 mono text-[11px] leading-relaxed text-ink placeholder:text-muted/40"
                    />
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      {result ? (
        <Card className={cn(result.ok ? 'border-success/25' : 'border-danger/25')}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className={cn('h-4 w-4', result.ok ? 'text-success' : 'text-danger')} />
            <span className="text-[12px] font-medium text-ink">{result.ok ? '校验通过' : '校验失败'}</span>
          </div>
          {result.output ? (
            <pre className="mt-2 max-h-[220px] overflow-auto rounded-lg bg-surface2/60 p-3 mono text-[10px] leading-relaxed text-muted">{result.output}</pre>
          ) : null}
        </Card>
      ) : null}

      <p className="px-1 text-[10px] text-muted/50">
        覆写只影响最终运行配置，不会改动订阅文件本身。需要临时看效果可以直接用「配置」页预览最终 YAML。
      </p>
    </div>
  );
}
