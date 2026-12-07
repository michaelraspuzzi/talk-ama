import { db } from '@/lib/db';
import { checkLink } from '@/lib/auth';
import { json, body } from '@/lib/http';

export async function POST(req, { params }) {
  const { slug } = await params;
  const sql = await db();
  const r = await checkLink(sql, slug, await body(req));
  return json({ ok: r.ok, reason: r.reason || null, expiresAt: r.event?.expires_at || null });
}
