// Line icons (24 px grid) and the small product pictograms used in the inventory list.

import type { ReactNode, SVGProps } from 'react';

const PATHS: Record<string, ReactNode> = {
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  bell: <><path d="M6 10a6 6 0 1 1 12 0c0 4.5 1.8 5.6 2 7H4c.2-1.4 2-2.5 2-7Z" /><path d="M10 20a2.1 2.1 0 0 0 4 0" /></>,
  chevR: <path d="m9 6 6 6-6 6" />,
  chevD: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  menu: <path d="M5 7h14M5 12h14M5 17h14" />,
  eye: <><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z" /><circle cx="12" cy="12" r="2.800" /></>,
  rotL: <><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" /><path d="M4.5 4.5v4.2h4.2" /></>,
  rotR: <><path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5" /><path d="M19.5 4.5v4.2h-4.2" /></>,
  home: <><path d="m4 11 8-7 8 7" /><path d="M6.5 9.5V19h11V9.5" /></>,
  locate: <><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></>,
  truck: <><path d="M3 7h10v9H3z" /><path d="M13 10h4l3 3v3h-7" /><circle cx="7" cy="17" r="1.8" /><circle cx="17" cy="17" r="1.8" /></>,
  box: <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  doc: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></>,
  load: <><path d="M5 8h14v8H5z" /><path d="M10 8v3h4V8M3 20h18" /></>,
  check: <path d="m6 12.5 4 4 8-9" />,
  warehouse: <><path d="M3 10.5 12 4l9 6.5V20H3z" /><path d="M8 20v-6h8v6" /></>,
  forklift: <><path d="M4 16V8h5l3 5v3" /><path d="M15 5v12h5" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="11.5" cy="17.5" r="1.8" /></>,
  layers: <><path d="m12 4 8 4-8 4-8-4Z" /><path d="m4 12 8 4 8-4M4 16l8 4 8-4" /></>,
  back: <path d="M15 6 9 12l6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  alert: <><path d="M12 4 21 19.500H3Z" /><path d="M12 10v4.500M12 17v.200" /></>,
  rain: <><path d="M7 15a4 4 0 0 1 .500-8 5 5 0 0 1 9.600 1.200A3.400 3.400 0 0 1 17 15Z" /><path d="M8.500 18l-1 2.500M12.500 18l-1 2.500M16.500 18l-1 2.500" /></>,
  coin: <><circle cx="12" cy="12" r="8.500" /><path d="M14.500 9.500c-.500-1-1.400-1.500-2.500-1.500-1.500 0-2.500.800-2.500 2s1 1.700 2.500 2 2.500.800 2.500 2-1 2-2.500 2c-1.200 0-2.100-.500-2.600-1.500M12 6.500v11" /></>,
  star: <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8Z" />,
  flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-1.8.8-3 1.8-4 .3 1.5 1 2.3 1.9 2.6C10.2 9 10.6 5.6 12 3Z" />,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6Z" />,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.500 3.500v4" /></>,
  snow: <path d="M12 3v18M4.2 7.5l15.6 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500" />,
  glass: <path d="M7 4h10l-1 7a4 4 0 0 1-8 0ZM12 15v5M8.500 20h7" />,
  people: <><circle cx="9" cy="8.500" r="3" /><path d="M3.500 19c.400-3.200 2.600-5 5.500-5s5.100 1.800 5.500 5" /><circle cx="17" cy="9.500" r="2.300" /><path d="M16.500 14.200c2.300.200 3.700 1.700 4 4.300" /></>,
  wrench: <path d="M15.5 4a4.5 4.5 0 0 0-4.2 6.1L4.5 16.9a1.9 1.9 0 0 0 2.6 2.6l6.8-6.8A4.5 4.5 0 0 0 20 8.5l-2.8 2.8-2.5-.9-.9-2.5Z" />,
  hand: <><path d="M8 11V5.5a1.5 1.5 0 0 1 3 0V10" /><path d="M11 10V4.5a1.5 1.5 0 0 1 3 0V10" /><path d="M14 10V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 6.5-6 6.5-2.5 0-4-1.200-5.500-3.500L4 14.500a1.500 1.500 0 0 1 2.500-1.600L8 14.500" /></>,
  route: <><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="6" r="2.2" /><path d="M8 18h6a3.500 3.500 0 0 0 0-7h-4a3.500 3.500 0 0 1 0-7h5.800" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.600 16.400 6 18" /><circle cx="12" cy="12" r="6.4" /></>,
  mouse: <><rect x="7" y="3.5" width="10" height="17" rx="5" /><path d="M12 7.500v3" /></>,
  chat: <path d="M5 5h14a1.500 1.500 0 0 1 1.500 1.500v8A1.500 1.500 0 0 1 19 16h-6.500L8 19.500V16H5a1.500 1.500 0 0 1-1.500-1.500v-8A1.500 1.500 0 0 1 5 5Z" />,
  send: <path d="M5 12h13M12.500 6l6 6-6 6" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" />,
  chart: <path d="M5 20v-8M11 20V5M17 20v-5M3 20h18" />,
  open: <><path d="M4 10v7l8 4 8-4v-7" /><path d="m4 10 8 3.500 8-3.500M12 13.500V21" /><path d="m4 10 2.500-4.500L12 8l5.500-2.500L20 10" /></>,
  sound: <><path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4Z" /><path d="M15.500 9.200a4 4 0 0 1 0 5.600M18 6.800a7.400 7.400 0 0 1 0 10.400" /></>,
  mute: <><path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4Z" /><path d="m16 9.500 5 5M21 9.500l-5 5" /></>,
  flask: <><path d="M9.500 3.500h5M10.500 3.500v5.500L5.200 18a2 2 0 0 0 1.700 3h10.200a2 2 0 0 0 1.700-3L13.500 9V3.500" /><path d="M7.800 14.500h8.400" /></>,
  trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0Z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.500 20h7M10 17h4v3h-4Z" /></>,
};

