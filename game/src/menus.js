// The paper menus laid over the game: title screen with mission cards, pause card and the
// delivery receipt (built by debrief.js). Every button works with the mouse and with the keyboard.

import { MISSIONS } from './missions.js';
import { bestFor } from './scoring.js';
import { createDebriefCard } from './debrief.js';
import { CODEX_TABS, codexCount, renderCodexTab } from './codex.js';
import { createLogbookBody } from './logbook.js';

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

const POSTMASTER = [
  "The wind doesn't read addresses. You do.",
  'Fold it crisp, fly it slow, set it down soft.',
  'Gulls think every letter is a sandwich. Go around them.',
  'Low? Find a thermal. Fast? Find the brake.',
  'A soggy letter is still a letter. A sunk one is not.',
];

/** The numbers on a mission card, all read from the mission itself. */
function missionFacts(m) {
  const wind = Math.hypot(m.wind.x, m.wind.z);
  return [
    ['RINGS', m.rings.length],
    ['PAR', `${m.parTime} s`],
    ['WIND', `${wind.toFixed(1)} m/s`],
    ['THERMALS', m.thermals.length],
    ['GULLS', m.flocks.reduce((n, f) => n + f.count, 0)],
    ['RING SIZE', `${m.rings[0].r * 2} m`],
  ];
}

function missionHazards(m) {
  const out = [];
  if (Math.hypot(m.wind.x, m.wind.z) > 2.5) out.push('CROSSWIND');
  if (m.rings[0].r < 10) out.push('NARROW RINGS');
  if (m.islands.some((i) => i.h > 100)) out.push('RIDGE');
  if (m.flocks.length > 1) out.push('GULL FLOCKS');
  else if (m.flocks.length) out.push('GULLS');
  if (m.wind.gust > 1.2) out.push('GUSTS');
  return out;
}

/** What the game holds, counted from the mission data rather than written by hand. */
function contentTotals() {
  const sum = (f) => MISSIONS.reduce((n, m) => n + f(m), 0);
  return [
    [MISSIONS.length, 'routes'],
    [sum((m) => m.rings.length), 'envelope rings'],
    [sum((m) => m.islands.length), 'islands'],
    [MISSIONS.length, 'piers'],
    [sum((m) => m.thermals.length), 'thermals'],
    [sum((m) => m.flocks.reduce((n, f) => n + f.count, 0)), 'gulls'],
    [MISSIONS.length, 'skies'],
    [6, 'instruments'],
    [MISSIONS.length * 3, 'stamps'],
  ];
}

