// All clock logic runs in Dutch local time, whatever time zone the server uses.
const TZ = 'Europe/Amsterdam';

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export function localParts(date) {
  const p = Object.fromEntries(partsFmt.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute, s: p.second };
}

/** Dutch wall-clock time to a Date. Day overflow (d + 1) is allowed. */
export function fromLocal({ y, mo, d, h, mi }) {
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const offset = (t) => {
    const p = localParts(new Date(t));
    return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000;
  };
  const guess = asUtc - offset(asUtc);
  return new Date(asUtc - offset(guess));
}

export function hhmm(value) {
  if (!value) return '--:--';
  const p = localParts(new Date(value));
  return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

export const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);

/** NS writes +0200 without a colon, which not every engine accepts. */
export const parseNs = (s) => (s ? new Date(s.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) : null);
