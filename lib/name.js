// "jane doe" -> "Jane D." ; returns null if not first name + last initial
export function fmtName(raw) {
  const parts = String(raw || '').trim().replace(/\s+/g, ' ').split(' ');
  if (parts.length < 2) return null;
  const first = parts[0];
  const last = parts[parts.length - 1].replace(/\./g, '');
  if (!/^\p{L}[\p{L}'\-]{0,29}$/u.test(first) || !/^\p{L}/u.test(last)) return null;
  return first[0].toUpperCase() + first.slice(1) + ' ' + last[0].toUpperCase() + '.';
}
