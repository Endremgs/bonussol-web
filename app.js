import { ORIGINS, ORIGIN_GROUPS, DESTINATION_GROUPS, DESTINATION_META, europeStatus, expandGroup, climateFor, sunScore, exoticScore } from './shared/destinations.js';
import { holidayPresets, todayISO, addDays, daysBetween, monthsInRange, fmtShort, fmtDay, monthName, monthIndex, weekday } from './shared/dates.js';
import { buildTrips, groupByDestination, nearMisses, sasBookingUrl, sasOneWayUrl, nightRange, pickCabin } from './shared/trips.js';
import { STATIC, getCatalog, streamAvailability, snapshotInfo } from './backend.js';

// ---------------------------------------------------------------- hjelpere
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privat modus */ } },
};
const CABIN_SHORT = { AG: 'Go', AP: 'Premium', AB: 'Plus' };
const TODAY = todayISO();
const MAX_DATE = addDays(TODAY, 360);
const HOLIDAYS = holidayPresets(TODAY);

// ---------------------------------------------------------------- tilstand
const state = {
  origins: ['OSL'],
  destinations: new Set(['LPA', 'TFS', 'ACE', 'FUE', 'SPC', 'FNC']),
  earliest: null,
  latest: null,
  nights: 7,
  flex: 1,
  pax: 2,
  cabin: 'go',
  direct: false,
  catalog: [],
  catalogByCode: {},
  catalogLoading: false,
  catalogError: null,
  showNonEurope: false,
  destFilter: '',
  // resultater
  routes: [],
  fetchedQuery: null,
  searching: false,
  progress: { done: 0, total: 0 },
  searchErrors: [],
  searchMeta: null,
  sort: 'best',
  hideNonEurope: true,
  originFilter: 'all',
  expanded: new Set(),
  showAllMisses: false,
  selected: {}, // dest -> trip id
  highlightIds: new Set(),
  watches: [],
  snapshot: null, // statisk modus: { generatedAt, origins }
};

function applyQuery(q) {
  if (q.origins?.length) state.origins = q.origins;
  if (q.destinations?.length) state.destinations = new Set(q.destinations);
  if (q.earliest) state.earliest = q.earliest < TODAY ? TODAY : q.earliest;
  if (q.latest) state.latest = q.latest;
  if (q.nights) state.nights = q.nights;
  if (q.flex !== undefined) state.flex = q.flex;
  if (q.pax) state.pax = q.pax;
  if (q.cabins) state.cabin = q.cabins.length > 1 ? 'goplus' : 'go';
  if (q.direct !== undefined) state.direct = !!q.direct;
}

function currentQuery() {
  return {
    origins: [...state.origins],
    destinations: [...state.destinations].filter((c) => !state.catalog.length || state.catalogByCode[c]),
    earliest: state.earliest,
    latest: state.latest,
    nights: state.nights,
    flex: state.flex,
    pax: state.pax,
    cabins: state.cabin === 'go' ? ['AG'] : ['AG', 'AB', 'AP'],
    direct: !STATIC && state.direct, // nettversjonen har bare data med mellomlandinger inkludert
  };
}

function encodeHash(q) {
  const c = { o: q.origins.join(','), d: q.destinations.join(','), e: q.earliest, l: q.latest, n: q.nights, f: q.flex, p: q.pax, c: state.cabin, x: q.direct ? 1 : 0 };
  return '#' + new URLSearchParams(c).toString();
}
function decodeHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('o')) return null;
  return {
    origins: h.get('o').split(',').filter(Boolean),
    destinations: (h.get('d') ?? '').split(',').filter(Boolean),
    earliest: h.get('e'), latest: h.get('l'),
    nights: +h.get('n') || 7, flex: +(h.get('f') ?? 1), pax: +h.get('p') || 2,
    cabins: h.get('c') === 'goplus' ? ['AG', 'AB', 'AP'] : ['AG'],
    direct: h.get('x') === '1',
  };
}

// ---------------------------------------------------------------- status / toast
function setStatus(kind, text) {
  const el = $('#status');
  el.dataset.state = kind;
  el.querySelector('.status-text').textContent = text;
}
let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

/** «kl. 15:10» i dag, ellers «16. des kl. 15:10». */
function fmtStamp(ms) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `kl. ${time}` : `${d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })} kl. ${time}`;
}

/** Statuslinje når alt er i orden: tilkoblet (server) eller alder på øyeblikksbildet (statisk). */
function readyStatus() {
  if (!STATIC) return setStatus('ready', 'Tilkoblet sas.no');
  if (!state.snapshot) return;
  const hours = (Date.now() - state.snapshot.generatedAt) / 3_600_000;
  setStatus(hours > 18 ? 'error' : 'ready', `SAS-data fra ${fmtStamp(state.snapshot.generatedAt)}`);
}

// ---------------------------------------------------------------- Companion Ticket-banner
function renderBanner() {
  if (store.get('bonussol:bannerClosed', false) === TODAY.slice(0, 7)) return;
  const y = +TODAY.slice(0, 4);
  const left = daysBetween(TODAY, `${y}-12-31`);
  const urgent = left <= 60
    ? `<p><strong>Frist:</strong> En Companion Ticket opptjent i ${y - 1} må <strong>bestilles innen 31. desember ${y}</strong> (om ${plural(left, 'dag', 'dager')}). Selve reisen kan være senere, og SAS viser bonusseter omtrent ett år fram.</p>`
    : '';
  const el = $('#ctBanner');
  el.innerHTML = `
    <div>
      <strong>Amex Classic Companion Ticket:</strong> 50 % poengrabatt for opptil to personer på én SAS-bonusreise i Europa, i SAS Go eller SAS Plus. Skatter og avgifter kommer i tillegg.
      ${urgent}
      <ul>
        <li>Destinasjoner utenfor Europa (for eksempel Marokko) skjules som standard. Tyrkia og Grønland er merket «sjekk».</li>
        <li>Velg flere avreiser og destinasjoner. Bonussol finner alle tur/retur-kombinasjoner som passer i vinduet ditt.</li>
        <li>Bonusreiser med poeng kan ikke bestilles som åpen jaw på nett, så alle forslag er rene tur/retur.</li>
      </ul>
    </div>
    <button class="x" aria-label="Skjul">×</button>`;
  el.hidden = false;
  el.querySelector('.x').onclick = () => { el.hidden = true; store.set('bonussol:bannerClosed', TODAY.slice(0, 7)); };
}

