import { db } from '@/lib/db';
import { json, body, voterId, clean } from '@/lib/http';
import { fmtName } from '@/lib/name';

export async function POST(req, { params }) {
  const { slug } = await params;
  const vid = voterId(req);
  if (!vid) return json({ error: 'Refresh the page and try again.' }, 400);
  const b = await body(req);
  const text = clean(b.text, 300);
  const author = fmtName(b.author);
  if (text.length < 5) return json({ error: 'Question is too short.' }, 400);
  if (!author) return json({ error: 'Name must be first name + last initial.' }, 400);
  const sql = await db();
  const [evc] = await sql`SELECT expires_at FROM ama_events WHERE slug = ${slug}`;
  if (evc && new Date(evc.expires_at) < new Date()) return json({ error: 'Q&A is closed — this page is read-only now.' }, 403);
  const [sp] = await sql`SELECT sid FROM ama_speakers WHERE event_slug = ${slug} AND sid = ${b.sid}`;
  if (!sp) return json({ error: 'Speaker not found.' }, 404);
  const [{ n }] = await sql`SELECT count(*)::int n FROM ama_questions WHERE event_slug = ${slug} AND voter = ${vid} AND created_at > now() - interval '10 minutes'`;
  if (n >= 8) return json({ error: 'Slow down a little — try again in a few minutes.' }, 429);
  const [q] = await sql`INSERT INTO ama_questions (event_slug, sid, text, author, voter, votes)
    VALUES (${slug}, ${b.sid}, ${text}, ${author}, ${vid}, 1) RETURNING id`;
  await sql`INSERT INTO ama_votes (question_id, voter) VALUES (${q.id}, ${vid}) ON CONFLICT DO NOTHING`;
  return json({ ok: true, id: q.id, author });
}
