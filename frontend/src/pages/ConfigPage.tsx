import { useEffect, useState } from 'react';
import { Copy, Download, FileCode2, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui';
import { useI18n } from '../context/I18nContext';

export function ConfigPage() {
  const { status } = useApp();
  const { toast } = useToast();
  const { t } = useI18n();
  const [content, setContent] = useState('');
  const [masked, setMasked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const active = status?.activeProfile ?? null;

  const load = async (spinner: boolean) => {
    if (spinner) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await api.get<{ content: string; masked: boolean }>('config/runtime');
      setContent(data.content);
      setMasked(data.masked);
    } catch (error) {
      toast(error instanceof Error ? error.message : t('config.readFailed'), 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { void load(false); }, []);

  const download = () => {
    if (!content) return;
    const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'config.yaml';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };

  if (!active) {
    return (
      <Card>
        <EmptyState
          icon={<FileCode2 className="h-5 w-5" />}
          title={t('config.emptyTitle')}
          description={t('config.emptyDesc')}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">
          {t('config.intro')}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={refreshing} onClick={() => { void load(true); }}>{t('common.refresh')}</Button>
          <Button variant="ghost" size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => { await navigator.clipboard.writeText(content); toast(t('profiles.copied'), 'success'); }}>{t('common.copy')}</Button>
          <Button variant="secondary" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={download}>{t('common.download')}</Button>
        </div>
      </div>

      <Card padded={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/8 px-4 py-2.5">
          <FileCode2 className="h-4 w-4 text-accent" />
          <span className="text-[12px] font-medium text-ink">{active.name}</span>
          <Badge tone="neutral">{t('config.runtime')}</Badge>
          {masked ? <Badge tone="info">{t('config.masked')}</Badge> : null}
          <span className="text-[10px] text-muted/60">{t('config.meta', { lines: content.split('\n').length, bytes: new TextEncoder().encode(content).length })}</span>
        </div>
        {loading ? (
          <div className="p-4"><Skeleton className="h-[520px]" /></div>
        ) : (
          <pre className="max-h-[640px] overflow-auto px-4 py-3 mono text-[11px] leading-relaxed text-ink">{content}</pre>
        )}
      </Card>
    </div>
  );
}
