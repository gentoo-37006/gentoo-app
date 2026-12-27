import type { LucideIcon } from 'lucide-react-native';
import {
  LayoutDashboard,
  Boxes,
  ChartGantt,
  ClipboardList,
  CalendarRange,
  Radio,
  ListChecks,
  ListOrdered,
  CalendarClock,
  Gamepad2,
  Handshake,
  Trophy,
  Bell,
  Bot,
  Download,
  ShieldCheck,
  Settings,
} from 'lucide-react-native';

export type NavItem = {
  name: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Only render for admins. */
  adminOnly?: boolean;
  /** Only render in browser-based navigation. */
  webOnly?: boolean;
  /** Only render in native mobile navigation. */
  mobileOnly?: boolean;
};

export type NavSection = { label: string; items: NavItem[] };

/** Day-to-day team work: dashboard, projects, workshop tools. */
export const GENERAL_NAV: NavItem[] = [
  { name: 'dashboard', label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'projects', label: 'Projects', href: '/projects', icon: ListChecks },
  { name: 'timeline', label: 'Timeline', href: '/timeline', icon: ChartGantt },
  { name: 'inventory', label: 'Inventory', href: '/inventory', icon: Boxes },
  {
    name: 'driver-station',
    label: 'Driver Station',
    href: '/driver-station',
    icon: Gamepad2,
    mobileOnly: true,
  },
];

/** Event-day operations: live dashboard, scouting, picklist, comms, pit duty. */
export const COMPETITION_NAV: NavItem[] = [
  { name: 'competition', label: 'Competition', href: '/competition', icon: Trophy },
  { name: 'scouting', label: 'Scouting', href: '/scouting', icon: ClipboardList },
  { name: 'picklist', label: 'Picklist', href: '/picklist', icon: ListOrdered },
  { name: 'talkie', label: 'Talkie', href: '/talkie', icon: Radio },
  { name: 'schedule', label: 'Pit schedule', href: '/schedule', icon: CalendarClock },
];

/** Sections for the mobile drawer. */
export const NAV_SECTIONS: NavSection[] = [
  { label: 'General', items: GENERAL_NAV },
  { label: 'Competition', items: COMPETITION_NAV },
];

/** Entries of the "Scouting" dropdown in the desktop top navbar. */
export const SCOUTING_MENU: NavItem[] = [
  { name: 'pit-scouting', label: 'Pit scouting', href: '/scouting/pit', icon: ClipboardList },
  { name: 'match-scouting', label: 'Match scouting', href: '/scouting/matches', icon: CalendarRange },
  { name: 'scouting-cards', label: 'Scouting cards', href: '/scouting/card', icon: Handshake },
  { name: 'picklist', label: 'Picklist', href: '/picklist', icon: ListOrdered },
  { name: 'talkie', label: 'Talkie', href: '/talkie', icon: Radio },
];

/** Secondary destinations — sidebar footer, below the sections. */
export const SECONDARY_NAV: NavItem[] = [
  { name: 'notifications', label: 'Notifications', href: '/notifications', icon: Bell },
  { name: 'agents', label: 'AI agents', href: '/agents', icon: Bot, webOnly: true },
  {
    name: 'downloads',
    label: 'Downloads',
    href: '/downloads',
    icon: Download,
    webOnly: true,
  },
  { name: 'admin', label: 'Admin', href: '/admin', icon: ShieldCheck, adminOnly: true },
  // On the website the profile picture already opens settings.
  { name: 'settings', label: 'Settings', href: '/settings', icon: Settings, mobileOnly: true },
];

export const ALL_NAV = [...GENERAL_NAV, ...COMPETITION_NAV, ...SECONDARY_NAV];
