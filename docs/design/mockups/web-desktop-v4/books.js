// Fake books and helpers. Titles and authors are invented for the mockups; no reader data.
window.BOOKS = [
  ['The Salt Orchard', 'Mira Haddad', 'EPUB', 38], ['A Grammar of Rivers', 'Tomas Ellery', 'PDF', 64],
  ['Lanterns of Qadis', 'Layla Saber', 'EPUB', 21], ['Notes on Patience', 'Jonah Pryce', 'PDF', 51],
  ['The Paper Lighthouse', 'Amal Rashed', 'EPUB', 12], ['Small Hours', 'Ines Varga', 'EPUB', 100],
  ['The Weaver\u2019s Algebra', 'Owen Castell', 'PDF', 0], ['Field Notes from the Steppe', 'Sana Qureshi', 'EPUB', 0],
  ['On Quiet Attention', 'Petra Lind', 'PDF', 0], ['The Glass Minaret', 'Karim Nassar', 'EPUB', 0],
  ['Seven Winters', 'Hana Okafor', 'EPUB', 0], ['The Cartographer\u2019s Daughter', 'Rafael Moreno', 'PDF', 0],
];
window.cover = (i, extra = '') => `<div class="cover c${i + 1} ${extra}">${BOOKS[i][0]}</div>`;
document.querySelectorAll('[data-grid]').forEach((el) => {
  const [from, to] = el.dataset.grid.split('-').map(Number);
  el.innerHTML = BOOKS.slice(from, to).map((b, k) => {
    const i = from + k;
    const status = b[3] === 100 ? '<span class="st done">Finished</span>' : b[3] > 0 ? `<span class="st">${b[3]}%</span>` : '';
    return `<article class="bk">${cover(i)}<b>${b[0]}</b><span>${b[1]} · ${b[2]}</span>${status}</article>`;
  }).join('');
});
document.querySelectorAll('[data-cover]').forEach((el) => { el.outerHTML = cover(+el.dataset.cover, el.className); });
