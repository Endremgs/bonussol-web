// Felles for server og nettleser: kompakt lagringsformat for øyeblikksbilder av SAS-data
// (den statiske nettversjonen) og sammenslåing av destinasjonskataloger for flere avreiser.

const CABIN_ORDER = ['AG', 'AB', 'AP'];

/** [{date, AG, AB, AP}] → [[date, AG, AB, AP]] uten avsluttende nuller. SAS sender bare dager med seter. */
export function encodeDays(days = []) {
  return days.map((d) => {
    const row = [d.date, ...CABIN_ORDER.map((c) => d[c] ?? 0)];
    while (row.length > 1 && row[row.length - 1] === 0) row.pop();
    return row;
  });
}

/** Motsatt av encodeDays: gir samme form som SAS-API-et (bare kabiner med seter er med). */
export function decodeDays(rows = []) {
  return rows.map(([date, ...seats]) => {
    const day = { date, availableSeatsTotal: 0 };
    CABIN_ORDER.forEach((c, i) => {
      if (seats[i]) {
        day[c] = seats[i];
        day.availableSeatsTotal += seats[i];
      }
    });
    return day;
  });
}

/**
 * Union av kataloger for flere avreiser. Hver destinasjon får `origins` (avreisene som har rute dit,
 * i samme rekkefølge som `origins`). Avreiser uten katalog hoppes over, og destinasjoner som selv er
 * valgt som avreise tas ut.
 */
export function mergeCatalogs(byOrigin, origins) {
  const byCode = new Map();
  for (const o of origins) {
    for (const d of byOrigin[o] ?? []) {
      if (!byCode.has(d.code)) byCode.set(d.code, { ...d, origins: [] });
      byCode.get(d.code).origins.push(o);
    }
  }
  return [...byCode.values()].filter((d) => !origins.includes(d.code));
}
