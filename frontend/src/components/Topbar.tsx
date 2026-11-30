import { useLocation } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Globe2, ListFilter, Menu, MinusCircle, Settings2 } from 'lucide-react';
import { pageMeta } from '../lib/nav';
import { useApp } from '../context/AppContext';
import { formatRate, initialOf } from '../lib/format';
import { Mode } from '../types';
import { Segmented, StatusDot } from './ui';
import { cn } from '../lib/cn';
import { useI18n } from '../context/I18nContext';

export function Topbar({ onOpenMobile }: { onOpenMobile: () => void }) {
  const location = useLocation();
  const meta = pageMeta(location.pathname);
  const { t } = useI18n();
  const { status, traffic, me, setMode, modePending, statusError } = useApp();
  const coreState = status?.core.state ?? 'starting';
  const running = coreState === 'running';
  const tone = coreState === 'running' ? 'success' : coreState === 'error' ? 'danger' : 'warning';

  return (
    <header className="flex h-[56px] shrink-0 items-center gap-3 border-b border-line/8 bg-surface px-4 sm:px-5">
      <button
        type="button"
        onClick={onOpenMobile}
        className="-ml-1 flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-surface2 hover:text-ink lg:hidden"
        aria-label={t('topbar.openMenu')}
      >
        <Menu className="h-4.5 w-4.5" />
      </button>

      <h1 className="min-w-0 truncate text-[17px] font-semibold tracking-tight text-ink">{t(meta.labelKey)}</h1>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-3 text-[12px] text-muted md:flex">
          <span className="flex items-center gap-1">
            <ArrowUpRight className="h-3 w-3 text-accent" />
            <span className="tabular text-ink/80">{formatRate(traffic?.up ?? 0)}</span>
          </span>
          <span className="flex items-center gap-1">
            <ArrowDownLeft className="h-3 w-3 text-[rgb(var(--chart-down))]" />
            <span className="tabular text-ink/80">{formatRate(traffic?.down ?? 0)}</span>
          </span>
        </div>

        {location.pathname === '/' ? (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('momo:overview-cards'))}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-line/10 bg-surface2 px-2.5 text-[11px] font-medium text-muted transition hover:border-accent/20 hover:text-ink"
            title={t('topbar.selectCards')}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('topbar.cards')}</span>
          </button>
        ) : null}

        <Segmented<Mode>
          size="sm"
          value={status?.settings.mode ?? 'rule'}
          disabled={!running || Boolean(modePending)}
          onChange={(mode) => { void setMode(mode); }}
          options={[
            { value: 'rule', label: t('mode.rule'), icon: <ListFilter className="h-3 w-3" /> },
            { value: 'global', label: t('mode.global'), icon: <Globe2 className="h-3 w-3" /> },
            { value: 'direct', label: t('mode.direct'), icon: <MinusCircle className="h-3 w-3" /> },
          ]}
        />

        <div
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px]',
            coreState === 'running' && 'text-muted',
            coreState === 'error' && 'text-danger',
            !['running', 'error'].includes(coreState) && 'text-warning',
          )}
          title={status?.core.lastError ?? undefined}
        >
          <StatusDot tone={tone} pulse={coreState === 'running' || coreState === 'starting' || coreState === 'restarting'} />
          <span className="hidden sm:inline">{modePending ? t('topbar.switching') : t(`core.${coreState}`)}</span>
          {statusError ? <span className="hidden sm:inline text-warning">· {t('topbar.offline')}</span> : null}
        </div>

        <div className="flex items-center gap-2 pl-1" title={me?.local ? t('topbar.localMode') : me?.username}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface3 text-[12px] font-medium text-ink/80">
            {initialOf(me?.username || 'M')}
          </span>
          <span className="hidden max-w-[110px] truncate text-[12px] text-muted sm:block">
            {me?.local ? t('topbar.localMode') : me?.username || 'admin'}
          </span>
        </div>
      </div>
    </header>
  );
}
