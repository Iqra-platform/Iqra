import type { GlyphName, TrackId } from './badge-catalog';

/**
 * Draws a badge as an SVG string: an eight-point star of dark enamel with a metal frame and a ribbon of stars.
 * The frame grows richer with each level:
 * 1 bronze, simple · 2 silver, simple · 3 gold with studs · 4 gold with a silver back star ·
 * 5 gold laurel and ruby gems · 6 wings, glow and a large gem. Specials are obsidian with gold and a gem.
 * Only built-in constants reach the markup, so the string is safe to insert.
 */

type Metal = 'bronze' | 'silver' | 'gold';

const METAL: Record<Metal, readonly string[]> = {
  bronze: ['#F7D0A6', '#C4804B', '#6E3815', '#E0A46E', '#4E250B'],
  silver: ['#FFFFFF', '#BCC4CE', '#69727E', '#E8ECF1', '#454C56'],
  gold: ['#FFF4C4', '#E9B947', '#8A5D0B', '#F7D57C', '#5F3F05'],
};

interface Tier {
  frame: Metal;
  trim: Metal;
  stars: number;
  studs?: boolean;
  backStar?: boolean;
  laurel?: Metal;
  gems?: boolean;
  crown?: boolean;
  special?: boolean;
}

const TIERS: Record<string, Tier> = {
  1: { frame: 'bronze', trim: 'bronze', stars: 1 },
  2: { frame: 'silver', trim: 'silver', stars: 2 },
  3: { frame: 'gold', trim: 'gold', stars: 3, studs: true },
  4: { frame: 'gold', trim: 'silver', stars: 4, studs: true, backStar: true },
  5: { frame: 'gold', trim: 'silver', stars: 5, studs: true, backStar: true, laurel: 'gold', gems: true },
  6: { frame: 'gold', trim: 'silver', stars: 6, studs: true, backStar: true, laurel: 'gold', gems: true, crown: true },
  special: { frame: 'gold', trim: 'silver', stars: 0, studs: true, backStar: true, special: true },
};

/** Enamel per track: [light, base, dark] for the radial fill. */
const ENAMEL: Record<TrackId | 'special', readonly [string, string, string]> = {
  horizons: ['#33A3A0', '#0E4B4F', '#04191A'],
  specialist: ['#5D6BD6', '#1F2766', '#090C26'],
  library: ['#C2425A', '#5A1325', '#1E0409'],
  researcher: ['#4FA867', '#164A2A', '#05180B'],
  review: ['#9363CC', '#3A1E5E', '#130722'],
  days: ['#3D83CC', '#133A66', '#051226'],
  hours: ['#CC8536', '#5C330D', '#1E0F02'],
  perseverance: ['#768595', '#2B3440', '#0C1015'],
  goals: ['#D9583A', '#6A1C0E', '#220703'],
  special: ['#4A505B', '#15181D', '#030405'],
};

const GLYPHS: Record<GlyphName, string> = {
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
  target: '<circle cx="10.5" cy="10.5" r="6.5"/><circle cx="10.5" cy="10.5" r="2.4"/><path d="M15.3 15.3L20.5 20.5"/>',
  books: '<path d="M4.5 4.5h3.2v15H4.5zM9.7 4.5h3.2v15H9.7zM15 5.6l3-.8 3.2 14.4-3 .8z"/>',
  quill: '<path d="M19.5 4.5c-6.5.8-11.3 5.7-13 12.2L5 19.5l2.8-1.4c6.4-1.8 11.1-6.6 11.7-13.6z"/><path d="M9.5 14.5l5-5"/>',
  review: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.2v4.6h-4.6"/><path d="M9 11.5h6M9 14.5h4"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.4"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M8.5 14.5l2 2 4-4"/>',
  hourglass: '<path d="M7 3.5h10M7 20.5h10"/><path d="M8 3.5c0 4.6 7.9 5.6 7.9 8.5S8 15.9 8 20.5M16 3.5c0 4.6-7.9 5.6-7.9 8.5S16 15.9 16 20.5"/>',
  mountain: '<path d="M2.8 19.5l6.4-11 3.7 6.1 2.6-3.8 5.7 8.7z"/>',
  flag: '<path d="M6.5 20.5v-16"/><path d="M6.5 4.5h11l-2.4 4 2.4 4h-11"/>',
  sunrise: '<path d="M3.5 18.5h17"/><path d="M7 18.5a5 5 0 0 1 10 0"/><path d="M12 5.5v3M5.2 9.7l2 2M18.8 9.7l-2 2"/>',
  moon: '<path d="M18.5 14.6A7.4 7.4 0 1 1 9.4 5.5a5.9 5.9 0 0 0 9.1 9.1z"/>',
  sprout: '<path d="M12 20.5v-8.5"/><path d="M12 12C12 8.2 9.3 6 5.2 6c0 3.9 2.7 6 6.8 6z"/><path d="M12 14.2c0-3.8 2.7-6 6.8-6 0 3.9-2.7 6-6.8 6z"/>',
  summit: '<path d="M2.8 20l7.2-12.3L17.2 20z"/><path d="M10 7.7V3.2l4.6 1.7L10 6.6"/>',
  openbook: '<path d="M3 5.6c3.2-1.2 6-1 9 1v13.2c-3-2-5.8-2.2-9-1z"/><path d="M21 5.6c-3.2-1.2-6-1-9 1v13.2c3-2 5.8-2.2 9-1z"/>',
  scales: '<path d="M12 4v16M8 20h8M5 7h14"/><path d="M5 7l-2.8 6h5.6zM19 7l-2.8 6h5.6z"/>',
};

