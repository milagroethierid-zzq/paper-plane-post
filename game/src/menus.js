// The paper menus laid over the game: title screen with mission cards, pause card and the
// delivery report with stars. Every button works with the mouse and with the keyboard.

import { MISSIONS } from './missions.js';
import { bestFor } from './scoring.js';

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

function starString(n) {
  return '\u2605'.repeat(n) + '\u2606'.repeat(3 - n);
}

export function createMenus(root, handlers) {
  let current = null;

  function show(node) {
    root.innerHTML = '';
    if (node) root.appendChild(node);
    root.classList.toggle('open', !!node);
    current = node;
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

    title() {
      const card = el('div', 'menu title-menu');
      card.appendChild(el('div', 'logo', '<span class="logo-plane">\u2708</span> Paper Plane Post'));
      card.appendChild(el('p', 'tagline', 'Fold. Launch. Deliver. A gliding postal service between sunrise islands.'));
      const list = el('div', 'mission-list');
      MISSIONS.forEach((m) => {
        const best = bestFor(m.id);
        const c = el('button', 'mission-card');
        c.innerHTML = `<span class="mission-num">${m.number}</span>
          <span class="mission-name">${m.name}</span>
          <span class="mission-goal">${m.goal}</span>
          <span class="mission-best">${best ? `${starString(best.stars)}  best ${best.total}` : starString(0)}</span>`;
        c.addEventListener('click', (e) => {
          e.stopPropagation();
          handlers.start(m.number);
        });
        list.appendChild(c);
      });
      card.appendChild(list);
      card.appendChild(el('p', 'hint', 'Press <b>1</b>, <b>2</b> or <b>3</b>, or click a mission. Keyboard: W/S climb and dive, A/D bank, Shift boost, Space brake. Mouse: drag to steer.'));
      show(card);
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
      const card = el('div', 'menu report-menu');
      card.appendChild(el('h2', null, result.delivered ? 'Delivered!' : 'Not delivered'));
      card.appendChild(el('div', 'stars', starString(result.stars)));
      if (!result.delivered) card.appendChild(el('p', 'reason', session.crash?.reason ?? 'The letter did not arrive.'));
      else card.appendChild(el('p', 'reason good', session.landing.reason));
      const table = el('table', 'score-table');
      for (const [name, detail, pts] of result.rows) {
        table.appendChild(el('tr', null, `<td>${name}</td><td>${detail}</td><td>${pts}</td>`));
      }
      table.appendChild(el('tr', 'total', `<td>Total</td><td></td><td>${result.total}</td>`));
      card.appendChild(table);
      card.appendChild(el('p', 'best', saved.isNew ? 'New best on this computer!' : `Best on this computer: ${saved.best.total} ${starString(saved.best.stars)}`));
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
