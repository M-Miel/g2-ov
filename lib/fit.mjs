// Every widget column is one text block, so a name that wraps would push all rows below it out of line.
// Widths are Inter at 20 px: wider than Even's own font measurements, so fitting text cannot wrap.
const W = {" ": 5.6, "!": 5.8, "\"": 9.3, "#": 12.7, "$": 12.8, "%": 19.6, "&": 12.9, "'": 6.0, "(": 7.3, ")": 7.3, "*": 10.0, "+": 13.2, ",": 5.8, "-": 9.2, ".": 5.8, "/": 7.2, "0": 12.6, "1": 8.1, "2": 12.2, "3": 12.4, "4": 12.9, "5": 12.2, "6": 12.4, "7": 11.3, "8": 12.4, "9": 12.4, ":": 5.8, ";": 6.0, "<": 13.2, "=": 13.2, ">": 13.2, "?": 10.2, "@": 19.3, "A": 13.8, "B": 13.1, "C": 14.6, "D": 14.4, "E": 12.0, "F": 11.8, "G": 14.9, "H": 14.9, "I": 5.4, "J": 11.4, "K": 13.4, "L": 11.3, "M": 18.1, "N": 15.1, "O": 15.3, "P": 12.8, "Q": 15.3, "R": 12.9, "S": 12.8, "T": 12.9, "U": 14.9, "V": 13.8, "W": 19.7, "X": 13.6, "Y": 13.6, "Z": 12.6, "[": 7.3, "\\": 7.2, "]": 7.3, "^": 9.4, "_": 9.1, "`": 6.5, "a": 11.2, "b": 12.2, "c": 11.4, "d": 12.2, "e": 11.7, "f": 7.4, "g": 12.3, "h": 11.8, "i": 4.8, "j": 4.8, "k": 11.0, "l": 4.8, "m": 17.5, "n": 11.8, "o": 12.0, "p": 12.2, "q": 12.2, "r": 7.5, "s": 10.6, "t": 6.5, "u": 11.8, "v": 11.2, "w": 16.4, "x": 10.9, "y": 11.2, "z": 11.0, "{": 8.5, "|": 6.7, "}": 8.5, "~": 13.2};
export const width = (s) => [...s.normalize('NFD').replace(/\p{M}/gu, '')].reduce((n, c) => n + (W[c] ?? 20), 0);

/** Fills at most n lines, breaking between words. The last line takes what still fits. */
export function wrap(text, px, n) {
  const rest = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  while (rest.length && lines.length < n - 1) {
    let line = rest.shift();
    while (rest.length && width(`${line} ${rest[0]}`) <= px) line += ` ${rest.shift()}`;
    lines.push(fit(line, px));
  }
  if (rest.length) {
    const all = rest.join(' ');
    lines.push(width(all) <= px ? all : `${fit(all, px - width('...'))}...`);
  }
  return lines;
}

export function fit(text, px) {
  let s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (width(s) <= px) return s || ' ';
  while (s && width(s) > px) s = s.slice(0, -1);
  const word = s.replace(/[\s,/>-]+\S*$/, ''); // prefer whole words
  return (word.length >= 4 ? word : s).trim() || ' ';
}

// Widths in Even's own font (measured with @evenrealities/pretext), for the few characters that stand in a corner.
const EVEN = { ' ': 5, 1: 8, ':': 5, '-': 10, g: 11, p: 11, s: 11 };
/** Moves a clock to the right edge with spaces: the glasses cannot align text. Never wider than px. */
export function alignRight(text, px) {
  const s = String(text).trim();
  if (!s) return ' ';
  const room = px - 2 - [...s].reduce((n, c) => n + (EVEN[c] ?? 12), 0);
  return ' '.repeat(Math.max(0, Math.floor(room / 5))) + s;
}
