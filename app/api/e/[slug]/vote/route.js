import { db } from '@/lib/db';
import { json, body, voterId } from '@/lib/http';

// Toggle an upvote on a question ({qid}) or a reply ({cid}).
export async function POST(req, { params }) {
  const { slug } = await params;
  const vid = voterId(req);
  if (!vid) return json({ error: 'Refresh the page and try again.' }, 400);
  const { qid, cid } = await body(req);
  const sql = await db();
  const [evc] = await sql`SELECT expires_at FROM ama_events WHERE slug = ${slug}`;
  if (evc && new Date(evc.expires_at) < new Date()) return json({ error: 'Q&A is closed — this page is read-only now.' }, 403);

  if (cid) {
    const [c] = await sql`SELECT id FROM ama_comments WHERE id = ${Number(cid) || 0} AND event_slug = ${slug} AND NOT hidden`;
    if (!c) return json({ error: 'Reply not found.' }, 404);
    const ins = await sql`INSERT INTO ama_comment_votes (comment_id, voter) VALUES (${c.id}, ${vid}) ON CONFLICT DO NOTHING RETURNING 1`;
    let voted = true;
    if (ins.length) await sql`UPDATE ama_comments SET votes = votes + 1 WHERE id = ${c.id}`;
    else {
      const del = await sql`DELETE FROM ama_comment_votes WHERE comment_id = ${c.id} AND voter = ${vid} RETURNING 1`;
      if (del.length) await sql`UPDATE ama_comments SET votes = votes - 1 WHERE id = ${c.id}`;
      voted = false;
    }
    const [{ votes }] = await sql`SELECT votes FROM ama_comments WHERE id = ${c.id}`;
    return json({ ok: true, voted, votes });
  }

  const [q] = await sql`SELECT id FROM ama_questions WHERE id = ${Number(qid) || 0} AND event_slug = ${slug} AND NOT hidden`;
  if (!q) return json({ error: 'Question not found.' }, 404);
  const ins = await sql`INSERT INTO ama_votes (question_id, voter) VALUES (${q.id}, ${vid}) ON CONFLICT DO NOTHING RETURNING 1`;
  let voted = true;
  if (ins.length) await sql`UPDATE ama_questions SET votes = votes + 1 WHERE id = ${q.id}`;
  else {
    const del = await sql`DELETE FROM ama_votes WHERE question_id = ${q.id} AND voter = ${vid} RETURNING 1`;
    if (del.length) await sql`UPDATE ama_questions SET votes = votes - 1 WHERE id = ${q.id}`;
    voted = false;
  }
  const [{ votes }] = await sql`SELECT votes FROM ama_questions WHERE id = ${q.id}`;
  return json({ ok: true, voted, votes });
}
