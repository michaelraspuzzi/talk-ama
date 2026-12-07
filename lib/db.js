import { neon } from '@neondatabase/serverless';

let sql, ready;
export async function db() {
  if (!sql) sql = neon(process.env.DATABASE_URL);
  if (!ready) ready = migrate().catch((e) => { ready = null; throw e; });
  await ready;
  return sql;
}

async function migrate() {
  await sql`CREATE TABLE IF NOT EXISTS ama_events (
    slug text PRIMARY KEY, name text NOT NULL, date_label text NOT NULL DEFAULT '',
    expires_at timestamptz NOT NULL, master_version int NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS ama_speakers (
    event_slug text NOT NULL REFERENCES ama_events(slug) ON DELETE CASCADE,
    sid text NOT NULL, name text NOT NULL, talk text NOT NULL DEFAULT '',
    position int NOT NULL DEFAULT 0, key_version int NOT NULL DEFAULT 1,
    PRIMARY KEY (event_slug, sid))`;
  await sql`CREATE TABLE IF NOT EXISTS ama_questions (
    id serial PRIMARY KEY, event_slug text NOT NULL REFERENCES ama_events(slug) ON DELETE CASCADE,
    sid text NOT NULL, text text NOT NULL, author text NOT NULL, voter text NOT NULL,
    votes int NOT NULL DEFAULT 0, hidden boolean NOT NULL DEFAULT false,
    reply text, reply_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS ama_questions_event ON ama_questions(event_slug)`;
  await sql`CREATE TABLE IF NOT EXISTS ama_votes (
    question_id int NOT NULL REFERENCES ama_questions(id) ON DELETE CASCADE,
    voter text NOT NULL, PRIMARY KEY (question_id, voter))`;
  // follow-up replies: one level under each question, from guests or the speaker
  await sql`CREATE TABLE IF NOT EXISTS ama_comments (
    id serial PRIMARY KEY, question_id int NOT NULL REFERENCES ama_questions(id) ON DELETE CASCADE,
    event_slug text NOT NULL REFERENCES ama_events(slug) ON DELETE CASCADE,
    author text NOT NULL, voter text, is_speaker boolean NOT NULL DEFAULT false,
    text text NOT NULL, votes int NOT NULL DEFAULT 0, hidden boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS ama_comments_event ON ama_comments(event_slug)`;
  await sql`CREATE TABLE IF NOT EXISTS ama_comment_votes (
    comment_id int NOT NULL REFERENCES ama_comments(id) ON DELETE CASCADE,
    voter text NOT NULL, PRIMARY KEY (comment_id, voter))`;
  // move old single speaker replies into the thread (once)
  await sql.transaction([
    sql`INSERT INTO ama_comments (question_id, event_slug, author, is_speaker, text, created_at)
      SELECT q.id, q.event_slug, s.name, true, q.reply, COALESCE(q.reply_at, now())
      FROM ama_questions q JOIN ama_speakers s ON s.event_slug = q.event_slug AND s.sid = q.sid WHERE q.reply IS NOT NULL`,
    sql`UPDATE ama_questions SET reply = NULL, reply_at = NULL WHERE reply IS NOT NULL`,
  ]);
}
