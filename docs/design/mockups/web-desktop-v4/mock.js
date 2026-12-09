// Builds the shared app shell around each <section class="frame"> so every page reuses one header and nav.
// data-shell: A = sidebar + avatar menu (recommended), B = icon rail, C = top navigation.
// data-active: library | notes | review | community | stats.  data-menu="open" shows the avatar menu.
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
window.ICONS = {
  library: I('<path d="M4 4v16M8 4v16M12 5l4 15M17 4.5l3.5 15"/>'),
  notes: I('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  review: I('<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v11"/>'),
  community: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  stats: I('<path d="M5 20V11M12 20V4M19 20v-6"/>'),
  user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  lock: I('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  badge: I('<circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-3 5 3-1.5-8"/>'),
  out: I('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l4-4-4-4M14 12H3"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  filter: I('<path d="M4 6h16M7 12h10M10 18h4"/>'),
  sort: I('<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>'),
  highlight: I('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'),
  note: I('<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>'),
  summary: I('<path d="M5 5h14M5 10h14M5 15h9M5 20h6"/>'),
  bookmark: I('<path d="M6 3h12v18l-6-4-6 4z"/>'),
  more: I('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  open: I('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  edit: I('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  quote: I('<path d="M7 7h4v4c0 3-1.5 5-4 6M15 7h4v4c0 3-1.5 5-4 6"/>'),
  help: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>'),
  chevL: I('<path d="m15 6-6 6 6 6"/>'), chevR: I('<path d="m9 6 6 6-6 6"/>'), chevD: I('<path d="m6 9 6 6 6-6"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  page: I('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>'),
  book: I('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>'),
  flame: I('<path d="M12 21c4 0 7-2.7 7-6.6 0-3.3-2.3-5.3-3.6-7.4-.4 2-1.4 3-2.4 3 0-3-1.5-5.5-4-7 .3 3-3 5.5-3 10 0 3.9 2.6 8 6 8z"/>'),
  check: I('<path d="m5 12 5 5L20 7"/>'),
  translate: I('<path d="M4 5h9M8.5 3v2c0 4-2 7-5 8.5M6 9c1 2 3 3.5 5.5 4.3M13 21l4-10 4 10M14.5 17.5h5"/>'),
  target: I('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  sync: I('<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>'),
  close: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  grid: I('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>'),
  list: I('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
};

const NAV = [
  ['library', 'Library'], ['notes', 'Notes'], ['review', 'Review', 9], ['community', 'Community'],
];
const avatar = (open) => `<button class="avatar-btn${open ? ' open' : ''}" aria-haspopup="menu" aria-label="Account menu"><span class="av">N</span>Noor<span class="caret"></span></button>`;
const menu = () => `<div class="menu" role="menu">
  <div class="who"><span class="av">N</span><div><b>Noor Rahman</b><small>Synced with Google Drive · 2 min ago</small></div></div>
  <a class="hover">${ICONS.user}Profile</a><a>${ICONS.stats}Reading stats</a><a>${ICONS.badge}Badges<kbd>7 of 24</kbd></a>
  <hr><a>${ICONS.gear}Settings<kbd>Ctrl ,</kbd></a><a>${ICONS.lock}Privacy</a><hr><a>${ICONS.out}Sign out</a></div>`;

function navLinks(active, cls) {
  return NAV.map(([k, label, n]) => `<a class="${cls}${k === active ? ' on' : ''}">${cls === 'nav' ? ICONS[k] : ''}<span>${label}</span>${n ? `<span class="n">${n}</span>` : ''}</a>`).join('');
}

document.querySelectorAll('section.frame').forEach((f) => {
  const shell = f.dataset.shell || 'A';
  const active = f.dataset.active || 'library';
  const open = f.dataset.menu === 'open';
  const main = f.innerHTML;
  const brand = `<div class="brand"><span class="logo">اقرأ</span>Iqra</div>`;
  const sync = `<span class="sync-chip"><i></i>Synced</span>`;
  let hdr, body;
  if (shell === 'C') {
    hdr = `<header class="hdr">${brand}<nav class="topnav">${navLinks(active, '')}<a class="${active === 'stats' ? 'on' : ''}">Stats</a></nav><span class="grow"></span>${sync}${avatar(open)}</header>`;
    body = `<div class="body nonav">${main}</div>`;
  } else if (shell === 'B') {
    hdr = `<header class="hdr">${brand}<span class="grow"></span>${sync}<button class="icon-btn" aria-label="Settings">${ICONS.gear}</button>${avatar(false).replace('<span class="caret"></span>', '')}</header>`;
    const side = NAV.map(([k, label, n]) => `<a class="nav${k === active ? ' on' : ''}">${ICONS[k]}<span>${label}</span>${n ? `<span class="n">${n}</span>` : ''}</a>`).join('')
      + `<a class="nav${active === 'stats' ? ' on' : ''}">${ICONS.stats}<span>Stats</span></a>`;
    body = `<div class="body rail"><nav class="side">${side}</nav>${main}</div>`;
  } else {
    hdr = `<header class="hdr">${brand}<span class="grow"></span>${sync}${avatar(open)}</header>`;
    body = `<div class="body"><nav class="side">${navLinks(active, 'nav')}<div class="sep"></div><a class="nav${active === 'stats' ? ' on' : ''}">${ICONS.stats}<span>Stats</span></a><div class="foot">Iqra 1.12 · web</div></nav>${main}</div>`;
  }
  f.innerHTML = hdr + body + (open ? menu() : '');
});
document.querySelectorAll('[data-i]').forEach((el) => { el.insertAdjacentHTML('afterbegin', ICONS[el.dataset.i] || ''); });
