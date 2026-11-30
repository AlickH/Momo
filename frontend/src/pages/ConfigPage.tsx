import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Copy, Download, FileCode2, RotateCcw, Save, ShieldAlert, Wand2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui';
import { cn } from '../lib/cn';
import type { Profile } from '../types';

interface ValidateResult {
  ok: boolean;
  output: string;
}

export function ConfigPage() {
  const { status, refreshStatus } = useApp();
  const { toast } = useToast();
  const profiles = usePolling<{ profiles: Profile[] }>(() => api.get('profiles'), 0);
  const active = useMemo(
    () => (profiles.data?.profiles ?? []).find((item) => item.active) ?? status?.activeProfile ?? null,
    [profiles.data, status?.activeProfile],
  );

  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'validate' | 'save' | null>(null);
  const [result, setResult] = useState<ValidateResult | null>(null);

  useEffect(() => {
    if (!active) {
      setContent('');
      setSaved('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    api.get<{ content: string }>(`profiles/${active.id}/content`)
      .then((data) => {
        if (cancelled) return;
        setContent(data.content);
        setSaved(data.content);
        setResult(null);
      })
      .catch((error) => {
        if (!cancelled) toast(error instanceof Error ? error.message : '读取配置失败', 'error');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [active, toast]);

  const dirty = content !== saved;

  const validate = async (): Promise<boolean> => {
    setBusy('validate');
    try {
      const data = await api.post<ValidateResult>('config/validate', { content }, { timeoutMs: 60000 });
      setResult(data);
      toast(data.ok ? '配置校验通过' : '配置校验失败', data.ok ? 'success' : 'error');
      return data.ok;
    } catch (error) {
      toast(error instanceof Error ? error.message : '校验失败', 'error');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!active) return;
    setBusy('save');
    try {
      await api.put(`profiles/${active.id}/content`, { content }, { timeoutMs: 120000 });
      await Promise.all([profiles.refresh(), refreshStatus()]);
      setSaved(content);
      setResult({ ok: true, output: '' });
      toast('配置已保存并应用', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setBusy(null);
    }
  };

  const download = () => {
    if (!active || !content) return;
    const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${active.name.replace(/[\\/:*?"<>|]/g, '_')}.yaml`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };

  if (!active) {
    return (
      <Card>
        <EmptyState
          icon={<FileCode2 className="h-5 w-5" />}
          title="还没有启用配置"
          description="先在订阅页添加并启用一个配置，之后可以在这里直接编辑 YAML。"
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">
          直接编辑当前配置的原始 YAML。保存前会用 mihomo 校验，校验失败不会写入。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <Badge tone="warning">未保存</Badge> : null}
          <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!dirty || Boolean(busy)} onClick={() => setContent(saved)}>还原</Button>
          <Button variant="ghost" size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => { await navigator.clipboard.writeText(content); toast('已复制到剪贴板', 'success'); }}>复制</Button>
          <Button variant="ghost" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={download}>下载</Button>
          <Button variant="secondary" size="sm" icon={<ShieldAlert className="h-3.5 w-3.5" />} loading={busy === 'validate'} disabled={Boolean(busy)} onClick={() => { void validate(); }}>校验</Button>
          <Button variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={busy === 'save'} disabled={Boolean(busy) || !dirty} onClick={() => { void save(); }}>保存并应用</Button>
        </div>
      </div>

      <Card padded={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/8 px-4 py-2.5">
          <FileCode2 className="h-4 w-4 text-accent" />
          <span className="text-[12px] font-medium text-ink">{active.name}</span>
          <Badge tone="neutral">{active.source === 'url' ? '订阅链接' : '本地配置'}</Badge>
          <span className="text-[10px] text-muted/60">{content.split('\n').length} 行 · {new TextEncoder().encode(content).length} 字节</span>
          <span className="ml-auto flex items-center gap-1 text-[10px] text-muted/60"><Wand2 className="h-3 w-3" />保存后内核会热重载，失败自动回滚</span>
        </div>
        {loading ? (
          <div className="p-4"><Skeleton className="h-[520px]" /></div>
        ) : (
          <textarea
            value={content}
            onChange={(event) => { setContent(event.target.value); setResult(null); }}
            spellCheck={false}
            className="focus-ring block h-[560px] w-full resize-y border-0 bg-transparent px-4 py-3 mono text-[11px] leading-relaxed text-ink outline-none"
          />
        )}
      </Card>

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
        注意：订阅更新会覆盖这里的修改。需要长期保留的规则请写到「规则 → 自定义规则」。
      </p>
    </div>
  );
}