// ---------------------------------------------------------------- skjema
function renderHolidays() {
  $('#holidayChips').innerHTML = HOLIDAYS.slice(0, 9).map((h) => {
    const on = h.earliest === state.earliest && h.latest === state.latest;
    return `<button type="button" class="chip" data-holiday="${h.id}" aria-pressed="${on}" title="${esc(h.note)}">${esc(h.label)} <small>${fmtDay(h.earliest)}–${fmtDay(h.latest)}</small></button>`;
  }).join('');
}

function renderDates() {
  const e = $('#earliest'); const l = $('#latest');
  e.min = TODAY; e.max = MAX_DATE; l.min = state.earliest || TODAY; l.max = MAX_DATE;
  e.value = state.earliest; l.value = state.latest;
  $('#nightsOut').textContent = state.nights;
  $('#flexOut').textContent = `±${state.flex}`;
  const [lo, hi] = nightRange(state);
  $('#nightsRange').textContent = lo === hi ? `${lo} netter` : `${lo}–${hi} netter`;
  const span = daysBetween(state.earliest, state.latest);
  const hint = $('#windowHint');
  if (span < lo) hint.innerHTML = `<span style="color:var(--bad)">Vinduet er bare ${plural(span, 'dag', 'dager')}, kortere enn korteste opphold (${lo} netter).</span>`;
  else {
    const starts = span - lo + 1;
    hint.textContent = `Vindu: ${fmtShort(state.earliest)} → ${fmtShort(state.latest)} (${span} dager). Du kan reise ut på ${plural(starts, 'mulig dag', 'mulige dager')}, og hjemreisen kan være ${lo}–${hi} netter senere.`;
  }
  renderHolidays();
}

function renderOrigins() {
  const known = new Set(ORIGINS.map((o) => o.code));
  const custom = state.origins.filter((c) => !known.has(c)).map((c) => ({ code: c, name: 'Egen', group: 'Egne' }));
  const groups = [...Object.entries(ORIGIN_GROUPS), ...(custom.length ? [['Egne', 'Egne flyplasser']] : [])];
  const selectedDest = [...state.destinations];
  const chip = (o) => {
    const idx = state.origins.indexOf(o.code);
    let served = '';
    if (idx >= 0 && state.catalog.length && selectedDest.length) {
      const n = selectedDest.filter((c) => state.catalogByCode[c]?.origins.includes(o.code)).length;
      served = `<span class="served ${n ? '' : 'none'}" title="SAS har bonusruter herfra til ${n} av ${selectedDest.length} valgte destinasjoner">${n}/${selectedDest.length}</span>`;
    }
    const away = o.group !== 'Norge' ? ' (du må komme deg dit selv)' : '';
    return `<button type="button" class="chip" data-origin="${o.code}" aria-pressed="${idx >= 0}" title="${esc(o.name)}${away}">${o.code} <small>${esc(o.name)}</small>${idx === 0 ? '<span class="home">HJEM</span>' : ''}${served}</button>`;
  };
  $('#originChips').innerHTML = groups.map(([g, label]) => {
    const list = g === 'Egne' ? custom : ORIGINS.filter((o) => o.group === g);
    return `<div class="origin-group"><span class="og-label">${esc(label)}</span><div class="chips">${list.map(chip).join('')}</div></div>`;
  }).join('') + (STATIC ? '' : `<div class="origin-group"><span class="og-label">Annen flyplass</span><div class="chips add-origin">
      <input id="customOrigin" maxlength="3" placeholder="IATA, f.eks. GOT" aria-label="Flyplasskode" autocapitalize="characters" />
      <button type="button" class="chip" data-add-origin="1">Legg til</button></div></div>`);
}

function windowMonths() {
  return state.earliest && state.latest ? monthsInRange(state.earliest, state.latest) : [monthIndex(TODAY)];
}

function avgTemp(code) {
  const m = DESTINATION_META[code];
  if (!m) return null;
  const ms = windowMonths();
  return Math.round(ms.reduce((s, i) => s + m.temp[i], 0) / ms.length);
}

function visibleCatalog() {
  return state.catalog.filter((d) => state.showNonEurope || europeStatus(d.country) !== 'no' || state.destinations.has(d.code));
}

function renderGroups() {
  const months = windowMonths();
  const cat = visibleCatalog();
  $('#groupChips').innerHTML = DESTINATION_GROUPS.map((g) => {
    const codes = state.catalog.length ? expandGroup(g, cat, { months }) : (g.codes ?? []);
    const on = codes.length > 0 && codes.every((c) => state.destinations.has(c));
    return `<button type="button" class="chip" data-group="${g.id}" aria-pressed="${on}" ${state.catalog.length && !codes.length ? 'disabled' : ''}>${esc(g.label)}${state.catalog.length ? ` <small>${codes.length}</small>` : ''}</button>`;
  }).join('');
}

