import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// Public, identical for everyone -> cached at Vercel's CDN for 2s so 75 phones polling = ~1 DB read / 2s.
export async function GET(req, { params }) {
  const { slug } = await params;
  const sql = await db();
  const [ev] = await sql`SELECT slug, name, date_label, expires_at FROM ama_events WHERE slug = ${slug}`;
  if (!ev) return NextResponse.json({ error: 'notfound' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const [speakers, questions, comments] = await Promise.all([
    sql`SELECT sid, name, talk FROM ama_speakers WHERE event_slug = ${slug} ORDER BY position, name`,
    sql`SELECT id, sid, text, author, votes, created_at FROM ama_questions
      WHERE event_slug = ${slug} AND NOT hidden ORDER BY votes DESC, created_at ASC`,
    sql`SELECT id, question_id, author, is_speaker, text, votes, created_at FROM ama_comments
      WHERE event_slug = ${slug} AND NOT hidden ORDER BY created_at ASC`,
  ]);
  return NextResponse.json({ event: ev, speakers, questions, comments, at: Date.now(), v: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || 'dev' }, {
    headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'max-age=2, stale-while-revalidate=3' },
  });
}
