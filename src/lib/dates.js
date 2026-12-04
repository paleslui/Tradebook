export const pad = (n) => String(n).padStart(2, '0');

/** Local-date ISO string (YYYY-MM-DD), no timezone shifting. */
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const todayISO = () => toISO(new Date());

/** Parse YYYY-MM-DD as a local date. */
export const parseISO = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const fmtDate = (iso, opts = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) =>
  parseISO(iso).toLocaleDateString('en-US', opts);

export const fmtMonth = (d) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
