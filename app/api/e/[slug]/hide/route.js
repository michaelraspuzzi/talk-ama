import { db } from '@/lib/db';
import { checkLink, canActOn } from '@/lib/auth';
import { json, body } from '@/lib/http';

// Speaker moderation in their own thread: hide a question ({qid}) or a reply ({cid}).
export async function POST(req, { params }) {
  const { slug } = await params;
  const b = await body(req);
  const sql = await db();
  const auth = await checkLink(sql, slug, b);
  if (!auth.ok) return json({ error: 'This link is not valid.' }, 403);
  if (b.cid) {
    const [c] = await sql`SELECT c.id, q.sid FROM ama_comments c JOIN ama_questions q ON q.id = c.question_id
      WHERE c.id = ${Number(b.cid) || 0} AND c.event_slug = ${slug}`;
    if (!c || !canActOn(b.role, b.sid, c.sid)) return json({ error: 'Reply not found.' }, 404);
    await sql`UPDATE ama_comments SET hidden = true WHERE id = ${c.id}`;
    return json({ ok: true });
  }
  const [q] = await sql`SELECT id, sid FROM ama_questions WHERE id = ${Number(b.qid) || 0} AND event_slug = ${slug}`;
  if (!q || !canActOn(b.role, b.sid, q.sid)) return json({ error: 'Question not found.' }, 404);
  await sql`UPDATE ama_questions SET hidden = true WHERE id = ${q.id}`;
  return json({ ok: true });
}