export function createMenus(root, handlers) {
  let current = null;
  let page = null; // title, codex, logbook, pause, report
  let codexTab = 0;

  function show(node) {
    root.innerHTML = '';
    if (node) root.appendChild(node);
    root.classList.toggle('open', !!node);
    current = node;
    page = null;
  }

  function button(label, onClick, cls = '') {
    const b = el('button', `paper-button ${cls}`, label);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  return {
    get open() {
      return !!current;
    },

    get page() {
      return page;
    },

    /** The codex: four tabs of the numbers the game flies by. Left and Right switch tabs. */
    codex(tab = codexTab) {
      codexTab = (tab + CODEX_TABS.length) % CODEX_TABS.length;
      const card = el('div', 'menu book-menu');
      card.appendChild(el('div', 'board-line', 'SORTING OFFICE \u00b7 <b>CODEX</b>'));
      const tabs = el('div', 'tabs');
      CODEX_TABS.forEach(([name], i) => {
        const t = button(`${name} <small>${codexCount(i)}</small>`, () => this.codex(i), i === codexTab ? 'tab on' : 'tab');
        tabs.appendChild(t);
      });
      card.appendChild(tabs);
      const entries = el('div', 'codex-grid');
      renderCodexTab(entries, codexTab);
      card.appendChild(entries);
      const row = el('div', 'button-row');
      row.appendChild(button('Back <kbd>Esc</kbd>', () => this.title()));
      card.appendChild(row);
      show(card);
      page = 'codex';
    },

    logbook() {
      const card = el('div', 'menu book-menu');
      card.appendChild(el('div', 'board-line', 'SORTING OFFICE \u00b7 <b>LOGBOOK</b>'));
      card.appendChild(createLogbookBody());
      const row = el('div', 'button-row');
      row.appendChild(button('Back <kbd>Esc</kbd>', () => this.title()));
      card.appendChild(row);
      show(card);
      page = 'logbook';
    },

    /** Left / Right on the codex page. */
    codexStep(d) {
      if (page === 'codex') this.codex(codexTab + d);
    },

    title() {
      const screen = el('div', 'title-screen');
      const card = el('div', 'menu title-menu');
      const bests = MISSIONS.map((m) => bestFor(m.id));
      const stamps = bests.reduce((n, b) => n + (b?.stars ?? 0), 0);
      card.appendChild(el('div', 'board-line', `SORTING OFFICE \u00b7 ${MISSIONS.length} ROUTES \u00b7 <b>${stamps} OF ${MISSIONS.length * 3} STAMPS</b>`));
      card.appendChild(el('div', 'logo', '<span class="logo-plane">\u2708</span> Paper Plane Post'));
      card.appendChild(el('p', 'tagline', 'Fold. Launch. Deliver. A gliding postal service between sunrise islands.'));
      card.appendChild(el('div', 'board-line routes-line', 'CHOOSE A ROUTE'));
      const list = el('div', 'mission-list');
      MISSIONS.forEach((m, i) => {
        const best = bests[i];
        const facts = missionFacts(m);
        const c = el('button', 'mission-card');
        c.innerHTML = `<span class="mission-top"><span class="mission-num">${m.number}</span><span class="mission-time">${m.timeOfDay}</span></span>
          <span class="mission-name">${m.name}</span>
          <span class="mission-goal">${m.goal}</span>
          <span class="mission-facts">${facts.map(([k, v]) => `<span><small>${k}</small><b>${v}</b></span>`).join('')}</span>
          <span class="mission-hazards">${missionHazards(m).map((h) => `<em>${h}</em>`).join('')}</span>
          <span class="mission-best"><span class="dots">${[0, 1, 2].map((k) => `<i class="${(best?.stars ?? 0) > k ? 'on' : ''}"></i>`).join('')}</span>${best ? `best ${best.total}` : 'not flown yet'}</span>`;
        c.addEventListener('click', (e) => {
          e.stopPropagation();
          handlers.start(m.number);
        });
        list.appendChild(c);
      });
      card.appendChild(list);
      const books = el('div', 'button-row books');
      books.appendChild(button('Codex <kbd>C</kbd>', () => this.codex()));
      books.appendChild(button('Logbook <kbd>L</kbd>', () => this.logbook()));
      card.appendChild(books);
      card.appendChild(el('p', 'hint', 'Press <b>1</b>, <b>2</b> or <b>3</b>, or click a route. W/S climb and dive, A/D bank, Shift boost, Space brake; or drag the mouse to steer.'));
      screen.appendChild(card);
      // The postmaster's line, in its own card over the open sky.
      screen.appendChild(el('div', 'quote-card', `<small>POSTMASTER WREN \u00b7 LANTERN ISLE</small><p>\u201c${POSTMASTER[Math.floor(Math.random() * POSTMASTER.length)]}\u201d</p>`));
      screen.appendChild(el('div', 'live-tag', '<i></i> LIVE \u00b7 THE MORNING ROUND'));
      screen.appendChild(el('div', 'content-strip', contentTotals().map(([n, label]) => `<span><b>${n}</b> ${label}</span>`).join('<i>\u00b7</i>')));
      show(screen);
      page = 'title';
    },

    pause(mission) {
      const card = el('div', 'menu small-menu');
      card.appendChild(el('h2', null, 'Paused'));
      card.appendChild(el('p', null, `Mission ${mission.number}: ${mission.name}`));
      const row = el('div', 'button-row');
      row.appendChild(button('Resume <kbd>P</kbd>', handlers.resume));
      row.appendChild(button('Restart <kbd>R</kbd>', handlers.restart));
      row.appendChild(button('Missions <kbd>Esc</kbd>', handlers.menu));
      card.appendChild(row);
      show(card);
    },

    report(mission, session, saved) {
      const result = session.result;
      const card = createDebriefCard(mission, session, saved);
      const row = el('div', 'button-row');
      row.appendChild(button('Fly again <kbd>R</kbd>', handlers.restart));
      if (result.delivered && mission.number < MISSIONS.length) row.appendChild(button('Next mission <kbd>Enter</kbd>', handlers.next, 'primary'));
      row.appendChild(button('Missions <kbd>Esc</kbd>', handlers.menu));
      card.appendChild(row);
      show(card);
    },

    hide() {
      show(null);
    },
  };
}
