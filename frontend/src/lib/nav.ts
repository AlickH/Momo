import {
  Cable,
  Gauge,
  Layers,
  Route,
  ScrollText,
  Share2,
  FileCode2,
  Globe2,
  Database,
  Wand2,
  Settings2,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  labelKey: string;
  descriptionKey: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/', labelKey: 'nav.overview', descriptionKey: 'nav.overviewDesc', icon: Gauge },
  { path: '/proxies', labelKey: 'nav.proxies', descriptionKey: 'nav.proxiesDesc', icon: Waypoints },
  { path: '/profiles', labelKey: 'nav.profiles', descriptionKey: 'nav.profilesDesc', icon: Layers },
  { path: '/connections', labelKey: 'nav.connections', descriptionKey: 'nav.connectionsDesc', icon: Cable },
  { path: '/topology', labelKey: 'nav.topology', descriptionKey: 'nav.topologyDesc', icon: Share2 },
  { path: '/earth', labelKey: 'nav.earth', descriptionKey: 'nav.earthDesc', icon: Globe2 },
  { path: '/rules', labelKey: 'nav.rules', descriptionKey: 'nav.rulesDesc', icon: Route },
  { path: '/overrides', labelKey: 'nav.overrides', descriptionKey: 'nav.overridesDesc', icon: Wand2 },
  { path: '/config', labelKey: 'nav.config', descriptionKey: 'nav.configDesc', icon: FileCode2 },
  { path: '/dns', labelKey: 'nav.dns', descriptionKey: 'nav.dnsDesc', icon: Database },
  { path: '/logs', labelKey: 'nav.logs', descriptionKey: 'nav.logsDesc', icon: ScrollText },
  { path: '/settings', labelKey: 'nav.settings', descriptionKey: 'nav.settingsDesc', icon: Settings2 },
];

export function pageMeta(pathname: string): NavItem {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return NAV_ITEMS.find((item) => item.path === normalized) ?? NAV_ITEMS[0];
}
