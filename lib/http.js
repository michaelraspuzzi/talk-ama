import { NextResponse } from 'next/server';
import crypto from 'crypto';
export const json = (data, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export async function body(req) { try { return await req.json(); } catch { return {}; } }
export function voterId(req) { return req.cookies.get('ama_vid')?.value || null; }
export function withVoter(res, req) {
  if (!req.cookies.get('ama_vid')) res.cookies.set('ama_vid', crypto.randomUUID(), { httpOnly: true, sameSite: 'lax', secure: true, maxAge: 60 * 60 * 24 * 30, path: '/' });
  return res;
}
export const clean = (s, max) => String(s || '').trim().replace(/\s+\n/g, '\n').slice(0, max);
