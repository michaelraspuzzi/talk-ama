import crypto from 'crypto';
import { db } from '@/lib/db';
import { isAdmin, speakerToken, masterToken } from '@/lib/auth';
import { json, body, clean } from '@/lib/http';

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'event';
const rand = (n) => crypto.randomBytes(8).toString('base64url').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, n);

async function detail(sql, slug) {
  const [ev] = await sql`SELECT * FROM ama_events WHERE slug = ${slug}`;
  if (!ev) return null;
  const speakers = await sql`SELECT * FROM ama_speakers WHERE event_slug = ${slug} ORDER BY position, name`;
  const questions = await sql`SELECT id, sid, text, author, votes, hidden FROM ama_questions WHERE event_slug = ${slug} ORDER BY votes DESC, created_at`;
  const comments = await sql`SELECT id, question_id, author, is_speaker, text, votes, hidden FROM ama_comments WHERE event_slug = ${slug} ORDER BY created_at`;
  return {
    event: { slug: ev.slug, name: ev.name, date_label: ev.date_label, expires_at: ev.expires_at },
    masterKey: masterToken(slug, ev.master_version),
    speakers: speakers.map((s) => ({ sid: s.sid, name: s.name, talk: s.talk, key: speakerToken(slug, s.sid, s.key_version) })),
    questions,
    comments,
  };
}

function parseSpeakers(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => {
    const [name, ...rest] = l.split(/\s+[—–-]\s+|\s*\|\s*/);
    return { name: clean(name, 60), talk: clean(rest.join(' — '), 120) };
  }).filter((s) => s.name);
}

async function addSpeakers(sql, slug, list) {
  const [{ p }] = await sql`SELECT COALESCE(max(position), -1)::int p FROM ama_speakers WHERE event_slug = ${slug}`;
  let pos = p + 1;
  for (const s of list) {
    let sid = slugify(s.name).slice(0, 20);
    const taken = await sql`SELECT 1 FROM ama_speakers WHERE event_slug = ${slug} AND sid = ${sid}`;
    if (taken.length) sid += '-' + rand(3);
    await sql`INSERT INTO ama_speakers (event_slug, sid, name, talk, position) VALUES (${slug}, ${sid}, ${s.name}, ${s.talk}, ${pos++})`;
  }
}

export async function POST(req) {
  const b = await body(req);
  if (!isAdmin(b.k)) return json({ error: 'Not allowed.' }, 403);
  const sql = await db();
  switch (b.action) {
    case 'list':
      return json({ events: await sql`SELECT e.slug, e.name, e.date_label, e.expires_at,
        (SELECT count(*)::int FROM ama_speakers s WHERE s.event_slug = e.slug) speakers,
        (SELECT count(*)::int FROM ama_questions q WHERE q.event_slug = e.slug) questions
        FROM ama_events e ORDER BY created_at DESC LIMIT 50` });
    case 'get': {
      const d = await detail(sql, b.slug);
      return d ? json(d) : json({ error: 'Not found.' }, 404);
    }
    case 'create': {
      const name = clean(b.name, 80);
      const exp = new Date(b.expiresAt);
      if (!name || isNaN(exp)) return json({ error: 'Name and expiry are required.' }, 400);
      const slug = slugify(name) + '-' + rand(4);
      await sql`INSERT INTO ama_events (slug, name, date_label, expires_at) VALUES (${slug}, ${name}, ${clean(b.dateLabel, 40)}, ${exp.toISOString()})`;
      await addSpeakers(sql, slug, parseSpeakers(b.speakers));
      return json(await detail(sql, slug));
    }
    case 'update': {
      const exp = new Date(b.expiresAt);
      if (isNaN(exp)) return json({ error: 'Bad expiry.' }, 400);
      await sql`UPDATE ama_events SET expires_at = ${exp.toISOString()} WHERE slug = ${b.slug}`;
      return json(await detail(sql, b.slug));
    }
    case 'addSpeakers':
      await addSpeakers(sql, b.slug, parseSpeakers(b.speakers));
      return json(await detail(sql, b.slug));
    case 'removeSpeaker':
      await sql`DELETE FROM ama_questions WHERE event_slug = ${b.slug} AND sid = ${b.sid}`;
      await sql`DELETE FROM ama_speakers WHERE event_slug = ${b.slug} AND sid = ${b.sid}`;
      return json(await detail(sql, b.slug));
    case 'revoke':
      if (b.sid === '__master') await sql`UPDATE ama_events SET master_version = master_version + 1 WHERE slug = ${b.slug}`;
      else await sql`UPDATE ama_speakers SET key_version = key_version + 1 WHERE event_slug = ${b.slug} AND sid = ${b.sid}`;
      return json(await detail(sql, b.slug));
    case 'hide':
      if (b.cid) await sql`UPDATE ama_comments SET hidden = ${!!b.hidden} WHERE id = ${Number(b.cid) || 0} AND event_slug = ${b.slug}`;
      else await sql`UPDATE ama_questions SET hidden = ${!!b.hidden} WHERE id = ${Number(b.qid) || 0} AND event_slug = ${b.slug}`;
      return json(await detail(sql, b.slug));
    case 'deleteEvent':
      await sql`DELETE FROM ama_events WHERE slug = ${b.slug}`;
      return json({ ok: true });
    default:
      return json({ error: 'Unknown action.' }, 400);
  }
}
