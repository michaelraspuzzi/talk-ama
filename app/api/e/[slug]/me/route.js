import { db } from '@/lib/db';
import { json, voterId, withVoter } from '@/lib/http';

export const dynamic = 'force-dynamic';

// Per-browser: which questions this person already upvoted. Also hands out the voter cookie.
export async function GET(req, { params }) {
  const { slug } = await params;
  const vid = voterId(req);
  let voted = [], votedC = [];
  if (vid) {
    const sql = await db();
    voted = (await sql`SELECT v.question_id FROM ama_votes v JOIN ama_questions q ON q.id = v.question_id
      WHERE q.event_slug = ${slug} AND v.voter = ${vid}`).map((r) => r.question_id);
    votedC = (await sql`SELECT v.comment_id FROM ama_comment_votes v JOIN ama_comments c ON c.id = v.comment_id
      WHERE c.event_slug = ${slug} AND v.voter = ${vid}`).map((r) => r.comment_id);
  }
  return withVoter(json({ voted, votedC }), req);
}
