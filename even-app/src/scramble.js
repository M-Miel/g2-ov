// Text scramble: characters change at random and settle from left to right into the real text.
import { width } from '../../lib/fit.mjs';

const KINDS = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789'].map((s) => [...s]);
const pools = new Map();
/** Stand-ins are of the same kind, so a time still looks like a time. They are never wider than the real character, so a scrambled line cannot wrap and push rows down. */
function pool(c) {
  if (!pools.has(c)) pools.set(c, (KINDS.find((k) => k.includes(c)) ?? [c]).filter((x) => width(x) <= width(c) && width(x) >= width(c) * 0.6));
  return pools.get(c);
}

/**
 * The text at moment p (0 to 1). Lines that were already right stay still, and so does the clock in the
 * corner, the only line that starts with many spaces: it changes every minute and would keep drawing attention.
 */
export function scramble(goal, before, p, random = Math.random) {
  if (p >= 1) return goal;
  const old = before.split('\n');
  return goal.split('\n').map((line, n) => {
    if (line === old[n] || /^ {3}/.test(line)) return line;
    const chars = [...line];
    return chars.map((c, i) => {
      if (p >= 0.15 + 0.7 * (i / chars.length)) return c;
      const from = pool(c);
      return from[Math.floor(random() * from.length)];
    }).join('');
  }).join('\n');
}
