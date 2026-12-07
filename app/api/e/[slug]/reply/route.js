import { db } from '@/lib/db';
import { checkLink, canActOn } from '@/lib/auth';
import { json, body, clean } from '@/lib/http';

// Speaker reply: adds a speaker comment under the question.
export async function POST(req, { params }) {
  const { slug } = await params;
  const b = await body(req);
  const sql = await db();
  const auth = await checkLink(sql, slug, b);
  if (!auth.ok) return json({ error: auth.reason === 'expired' ? 'This speaker link has expired.' : 'This link is not valid.' }, 403);
  const [q] = await sql`SELECT id, sid FROM ama_questions WHERE id = ${Number(b.qid) || 0} AND event_slug = ${slug}`;
  if (!q || !canActOn(b.role, b.sid, q.sid)) return json({ error: 'Question not found.' }, 404);
  const text = clean(b.text, 1000);
  if (!text) return json({ error: 'Reply is empty.' }, 400);
  const [s] = await sql`SELECT name FROM ama_speakers WHERE event_slug = ${slug} AND sid = ${q.sid}`;
  const [c] = await sql`INSERT INTO ama_comments (question_id, event_slug, author, is_speaker, text)
    VALUES (${q.id}, ${slug}, ${s.name}, true, ${text}) RETURNING id`;
  return json({ ok: true, id: c.id });
}
