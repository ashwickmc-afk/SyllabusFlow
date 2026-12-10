export type IconName =
  | 'dashboard'
  | 'calendar'
  | 'book'
  | 'sun'
  | 'repeat'
  | 'cards'
  | 'clipboard'
  | 'alert-triangle'
  | 'timer'
  | 'chart'
  | 'sliders'
  | 'menu'
  | 'close'
  | 'download'
  | 'upload'
  | 'shield'
  | 'database'
  | 'trash'
  | 'check'
  | 'info'
  | 'arrow-right'
  | 'monitor'
  | 'moon'
  | 'lock'
  | 'plus'
  | 'pencil'
  | 'play'
  | 'pause'
  | 'stop';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PATHS: Record<IconName, string[]> = {
  dashboard: [
    'M3 11 12 3l9 8',
    'M5 9.5V21h14V9.5',
    'M9.5 21v-7h5v7'
  ],
  calendar: [
    'M6 3v3M18 3v3',
    'M4 8h16',
    'M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
    'M8 12h2M14 12h2M8 16h2M14 16h2'
  ],
  book: [
    'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z',
    'M4 20.5A2.5 2.5 0 0 1 6.5 18H20',
    'M8 7h8M8 10.5h6'
  ],
  sun: [
    'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
    'M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42'
  ],
  repeat: [
    'M17 2.5 21 6l-4 3.5',
    'M3 11V9a3 3 0 0 1 3-3h15',
    'M7 21.5 3 18l4-3.5',
    'M21 13v2a3 3 0 0 1-3 3H3'
  ],
  cards: [
    'M8 5h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
    'M4 8v11a1 1 0 0 0 1 1h11',
    'M11 9h5M11 12.5h5'
  ],
  clipboard: [
    'M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3',
    'M9 3h6v4H9z',
    'm9 13 2 2 4-4'
  ],
  'alert-triangle': [
    'M12 3 2.5 20h19Z',
    'M12 9v5M12 17.2v.1'
  ],
  timer: [
    'M12 8v5l3 2',
    'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z',
    'M9 2h6'
  ],
  chart: [
    'M4 20V4',
    'M4 20h16',
    'M8 16v-4M13 16V8M18 16v-7'
  ],
  sliders: [
    'M4 7h10M18 7h2M4 17h2M10 17h10',
    'M14 4v6M6 14v6'
  ],
  menu: ['M4 7h16M4 12h16M4 17h16'],
  close: ['m6 6 12 12M18 6 6 18'],
  download: ['M12 3v12', 'm7 10 5 5 5-5', 'M4 20h16'],
  upload: ['M12 16V4', 'm7 9 5-5 5 5', 'M4 20h16'],
  shield: [
    'M12 3 20 6v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6Z',
    'm8.5 12 2.3 2.3L15.5 9.5'
  ],
  database: [
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z',
    'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
    'M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'
  ],
  trash: [
    'M4 7h16',
    'M9 7V4h6v3',
    'M6 7l1 14h10l1-14',
    'M10 11v6M14 11v6'
  ],
  check: ['m4 12.5 5 5L20 6.5'],
  info: ['M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z', 'M12 11v5M12 8v.1'],
  'arrow-right': ['M4 12h16', 'm13 5 7 7-7 7'],
  monitor: [
    'M3 5h18v12H3z',
    'M8 21h8M12 17v4'
  ],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z'],
  lock: [
    'M6 10h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z',
    'M8 10V7a4 4 0 0 1 8 0v3',
    'M12 14v3'
  ],
  plus: ['M12 5v14M5 12h14'],
  pencil: [
    'M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z',
    'm14.5 5.5 4 4'
  ],
  play: ['M8 5v14l11-7Z'],
  pause: ['M8 5v14M16 5v14'],
  stop: ['M6 6h12v12H6z']
};

export function createIcon(name: IconName, className = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', className);

  for (const pathData of PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathData);
    svg.append(path);
  }
  return svg;
}