function renderDestGrid() {
  const grid = $('#destGrid');
  if (state.catalogLoading && !state.catalog.length) {
    grid.innerHTML = `<div class="dest-empty">Henter SAS-destinasjoner fra ${esc(state.origins.join(', '))} …${STATIC ? '' : ' (første gang starter Chrome i bakgrunnen, det tar 5–10 sekunder)'}</div>`;
    return;
  }
  if (state.catalogError) {
    grid.innerHTML = `<div class="dest-empty errors">${esc(state.catalogError)}</div>`;
    return;
  }
  const f = state.destFilter.trim().toLowerCase();
  const months = windowMonths();
  const sunAvg = (c) => months.reduce((s, i) => s + sunScore(c, i), 0) / months.length;
  const list = visibleCatalog()
    .filter((d) => !f || `${d.code} ${d.city} ${d.airport} ${d.country} ${DESTINATION_META[d.code]?.region ?? ''}`.toLowerCase().includes(f))
    .sort((a, b) => sunAvg(b.code) - sunAvg(a.code) || a.city.localeCompare(b.city, 'nb'));
  const hiddenOutside = state.catalog.filter((d) => europeStatus(d.country) === 'no').length;
  grid.innerHTML = list.map((d) => {
    const t = avgTemp(d.code);
    const eu = europeStatus(d.country);
    const flag = eu === 'no' ? '<span class="flag" title="Utenfor Europa: ikke dekket av Amex Classic">🌍</span>' : eu === 'check' ? '<span class="flag" title="Usikkert om dette regnes som Europa: sjekk med SAS">❓</span>' : '';
    const name = d.city === d.airport || !d.airport ? d.city : `${d.city}`;
    return `<button type="button" class="dest" data-dest="${d.code}" aria-pressed="${state.destinations.has(d.code)}" title="${esc(`${d.city} (${d.airport}), ${d.country}. Fra ${d.origins.join(', ')}`)}">
      <span class="nm">${esc(name)}<small>${esc(d.country)}</small></span>${flag}${t !== null ? `<span class="t ${t >= 20 ? 'hot' : ''}">${t}°</span>` : ''}</button>`;
  }).join('') || '<div class="dest-empty">Ingen destinasjoner matcher filteret.</div>';
  if (!state.showNonEurope && hiddenOutside) {
    grid.insertAdjacentHTML('beforeend', `<button type="button" class="link" id="showNonEurope" style="grid-column:1/-1;justify-self:start">Vis også ${hiddenOutside} destinasjoner utenfor Europa (dekkes ikke av Classic-vilkårene)</button>`);
  }
  renderDestCount();
}

function renderDestCount() {
  const q = currentQuery();
  $('#destCount').textContent = `${q.destinations.length} valgt`;
  const routes = state.catalog.length
    ? q.destinations.reduce((s, c) => s + (state.catalogByCode[c]?.origins.filter((o) => q.origins.includes(o)).length ?? 0), 0)
    : q.destinations.length * q.origins.length;
  $('#routeEstimate').textContent = !routes ? '' : STATIC ? `${plural(routes, 'rute', 'ruter')} å sjekke` : `${plural(routes, 'rute', 'ruter')} å sjekke (ca. ${Math.max(1, Math.round(routes / 7))} s)`;
}

function renderForm() {
  renderDates();
  renderOrigins();
  renderGroups();
  renderDestGrid();
  $('#pax').value = String(state.pax);
  $('#cabin').value = state.cabin;
  $('#direct').checked = state.direct;
}

// ---------------------------------------------------------------- katalog
let catalogSeq = 0;
async function loadCatalog() {
  const seq = ++catalogSeq;
  state.catalogLoading = true;
  state.catalogError = null;
  renderDestGrid();
  setStatus('busy', STATIC ? 'Laster SAS-data …' : 'Kobler til sas.no …');
  try {
    if (STATIC && !state.snapshot) state.snapshot = await snapshotInfo();
    const data = await getCatalog(state.origins);
    if (seq !== catalogSeq) return;
    if (!data.destinations.length && data.errors.length) throw new Error(data.errors[0].message);
    state.catalog = data.destinations;
    state.catalogByCode = Object.fromEntries(data.destinations.map((d) => [d.code, d]));
    readyStatus();
    if (data.errors.length) toast(`Kunne ikke hente ${data.errors.map((e) => e.origin).join(', ')}: ${data.errors[0].message}`);
  } catch (e) {
    if (seq !== catalogSeq) return;
    state.catalogError = e.message;
    setStatus('error', STATIC ? 'Fant ikke SAS-data' : 'Ingen kontakt med sas.no');
  } finally {
    if (seq === catalogSeq) {
      state.catalogLoading = false;
      renderOrigins();
      renderGroups();
      renderDestGrid();
    }
  }
}

