import { db } from '@/lib/db';
import { json, body, voterId, clean } from '@/lib/http';
import { fmtName } from '@/lib/name';

// Guest follow-up under a question (one level deep).
export async function POST(req, { params }) {
  const { slug } = await params;
  const vid = voterId(req);
  if (!vid) return json({ error: 'Refresh the page and try again.' }, 400);
  const b = await body(req);
  const text = clean(b.text, 500);
  const author = fmtName(b.author);
  if (text.length < 2) return json({ error: 'Reply is too short.' }, 400);
  if (!author) return json({ error: 'Name must be first name + last initial.' }, 400);
  const sql = await db();
  const [evc] = await sql`SELECT expires_at FROM ama_events WHERE slug = ${slug}`;
  if (!evc) return json({ error: 'Event not found.' }, 404);
  if (new Date(evc.expires_at) < new Date()) return json({ error: 'Q&A is closed — this page is read-only now.' }, 403);
  const [q] = await sql`SELECT id FROM ama_questions WHERE id = ${Number(b.qid) || 0} AND event_slug = ${slug} AND NOT hidden`;
  if (!q) return json({ error: 'Question not found.' }, 404);
  const [{ n }] = await sql`SELECT count(*)::int n FROM ama_comments WHERE event_slug = ${slug} AND voter = ${vid} AND created_at > now() - interval '10 minutes'`;
  if (n >= 15) return json({ error: 'Slow down a little — try again in a few minutes.' }, 429);
  const [c] = await sql`INSERT INTO ama_comments (question_id, event_slug, author, voter, text, votes)
    VALUES (${q.id}, ${slug}, ${author}, ${vid}, ${text}, 1) RETURNING id`;
  await sql`INSERT INTO ama_comment_votes (comment_id, voter) VALUES (${c.id}, ${vid}) ON CONFLICT DO NOTHING`;
  return json({ ok: true, id: c.id, author });
}
