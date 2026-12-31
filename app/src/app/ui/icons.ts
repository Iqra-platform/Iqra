// Bespoke Iqra icon set — matched 1.7 stroke weight, soft literary duotone ink washes
// (fill-opacity=".13") on key objects, and warm rounded geometry adapted for RTL/LTR reading.
const CHEV_LEFT = '<path d="M14.5 18 8.8 12.3a.42.42 0 0 1 0-.6L14.5 6"/>';

const ICON = {
  back: CHEV_LEFT,
  search:
    '<circle cx="10.8" cy="10.8" r="6.6" fill="currentColor" fill-opacity=".08"/><path d="M19.8 19.8 15.6 15.6"/>',
  heart:
    '<path d="M20.6 8.6c0 4.6-8.6 10.2-8.6 10.2S3.4 13.2 3.4 8.6a4.5 4.5 0 0 1 8.6-1.5 4.5 4.5 0 0 1 8.6 1.5z" fill="currentColor" fill-opacity=".12"/>',
  bookmark:
    '<path d="M6.8 4.2A1.7 1.7 0 0 1 8.5 2.5h7a1.7 1.7 0 0 1 1.7 1.7v16.3l-5.2-3.7-5.2 3.7z" fill="currentColor" fill-opacity=".11"/>',
  bookmarkFill:
    '<path d="M6.8 4.2A1.7 1.7 0 0 1 8.5 2.5h7a1.7 1.7 0 0 1 1.7 1.7v16.3l-5.2-3.7-5.2 3.7z" fill="currentColor"/>',
  list: '<path d="M8.5 6.5h11.5M8.5 12h11.5M8.5 17.5h11.5"/><circle cx="4.8" cy="6.5" r=".9" fill="currentColor"/><circle cx="4.8" cy="12" r=".9" fill="currentColor"/><circle cx="4.8" cy="17.5" r=".9" fill="currentColor"/>',
  area: '<path d="M4.5 9V5.5a1 1 0 0 1 1-1H9M15 4.5h3.5a1 1 0 0 1 1 1V9M19.5 15v3.5a1 1 0 0 1-1 1H15M9 19.5H5.5a1 1 0 0 1-1-1V15"/>',
  reflow: '<path d="M4.5 6.2h15M4.5 10.6h15M4.5 15h10.5M4.5 19.2h6.8"/>',
  pageview:
    '<rect x="5" y="3.2" width="14" height="17.6" rx="2.2" fill="currentColor" fill-opacity=".09"/><path d="M8.5 7.8h7M8.5 11.4h7M8.5 15h4.2"/>',
  chevL: CHEV_LEFT,
  chevR: '<path d="M9.5 6l5.7 5.7a.42.42 0 0 1 0 .6L9.5 18"/>',
  summary:
    '<rect x="4.5" y="3.5" width="15" height="17" rx="2.4" fill="currentColor" fill-opacity=".10"/><path d="M8 8.2h8M8 12h8M8 15.8h4.8"/>',
  summaryPlus:
    '<path d="M12 20.5H6.8a2.2 2.2 0 0 1-2.2-2.2V5.7a2.2 2.2 0 0 1 2.2-2.2h10.4a2.2 2.2 0 0 1 2.2 2.2v5.3" fill="currentColor" fill-opacity=".09"/><path d="M8 8.2h8M8 12h4.2M17 14v6.8m-3.4-3.4h6.8"/>',
  note:
    '<path d="M5.2 4.4A1.4 1.4 0 0 1 6.6 3h8.4l3.8 3.8v12.8a1.4 1.4 0 0 1-1.4 1.4H6.6a1.4 1.4 0 0 1-1.4-1.4z" fill="currentColor" fill-opacity=".10"/><path d="M14.8 3v4h4M8.8 11.8h6.4M8.8 15.5h4.2"/>',
  tag: '<path d="M4 12.2V5.4A1.4 1.4 0 0 1 5.4 4h6.8l7.8 7.8a1.4 1.4 0 0 1 0 2l-6.2 6.2a1.4 1.4 0 0 1-2 0z" fill="currentColor" fill-opacity=".10"/><circle cx="8.6" cy="8.6" r="1.2" fill="currentColor"/>',
  translate:
    '<path d="M4 5.2h9M8.5 3.2v2M11 5.2c-.8 3.8-3.6 6.8-7 8.2M6.3 8.8c1.4 2 3.3 3.6 5.7 4.6M13.2 20.6l3.9-8.8 3.9 8.8M14.6 17.8h5"/>',
  copy:
    '<rect x="8.2" y="8.2" width="11.6" height="11.6" rx="2.4" fill="currentColor" fill-opacity=".11"/><path d="M15.8 8.2V6.4a2.2 2.2 0 0 0-2.2-2.2H6.4a2.2 2.2 0 0 0-2.2 2.2v7.2a2.2 2.2 0 0 0 2.2 2.2h1.8"/>',
  check: '<path d="M5 12.4 9.8 17.2 19 7.6"/>',
  // Bespoke Library shelf: two bound volumes + leaning folio resting on a baseline.
  library:
    '<rect x="4.2" y="4.5" width="3.8" height="14.5" rx="1.1" fill="currentColor" fill-opacity=".15"/><rect x="9.6" y="3.5" width="4" height="15.5" rx="1.1" fill="currentColor" fill-opacity=".10"/><path d="M15.6 5.5 18.8 4.7l2.9 13.7-3.2.8z" fill="currentColor" fill-opacity=".15"/><path d="M3.2 20.4h17.6"/>',
  // Bespoke Notes: calligraphic qalam/nib resting above a manuscript line.
  notes:
    '<path d="M4.5 19.5h4.2L19 9.2a2.4 2.4 0 0 0 0-3.4l-.8-.8a2.4 2.4 0 0 0-3.4 0L4.5 15.3z" fill="currentColor" fill-opacity=".13"/><path d="M13.4 6.6 17.4 10.6M4.5 19.5h15"/>',
  words:
    '<path d="M4.2 6.4A1.9 1.9 0 0 1 6.1 4.5h11.8a1.9 1.9 0 0 1 1.9 1.9v7.8a1.9 1.9 0 0 1-1.9 1.9H9.5l-5.3 3.7z" fill="currentColor" fill-opacity=".10"/><path d="M8.2 9.4h7.6M8.2 12.6h4.8"/>',
  // Bespoke Review flashcards: layered tactile cards with a subtle memory emblem.
  cards:
    '<rect x="3.5" y="7.2" width="13.2" height="13" rx="2.6" fill="currentColor" fill-opacity=".14"/><path d="M7.6 7.2V5.6a2.3 2.3 0 0 1 2.3-2.3h8.3a2.3 2.3 0 0 1 2.3 2.3v8.4a2.3 2.3 0 0 1-2.3 2.3h-1.5"/><path d="M7.2 12.6h5.8M7.2 15.8h3.6"/>',
  speaker:
    '<path d="M4.2 9.6v4.8h3.4l4.6 4V5.6l-4.6 4z" fill="currentColor" fill-opacity=".13"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4"/>',
  stats:
    '<rect x="4.5" y="11.5" width="3.4" height="8" rx="1.1" fill="currentColor" fill-opacity=".12"/><rect x="10.3" y="4.5" width="3.4" height="15" rx="1.1" fill="currentColor" fill-opacity=".18"/><rect x="16.1" y="8.5" width="3.4" height="11" rx="1.1" fill="currentColor" fill-opacity=".12"/><path d="M3.2 20.5h17.6"/>',
  x: '<path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8"/>',
  quote:
    '<path d="M10 7.2H6.6A2.6 2.6 0 0 0 4 9.8v3.2h4.4A1.6 1.6 0 0 0 10 11.4zM20 7.2h-3.4A2.6 2.6 0 0 0 14 9.8v3.2h4.4a1.6 1.6 0 0 0 1.6-1.6z" fill="currentColor" fill-opacity=".14"/><path d="M4 13c0 2.4 1.1 3.9 3.1 4.4M14 13c0 2.4 1.1 3.9 3.1 4.4"/>',
  // "Aa": warm literary typography settings mark.
  textSettings:
    '<path d="M2.6 18 7.6 5.8 12.6 18M4.2 14.2h6.8"/><circle cx="17.1" cy="15.2" r="2.7" fill="currentColor" fill-opacity=".10"/><path d="M19.8 12.5V18"/>',
  // Bespoke open folio book with arched page spread.
  bookOpen:
    '<path d="M12 6.8C10.2 5.2 7.8 4.5 3.8 4.5v13.2c4 0 6.4.7 8.2 2.2 1.8-1.5 4.2-2.2 8.2-2.2V4.5c-4 0-6.4.7-8.2 2.3z" fill="currentColor" fill-opacity=".12"/><path d="M12 6.8v13.1"/>',
  type: '<path d="M3 18 8 6l5 12M4.6 14.2h6.8M15 18l3-7 3 7M15.9 16h4.2"/>',
  upload: '<path d="M12 15.2V4.2M7.6 8.6 12 4.2l4.4 4.4M4.8 19.8h14.4"/>',
  trash:
    '<path d="M4.8 7h14.4M9.6 7V4.6a1 1 0 0 1 1-1h2.8a1 1 0 0 1 1 1V7M6.8 7l1 12.4a1.6 1.6 0 0 0 1.6 1.4h5.2a1.6 1.6 0 0 0 1.6-1.4L17.2 7" fill="currentColor" fill-opacity=".08"/>',
  edit: '<path d="M4.5 19.5h4.2L19 9.2a2.2 2.2 0 0 0 0-3.1l-1.1-1.1a2.2 2.2 0 0 0-3.1 0L4.5 15.3z" fill="currentColor" fill-opacity=".11"/>',
  gear: '<circle cx="12" cy="12" r="3.1" fill="currentColor" fill-opacity=".14"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  download: '<path d="M12 4.2v11M7.6 10.8 12 15.2l4.4-4.4M4.8 19.8h14.4"/>',
  filter: '<path d="M4.2 6.5h15.6M7.2 12h9.6M10.2 17.5h3.6"/>',
  cloud:
    '<path d="M7.6 18.5a4.4 4.4 0 0 1-.4-8.78 6 6 0 0 1 11.2.88 3.9 3.9 0 0 1-.9 7.9z" fill="currentColor" fill-opacity=".12"/>',
  wifiOff:
    '<path d="M3 3l18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 3.2-2M19 12.9a10 10 0 0 0-6-2.8M2 8.8A15 15 0 0 1 7 5.7M22 8.8A15 15 0 0 0 12 5"/><circle cx="12" cy="19.6" r=".8" fill="currentColor"/>',
  // Bespoke Community: Reading Circle arc joining two readers.
  community:
    '<circle cx="9.2" cy="8.2" r="3.2" fill="currentColor" fill-opacity=".14"/><path d="M3.4 19.8a5.8 5.8 0 0 1 11.6 0" fill="currentColor" fill-opacity=".09"/><circle cx="17" cy="9.2" r="2.5" fill="currentColor" fill-opacity=".12"/><path d="M15.8 14.3a4.9 4.9 0 0 1 4.8 5.5"/>',
  user: '<circle cx="12" cy="8.2" r="3.8" fill="currentColor" fill-opacity=".14"/><path d="M4.5 20.4a7.5 7.5 0 0 1 15 0" fill="currentColor" fill-opacity=".10"/>',
  lock: '<rect x="5" y="10.8" width="14" height="9.2" rx="2.4" fill="currentColor" fill-opacity=".11"/><path d="M8.2 10.8V8a3.8 3.8 0 0 1 7.6 0v2.8"/>',
  chevD: '<path d="M6.2 9.2 12 15l5.8-5.8"/>',
  zoomIn:
    '<circle cx="10.8" cy="10.8" r="6.6" fill="currentColor" fill-opacity=".08"/><path d="M19.8 19.8 15.6 15.6M10.8 7.8v6M7.8 10.8h6"/>',
  zoomOut:
    '<circle cx="10.8" cy="10.8" r="6.6" fill="currentColor" fill-opacity=".08"/><path d="M19.8 19.8 15.6 15.6M7.8 10.8h6"/>',
  grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  highlighter:
    '<path d="M14.4 4.4 19.6 9.6 11.2 18l-5.4 1.2L7 13.8z" fill="currentColor" fill-opacity=".14"/><path d="M4 20.6h10.5"/>',
  areaSelect:
    '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="2.5 2.5"/><rect x="8.2" y="8.2" width="7.6" height="7.6" rx="1.2" fill="currentColor" fill-opacity=".14"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity=".10"/><path d="M8.3 12.3 10.8 14.8 15.7 9.4"/>',
  checkCircleFill:
    '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><path d="M8.3 12.3 10.8 14.8 15.7 9.4" stroke="var(--paper, #fff)"/>',
  progress: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5H12z" fill="currentColor"/>',
  undo: '<path d="M8.8 14 4.2 9.2 8.8 4.4M4.5 9.2h10a5.8 5.8 0 0 1 0 11.6h-3"/>',
  redo: '<path d="M15.2 14 19.8 9.2 15.2 4.4M19.5 9.2h-10a5.8 5.8 0 0 0 0 11.6h3"/>',
  history: '<path d="M3.2 12a8.8 8.8 0 1 0 2.9-6.5M3.2 4.2v4.8H8"/><path d="M12 7.8V12l3 2"/>',
  historyFwd: '<path d="M20.8 12a8.8 8.8 0 1 1-2.9-6.5M20.8 4.2v4.8H16"/><path d="M12 7.8V12l3 2"/>',
  fullscreen:
    '<path d="M4.5 9V5.5a1 1 0 0 1 1-1H9M15 4.5h3.5a1 1 0 0 1 1 1V9M19.5 15v3.5a1 1 0 0 1-1 1H15M9 19.5H5.5a1 1 0 0 1-1-1V15"/>',
  noteFill:
    '<path d="M5.2 4.4A1.4 1.4 0 0 1 6.6 3h8.4l3.8 3.8v12.8a1.4 1.4 0 0 1-1.4 1.4H6.6a1.4 1.4 0 0 1-1.4-1.4z" fill="currentColor"/><path d="M8.8 11.8h6.4M8.8 15.5h4.2" stroke="var(--surface, #fff)"/>',
  more: '<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  external: '<path d="M14 5h5v5M19 5l-8.2 8.2M17 14v4.2a1.6 1.6 0 0 1-1.6 1.6H6.6A1.6 1.6 0 0 1 5 18.2V9.4A1.6 1.6 0 0 1 6.6 7.8H10"/>',
  device:
    '<rect x="6.8" y="3.2" width="10.4" height="17.6" rx="2.4" fill="currentColor" fill-opacity=".10"/><path d="M10.8 17.6h2.4"/>',
  notePlus:
    '<path d="M5.2 4.4A1.4 1.4 0 0 1 6.6 3h8.4l3.8 3.8v12.8a1.4 1.4 0 0 1-1.4 1.4H6.6a1.4 1.4 0 0 1-1.4-1.4z" fill="currentColor" fill-opacity=".10"/><path d="M12 10v6M9 13h6"/>',
  signOut:
    '<path d="M14 4.2h3.8a2 2 0 0 1 2 2v11.6a2 2 0 0 1-2 2H14M10 16 6 12l4-4M6 12h10"/>',
  globe:
    '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity=".08"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5z"/>',
  restore: '<path d="M4.2 12a7.8 7.8 0 1 0 2.3-5.6M4.2 4.4v4h4"/><path d="M12 8.2V13h3.8"/>',
  bell: '<path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.5 2H4.7z" fill="currentColor" fill-opacity=".12"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  calendar:
    '<rect x="4" y="5.2" width="16" height="14.8" rx="2.4" fill="currentColor" fill-opacity=".10"/><path d="M4 10h16M8.5 3.2v3.6M15.5 3.2v3.6"/>',
  sort: '<path d="M7.2 4.5v15M3.8 16.2 7.2 19.6l3.4-3.4"/><path d="M16.8 19.5v-15m-3.4 3.3 3.4-3.4 3.4 3.4"/>',
  help: '<circle cx="12" cy="12" r="8.8" fill="currentColor" fill-opacity=".09"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2-2.4 3.5"/><circle cx="12" cy="16.9" r=".8" fill="currentColor"/>',
  viewStream:
    '<rect x="4" y="4.2" width="16" height="6.8" rx="2" fill="currentColor" fill-opacity=".10"/><rect x="4" y="13" width="16" height="6.8" rx="2" fill="currentColor" fill-opacity=".10"/>',
  viewBooks:
    '<rect x="4" y="4.2" width="5.2" height="6.8" rx="1.2" fill="currentColor" fill-opacity=".14"/><path d="M12 6.2h8M12 9.2h6"/><rect x="4" y="13" width="5.2" height="6.8" rx="1.2" fill="currentColor" fill-opacity=".14"/><path d="M12 15h8M12 18h6"/>',
  share:
    '<path d="M12 3.8v11M7.6 8.2 12 3.8l4.4 4.4"/><path d="M5 13.5v4.7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4.7" fill="currentColor" fill-opacity=".09"/>',
  snooze:
    '<circle cx="12" cy="13" r="7.5" fill="currentColor" fill-opacity=".12"/><path d="M12 9.4v3.8l2.7 1.5M5.4 4.6 3.2 6.8M18.6 4.6 20.8 6.8"/>',
  eyeOff:
    '<path d="M3 3l18 18M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5"/><path d="M9.9 5.3A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a18.2 18.2 0 0 1-3.2 4.3M6.6 6.6C4.1 8.3 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" fill="currentColor" fill-opacity=".07"/>',
} as const;

export type IconName = keyof typeof ICON;

export function icon(name: IconName, size = 22): string {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
}
