// Scores a finished delivery, awards stars and keeps the best result of each mission on this
// computer (localStorage; the game still runs if the browser refuses storage).

const STORE_KEY = 'paper-plane-post/bests/v1';

export const POINTS = {
  ring: 100,
  ringCentre: 60,
  landing: 600,
  perSecondUnderPar: 8,
  paperLeft: 200,
};

export function scoreDelivery(session) {
  const { mission, rings, plane } = session;
  const ringPoints = session.ringPoints;
  const landing = session.landing?.ok ? Math.round(POINTS.landing * session.landing.quality) + 200 : 0;
  const timeBonus = session.landing?.ok ? Math.round(Math.max(0, mission.parTime - session.time) * POINTS.perSecondUnderPar) : 0;
  const paper = session.landing?.ok ? Math.round(plane.paper * POINTS.paperLeft) : 0;
  const total = ringPoints + landing + timeBonus + paper;
  const allRings = rings.passedCount === rings.rings.length;
  let stars = 0;
  if (session.landing?.ok) {
    stars = 1;
    if (allRings) stars = 2;
    if (allRings && session.time <= mission.parTime && session.landing.quality >= 0.5) stars = 3;
  }
  return {
    delivered: !!session.landing?.ok,
    rows: [
      ['Rings', `${rings.passedCount} / ${rings.rings.length}`, ringPoints],
      ['Landing', session.landing?.ok ? `${Math.round(session.landing.quality * 100)}% smooth` : 'not delivered', landing],
      ['Time', `${session.time.toFixed(1)} s (par ${mission.parTime} s)`, timeBonus],
      ['Paper', `${Math.round(plane.paper * 100)}% crisp`, paper],
    ],
    total,
    stars,
  };
}

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function bestFor(missionId) {
  return readAll()[missionId] || null;
}

/** Saves a delivery if it beats the stored best; returns { best, isNew }. A failed flight is never a best. */
export function recordResult(missionId, result) {
  const all = readAll();
  const old = all[missionId];
  if (!result.delivered) return { best: old ?? null, isNew: false };
  const isNew = !old || result.total > old.total || (result.stars > (old.stars || 0));
  if (isNew) {
    all[missionId] = { total: Math.max(result.total, old?.total || 0), stars: Math.max(result.stars, old?.stars || 0) };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch {
      // Storage refused (private mode or a sandboxed page): the best lives for this visit only.
    }
  }
  return { best: all[missionId], isNew };
}