// ---------------------------------------------------------------- søk
async function search({ force = false } = {}) {
  const q = currentQuery();
  if (!q.destinations.length) return toast('Velg minst én destinasjon');
  if (!q.origins.length) return toast('Velg minst én avreiseflyplass');
  if (daysBetween(q.earliest, q.latest) < nightRange(q)[0]) return toast('Vinduet er kortere enn korteste opphold');
  history.replaceState(null, '', encodeHash(q));
  store.set('bonussol:lastQuery', q);

  state.searching = true;
  state.routes = [];
  state.searchErrors = [];
  state.expanded.clear();
  state.showAllMisses = false;
  state.selected = {};
  state.fetchedQuery = q;
  state.progress = { done: 0, total: 0 };
  const started = Date.now();
  $('#searchBtn').disabled = true;
  $('#progress').hidden = false;
  updateProgress('Starter …');
  setStatus('busy', 'Søker …');
  renderResults();

  let rerender = 0;
  try {
    await streamAvailability(q, { force }, (ev) => {
      if (ev.type === 'plan') {
        state.progress.total = ev.total;
        updateProgress(ev.total ? `Sjekker ${plural(ev.total, 'rute', 'ruter')} …` : 'Ingen av rutene flys av SAS');
      } else if (ev.type === 'route') {
        state.routes.push(ev.route);
        state.progress.done = ev.done;
        updateProgress(`${ev.done} / ${ev.total} ruter`);
        if (Date.now() - rerender > 400) { rerender = Date.now(); renderResults(); }
      } else if (ev.type === 'error') {
        state.searchErrors.push(ev);
        state.progress.done = ev.done;
      } else if (ev.type === 'fatal') {
        throw new Error(ev.message);
      }
    });
    const fromCache = state.routes.filter((r) => r.cached).length;
    const oldest = Math.min(...state.routes.map((r) => r.fetchedAt));
    state.searchMeta = { ms: Date.now() - started, fromCache, oldest: Number.isFinite(oldest) ? oldest : Date.now() };
    if (state.searchErrors.length) setStatus('error', `${state.searchErrors.length} ruter feilet`);
    else readyStatus();
  } catch (e) {
    state.searchErrors.push({ message: e.message });
    setStatus('error', 'Søket feilet');
    toast(e.message, 6000);
  } finally {
    state.searching = false;
    $('#searchBtn').disabled = false;
    $('#progress').hidden = true;
    renderResults();
    $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function updateProgress(text) {
  const { done, total } = state.progress;
  $('#progressBar').style.width = total ? `${Math.round((done / total) * 100)}%` : '4%';
  $('#progressText').textContent = text;
}

// ---------------------------------------------------------------- resultater
function staleReason() {
  const f = state.fetchedQuery;
  if (!f) return null;
  const q = currentQuery();
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  if (!same(f.origins, q.origins) || !same(f.destinations, q.destinations)) return 'Du har endret flyplasser eller destinasjoner.';
  // Nettversjonens data gjelder 1 reisende og filtreres i nettleseren, så antall reisende regnes om direkte.
  if ((!STATIC && f.pax !== q.pax) || f.direct !== q.direct) return 'Du har endret antall reisende eller direktefly-valget.';
  return null;
}

function weatherBadge(code, month) {
  const c = climateFor(code, month);
  if (!c) return '';
  return `<span class="badge wx" title="Normal maks-temperatur og soltimer per dag i ${monthName(month)}">☀ ${c.temp}° · ${c.sun} t sol (${monthName(month)})</span>`;
}

function ctBadge(country) {
  const s = europeStatus(country);
  if (s === 'yes') return '<span class="badge ok" title="SAS-bonusreise i Europa: dekket av Amex Classic Companion Ticket">✓ Companion Ticket</span>';
  if (s === 'check') return '<span class="badge warn" title="Usikkert om SAS regner dette som Europa: sjekk før du bestiller">? Sjekk Europa-regel</span>';
  return '<span class="badge bad" title="Utenfor Europa: Amex Classic gjelder bare Europa">✗ Utenfor Europa</span>';
}

function tripRow(t, q, selectedId) {
  const home = q.origins[0];
  const cab = (leg) => `${CABIN_SHORT[leg.cabin]} ${leg.seats}`;
  const isNew = state.highlightIds.has(t.id);
  return `<li class="trip ${t.id === selectedId ? 'sel' : ''}" data-trip="${t.id}" data-dest="${t.dest}">
    <span class="org ${t.origin === home ? '' : 'away'}" title="${t.origin === home ? 'Fra hjemmeflyplassen' : `Fra ${t.origin}: du må komme deg dit selv`}">${t.origin}</span>
    <span class="when"><b>${fmtShort(t.out.date)} → ${fmtShort(t.ret.date)}</b> · ${plural(t.nights, 'natt', 'netter')} ${isNew ? '<span class="badge new">NY</span>' : ''}
      <span class="meta">Ledige bonusseter: ut ${cab(t.out)} · hjem ${cab(t.ret)}${t.nights !== q.nights ? ` · ${plural(Math.abs(t.nights - q.nights), 'natt', 'netter')} ${t.nights > q.nights ? 'lengre' : 'kortere'} enn ønsket` : ''}</span></span>
    <a class="book" href="${sasBookingUrl(t, q.pax)}" target="_blank" rel="noopener" title="Åpner SAS med rute, datoer og «Betal med poeng» ferdig utfylt. Sett antall reisende til ${q.pax} selv (SAS tar ikke imot det i lenken), og velg Amex-voucheren i resultatet.">Åpne hos SAS ↗</a>
  </li>`;
}

function calendar(g, q, trip) {
  const origin = trip?.origin ?? g.trips[0].origin;
  const route = state.routes.find((r) => r.origin === origin && r.dest === g.dest);
  if (!route) return '';
  let from = q.earliest;
  let to = q.latest;
  if (daysBetween(from, to) > 120) to = addDays(from, 120);
  const n = daysBetween(from, to) + 1;
  const outMap = new Map(route.outbound.map((d) => [d.date, d]));
  const inMap = new Map(route.inbound.map((d) => [d.date, d]));
  const cells = (map, cls, hl, from_, to_) => {
    let h = '';
    for (let i = 0; i < n; i++) {
      const date = addDays(from, i);
      const d = map.get(date);
      const ok = d && pickCabin(d, q.cabins, q.pax);
      const wd = weekday(date);
      const klass = `${ok ? cls : ''} ${d && !ok ? 'lowseat' : ''} ${wd === 0 || wd === 6 ? 'wk' : ''} ${date === hl ? 'hl' : ''}`;
      if (ok) {
        h += `<a class="${klass}" href="${sasOneWayUrl(from_, to_, date, q.pax)}" target="_blank" rel="noopener" title="${fmtShort(date)} ${from_}→${to_}: ${ok.seats} ledige (${CABIN_SHORT[ok.cabin]}). Klikk for enveissøk hos SAS"></a>`;
      } else {
        h += `<i class="${klass}" title="${fmtShort(date)}: ${d ? 'for få seter' : 'ingen bonusseter'}"></i>`;
      }
    }
    return h;
  };
  const mid = addDays(from, Math.floor(n / 2));
  return `<div class="cal" aria-label="Kalender for ${origin}–${g.dest}">
    <div class="cal-row"><span>Ut ${origin}</span><div class="cal-days" style="grid-template-columns:repeat(${n},1fr)">${cells(outMap, 'o', trip?.out.date, origin, g.dest)}</div></div>
    <div class="cal-row"><span>Hjem</span><div class="cal-days" style="grid-template-columns:repeat(${n},1fr)">${cells(inMap, 'r', trip?.ret.date, g.dest, origin)}</div></div>
    <div class="cal-axis"><span>${fmtDay(from)}</span><span>${fmtDay(mid)}</span><span>${fmtDay(to)}</span></div>
    <div class="cal-legend"><span style="--c:var(--out)">Bonusseter ut</span><span style="--c:var(--in)">Bonusseter hjem</span><span style="--c:var(--bg-2)">Ingen</span><span class="cal-tip">Klikk på en farget dag for enveissøk hos SAS</span></div>
  </div>`;
}

function card(g, q, rank) {
  const cat = state.catalogByCode[g.dest] ?? { city: g.dest, country: '', image: '' };
  const meta = DESTINATION_META[g.dest];
  const selectedId = state.selected[g.dest] ?? g.trips[0].id;
  const selTrip = g.trips.find((t) => t.id === selectedId) ?? g.trips[0];
  const expanded = state.expanded.has(g.dest);
  const shown = expanded ? g.trips : g.trips.slice(0, 4);
  const midMonth = monthIndex(addDays(selTrip.out.date, Math.floor(selTrip.nights / 2)));
  const newCount = g.trips.filter((t) => state.highlightIds.has(t.id)).length;
  return `<article class="card">
    <div class="media" style="background-image:url('${esc(cat.image)}')" role="img" aria-label="${esc(cat.city)}"><span class="rank">#${rank}</span></div>
    <div class="body">
      <h3>${esc(cat.city)} <small>${esc(cat.airport && cat.airport !== cat.city ? `${cat.airport}, ` : '')}${esc(cat.country)}</small></h3>
      ${meta ? `<p class="blurb">${esc(meta.blurb)}</p>` : ''}
      <div class="badges">
        ${weatherBadge(g.dest, midMonth)}
        ${ctBadge(cat.country)}
        <span class="badge sea">${plural(g.trips.length, 'alternativ', 'alternativer')}</span>
        ${meta && meta.exotic >= 4 ? '<span class="badge">🌴 Eksotisk</span>' : ''}
        ${newCount ? `<span class="badge new">${newCount} NYE</span>` : ''}
      </div>
      <ul class="trips">${shown.map((t) => tripRow(t, q, selTrip.id)).join('')}</ul>
      ${rank === 1 && q.pax > 1 ? `<p class="hint">«Åpne hos SAS» fyller ut rute, datoer og «Betal med poeng». Antall reisende (${q.pax}) må du sette selv, og Amex-voucheren velger du i søkeresultatet.</p>` : ''}
      ${g.trips.length > 4 ? `<button type="button" class="link more" data-expand="${g.dest}">${expanded ? 'Vis færre' : `Vis alle ${g.trips.length}`}</button>` : ''}
      ${calendar(g, q, selTrip)}
    </div>
  </article>`;
}

function sortGroups(groups) {
  const firstOut = (g) => g.trips.reduce((m, t) => (t.out.date < m ? t.out.date : m), '9999');
  const sorters = {
    best: (a, b) => b.best - a.best,
    sun: (a, b) => Math.max(...b.trips.map((t) => t.parts.sun)) - Math.max(...a.trips.map((t) => t.parts.sun)),
    exotic: (a, b) => exoticScore(b.dest) - exoticScore(a.dest) || b.best - a.best,
    earliest: (a, b) => firstOut(a).localeCompare(firstOut(b)),
    count: (a, b) => b.trips.length - a.trips.length,
  };
  return groups.sort(sorters[state.sort]);
}

function renderResults() {
  const el = $('#results');
  const f = state.fetchedQuery;
  if (!f) { el.innerHTML = ''; return; }
  // Datoer, varighet og kabin regnes om direkte. Avreiser og destinasjoner krever nytt søk.
  const q = { ...currentQuery(), origins: f.origins, destinations: f.destinations, pax: STATIC ? state.pax : f.pax };
  const routes = state.routes;
  const all = buildTrips(routes, q);
  let groups = groupByDestination(all, q, state.catalogByCode);
  const hiddenNonEu = groups.filter((g) => europeStatus(state.catalogByCode[g.dest]?.country) === 'no').length;
  if (state.hideNonEurope) groups = groups.filter((g) => europeStatus(state.catalogByCode[g.dest]?.country) !== 'no');
  if (state.originFilter !== 'all') {
    groups = groups.map((g) => ({ ...g, trips: g.trips.filter((t) => t.origin === state.originFilter) })).filter((g) => g.trips.length);
    for (const g of groups) g.best = Math.max(...g.trips.map((t) => t.score));
  }
  groups = sortGroups(groups);
  const tripCount = groups.reduce((s, g) => s + g.trips.length, 0);
  const misses = nearMisses(routes, q, all).filter((m) => !state.hideNonEurope || europeStatus(state.catalogByCode[m.dest]?.country) !== 'no');
  const emptyRoutes = routes.length - new Set([...all.map((t) => `${t.origin}-${t.dest}`), ...misses.map((m) => `${m.origin}-${m.dest}`)]).size;
  const stale = staleReason();
  const meta = state.searchMeta;
  const time = meta ? fmtStamp(meta.oldest) : '';

  el.innerHTML = `
    <div class="results-head">
      <div>
        <h2>${state.searching && !tripCount ? 'Søker …' : `${plural(tripCount, 'reiseforslag', 'reiseforslag')} til ${plural(groups.length, 'destinasjon', 'destinasjoner')}`}</h2>
        <div class="sub">${plural(routes.length, 'rute', 'ruter')} sjekket${meta ? ` · data fra sas.no ${time}${meta.fromCache ? ` (${meta.fromCache} fra mellomlager)` : ''}` : ''} · ${fmtShort(q.earliest)} → ${fmtShort(q.latest)}, ${nightRange(q).join('–')} netter, ${q.pax} pers.</div>
        ${stale ? `<div class="errors">${esc(stale)} Trykk «Finn bonusreiser» for å oppdatere.</div>` : ''}
        ${state.searchErrors.length ? `<div class="errors">${state.searchErrors.length} oppslag feilet: ${esc(state.searchErrors[0].message)}</div>` : ''}
      </div>
      <div class="toolbar">
        <label>Sorter <select id="sortSel">
          ${[['best', 'Best match'], ['sun', 'Mest sol'], ['exotic', 'Mest eksotisk'], ['earliest', 'Tidligst avreise'], ['count', 'Flest alternativer']].map(([v, l]) => `<option value="${v}" ${state.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
        ${f.origins.length > 1 ? `<label>Fra <select id="originSel"><option value="all">Alle</option>${f.origins.map((o) => `<option ${state.originFilter === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>` : ''}
        <label><input type="checkbox" id="hideNonEu" ${state.hideNonEurope ? 'checked' : ''}/> Bare Europa${hiddenNonEu && state.hideNonEurope ? ` (${hiddenNonEu} skjult)` : ''}</label>
        ${STATIC ? '' : '<button type="button" class="ghost" id="refreshBtn" title="Hent ferske data fra SAS (ignorer mellomlager)">↻ Oppdater</button>'}
      </div>
    </div>
    ${groups.length ? `<div class="cards">${groups.map((g, i) => card(g, q, i + 1)).join('')}</div>` : state.searching ? '' : emptyState(q, misses)}
    ${misses.length ? missesBlock(misses, q) : ''}
    ${!state.searching && emptyRoutes > 0 ? `<p class="hint">${plural(emptyRoutes, 'rute', 'ruter')} hadde ingen ledige bonusseter for ${q.pax} pers. i eller nær perioden.</p>` : ''}
  `;
}

function emptyState(q, misses) {
  return `<div class="empty">
    <h3>Ingen tur/retur passet akkurat</h3>
    <p>Bonusseter er knappe i ferier. Dette kan hjelpe:</p>
    <p>• Øk fleksibiliteten (±${q.flex + 1} netter) eller utvid vinduet med noen dager<br/>
       • Legg til en hub (CPH eller ARN) eller flere destinasjoner<br/>
       • Velg «Go eller Plus» som kabin<br/>
       ${misses.length ? '• Se nesten-treffene nedenfor. Ett klikk utvider søket så de kommer med.' : ''}</p>
  </div>`;
}

function legLinks(list, from, to, q, label) {
  if (!list.length) return `<span class="ow-none">${label}: ingen</span>`;
  const max = 8;
  const links = list.slice(0, max).map((d) =>
    `<a class="ow" href="${sasOneWayUrl(from, to, d.date, q.pax)}" target="_blank" rel="noopener" title="Enveissøk ${from}→${to} ${fmtShort(d.date)}: ${d.seats} ledige (${CABIN_SHORT[d.cabin]})">${fmtShort(d.date)} <small>${d.seats}</small></a>`).join('');
  return `<span class="ow-row"><span class="ow-label">${label} ${from}→${to}</span>${links}${list.length > max ? `<span class="ow-more">+${list.length - max} til</span>` : ''}</span>`;
}

function missesBlock(misses, q) {
  const [lo, hi] = nightRange(q);
  const shown = state.showAllMisses ? misses : misses.slice(0, 12);
  const items = shown.map((m) => {
    const city = state.catalogByCode[m.dest]?.city ?? m.dest;
    const oneWay = `<div class="ow-wrap">${legLinks(m.outDates, m.origin, m.dest, q, 'Ut')}${legLinks(m.inDates, m.dest, m.origin, q, 'Hjem')}</div>`;
    let head;
    let actions = '';
    if (m.best) {
      const b = m.best;
      const why = [];
      if (b.nights < lo) why.push(`${plural(lo - b.nights, 'natt', 'netter')} kortere enn ønsket`);
      if (b.nights > hi) why.push(`${plural(b.nights - hi, 'natt', 'netter')} lengre enn ønsket`);
      if (b.out < q.earliest) why.push(`utreise ${plural(daysBetween(b.out, q.earliest), 'dag', 'dager')} før vinduet`);
      if (b.ret > q.latest) why.push(`hjemreise ${plural(daysBetween(q.latest, b.ret), 'dag', 'dager')} etter vinduet`);
      head = `<b>${esc(city)}</b> fra ${m.origin}: nærmeste tur/retur er ${fmtShort(b.out)} → ${fmtShort(b.ret)} (${plural(b.nights, 'natt', 'netter')}) <span class="hint" style="margin:0">${why.join(', ')}</span>`;
      const rt = { origin: m.origin, dest: m.dest, out: { date: b.out }, ret: { date: b.ret } };
      actions = `<a class="book" href="${sasBookingUrl(rt, q.pax)}" target="_blank" rel="noopener" title="Tur/retur ${fmtShort(b.out)} → ${fmtShort(b.ret)} hos SAS">Åpne hos SAS ↗</a>
        <button type="button" class="ghost" data-stretch='${JSON.stringify({ out: b.out, ret: b.ret, nights: b.nights })}'>Utvid søket</button>`;
    } else {
      const only = m.outCount && !m.inCount ? 'bare utreiser' : !m.outCount && m.inCount ? 'bare hjemreiser' : 'seter begge veier, men ingen som passer sammen';
      head = `<b>${esc(city)}</b> fra ${m.origin}: ${only} i perioden`;
    }
    return `<li><div class="grow">${head}${oneWay}</div>${actions ? `<div class="miss-actions">${actions}</div>` : ''}</li>`;
  }).join('');
  const more = misses.length > shown.length
    ? `<button type="button" class="link" data-all-misses="1">Vis alle ${misses.length}</button>`
    : '';
  return `<div class="misses"><h3>Nesten-treff og enveistreff</h3>
    <p class="hint" style="margin:0 0 8px">Ruter uten tur/retur som passer. Datoene er lenker til enveissøk hos SAS, og tallet er ledige bonusseter. To enveisbilletter blir to bestillinger, og du kan bare bruke én voucher per bestilling.</p>
    <ul>${items}</ul>${more}</div>`;
}

// ---------------------------------------------------------------- overvåkninger
async function loadWatches() {
  try {
    const r = await fetch('/api/watches');
    state.watches = await r.json();
  } catch { state.watches = []; }
  renderWatches();
}

function renderWatches() {
  const panel = $('#watchesPanel');
  panel.hidden = !state.watches.length;
  $('#watchList').innerHTML = state.watches.map((w) => {
    const last = w.lastRunAt ? new Date(w.lastRunAt).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ikke kjørt ennå';
    const expired = w.query.latest < TODAY;
    return `<li>
      <span class="grow"><b>${esc(w.name)}</b> ${w.newIds.length ? `<span class="badge new">${w.newIds.length} NYE</span>` : ''} ${expired ? '<span class="badge">utløpt</span>' : ''}
        <span class="meta">${plural(w.lastCount, 'treff', 'treff')} · sist sjekket ${last}${w.lastError ? ` · feil: ${esc(w.lastError)}` : ''}</span></span>
      <button type="button" class="ghost" data-watch-open="${w.id}">Vis</button>
      <button type="button" class="ghost" data-watch-run="${w.id}">Sjekk nå</button>
      <button type="button" class="ghost" data-watch-del="${w.id}" aria-label="Slett">Slett</button>
    </li>`;
  }).join('');
}

// ---------------------------------------------------------------- hendelser
function bind() {
  const form = $('#searchForm');
  form.addEventListener('submit', (e) => { e.preventDefault(); search(); });

  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.holiday) {
      const h = HOLIDAYS.find((x) => x.id === b.dataset.holiday);
      Object.assign(state, { earliest: h.earliest, latest: h.latest, nights: h.nights, flex: h.flex });
      renderDates(); renderGroups(); renderDestGrid(); renderResults();
    } else if (b.dataset.step) {
      const [k, d] = b.dataset.step.split(':');
      const lim = k === 'nights' ? [1, 28] : [0, 7];
      state[k] = Math.min(lim[1], Math.max(lim[0], state[k] + Number(d)));
      renderDates(); renderResults();
    } else if (b.dataset.origin) {
      const c = b.dataset.origin;
      state.origins = state.origins.includes(c) ? state.origins.filter((x) => x !== c) : [...state.origins, c];
      if (!state.origins.length) state.origins = [c];
      renderOrigins();
      loadCatalog();
    } else if (b.dataset.group) {
      const g = DESTINATION_GROUPS.find((x) => x.id === b.dataset.group);
      const codes = expandGroup(g, visibleCatalog(), { months: windowMonths() });
      const allOn = codes.every((c) => state.destinations.has(c));
      for (const c of codes) allOn ? state.destinations.delete(c) : state.destinations.add(c);
      renderGroups(); renderDestGrid(); renderOrigins();
    } else if (b.dataset.dest) {
      const c = b.dataset.dest;
      state.destinations.has(c) ? state.destinations.delete(c) : state.destinations.add(c);
      b.setAttribute('aria-pressed', state.destinations.has(c));
      renderGroups(); renderDestCount(); renderOrigins();
    } else if (b.dataset.addOrigin) {
      addCustomOrigin();
    } else if (b.id === 'destClear') {
      state.destinations.clear(); renderGroups(); renderDestGrid(); renderOrigins();
    } else if (b.id === 'showNonEurope') {
      state.showNonEurope = true; renderGroups(); renderDestGrid();
    } else if (b.id === 'watchBtn') {
      createWatch();
    } else if (b.id === 'shareBtn') {
      const url = location.origin + location.pathname + encodeHash(currentQuery());
      navigator.clipboard?.writeText(url).then(() => toast('Lenke kopiert'), () => toast(url, 8000));
    }
  });

  $('#earliest').addEventListener('change', (e) => {
    state.earliest = e.target.value || TODAY;
    if (state.latest <= state.earliest) state.latest = addDays(state.earliest, state.nights + state.flex);
    renderDates(); renderGroups(); renderDestGrid(); renderResults();
  });
  $('#latest').addEventListener('change', (e) => {
    state.latest = e.target.value || addDays(state.earliest, 14);
    renderDates(); renderGroups(); renderDestGrid(); renderResults();
  });
  $('#originChips').addEventListener('keydown', (e) => {
    if (e.target.id === 'customOrigin' && e.key === 'Enter') { e.preventDefault(); addCustomOrigin(); }
  });
  $('#destFilter').addEventListener('input', (e) => { state.destFilter = e.target.value; renderDestGrid(); });
  $('#pax').addEventListener('change', (e) => { state.pax = +e.target.value; renderResults(); });
  $('#cabin').addEventListener('change', (e) => { state.cabin = e.target.value; renderResults(); });
  $('#direct').addEventListener('change', (e) => { state.direct = e.target.checked; renderResults(); });

  const results = $('#results');
  results.addEventListener('change', (e) => {
    if (e.target.id === 'sortSel') state.sort = e.target.value;
    if (e.target.id === 'originSel') state.originFilter = e.target.value;
    if (e.target.id === 'hideNonEu') state.hideNonEurope = e.target.checked;
    renderResults();
  });
  results.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const t = e.target.closest('[data-trip]');
    if (t) { state.selected[t.dataset.dest] = t.dataset.trip; renderResults(); return; }
    if (e.target.closest('[data-all-misses]')) { state.showAllMisses = true; renderResults(); return; }
    const x = e.target.closest('[data-expand]');
    if (x) { const d = x.dataset.expand; state.expanded.has(d) ? state.expanded.delete(d) : state.expanded.add(d); renderResults(); return; }
    const s = e.target.closest('[data-stretch]');
    if (s) {
      const { out, ret, nights } = JSON.parse(s.dataset.stretch);
      if (out < state.earliest) state.earliest = out;
      if (ret > state.latest) state.latest = ret;
      state.flex = Math.min(7, Math.max(state.flex, Math.abs(nights - state.nights)));
      if (Math.abs(nights - state.nights) > 7) state.nights = nights;
      renderDates(); renderResults();
      toast('Søket er utvidet. Resultatene er regnet om uten nytt oppslag.');
      return;
    }
    if (e.target.id === 'refreshBtn') search({ force: true });
  });

  $('#watchList').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = b.dataset.watchOpen || b.dataset.watchRun || b.dataset.watchDel;
    const w = state.watches.find((x) => x.id === id);
    if (!w) return;
    if (b.dataset.watchDel) {
      if (!confirm(`Slette overvåkningen «${w.name}»?`)) return;
      await fetch(`/api/watches/${id}`, { method: 'DELETE' });
      return loadWatches();
    }
    if (b.dataset.watchRun) {
      b.disabled = true; b.textContent = 'Sjekker …';
      const r = await fetch(`/api/watches/${id}/run`, { method: 'POST' });
      const res = await r.json();
      toast(r.ok ? `${plural(res.lastCount, 'treff', 'treff')}${res.newIds.length ? `, ${res.newIds.length} nye` : ''}` : res.error);
      return loadWatches();
    }
    // Vis: last søket, marker nye treff, kvitter ut
    state.highlightIds = new Set(w.newIds);
    applyQuery(w.query);
    renderForm();
    await loadCatalog();
    await search();
    await fetch(`/api/watches/${id}/ack`, { method: 'POST' });
    loadWatches();
  });
}

