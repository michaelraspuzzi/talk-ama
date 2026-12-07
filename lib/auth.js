import crypto from 'crypto';

function sign(parts) {
  const secret = process.env.LINK_SECRET;
  if (!secret) throw new Error('LINK_SECRET missing');
  return crypto.createHmac('sha256', secret).update(parts.join('|')).digest('base64url').slice(0, 32);
}
export function safeEq(a, b) {
  const A = Buffer.from(String(a || '')), B = Buffer.from(String(b || ''));
  return A.length === B.length && A.length > 0 && crypto.timingSafeEqual(A, B);
}
export const speakerToken = (slug, sid, v) => sign(['s', slug, sid, v]);
export const masterToken = (slug, v) => sign(['m', slug, v]);
export const isAdmin = (k) => safeEq(k, process.env.ADMIN_KEY);

// Check a speaker/master link. Returns { ok, reason, event }
export async function checkLink(sql, slug, { role, sid, k }) {
  const [ev] = await sql`SELECT * FROM ama_events WHERE slug = ${slug}`;
  if (!ev) return { ok: false, reason: 'notfound' };
  let valid = false;
  if (role === 'master') valid = safeEq(k, masterToken(slug, ev.master_version));
  else if (role === 'speaker') {
    const [s] = await sql`SELECT key_version FROM ama_speakers WHERE event_slug = ${slug} AND sid = ${sid}`;
    valid = !!s && safeEq(k, speakerToken(slug, sid, s.key_version));
  }
  if (!valid) return { ok: false, reason: 'invalid', event: ev };
  if (new Date(ev.expires_at) < new Date()) return { ok: false, reason: 'expired', event: ev };
  return { ok: true, event: ev };
}

// may this link act on a question belonging to speaker qsid?
export const canActOn = (role, sid, qsid) => role === 'master' || sid === qsid;