let uid = 0;
const f2 = (n: number) => n.toFixed(2);
const P = (r: number, a: number, cx = 60, cy = 60): [number, number] => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
const starPts = (n: number, ro: number, ri: number, cx: number, cy: number, rot = -Math.PI / 2) =>
  Array.from({ length: n * 2 }, (_, i) => P(i % 2 ? ri : ro, rot + (i * Math.PI) / n, cx, cy).map(f2).join(',')).join(' ');

function defs(p: string, t: Tier, enamel: readonly string[]): string {
  const lin = (id: string, m: Metal) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${METAL[m].map((c, i) => `<stop offset="${i / 4}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const glyphMetal: Metal = t.frame === 'bronze' ? 'bronze' : t.frame === 'silver' ? 'silver' : 'gold';
  return `<defs>${lin(p + 'f', t.frame)}${lin(p + 't', t.trim)}${t.laurel ? lin(p + 'l', t.laurel) : ''}
    <linearGradient id="${p}y" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22">${METAL[glyphMetal].map((c, i) => `<stop offset="${i / 4}" stop-color="${c}"/>`).join('')}</linearGradient>
    <radialGradient id="${p}e" cx=".5" cy=".32" r=".78"><stop offset="0" stop-color="${enamel[0]}"/><stop offset=".55" stop-color="${enamel[1]}"/><stop offset="1" stop-color="${enamel[2]}"/></radialGradient>
    <radialGradient id="${p}g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFE7A0" stop-opacity=".95"/><stop offset=".55" stop-color="#E9B947" stop-opacity=".25"/><stop offset="1" stop-color="#E9B947" stop-opacity="0"/></radialGradient>
    <linearGradient id="${p}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB3C0"/><stop offset=".45" stop-color="#D21F48"/><stop offset="1" stop-color="#5A0418"/></linearGradient>
  </defs>`;
}

const glyph = (p: string, name: GlyphName, cx: number, cy: number, s: number) =>
  `<g transform="translate(${cx} ${cy}) scale(${s}) translate(-12 -12)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g stroke="#000" stroke-opacity=".6" stroke-width="3.6">${GLYPHS[name]}</g>
    <g stroke="url(#${p}y)" stroke-width="2.2">${GLYPHS[name]}</g></g>`;

const gem = (p: string, x: number, y: number, s: number) =>
  `<g transform="translate(${f2(x)} ${f2(y)}) scale(${s})"><polygon points="0,-7 6,-1 0,7 -6,-1" fill="url(#${p}r)" stroke="#2A0610" stroke-width="1.2"/><polygon points="0,-7 6,-1 0,-1.5 -6,-1" fill="#fff" opacity=".35"/></g>`;

function stars(n: number, cy: number, metalId: string): string {
  const gap = 9.5;
  const w = (n - 1) * gap;
  return Array.from({ length: n }, (_, i) =>
    `<polygon points="${starPts(5, 4.3, 1.9, 60 - w / 2 + i * gap, cy)}" fill="url(#${metalId})" stroke="#000" stroke-opacity=".55" stroke-width=".8"/>`).join('');
}

function laurel(p: string, cx: number, cy: number, r: number, from: number, to: number): string {
  let out = '';
  for (const side of [-1, 1]) {
    const n = 7;
    let d = '';
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + side * (from + ((to - from) * i) / n);
      const [x, y] = P(r, a, cx, cy);
      d += (i ? 'L' : 'M') + f2(x) + ' ' + f2(y);
      if (i > 0) {
        const deg = (a * 180) / Math.PI + (side > 0 ? 55 : -55) + 90;
        out += `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="6.2" ry="2.6" transform="rotate(${f2(deg)} ${f2(x)} ${f2(y)})" fill="url(#${p}l)" stroke="#000" stroke-opacity=".45" stroke-width=".7"/>`;
        const [x2, y2] = P(r + 4.5, a, cx, cy);
        out += `<ellipse cx="${f2(x2)}" cy="${f2(y2)}" rx="5" ry="2.2" transform="rotate(${f2(deg - 70)} ${f2(x2)} ${f2(y2)})" fill="url(#${p}l)" stroke="#000" stroke-opacity=".45" stroke-width=".7"/>`;
      }
    }
    out = `<path d="${d}" fill="none" stroke="url(#${p}l)" stroke-width="1.6"/>` + out;
  }
  return out;
}

function wings(p: string, cx: number, cy: number): string {
  let out = '';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const len = 36 - i * 3;
      const ang = ((-2 - i * 16) * Math.PI) / 180;
      const x = cx + side * 24;
      const y = cy - 2 + i * 2;
      const ex = x + side * len * Math.cos(ang);
      const ey = y + len * Math.sin(ang);
      const mx = (x + ex) / 2;
      const my = (y + ey) / 2;
      out += `<path d="M${f2(x)} ${f2(y)} Q${f2(mx + side * 2)} ${f2(my - 7)} ${f2(ex)} ${f2(ey)} Q${f2(mx)} ${f2(my + 4)} ${f2(x)} ${f2(y + 5)}Z" fill="url(#${p}f)" stroke="#000" stroke-opacity=".5" stroke-width=".8"/>`;
    }
  }
  return out;
}

function banner(p: string, y: number, t: Tier): string {
  const half = t.special ? 12 : Math.max(12, (t.stars - 1) * 4.75 + 8);
  const x1 = 60 - half;
  const x2 = 60 + half;
  const shape = `M${x1 - 8} ${y} H${x2 + 8} L${x2 + 2} ${y + 7} L${x2 + 8} ${y + 14} H${x1 - 8} L${x1 - 2} ${y + 7} Z`;
  return `<path d="${shape}" fill="#120F0A" opacity=".55" transform="translate(0 1.5)"/>
    <path d="${shape}" fill="url(#${p}e)" stroke="url(#${p}f)" stroke-width="2"/>
    ${t.special ? gem(p, 60, y + 7, 0.8) : stars(t.stars, y + 7, p + 'f')}`;
}

export interface BadgeArtSpec {
  /** A track badge (1..6) or a special one. */
  level: number | 'special';
  enamel: TrackId | 'special';
  glyph: GlyphName;
}

/** The badge's inner SVG markup for a 0 0 120 120 view box. */
export function badgeSvg(spec: BadgeArtSpec): string {
  const t = TIERS[String(spec.level)] ?? TIERS[1];
  const p = 'bdg' + uid++ + '-';
  const cy = 54;
  let s = defs(p, t, ENAMEL[spec.enamel]);
  if (t.crown) {
    s += `<circle cx="60" cy="${cy}" r="58" fill="url(#${p}g)"/>` + wings(p, 60, cy - 6);
    s += Array.from({ length: 16 }, (_, i) => {
      const a = (i * Math.PI) / 8 + Math.PI / 16;
      const [x1, y1] = P(40, a - 0.09, 60, cy);
      const [x2, y2] = P(57, a, 60, cy);
      const [x3, y3] = P(40, a + 0.09, 60, cy);
      return `<polygon points="${f2(x1)},${f2(y1)} ${f2(x2)},${f2(y2)} ${f2(x3)},${f2(y3)}" fill="url(#${p}f)"/>`;
    }).join('');
  }
  if (t.laurel) s += laurel(p, 60, cy, 47, 0.25, 1.75);
  if (t.backStar) {
    s += `<polygon points="${starPts(8, 50, 41, 60, cy, -Math.PI / 2 + Math.PI / 8)}" fill="url(#${p}t)" stroke="#000" stroke-opacity=".6" stroke-width="1.2"/>`;
  }
  const simple = !t.studs;
  s += `<polygon points="${starPts(8, 47, 37, 60, cy)}" fill="none" stroke="#000" stroke-opacity=".7" stroke-width="${simple ? 8 : 10}" stroke-linejoin="round"/>`;
  s += `<polygon points="${starPts(8, 47, 37, 60, cy)}" fill="url(#${p}e)" stroke="url(#${p}f)" stroke-width="${simple ? 5 : 6.5}" stroke-linejoin="round"/>`;
  s += `<circle cx="60" cy="${cy}" r="28" fill="none" stroke="url(#${p}t)" stroke-width="${simple ? 1.2 : 1.8}"/>`;
  if (!simple) s += `<polygon points="${starPts(8, 35, 27.5, 60, cy)}" fill="none" stroke="url(#${p}t)" stroke-width=".9" opacity=".7"/>`;
  if (t.studs) {
    s += Array.from({ length: 8 }, (_, i) => {
      const [x, y] = P(47, -Math.PI / 2 + (i * Math.PI) / 4, 60, cy);
      return t.gems && i % 2 === 0
        ? gem(p, x, y, 0.62)
        : `<circle cx="${f2(x)}" cy="${f2(y)}" r="2.2" fill="url(#${p}t)" stroke="#000" stroke-opacity=".5" stroke-width=".6"/>`;
    }).join('');
  }
  s += glyph(p, spec.glyph, 60, cy, simple ? 1.55 : 1.4);
  if (t.crown) s += gem(p, 60, cy - 50, 1.35);
  s += banner(p, 96, t);
  return s;
}
