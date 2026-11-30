import { ArrowRight, RefreshCw, ServerCrash, ShieldAlert } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { useI18n } from '../context/I18nContext';

export function BootSplash() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-bg">
      <div className="relative">
        <div className="absolute inset-0 animate-ping rounded-2xl bg-accent/10" />
        <Logo size={64} className="relative animate-pulse-soft" />
      </div>
      <div className="text-center">
        <p className="text-sm font-medium tracking-wide text-ink">{t('boot.connecting')}</p>
        <p className="mt-1 text-[12px] text-muted">{t('boot.loadingCore')}</p>
      </div>
    </div>
  );
}

export function BootError({ message, onRetry, pending }: { message: string; onRetry: () => void; pending?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-5">
      <div className="card w-full max-w-md p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-danger/15 bg-danger/8 text-danger">
          <ServerCrash className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-base font-semibold text-ink">{t('boot.unavailable')}</h1>
        <p className="mt-2 break-words text-xs leading-relaxed text-muted">{message}</p>
        <Button variant="primary" className="mt-5" icon={<RefreshCw className="h-4 w-4" />} loading={pending} onClick={onRetry}>{t('boot.reconnect')}</Button>
        <p className="mt-4 text-[11px] leading-relaxed text-muted/60">{t('boot.unavailableHint')}</p>
      </div>
    </div>
  );
}

export function DeniedPage() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-5">
      <div className="card w-full max-w-md p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-warning/15 bg-warning/8 text-warning">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-base font-semibold text-ink">{t('boot.denied')}</h1>
        <p className="mt-2 text-xs leading-relaxed text-muted">{t('boot.deniedHint')}</p>
        <a href="/" className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline">
          {t('boot.backToDesktop')} <ArrowRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

export function CoreUnavailable({ message, onRetry, pending }: { message: string; onRetry: () => void; pending?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="card flex flex-col items-center p-5 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-danger/15 bg-danger/8 text-danger">
        <ServerCrash className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-medium text-ink">{t('boot.coreUnavailable')}</p>
      <p className="mt-1 max-w-sm break-words text-[12px] leading-relaxed text-muted">{message}</p>
      <Button variant="secondary" size="sm" className="mt-3" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={pending} onClick={onRetry}>{t('boot.retryStart')}</Button>
    </div>
  );
}
