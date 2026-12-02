import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe2, MapPin, RefreshCw } from 'lucide-react';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { readIpCache, writeIpCache } from '../lib/ip-cache';
import { Globe3D, type GlobeMarker } from '../components/Globe3D';
import { Map2D } from '../components/Map2D';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui';
import type { ConnectionsData, GeoLocation, NodeGeo } from '../types';
import { useI18n } from '../context/I18nContext';

const LOCATION_CACHE_LIMIT = 500;

interface Marker extends GeoLocation {
  count: number;
  download: number;
  upload: number;
  hosts: string[];
  nodeCounts: Record<string, number>;
  node?: string;
}

export function EarthPage() {
  const { t } = useI18n();
  const connections = usePolling<ConnectionsData>(() => api.get('connections'), 3000);
  const [locations, setLocations] = useState<Record<string, GeoLocation>>({});
  const [origin, setOrigin] = useState<GlobeMarker | null>(null);
  const [resolving, setResolving] = useState(false);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [dataMode, setDataMode] = useState<'targets' | 'nodes'>('targets');
  const [nodeData, setNodeData] = useState<{ nodes: NodeGeo[]; unresolved: number } | null>(null);
  const nodeRequestRef = useRef(false);

  const grouped = useMemo(() => {
    const map = new Map<string, Marker>();
    for (const item of connections.data?.connections ?? []) {
      const ip = item.destinationIP;
      if (!ip) continue;
      const marker = map.get(ip) ?? {
        ip,
        country: '',
        countryCode: '',
        city: '',
        lat: 0,
        lon: 0,
        count: 0,
        download: 0,
        upload: 0,
        hosts: [],
        nodeCounts: {},
      };
      marker.count += 1;
      marker.download += item.download;
      marker.upload += item.upload;
      if (item.host && !marker.hosts.includes(item.host)) marker.hosts.push(item.host);
      const chain = item.chains?.[0] || 'DIRECT';
      marker.nodeCounts[chain] = (marker.nodeCounts[chain] ?? 0) + 1;
      marker.node = Object.entries(marker.nodeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'DIRECT';
      map.set(ip, marker);
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 60);
  }, [connections.data]);

  const missedRef = useRef(new Set<string>());

  useEffect(() => {
    const missing = grouped
      .map((marker) => marker.ip)
      .filter((ip) => !locations[ip] && !missedRef.current.has(ip));
    if (!missing.length) return;
    let cancelled = false;
    setResolving(true);
    api.post<{ locations: Record<string, GeoLocation> }>('geo/resolve', { ips: missing }, { timeoutMs: 30000 })
      .then((result) => {
        if (cancelled) return;
        for (const ip of missing) {
          if (!result.locations[ip]) missedRef.current.add(ip);
        }
        setLocations((previous) => {
          const merged = { ...previous, ...result.locations };
          const keys = Object.keys(merged);
          if (keys.length <= LOCATION_CACHE_LIMIT) return merged;
          const keep = new Set(keys.slice(-LOCATION_CACHE_LIMIT));
          return Object.fromEntries(keys.filter((key) => keep.has(key)).map((key) => [key, merged[key]]));
        });
      })
      .catch(() => {
        for (const ip of missing) missedRef.current.add(ip);
      })
      .finally(() => { if (!cancelled) setResolving(false); });
    return () => { cancelled = true; };
  }, [grouped, locations]);

  useEffect(() => {
    let cancelled = false;
    const loadOrigin = async () => {
      try {
        const cached = readIpCache();
        let proxyIp = cached?.proxyIp || '';
        if (!proxyIp) {
          const result = await api.post<{ proxyIp: string; directIp: string; same: boolean; checkedAt: string }>('ip-check', undefined, { timeoutMs: 30000 });
          proxyIp = result.proxyIp;
          if (proxyIp) writeIpCache(result);
        }
        if (!proxyIp) return;
        const geo = await api.post<{ locations: Record<string, GeoLocation> }>('geo/resolve', { ips: [proxyIp] }, { timeoutMs: 15000 });
        const location = geo.locations[proxyIp];
        if (!cancelled && location) {
          setOrigin({ lat: location.lat, lon: location.lon, city: location.city, country: location.country, count: 0 });
        }
      } catch {
        // Origin is optional; destinations still render without arcs.
      }
    };
    void loadOrigin();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (dataMode !== 'nodes' || nodeRequestRef.current) return;
    nodeRequestRef.current = true;
    api.get<{ nodes: NodeGeo[]; unresolved: number }>('nodes/geo', { timeoutMs: 60000 })
      .then((result) => setNodeData(result))
      .catch(() => { nodeRequestRef.current = false; })
      .finally(() => { /* request settled */ });
  }, [dataMode]);

  const nodeMarkers = useMemo<GlobeMarker[]>(() => {
    const map = new Map<string, GlobeMarker>();
    for (const node of nodeData?.nodes ?? []) {
      const key = `${node.lat.toFixed(3)},${node.lon.toFixed(3)}`;
      const marker = map.get(key) ?? { lat: node.lat, lon: node.lon, city: node.city, country: node.country, countryCode: node.countryCode, count: 0, node: '', nodes: [] };
      marker.count += 1;
      marker.node = t('earth.nodeSuffix', { count: marker.count });
      marker.nodes?.push(node.name);
      map.set(key, marker);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [nodeData]);

  const markers: GlobeMarker[] = useMemo(() => grouped
    .map((marker) => ({ ...marker, ...(locations[marker.ip] ?? {}) }))
    .filter((marker) => Number.isFinite(marker.lat) && Number.isFinite(marker.lon) && (marker.lat !== 0 || marker.lon !== 0))
    .map((marker) => ({ lat: marker.lat, lon: marker.lon, city: marker.city, country: marker.country, countryCode: marker.countryCode, count: marker.count, node: marker.node })), [grouped, locations]);

  const total = connections.data?.connections.length ?? 0;
  const displayMarkers = dataMode === 'nodes' ? nodeMarkers : markers;
  const displayOrigin = dataMode === 'nodes' ? null : origin;
  const nodeTotal = nodeData?.nodes.length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">{dataMode === 'nodes' ? t('earth.descNodes', { count: nodeTotal, unresolved: nodeData?.unresolved ? t('earth.descUnresolved', { count: nodeData.unresolved }) : '' }) : t(viewMode === '3d' ? 'earth.desc3d' : 'earth.desc2d')}</p>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-line/10 bg-surface2 p-0.5">
            <button type="button" onClick={() => setDataMode('targets')} className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${dataMode === 'targets' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{t('earth.tabTargets')}</button>
            <button type="button" onClick={() => setDataMode('nodes')} className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${dataMode === 'nodes' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{t('earth.tabNodes')}</button>
          </div>
          <div className="flex items-center gap-0.5 rounded-lg border border-line/10 bg-surface2 p-0.5">
            <button type="button" onClick={() => setViewMode('3d')} className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${viewMode === '3d' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{t('earth.view3d')}</button>
            <button type="button" onClick={() => setViewMode('2d')} className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${viewMode === '2d' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{t('earth.view2d')}</button>
          </div>
          <Badge tone="info">{dataMode === 'nodes' ? t('earth.nodeCount', { count: nodeTotal }) : t('earth.connectionCount', { count: total })}</Badge>
          <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={connections.refreshing} onClick={() => { void connections.refresh(); }}>{t('common.refresh')}</Button>
        </div>
      </div>

      {connections.loading && !connections.data ? (
        <Skeleton className="h-[520px]" />
      ) : (
        <>
          <Card padded={false} className="overflow-hidden">
            {viewMode === '3d' ? <Globe3D markers={displayMarkers} origin={displayOrigin} /> : <Map2D markers={displayMarkers} origin={displayOrigin} countLabel={t(dataMode === 'nodes' ? 'earth.tabNodes' : 'earth.tabTargets')} />}
          </Card>

          {displayMarkers.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Globe2 className="h-5 w-5" />}
                title={t(dataMode === 'nodes' ? 'earth.emptyNodesTitle' : 'earth.emptyTargetsTitle')}
                description={t(dataMode === 'nodes' ? 'earth.emptyNodesDesc' : 'earth.emptyTargetsDesc')}
              />
            </Card>
          ) : (
            <Card>
              <div className="flex items-center gap-2 border-b border-line/8 pb-2.5">
                <MapPin className="h-4 w-4 text-accent" />
                <h3 className="text-sm font-semibold text-ink">{t(dataMode === 'nodes' ? 'earth.nodeDistribution' : 'earth.targetDistribution')}</h3>
                <span className="ml-auto text-[10px] text-muted/60">{dataMode === 'nodes' ? t('earth.nodesLabel', { count: nodeData?.nodes.length ?? 0 }) : origin ? t('earth.originLabel', { place: origin.city || origin.country }) : resolving ? t('earth.locating') : t('earth.originUnknown')}</span>
              </div>
              {dataMode === 'nodes' ? (
                <div className="mt-2 max-h-[360px] overflow-y-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="sticky top-0 bg-surface">
                      <tr className="border-b border-line/8 text-[10px] uppercase tracking-[0.12em] text-muted/60">
                        <th className="px-1 py-2 font-medium">{t('earth.colNode')}</th>
                        <th className="px-1 py-2 font-medium">{t('earth.colProvider')}</th>
                        <th className="px-1 py-2 font-medium">{t('earth.colCity')}</th>
                        <th className="px-1 py-2 font-medium">{t('earth.colCountry')}</th>
                        <th className="px-1 py-2 text-right font-medium" title={t('earth.entryIpHint')}>{t('earth.entryIp')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(nodeData?.nodes ?? []).map((node) => (
                        <tr key={`${node.provider}-${node.name}-${node.server}`} className="border-b border-line/5 text-[11px]">
                          <td className="max-w-[280px] truncate px-1 py-1.5 text-ink" title={node.name}>{node.name}</td>
                          <td className="max-w-[90px] truncate px-1 py-1.5 text-muted/70" title={node.provider}>{node.provider}</td>
                          <td className="px-1 py-1.5 text-muted/70">{node.city || '—'}</td>
                          <td className="px-1 py-1.5 text-muted/70">{node.countryCode || '—'}</td>
                          <td className="max-w-[150px] truncate px-1 py-1.5 text-right mono text-muted/60" title={`${node.ip || ''}\n${node.server}`}>{node.ip || node.server}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-2 divide-y divide-line/5">
                  {displayMarkers.slice(0, 12).map((marker, index) => (
                    <div key={`${marker.lat}-${marker.lon}-${index}`} className="flex items-center gap-3 py-2 text-[11px]">
                      <span className="w-10 shrink-0 mono text-muted/60" title={marker.country}>{marker.countryCode || '—'}</span>
                      <span className="min-w-0 flex-1 truncate text-ink" title={marker.city || marker.country}>{marker.city || marker.country}</span>
                      <span className="w-36 shrink-0 truncate text-right text-muted/60" title={marker.node}>{marker.node}</span>
                      <span className="w-14 shrink-0 text-right text-muted/60">{marker.count} 连接</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
