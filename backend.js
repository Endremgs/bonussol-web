// Datakilde for frontenden. To moduser med samme grensesnitt:
// - server: lokal Node-server (/api/…) som henter ferske data fra sas.no via Chrome.
// - statisk: nettversjonen (GitHub Pages) leser et øyeblikksbilde i data/ laget av scripts/snapshot.mjs.

import { mergeCatalogs, decodeDays } from './shared/snapshot.js';

export const STATIC = document.querySelector('meta[name="bonussol-mode"]')?.content === 'static';

const memo = new Map();
function getJson(url) {
  if (!memo.has(url)) {
    memo.set(url, fetch(url, { cache: 'no-cache' }).then(async (r) => {
      if (!r.ok) throw new Error(`Fant ikke ${url} (${r.status})`);
      return r.json();
    }).catch((e) => {
      memo.delete(url);
      throw e;
    }));
  }
  return memo.get(url);
}

/** Bare statisk modus: { generatedAt, origins } for øyeblikksbildet. */
export async function snapshotInfo() {
  const s = await getJson('data/catalog.json');
  return { generatedAt: s.generatedAt, origins: Object.keys(s.origins) };
}

/** { destinations, errors } for valgte avreiser. */
export async function getCatalog(origins) {
  if (!STATIC) {
    const r = await fetch(`/api/catalog?origins=${origins.join(',')}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Feil ved henting av destinasjoner');
    return data;
  }
  const s = await getJson('data/catalog.json');
  return {
    destinations: mergeCatalogs(s.origins, origins),
    errors: origins.filter((o) => !s.origins[o]).map((o) => ({ origin: o, message: `${o} er ikke med i nettversjonens data` })),
  };
}

/**
 * Henter tilgjengelighet og kaller onEvent med samme hendelser som serverens NDJSON-strøm:
 * plan, route, error, done (og fatal ved feil fra serveren).
 */
export async function streamAvailability(q, { force = false } = {}, onEvent) {
  if (!STATIC) return streamFromServer(q, force, onEvent);

  const s = await getJson('data/catalog.json');
  const failed = new Set(s.failed ?? []);
  const files = await Promise.all(q.origins.map((o) => (s.origins[o] ? getJson(`data/routes/${o}.json`).catch((e) => ({ error: e.message })) : null)));
  const pairs = [];
  const errors = [];
  q.origins.forEach((o, i) => {
    const file = files[i];
    if (!file) return;
    if (file.error) return errors.push({ origin: o, message: file.error });
    for (const d of q.destinations) {
      if (file.routes[d]) pairs.push([o, d, file.routes[d]]);
      else if (failed.has(`${o}-${d}`)) errors.push({ origin: o, dest: d, message: `Mangler data for ${o}–${d} i siste oppdatering` });
    }
  });
  const total = pairs.length + errors.length;
  onEvent({ type: 'plan', total });
  let done = 0;
  for (const e of errors) onEvent({ type: 'error', ...e, done: ++done, total });
  for (const [origin, dest, r] of pairs) {
    const route = { origin, dest, outbound: decodeDays(r.o), inbound: decodeDays(r.i), fetchedAt: s.generatedAt, cached: false };
    onEvent({ type: 'route', route, done: ++done, total });
  }
  onEvent({ type: 'done', routes: pairs.length });
}

async function streamFromServer(q, force, onEvent) {
  const res = await fetch('/api/availability', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...q, force }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Feil ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (line.trim()) onEvent(JSON.parse(line));
    }
  }
}
