// Kjernelogikken: fra rå SAS-tilgjengelighet per rute → konkrete tur/retur-forslag, rangert.
// Brukes både i nettleseren (umiddelbar refiltrering) og på serveren (overvåkninger).

import { addDays, daysBetween, monthIndex } from './dates.js';
import { sunScore, exoticScore, europeStatus } from './destinations.js';

export const CABINS = {
  AG: { short: 'Go', label: 'SAS Go (økonomi)' },
  AP: { short: 'Premium', label: 'SAS Premium (langdistanse)' },
  AB: { short: 'Plus/Business', label: 'Øvre kabin (SAS Plus i Europa / Business)' },
};

/**
 * @typedef {{date:string, availableSeatsTotal?:number, AG?:number, AP?:number, AB?:number}} DayAvail
 * @typedef {{origin:string, dest:string, outbound:DayAvail[], inbound:DayAvail[]}} Route
 * @typedef {{earliest:string, latest:string, nights:number, flex:number, pax:number,
 *            cabins:string[], origins?:string[]}} Query
 */

/** Første tillatte kabin (i prioritert rekkefølge) som har plass til alle. */
export function pickCabin(day, cabins, pax) {
  for (const c of cabins) if ((day[c] ?? 0) >= pax) return { cabin: c, seats: day[c] };
  return null;
}

export function nightRange(q) {
  return [Math.max(1, q.nights - q.flex), q.nights + q.flex];
}

/** Alle tur/retur-kombinasjoner som oppfyller vindu, varighet, antall reisende og kabin. */
export function buildTrips(routes, q) {
  const [minN, maxN] = nightRange(q);
  const trips = [];
  for (const r of routes) {
    const inbound = new Map();
    for (const d of r.inbound) {
      if (d.date < q.earliest || d.date > q.latest) continue;
      const pick = pickCabin(d, q.cabins, q.pax);
      if (pick) inbound.set(d.date, pick);
    }
    if (!inbound.size) continue;
    for (const d of r.outbound) {
      if (d.date < q.earliest || d.date > q.latest) continue;
      const out = pickCabin(d, q.cabins, q.pax);
      if (!out) continue;
      for (let n = minN; n <= maxN; n++) {
        const ret = addDays(d.date, n);
        if (ret > q.latest) break;
        const back = inbound.get(ret);
        if (!back) continue;
        trips.push({
          id: `${r.origin}-${r.dest}-${d.date}-${ret}`,
          origin: r.origin,
          dest: r.dest,
          out: { date: d.date, ...out },
          ret: { date: ret, ...back },
          nights: n,
        });
      }
    }
  }
  return trips;
}

/**
 * Score 0–1. Vekter sol, eksotisk, hvor godt varigheten treffer, og om man slipper å posisjonere seg.
 * `country` trengs for å dempe destinasjoner utenfor Europa (Amex Classic gjelder bare Europa).
 */
export function scoreTrip(trip, q, country) {
  const mid = addDays(trip.out.date, Math.floor(trip.nights / 2));
  const sun = sunScore(trip.dest, monthIndex(mid));
  const exotic = exoticScore(trip.dest);
  const fit = 1 - Math.abs(trip.nights - q.nights) / (q.flex + 1);
  const home = (q.origins?.[0] ?? 'OSL') === trip.origin ? 1 : 0.4;
  const seats = Math.min(trip.out.seats, trip.ret.seats) >= q.pax + 2 ? 1 : 0.5;
  let score = 0.35 * sun + 0.25 * exotic + 0.2 * fit + 0.15 * home + 0.05 * seats;
  if (country && europeStatus(country) === 'no') score *= 0.6;
  return { score, parts: { sun, exotic, fit, home, seats } };
}

/** Grupper per destinasjon, beste først. `catalog` = { [code]: {country, ...} }. */
export function groupByDestination(trips, q, catalog = {}) {
  const groups = new Map();
  for (const t of trips) {
    const country = catalog[t.dest]?.country;
    const scored = { ...t, ...scoreTrip(t, q, country) };
    if (!groups.has(t.dest)) groups.set(t.dest, { dest: t.dest, trips: [] });
    groups.get(t.dest).trips.push(scored);
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.trips.sort((a, b) => b.score - a.score || a.out.date.localeCompare(b.out.date));
    g.best = g.trips[0].score;
    g.origins = [...new Set(g.trips.map((t) => t.origin))];
  }
  return out.sort((a, b) => b.best - a.best);
}

/**
 * "Nesten-treff": ruter uten gyldige turer, men med seter i nærheten. Gir et hint om hvor mye
 * man må strekke seg (varighet eller vindu) for å få en reise.
 */
export function nearMisses(routes, q, tripsFound) {
  const hasTrip = new Set(tripsFound.map((t) => `${t.origin}-${t.dest}`));
  const [minN, maxN] = nightRange(q);
  const slack = 4;
  const lo = addDays(q.earliest, -slack);
  const hi = addDays(q.latest, slack);
  const misses = [];
  for (const r of routes) {
    if (hasTrip.has(`${r.origin}-${r.dest}`)) continue;
    const outs = r.outbound.filter((d) => d.date >= lo && d.date <= hi && pickCabin(d, q.cabins, q.pax));
    const ins = r.inbound.filter((d) => d.date >= lo && d.date <= hi && pickCabin(d, q.cabins, q.pax));
    if (!outs.length && !ins.length) continue;
    let best = null;
    for (const o of outs) {
      for (const i of ins) {
        const n = daysBetween(o.date, i.date);
        if (n < 1 || n > 21) continue;
        const nightsOff = n < minN ? minN - n : n > maxN ? n - maxN : 0;
        const windowOff = Math.max(0, daysBetween(o.date, q.earliest)) + Math.max(0, daysBetween(q.latest, i.date));
        const penalty = nightsOff + windowOff * 1.5;
        if (!best || penalty < best.penalty) best = { out: o.date, ret: i.date, nights: n, nightsOff, windowOff, penalty };
      }
    }
    const inWindow = (d) => d.date >= q.earliest && d.date <= q.latest;
    const legs = (arr) => arr.filter(inWindow).map((d) => ({ date: d.date, ...pickCabin(d, q.cabins, q.pax) }));
    const outDates = legs(outs);
    const inDates = legs(ins);
    misses.push({ origin: r.origin, dest: r.dest, outCount: outDates.length, inCount: inDates.length, outDates, inDates, best });
  }
  return misses.sort((a, b) => (a.best?.penalty ?? 99) - (b.best?.penalty ?? 99));
}

/** Forhåndsutfylt SAS-søk (Betal med poeng). Selve bookingen skjer hos SAS. */
export function sasBookingUrl(trip, pax) {
  const p = new URLSearchParams({
    origin: trip.origin,
    destination: trip.dest,
    outboundDate: trip.out.date,
    inboundDate: trip.ret.date,
    tripType: 'RT',
    adults: String(pax),
  });
  return `https://www.sas.no/?${p}&payWithPoints=`;
}

/** Forhåndsutfylt enveissøk hos SAS (Betal med poeng), f.eks. når det bare finnes seter én vei. */
export function sasOneWayUrl(from, to, date, pax) {
  const p = new URLSearchParams({ origin: from, destination: to, outboundDate: date, tripType: 'OW', adults: String(pax) });
  return `https://www.sas.no/?${p}&payWithPoints=`;
}
