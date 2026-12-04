import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Candle cache on disk: data/cache/<provider>/<SYMBOL>/<YYYY-MM-DD>.json (one UTC day per file). */
const ROOT = path.resolve(process.env.TRADEBOOK_DATA_DIR || 'data/cache');

const fileFor = (provider, symbol, day) =>
  path.join(ROOT, provider, symbol.replace(/[^A-Za-z0-9._-]/g, '_'), `${day}.json`);

export async function readDay(provider, symbol, day) {
  try {
    return JSON.parse(await readFile(fileFor(provider, symbol, day), 'utf8'));
  } catch {
    return null; // not cached
  }
}

export async function writeDay(provider, symbol, day, bars) {
  const file = fileFor(provider, symbol, day);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(bars));
}

/** UTC calendar days from start to end inclusive, as YYYY-MM-DD strings. */
export function daysBetween(start, end) {
  const out = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (d <= last) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export const nextDay = (day) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export const dayOf = (unixSeconds) => new Date(unixSeconds * 1000).toISOString().slice(0, 10);

/** Group consecutive days into runs so each run can be fetched with one request. */
export function contiguousRuns(days) {
  const runs = [];
  for (const day of days) {
    const run = runs[runs.length - 1];
    if (run && nextDay(run[run.length - 1]) === day) run.push(day);
    else runs.push([day]);
  }
  return runs;
}
