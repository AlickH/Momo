import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Layers,
  RefreshCw,
  SearchX,
  ServerCog,
  Star,
  Zap,
  Folder,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/cn';
import { formatDate, formatTimeAgo } from '../lib/format';
import { Badge, Button, Card, EmptyState, Modal, SearchInput, Skeleton } from '../components/ui';
import { DelayBadge } from '../components/DelayBadge';
import { LatencyBars } from '../components/LatencyBars';
import type { ProxiesData, Provider, ProxyGroup } from '../types';
import { useI18n } from '../context/I18nContext';

const DEFAULT_TEST_URL = 'http://www.gstatic.com/generate_204';
const CHUNK_SIZE = 200;
const BUILTIN_PROXIES = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'PASS-RULE', 'COMPATIBLE', 'GLOBAL']);

const groupTone = (type: string): 'accent' | 'info' | 'warning' | 'neutral' => {
  if (type === 'Selector') return 'accent';
  if (type === 'URLTest') return 'info';
  if (type === 'Fallback') return 'warning';
  return 'neutral';
};

function GroupCard({
  group,
  data,
  query,
  delays,
  testing,
  onTestGroup,
  onTestNode,
  onSelect,
  collapseSignal,
  latency,
  pinned,
  icon,
  sortMode,
  onTogglePin,
  onCycleIcon,
  t,
}: {
  group: ProxyGroup;
  data: ProxiesData;
  query: string;
  delays: Record<string, number>;
  testing: string | null;
  onTestGroup: (group: ProxyGroup) => void;
  onTestNode: (name: string) => void;
  onSelect: (group: ProxyGroup, name: string) => void;
  collapseSignal: number;
  latency: number[];
  pinned: boolean;
  sortMode: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
  icon: string;
  onTogglePin: (name: string) => void;
  onCycleIcon: (name: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [collapseSignal]);
  const normalized = query.trim().toLowerCase();
  const groupMatches = !normalized || group.name.toLowerCase().includes(normalized) || group.now.toLowerCase().includes(normalized);
  const nodes = group.all
    .map((name) => data.nodes[name])
    .filter((node): node is NonNullable<typeof node> => Boolean(node))
    .filter((node) => groupMatches || node.name.toLowerCase().includes(normalized));
  if (sortMode === 'delay') {
    const delayOf = (name: string) => {
      const value = delays[name] ?? data.nodes[name]?.delay ?? -1;
      return value > 0 ? value : Number.POSITIVE_INFINITY;
    };
    nodes.sort((a, b) => delayOf(a.name) - delayOf(b.name));
  } else if (sortMode === 'name') {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
  }
  const limited = !expanded && !normalized && nodes.length > 12 ? nodes.slice(0, 12) : nodes;
  const selectable = group.type === 'Selector' || group.type === 'Smart';
  const currentDelay = delays[group.now] ?? data.nodes[group.now]?.delay ?? null;
  const isTesting = testing === group.name;

  if (!groupMatches && nodes.length === 0) return null;

  return (
    <Card className="overflow-hidden !p-0">
      <div className="border-b border-line/8 px-4 pb-3 pt-4">
        <div className="flex items-start gap-2.5">
          <button
            type="button"
            title={t('proxies.changeIcon')}
            onClick={() => onCycleIcon(group.name)}
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/10 bg-surface2 text-[13px] text-muted transition hover:border-accent/20 hover:text-ink"
          >
            {icon || group.name.slice(0, 1).toUpperCase()}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="truncate text-[14px] font-semibold text-ink">{group.name}</h3>
              <Badge tone={groupTone(group.type)}>{group.type}</Badge>
              {group.hidden ? <Badge>{t('proxies.hidden')}</Badge> : null}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
              <span className="truncate">{t('proxies.current')} · {group.now || t('proxies.notSelected')}</span>
              <DelayBadge delay={currentDelay} pending={isTesting} compact />
              <LatencyBars values={latency} />
              <span className="text-muted/40">·</span>
              <span>{t(group.all.length === 1 ? 'proxies.nodeCountOne' : 'proxies.nodeCount', { count: group.all.length })}</span>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-7 w-7', pinned && 'text-warning')}
            title={pinned ? t('proxies.unpin') : t('proxies.pin')}
            onClick={() => onTogglePin(group.name)}
          >
            <Star className={cn('h-3.5 w-3.5', pinned && 'fill-current')} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title={t('proxies.testGroup')}
            loading={isTesting}
            onClick={() => onTestGroup(group)}
          >
            {!isTesting ? <Zap className="h-3.5 w-3.5" /> : null}
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-1.5 p-2.5 sm:grid-cols-2">
        {limited.map((node) => {
          const selected = group.now === node.name;
          const delay = delays[node.name] ?? node.delay;
          return (
            <div
              key={node.name}
              className={cn(
                'group relative flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 transition-all',
                selected
                  ? 'border-accent/40 bg-accent/8'
                  : 'border-line/6 bg-surface2/35 hover:border-line/15 hover:bg-surface2',
                selectable ? 'cursor-pointer' : 'cursor-default',
              )}
              onClick={() => {
                if (selectable && !selected) onSelect(group, node.name);
              }}
              role={selectable ? 'button' : undefined}
              tabIndex={selectable ? 0 : undefined}
              onKeyDown={(event) => {
                if (selectable && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  if (!selected) onSelect(group, node.name);
                }
              }}
            >
              <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-full border', selected ? 'border-accent bg-accent/20' : 'border-line/20')}>
                {selected ? <span className="h-1.5 w-1.5 rounded-full bg-accent" /> : null}
              </span>
              <div className="min-w-0 flex-1">
                <div className={cn('truncate text-[12px]', selected ? 'font-medium text-ink' : 'text-ink/90')}>{node.name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted/80">
                  <span className="truncate">{node.type}</span>
                  {node.udp ? <span className="rounded bg-surface3 px-1 text-[8px] text-muted/70">UDP</span> : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <DelayBadge delay={delay} compact />
                <button
                  type="button"
                  title={t('proxies.testNode', { name: node.name })}
                  onClick={(event) => {
                    event.stopPropagation();
                    onTestNode(node.name);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded text-muted/40 opacity-0 transition hover:bg-surface3 hover:text-accent group-hover:opacity-100"
                >
                  <Zap className="h-2.5 w-2.5" />
                </button>
              </div>
            </div>
          );
        })}
        {nodes.length === 0 ? (
          <div className="col-span-full px-3 py-5 text-center text-[12px] text-muted">{t('proxies.noMatchingNodes')}</div>
        ) : null}
      </div>
      {nodes.length > 12 && !normalized ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="flex w-full items-center justify-center gap-1 border-t border-line/8 py-2 text-[11px] text-muted transition hover:bg-surface2/50 hover:text-ink"
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? t('proxies.collapse') : t('proxies.expandAll', { count: nodes.length })}
        </button>
      ) : null}
    </Card>
  );
}

export function ProxiesPage() {
  const { status, refreshStatus } = useApp();
  const { toast } = useToast();
  const { t } = useI18n();
  const proxies = usePolling<ProxiesData>(() => api.get('proxies'), 5000);
  const providers = usePolling<{ providers: Provider[] }>(() => api.get('providers'), 15000);
  const [query, setQuery] = useState('');
  const [delays, setDelays] = useState<Record<string, number>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [providerBusy, setProviderBusy] = useState<string | null>(null);
  const [updatingAllProviders, setUpdatingAllProviders] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [sortMode, setSortMode] = useState(() => localStorage.getItem('momo-group-sort') || 'default');
  const [collapseSignal, setCollapseSignal] = useState(0);
  const [latencyHistory, setLatencyHistory] = useState<Record<string, number[]>>({});
  const latencyAtRef = useRef(0);
  const [folders, setFolders] = useState<{ id: string; name: string }[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('momo-group-folders') || '[]');
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  });
  const [folderMap, setFolderMap] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('momo-group-folder-map') || '{}');
    } catch {
      return {};
    }
  });
  const [collapsedFolders, setCollapsedFolders] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('momo-group-folders-collapsed') || '[]');
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  });
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [newFolder, setNewFolder] = useState('');

  const saveFolders = (next: { id: string; name: string }[]) => {
    setFolders(next);
    localStorage.setItem('momo-group-folders', JSON.stringify(next));
  };
  const saveFolderMap = (next: Record<string, string>) => {
    setFolderMap(next);
    localStorage.setItem('momo-group-folder-map', JSON.stringify(next));
  };
  const saveCollapsedFolders = (next: string[]) => {
    setCollapsedFolders(next);
    localStorage.setItem('momo-group-folders-collapsed', JSON.stringify(next));
  };
  const addFolder = () => {
    const name = newFolder.trim();
    if (!name) return;
    saveFolders([...folders, { id: crypto.randomUUID(), name }]);
    setNewFolder('');
  };
  const removeFolder = (id: string) => {
    saveFolders(folders.filter((folder) => folder.id !== id));
    saveFolderMap(Object.fromEntries(Object.entries(folderMap).filter(([, value]) => value !== id)));
  };
  const assignFolder = (group: string, folderId: string) => {
    const next = { ...folderMap };
    if (folderId) next[group] = folderId;
    else delete next[group];
    saveFolderMap(next);
  };

  const [prefs, setPrefs] = useState<{ pinned: string[]; icons: Record<string, string> }>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('momo-group-prefs') || '{}');
      return {
        pinned: Array.isArray(stored.pinned) ? stored.pinned : [],
        icons: stored.icons && typeof stored.icons === 'object' ? stored.icons : {},
      };
    } catch {
      return { pinned: [], icons: {} };
    }
  });
  const ICONS = ['🌐', '🚀', '🛡️', '⚡', '🎯', '📦', '🇭🇰', '🇯🇵', '🇺🇸', '🇸🇬'];

  const savePrefs = (next: { pinned: string[]; icons: Record<string, string> }) => {
    setPrefs(next);
    localStorage.setItem('momo-group-prefs', JSON.stringify(next));
  };

  const togglePin = (name: string) => {
    const pinned = prefs.pinned.includes(name)
      ? prefs.pinned.filter((item) => item !== name)
      : [...prefs.pinned, name];
    savePrefs({ ...prefs, pinned });
  };

  const cycleIcon = (name: string) => {
    const current = prefs.icons[name] || '';
    const index = ICONS.indexOf(current);
    const nextIcon = ICONS[(index + 1) % ICONS.length];
    savePrefs({ ...prefs, icons: { ...prefs.icons, [name]: nextIcon } });
  };

  const groups = proxies.data?.groups ?? [];
  const nodes = proxies.data?.nodes ?? {};
  const flat = proxies.data?.flat ?? [];
  const groupNames = new Set(groups.map((group) => group.name));
  const realNodeCount = Object.keys(nodes).filter((name) => !BUILTIN_PROXIES.has(name) && !groupNames.has(name)).length;
  const running = status?.core.state === 'running';
  const testUrl = status?.settings.testUrl || DEFAULT_TEST_URL;
  const testTimeout = status?.settings.testTimeout || 5000;

  const filteredGroups = useMemo(() => {
    if (!query.trim()) return groups;
    const normalized = query.trim().toLowerCase();
    return groups.filter((group) => (
      group.name.toLowerCase().includes(normalized)
      || group.now.toLowerCase().includes(normalized)
      || group.all.some((name) => name.toLowerCase().includes(normalized))
    ));
  }, [groups, query]);

  const sortedGroups = useMemo(() => {
    const list = [...filteredGroups];
    if (sortMode === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    if (sortMode === 'nodes') list.sort((a, b) => b.all.length - a.all.length);
    if (sortMode === 'delay') list.sort((a, b) => {
      const left = delays[a.now] ?? nodes[a.now]?.delay ?? Number.POSITIVE_INFINITY;
      const right = delays[b.now] ?? nodes[b.now]?.delay ?? Number.POSITIVE_INFINITY;
      return left - right;
    });
    list.sort((a, b) => Number(prefs.pinned.includes(b.name)) - Number(prefs.pinned.includes(a.name)));
    return list;
  }, [filteredGroups, sortMode, delays, nodes, prefs.pinned]);

  useEffect(() => {
    const data = proxies.data;
    if (!data) return;
    const now = Date.now();
    if (now - latencyAtRef.current < 3000) return;
    latencyAtRef.current = now;
    setLatencyHistory((previous) => {
      const next = { ...previous };
      for (const group of data.groups) {
        const delay = delays[group.now] ?? data.nodes[group.now]?.delay ?? 0;
        const history = [...(next[group.name] ?? []), delay > 0 ? delay : 0].slice(-20);
        next[group.name] = history;
      }
      return next;
    });
  }, [proxies.data, delays]);

  const applyDelays = (map: Record<string, number>) => {
    setDelays((prev) => ({ ...prev, ...map }));
  };

  const summarize = (map: Record<string, number>) => {
    const values = Object.values(map);
    const ok = values.filter((value) => value > 0).length;
    return { ok, total: values.length };
  };

  const testGroup = async (group: ProxyGroup) => {
    if (!running) return;
    setTesting(group.name);
    try {
      const result = await api.post<{ results: Record<string, number> }>('proxies/group-delay', {
        group: group.name,
        url: group.testUrl || testUrl,
        timeout: testTimeout,
      }, { timeoutMs: 30000 });
      applyDelays(result.results);
      const { ok, total } = summarize(result.results);
      toast(t('proxies.groupTestDone', { group: group.name, ok, total }), ok > 0 ? 'success' : 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.testFailed'), 'error');
    } finally {
      setTesting(null);
    }
  };

  const testNodes = async (names: string[]) => {
    if (!running || names.length === 0) return;
    const unique = [...new Set(names)];
    const merged: Record<string, number> = {};
    try {
      for (let index = 0; index < unique.length; index += CHUNK_SIZE) {
        const result = await api.post<{ results: Record<string, number> }>('proxies/delay', {
          names: unique.slice(index, index + CHUNK_SIZE),
          url: testUrl,
          timeout: testTimeout,
        }, { timeoutMs: 60000 });
        Object.assign(merged, result.results);
        applyDelays(merged);
      }
      const { ok, total } = summarize(merged);
      toast(t('proxies.testDone', { ok, total }), ok > 0 ? 'success' : 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.testFailed'), 'error');
    }
  };

  const testNode = async (name: string) => {
    if (!running) return;
    setTesting(name);
    try {
      const result = await api.post<{ results: Record<string, number> }>('proxies/delay', {
        names: [name],
        url: testUrl,
        timeout: testTimeout,
      }, { timeoutMs: 60000 });
      applyDelays(result.results);
      const delay = result.results[name];
      toast(delay > 0 ? `${name}: ${delay}ms` : t('proxies.testNodeFailed', { name }), delay > 0 ? 'success' : 'error');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.testFailed'), 'error');
    } finally {
      setTesting(null);
    }
  };

  const testAll = async () => {
    if (!running) return;
    setTesting('__all__');
    if (groups.length === 0) {
      await testNodes(flat.map((node) => node.name));
      setTesting(null);
      return;
    }
    const targets = filteredGroups.length ? filteredGroups : groups;
    const merged: Record<string, number> = {};
    let cursor = 0;
    let failedGroups = 0;
    const workers = Array.from({ length: Math.min(3, targets.length) }, async () => {
      while (cursor < targets.length) {
        const group = targets[cursor++];
        try {
          const result = await api.post<{ results: Record<string, number> }>('proxies/group-delay', {
            group: group.name,
            url: group.testUrl || testUrl,
            timeout: testTimeout,
          }, { timeoutMs: 30000 });
          Object.assign(merged, result.results);
          applyDelays(result.results);
        } catch {
          failedGroups += 1;
        }
      }
    });
    try {
      await Promise.all(workers);
      const { ok, total } = summarize(merged);
      toast(failedGroups ? t('proxies.testAllPartial', { ok, total, failed: failedGroups }) : t('proxies.testAllDone', { ok, total }), ok > 0 ? 'success' : 'info');
    } finally {
      setTesting(null);
    }
  };

  const selectNode = async (group: ProxyGroup, name: string) => {
    if (!running) return;
    setSelecting(`${group.name}/${name}`);
    const previous = proxies.data;
    proxies.mutate((current) => current ? {
      ...current,
      groups: current.groups.map((item) => item.name === group.name ? { ...item, now: name } : item),
    } : current);
    try {
      await api.post('proxies/select', { group: group.name, name });
      await proxies.refresh();
    } catch (error) {
      if (previous) proxies.mutate(previous);
      toast(error instanceof Error ? error.message : t('proxies.selectFailed'), 'error');
    } finally {
      setSelecting(null);
    }
  };

  const updateProvider = async (provider: Provider) => {
    setProviderBusy(`update:${provider.name}`);
    try {
      await api.post('providers/update', { name: provider.name }, { timeoutMs: 60000 });
      await Promise.all([providers.refresh(), proxies.refresh()]);
      toast(t('proxies.providerUpdated', { name: provider.name }), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.providerUpdateFailed'), 'error');
    } finally {
      setProviderBusy(null);
    }
  };

  const updateAllProviders = async () => {
    setUpdatingAllProviders(true);
    try {
      const result = await api.post<{ results: { name: string; ok: boolean; error?: string }[] }>('providers/update-all', undefined, { timeoutMs: 180000 });
      await Promise.all([providers.refresh(), proxies.refresh()]);
      const failed = result.results.filter((item) => !item.ok);
      if (failed.length) toast(t('proxies.providerUpdatePartial', { count: failed.length }), 'error');
      else toast(t('proxies.providerUpdatedCount', { count: result.results.length }), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.updateAllFailed'), 'error');
    } finally {
      setUpdatingAllProviders(false);
    }
  };

  const healthcheckProvider = async (provider: Provider) => {
    setProviderBusy(`health:${provider.name}`);
    try {
      await api.post('providers/healthcheck', { name: provider.name }, { timeoutMs: 90000 });
      await Promise.all([providers.refresh(), proxies.refresh()]);
      toast(t('proxies.healthDone', { name: provider.name }), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.healthFailed'), 'error');
    } finally {
      setProviderBusy(null);
    }
  };

  const restart = async () => {
    setRestarting(true);
    try {
      await api.post('core/restart', undefined, { timeoutMs: 60000 });
      await refreshStatus();
      toast(t('proxies.coreRestarted'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('proxies.restartFailed'), 'error');
    } finally {
      setRestarting(false);
    }
  };

  const renderGroup = (group: ProxyGroup) => (
    <GroupCard
      key={group.name}
      group={group}
      data={proxies.data!}
      query={query}
      delays={delays}
      testing={testing}
      onTestGroup={(target) => { void testGroup(target); }}
      onTestNode={(name) => { void testNode(name); }}
      onSelect={(target, name) => { void selectNode(target, name); }}
      collapseSignal={collapseSignal}
      latency={latencyHistory[group.name] ?? []}
      pinned={prefs.pinned.includes(group.name)}
      icon={prefs.icons[group.name] ?? ''}
      onTogglePin={togglePin}
      onCycleIcon={cycleIcon}
      sortMode={sortMode}
      t={t}
    />
  );

  const folderSections = folders
    .map((folder) => ({ ...folder, groups: sortedGroups.filter((group) => folderMap[group.name] === folder.id) }))
    .filter((folder) => folder.groups.length > 0);
  const topLevelGroups = sortedGroups.filter((group) => !folders.some((folder) => folder.id === folderMap[group.name]));

  if (!running && !proxies.data) {
    return (
      <Card className="p-8">
        <EmptyState
          icon={<ServerCog className="h-5 w-5" />}
          title={t('proxies.coreNotRunning')}
          description={t('proxies.coreNotRunningHint')}
          action={<Button variant="primary" loading={restarting} onClick={restart}>{t('core.start')}</Button>}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-nowrap sm:items-center">
        <SearchInput value={query} onChange={setQuery} placeholder={t('proxies.searchPlaceholder')} className="w-full sm:min-w-[150px] sm:max-w-[340px] sm:flex-1" />
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto sm:flex-nowrap">
          <span className="hidden text-[11px] text-muted md:inline">
            {t('proxies.groupCount', { groups: groups.length, nodes: realNodeCount })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            icon={<Folder className="h-3.5 w-3.5" />}
            onClick={() => setFoldersOpen(true)}
          >{t('proxies.folders')}</Button>
          <select
            value={sortMode}
            onChange={(event) => {
              setSortMode(event.target.value);
              localStorage.setItem('momo-group-sort', event.target.value);
            }}
            className="focus-ring h-8 rounded-lg border border-line/10 bg-surface2 px-2 text-[11px] text-ink"
          >
            <option value="default">{t('proxies.sortDefault')}</option>
            <option value="name">{t('proxies.sortName')}</option>
            <option value="nodes">{t('proxies.sortNodes')}</option>
            <option value="delay">{t('proxies.sortDelay')}</option>
          </select>
          <Button
            variant="ghost"
            size="sm"
            icon={<ChevronsUpDown className="h-3.5 w-3.5" />}
            onClick={() => setCollapseSignal((value) => value + 1)}
          >{t('proxies.collapseAll')}</Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Zap className="h-3.5 w-3.5" />}
            loading={testing === '__all__'}
            disabled={!running || (groups.length === 0 && flat.length === 0)}
            onClick={() => { void testAll(); }}
          >{t('proxies.testAll')}</Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            loading={proxies.refreshing}
            onClick={() => { void proxies.refresh(); void providers.refresh(); }}
          >{t('common.refresh')}</Button>
        </div>
      </div>

      {!running ? (
        <div className="rounded-xl border border-danger/15 bg-danger/6 px-4 py-3 text-xs text-danger">
          mihomo 当前未运行，代理选择不可用。{status?.core.lastError ? <span className="ml-1 opacity-80">{status.core.lastError}</span> : null}
        </div>
      ) : null}

      {proxies.loading && !proxies.data ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {[1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-[280px]" />)}
        </div>
      ) : groups.length > 0 ? (
        <>
          {query.trim() ? (
            <div className="grid items-start gap-4 xl:grid-cols-2">
              {sortedGroups.map((group) => renderGroup(group))}
            </div>
          ) : (
            <div className="space-y-4">
              {topLevelGroups.length > 0 ? (
                <div className="grid items-start gap-4 xl:grid-cols-2">
                  {topLevelGroups.map((group) => renderGroup(group))}
                </div>
              ) : null}
              {folderSections.map((folder) => {
                const collapsed = collapsedFolders.includes(folder.id);
                return (
                  <div key={folder.id}>
                    <button
                      type="button"
                      onClick={() => saveCollapsedFolders(collapsed ? collapsedFolders.filter((id) => id !== folder.id) : [...collapsedFolders, folder.id])}
                      className="mb-2 flex w-full items-center gap-2 rounded-lg border border-line/8 bg-surface2/35 px-3 py-2 text-left transition hover:bg-surface2/60"
                    >
                      <Folder className="h-3.5 w-3.5 text-accent" />
                      <span className="text-[12px] font-medium text-ink">{folder.name}</span>
                      <span className="text-[10px] text-muted/60">{folder.groups.length} 个策略组</span>
                      {collapsed ? <ChevronDown className="ml-auto h-3.5 w-3.5 text-muted" /> : <ChevronUp className="ml-auto h-3.5 w-3.5 text-muted" />}
                    </button>
                    {!collapsed ? (
                      <div className="grid items-start gap-4 xl:grid-cols-2">
                        {folder.groups.map((group) => renderGroup(group))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
          {filteredGroups.length === 0 ? (
            <Card><EmptyState icon={<SearchX className="h-5 w-5" />} title={t('proxies.noMatchingGroups')} description={t('proxies.noMatchingHint', { query })} action={<Button size="sm" onClick={() => setQuery('')}>清除搜索</Button>} /></Card>
          ) : null}
        </>
      ) : flat.length > 0 ? (
        <Card>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {flat.map((node) => (
              <div key={node.name} className="flex items-center gap-2 rounded-lg border border-line/6 bg-surface2/35 px-3 py-2.5">
                <Layers className="h-3.5 w-3.5 text-muted" />
                <span className="min-w-0 flex-1 truncate text-[12px] text-ink/90">{node.name}</span>
                <DelayBadge delay={delays[node.name] ?? node.delay} compact />
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title={t('proxies.emptyGroups')}
            description={t('proxies.emptyGroupsHint')}
            action={<Link to="/profiles"><Button variant="primary" size="sm">管理订阅</Button></Link>}
          />
        </Card>
      )}

      {providers.data && providers.data.providers.filter((provider) => provider.vehicleType !== 'Compatible').length > 0 ? (
        <div>
          <div className="mb-2 mt-6 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t('proxies.providers')}</h3>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted/80">{providers.data.providers.length}</span>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px]" loading={updatingAllProviders} onClick={() => { void updateAllProviders(); }}>{t('proxies.updateAll')}</Button>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {providers.data.providers.map((provider) => (
              <div key={provider.name} className="flex items-center gap-3 rounded-xl border border-line/8 bg-surface/55 px-3.5 py-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line/10 bg-surface2 text-muted"><ServerCog className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-ink">{provider.name}</div>
                  <div className="mt-0.5 text-[10px] text-muted">{provider.vehicleType || provider.type} · {t(provider.count === 1 ? 'proxies.nodeCountOne' : 'proxies.nodeCount', { count: provider.count })} · {provider.updatedAt ? formatTimeAgo(provider.updatedAt, t) : t('proxies.unknownUpdate')}</div>
                </div>
                <Button
                  variant="ghost" size="sm" className="h-7 px-2 text-[11px]"
                  loading={providerBusy === `update:${provider.name}`}
                  onClick={() => { void updateProvider(provider); }}
                >{t('proxies.update')}</Button>
                <Button
                  variant="ghost" size="sm" className="h-7 px-2 text-[11px]"
                  loading={providerBusy === `health:${provider.name}`}
                  onClick={() => { void healthcheckProvider(provider); }}
                >{t('proxies.test')}</Button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted/70">
        <span>{selecting ? t('proxies.selecting', { name: selecting }) : t('proxies.selectHint')}</span>
        <span>{t('proxies.updatedAt', { time: formatDate(proxies.lastUpdated ?? undefined) })}</span>
      </div>

      <Modal open={foldersOpen} onClose={() => setFoldersOpen(false)} title={t('proxies.folderTitle')} description={t('proxies.folderDescription')}>
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              value={newFolder}
              onChange={(event) => setNewFolder(event.target.value)}
              placeholder={t('proxies.folderPlaceholder')}
              className="focus-ring h-9 min-w-0 flex-1 rounded-lg border border-line/10 bg-surface2 px-2.5 text-xs text-ink placeholder:text-muted/50"
            />
            <Button variant="primary" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={addFolder}>{t('proxies.addFolder')}</Button>
          </div>
          {folders.length === 0 ? (
            <p className="text-[12px] text-muted">{t('proxies.noFolders')}</p>
          ) : (
            <div className="space-y-1">
              {folders.map((folder) => (
                <div key={folder.id} className="flex items-center gap-2 rounded-lg border border-line/8 px-3 py-2">
                  <Folder className="h-3.5 w-3.5 text-accent" />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{folder.name}</span>
                  <button type="button" onClick={() => removeFolder(folder.id)} className="text-muted hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          )}
          <div className="max-h-[300px] space-y-1 overflow-y-auto">
            {groups.map((group) => (
              <div key={group.name} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface2/40">
                <span className="min-w-0 flex-1 truncate text-[11px] text-ink">{group.name}</span>
                <select
                  value={folderMap[group.name] || ''}
                  onChange={(event) => assignFolder(group.name, event.target.value)}
                  className="focus-ring h-7 rounded-lg border border-line/10 bg-surface2 px-1.5 text-[10px] text-ink"
                >
                  <option value="">{t('proxies.ungrouped')}</option>
                  {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