function addCustomOrigin() {
  const code = ($('#customOrigin')?.value ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return toast('Skriv en flyplasskode med tre bokstaver, for eksempel GOT');
  if (!state.origins.includes(code)) state.origins = [...state.origins, code];
  renderOrigins();
  loadCatalog();
}

async function createWatch() {
  const q = currentQuery();
  if (!q.destinations.length) return toast('Velg destinasjoner først');
  const name = prompt('Navn på overvåkningen:', `${q.origins.join('/')} → ${q.destinations.length > 3 ? `${q.destinations.length} steder` : q.destinations.join('/')} (${fmtDay(q.earliest)}–${fmtDay(q.latest)})`);
  if (name === null) return;
  const r = await fetch('/api/watches', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, query: q }) });
  const res = await r.json();
  if (!r.ok) return toast(res.error);
  toast('Overvåkning lagret. Bonussol sjekker den automatisk hver 3. time mens serveren kjører.');
  setTimeout(loadWatches, 300);
  setTimeout(loadWatches, 8000);
}

// ---------------------------------------------------------------- oppstart
function init() {
  const def = HOLIDAYS.find((h) => h.id.startsWith('vinter-') && h.id.endsWith('u8')) ?? HOLIDAYS[0];
  state.earliest = def.earliest;
  state.latest = def.latest;
  state.nights = def.nights;
  state.flex = def.flex;
  const fromUrl = decodeHash();
  const saved = store.get('bonussol:lastQuery', null);
  if (fromUrl) applyQuery(fromUrl);
  else if (saved && saved.latest >= TODAY) applyQuery(saved);
  if (state.latest <= state.earliest) state.latest = addDays(state.earliest, state.nights + state.flex);

  if (STATIC) setupStaticMode();
  renderBanner();
  renderForm();
  bind();
  loadCatalog().then(() => {
    // Fjern valgte destinasjoner SAS ikke flyr fra valgte avreiser (f.eks. La Palma).
    if (state.catalog.length) for (const c of [...state.destinations]) if (!state.catalogByCode[c]) state.destinations.delete(c);
    renderGroups(); renderDestGrid();
    if (fromUrl) search();
  });
  if (STATIC) return;
  loadWatches();
  fetch('/api/status').then((r) => r.json()).then((s) => { if (s.state === 'error') setStatus('error', s.lastError); }).catch(() => setStatus('error', 'Serveren svarer ikke'));
}

/** Nettversjonen har ingen server: ingen overvåkning, ingen direktefly-filter og faste avreiser. */
function setupStaticMode() {
  $('#watchBtn').remove();
  $('#direct').closest('label').style.display = 'none';
  $('#status').title = 'Når SAS-dataene sist ble hentet';
  $('.foot').insertAdjacentHTML('beforeend', '<p>Nettversjonen bruker et øyeblikksbilde av SAS-dataene som oppdateres automatisk flere ganger i døgnet. Seter kan forsvinne i mellomtiden, så sjekk alltid hos SAS før du planlegger videre.</p>');
}

init();
