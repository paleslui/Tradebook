/**
 * Instrument registry, shared by the app and the local API server.
 * pointValue = dollars per 1.0 price move per contract/unit.
 * tickSize   = minimum price increment.
 * demoPrice  = rough level used by the demo data generator.
 */
export const FUTURES = {
  ES:  { name: 'E-mini S&P 500',        pointValue: 50,     tickSize: 0.25,     demoPrice: 6000 },
  MES: { name: 'Micro E-mini S&P 500',  pointValue: 5,      tickSize: 0.25,     demoPrice: 6000 },
  NQ:  { name: 'E-mini Nasdaq-100',     pointValue: 20,     tickSize: 0.25,     demoPrice: 21000 },
  MNQ: { name: 'Micro E-mini Nasdaq',   pointValue: 2,      tickSize: 0.25,     demoPrice: 21000 },
  YM:  { name: 'E-mini Dow',            pointValue: 5,      tickSize: 1,        demoPrice: 44000 },
  MYM: { name: 'Micro E-mini Dow',      pointValue: 0.5,    tickSize: 1,        demoPrice: 44000 },
  RTY: { name: 'E-mini Russell 2000',   pointValue: 50,     tickSize: 0.1,      demoPrice: 2300 },
  M2K: { name: 'Micro E-mini Russell',  pointValue: 5,      tickSize: 0.1,      demoPrice: 2300 },
  CL:  { name: 'Crude Oil',             pointValue: 1000,   tickSize: 0.01,     demoPrice: 70 },
  MCL: { name: 'Micro Crude Oil',       pointValue: 100,    tickSize: 0.01,     demoPrice: 70 },
  NG:  { name: 'Natural Gas',           pointValue: 10000,  tickSize: 0.001,    demoPrice: 3.5 },
  GC:  { name: 'Gold',                  pointValue: 100,    tickSize: 0.1,      demoPrice: 2600 },
  MGC: { name: 'Micro Gold',            pointValue: 10,     tickSize: 0.1,      demoPrice: 2600 },
  SI:  { name: 'Silver',                pointValue: 5000,   tickSize: 0.005,    demoPrice: 31 },
  ZB:  { name: '30-Year T-Bond',        pointValue: 1000,   tickSize: 0.03125,  demoPrice: 117 },
  ZN:  { name: '10-Year T-Note',        pointValue: 1000,   tickSize: 0.015625, demoPrice: 110 },
  '6E': { name: 'Euro FX',              pointValue: 125000, tickSize: 0.00005,  demoPrice: 1.08 },
};

/** Look up an instrument. Unknown symbols are treated as stocks (1 share = $1 per point). */
export function instrumentFor(symbol) {
  const s = String(symbol || '').toUpperCase();
  if (FUTURES[s]) return { symbol: s, assetClass: 'future', ...FUTURES[s] };
  return { symbol: s, assetClass: 'stock', name: s, pointValue: 1, tickSize: 0.01, demoPrice: 100 };
}

export const roundToTick = (price, tick) => Math.round(price / tick) * tick;

/** Number of decimals needed to display prices for a tick size. */
export const priceDecimals = (tick) => {
  for (let d = 0; d <= 6; d++) if (Math.abs(Math.round(tick * 10 ** d) - tick * 10 ** d) < 1e-9) return d;
  return 6;
};
