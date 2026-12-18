// Datohjelpere på rene 'YYYY-MM-DD'-strenger (UTC internt, så sommertid aldri gir off-by-one).

const DAY = 86400000;

export const toUTC = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * DAY);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
export const weekday = (iso) => new Date(toUTC(iso)).getUTCDay(); // 0 = søndag
export const monthIndex = (iso) => +iso.slice(5, 7) - 1;

export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Alle måneder (0–11) som perioden berører. */
export function monthsInRange(from, to) {
  const out = new Set();
  for (let d = from; d <= to; d = addDays(d, 1)) out.add(monthIndex(d));
  return [...out];
}

/** Påskedag (gregoriansk, "anonym" algoritme). */
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return fromUTC(Date.UTC(year, month - 1, day));
}

/** Mandag i ISO-uke `week` i `year`. */
export function isoWeekMonday(year, week) {
  const jan4 = Date.UTC(year, 0, 4);
  const dow = (new Date(jan4).getUTCDay() + 6) % 7; // 0 = mandag
  return fromUTC(jan4 - dow * DAY + (week - 1) * 7 * DAY);
}

const NB_MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const NB_DAYS = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
export const fmtShort = (iso) => `${NB_DAYS[weekday(iso)]} ${+iso.slice(8, 10)}. ${NB_MONTHS[monthIndex(iso)]}`;
export const fmtDay = (iso) => `${+iso.slice(8, 10)}. ${NB_MONTHS[monthIndex(iso)]}`;
export const monthName = (i) => NB_MONTHS[i];

/**
 * Norske ferier som passer for solreiser, med søkevindu (tidligste avreise / siste hjemreise)
 * og foreslått varighet. Bare framtidige ferier returneres.
 */
export function holidayPresets(today = todayISO(), horizonDays = 400) {
  const y0 = +today.slice(0, 4);
  const out = [];
  for (const y of [y0, y0 + 1]) {
    // Juleferie: lørdag før julaften-uka → søndag etter nyttår
    const xmasStart = (() => { let d = `${y}-12-20`; while (weekday(d) !== 6) d = addDays(d, -1); return d; })();
    const xmasEnd = (() => { let d = `${y + 1}-01-02`; while (weekday(d) !== 0) d = addDays(d, 1); return d; })();
    out.push({ id: `jul-${y}`, label: `Juleferie ${y}`, earliest: xmasStart, latest: xmasEnd, nights: 7, flex: 3, note: 'Skolens juleferie' });

    for (const [week, who] of [[8, 'Oslo, Akershus m.fl.'], [9, 'Bergen, Trondheim m.fl.']]) {
      const mon = isoWeekMonday(y, week);
      out.push({ id: `vinter-${y}-u${week}`, label: `Vinterferie ${y} (uke ${week})`, earliest: addDays(mon, -2), latest: addDays(mon, 6), nights: 7, flex: 1, note: `Uke ${week}: ${who}` });
    }

    const e = easterSunday(y);
    out.push({ id: `paske-${y}`, label: `Påsken ${y}`, earliest: addDays(e, -9), latest: addDays(e, 1), nights: 8, flex: 2, note: `Fredag før palmesøndag → 2. påskedag (${fmtDay(addDays(e, 1))})` });

    const ascension = addDays(e, 39);
    out.push({ id: `kristi-${y}`, label: `Kr. himmelfart ${y}`, earliest: addDays(ascension, -1), latest: addDays(ascension, 4), nights: 4, flex: 1, note: 'Langhelg – ta fri fredag' });

    for (const [week, who] of [[40, 'Oslo m.fl.'], [41, 'Bergen, Trondheim m.fl.']]) {
      const mon = isoWeekMonday(y, week);
      out.push({ id: `host-${y}-u${week}`, label: `Høstferie ${y} (uke ${week})`, earliest: addDays(mon, -2), latest: addDays(mon, 6), nights: 7, flex: 1, note: `Uke ${week}: ${who}` });
    }
  }
  const horizon = addDays(today, horizonDays);
  return out
    .map((p) => ({ ...p, earliest: p.earliest < today ? today : p.earliest }))
    .filter((p) => p.latest > today && p.earliest <= horizon && daysBetween(p.earliest, p.latest) >= 2)
    .sort((a, b) => a.earliest.localeCompare(b.earliest));
}