// arrows that mean "onwards" or "back": they point the other way in a right-to-left layout
const DIRECTIONAL = new Set(['chevR', 'back', 'send']);

export function Icon({ name, size = 18, className, ...props }: { name: string; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  const cls = [DIRECTIONAL.has(name) && 'flip-rtl', className].filter(Boolean).join(' ') || undefined;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls} {...props}>
      {PATHS[name]}
    </svg>
  );
}

// A filled star, for ratings. Its colour comes from the stylesheet.
export const StarShape = ({ size = 13, className }: { size?: number; className?: string }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
    <path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.4 1.1 6.3L12 17.2l-5.7 3 1.1-6.3L2.8 9.5l6.4-.9Z" />
  </svg>
);

export const PauseGlyph = () => (
  <svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="2" y="1.5" width="3" height="9" rx="0.8" /><rect x="7" y="1.5" width="3" height="9" rx="0.8" /></svg>
);
export const PlayGlyph = () => (
  <svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M3 1.6v8.8L10.4 6Z" /></svg>
);

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path d="M16 3 28 9.5 16 16 4 9.5Z" fill="#7ba3ff" />
      <path d="M4 9.5 16 16v13L4 22.5Z" fill="#2f6bff" />
      <path d="M28 9.5 16 16v13l12-6.5Z" fill="#1b49c9" />
      <path d="m10 12.8 6 3.2v4l-6-3.2Z" fill="#ffffff" opacity="0.92" />
    </svg>
  );
}

// A cube in a product's colours.
const Cube = ({ top, left, right }: { top: string; left: string; right: string }) => (
  <>
    <path d="M14 4 23 9 14 14 5 9Z" fill={top} />
    <path d="M5 9 14 14v10L5 19Z" fill={left} />
    <path d="M23 9 14 14v10l9-5Z" fill={right} />
  </>
);

const ITEMS: Record<string, ReactNode> = {
  box: <><Cube top="#f3cf9c" left="#dba567" right="#c48d4f" /><path d="m9.5 6.5 9 5v3" fill="none" stroke="#f8e3c2" strokeWidth="1.6" /></>,
  crate: <><Cube top="#7ba3ff" left="#3d6ff2" right="#2a55cc" /><path d="M5 12.5 14 17.5 23 12.5" fill="none" stroke="#1f44ad" strokeWidth="1.2" /></>,
  helmet: <><path d="M5 18a9 9 0 0 1 18 0Z" fill="#f6a43a" /><path d="M12 9.3a9 9 0 0 1 4 0V18h-4Z" fill="#ffc46b" /><rect x="3.5" y="17.5" width="21" height="3" rx="1.5" fill="#dd861f" /></>,
  roll: <><ellipse cx="14" cy="14" rx="9" ry="9" fill="#dcae72" /><ellipse cx="14" cy="14" rx="4" ry="4" fill="#fbf1e0" /><path d="M14 5a9 9 0 0 1 9 9h-5a4 4 0 0 0-4-4Z" fill="#edc793" /></>,
  tag: <><path d="M5 8h12l6 6-6 6H5Z" fill="#d9a064" /><circle cx="9" cy="14" r="1.8" fill="#fff7ea" /><path d="M13 12h5M13 16h4" stroke="#fff1dc" strokeWidth="1.5" strokeLinecap="round" /></>,
  glove: <><Cube top="#9ddbb8" left="#49c589" right="#2fa56d" /></>,
  cold: <><Cube top="#e9f7fd" left="#a9dcf2" right="#7cc4e4" /><path d="M14 16v6M11.400 17.500l5.200 3M16.600 17.500l-5.200 3" stroke="#2e86b5" strokeWidth="1.300" strokeLinecap="round" /></>,
  glass: <><Cube top="#f6d9e3" left="#e9a9be" right="#d9839f" /><path d="M10 7.500 18 12" stroke="#fff5f8" strokeWidth="1.600" strokeLinecap="round" /></>,
  drum: <><ellipse cx="14" cy="8" rx="7.500" ry="3" fill="#f7d65a" /><path d="M6.500 8v12c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3V8c0 1.700-3.400 3-7.500 3S6.500 9.700 6.500 8Z" fill="#eeb920" /><path d="M6.500 13.500c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3" fill="none" stroke="#1d2238" strokeWidth="1.600" /></>,
};

export function ItemIcon({ icon, size = 26 }: { icon: string; size?: number }) {
  return <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">{ITEMS[icon] ?? ITEMS.box}</svg>;
}

// Side view of a truck in a carrier's colours, for the tracking card.
export function TruckArt({ cab, ink }: { cab: string; ink: string }) {
  return (
    <svg viewBox="0 0 72 44" width="64" height="40" aria-hidden="true">
      <ellipse cx="36" cy="40" rx="30" ry="2.6" fill="currentColor" opacity="0.1" />
      <rect x="20" y="6" width="48" height="24" rx="3.5" fill="#ffffff" stroke="currentColor" strokeOpacity="0.14" />
      <rect x="20" y="24" width="48" height="4" fill={ink} opacity="0.9" />
      <path d="M4 20c0-4 2.5-8 7-8h7v20H4Z" fill={cab} stroke="currentColor" strokeOpacity="0.14" />
      <path d="M7 20c0-2.4 1.6-4.4 4-4.4h3.5V22H7Z" fill="#1b2444" />
      <rect x="2.5" y="30" width="66" height="3.4" rx="1.4" fill="#232a47" />
      {[13, 46, 58].map((x) => <g key={x}><circle cx={x} cy="35" r="5" fill="#1d2238" /><circle cx={x} cy="35" r="2" fill="#d9deee" /></g>)}
    </svg>
  );
}
