'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fmtName } from '@/lib/name';

const COLORS = ['#0060ff', '#7c3aed', '#db2777', '#059669', '#ea580c', '#0891b2'];
const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const fmtTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// "7:00 PM today" on the day, otherwise "Sat, Dec 5, 7:00 PM"
const fmtUntil = (iso) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? `${fmtTime(iso)} today` : d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
// make http(s) links tappable; everything else stays plain text (React escapes it)
const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;
function Linked({ text }) {
  const parts = String(text).split(URL_RE);
  return parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow ugc">{p}</a> : p));
}
const shortName = (n) => n.replace(/\s*\([^)]*\)\s*$/, '');
const UP = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 15l6-6 6 6" /></svg>;

async function post(url, data) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
}

function useToast() {
  const [msg, setMsg] = useState('');
  const t = useRef();
  const show = useCallback((m) => { setMsg(m); clearTimeout(t.current); t.current = setTimeout(() => setMsg(''), 2200); }, []);
  const el = <div className={'toast' + (msg ? ' show' : '')} role="status">{msg}</div>;
  return [show, el];
}

// Polling budget (Vercel free tier): staff every 3s; audience every 3s while they're
// interacting, 10s when just watching; nothing while the tab is hidden; instant catch-up on return.
const FAST = 3000, SLOW = 10000, ACTIVE_FOR = 90000;

function useEvent(slug, staff = false) {
  const [data, setData] = useState(null);
  const [voted, setVoted] = useState([]);
  const [votedC, setVotedC] = useState([]);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const lastLoad = useRef(0), lastActive = useRef(Date.now()), busy = useRef(false);
  const ver = useRef(null), newVer = useRef(0);
  // fresh=true skips the 2s CDN cache (used right after you post/reply so you see it immediately)
  const load = useCallback(async (fresh) => {
    if (busy.current && fresh !== true) return;
    busy.current = true; lastLoad.current = Date.now();
    try {
      const r = await fetch(`/api/e/${slug}` + (fresh === true ? `?t=${Date.now()}` : ''), { cache: 'no-store' });
      if (r.status === 404) return setMissing(true);
      if (!r.ok) throw new Error();
      const j = await r.json();
      // a new version of the app was deployed -> remember to reload once it's safe
      if (j.v) { if (!ver.current) ver.current = j.v; else newVer.current = j.v !== ver.current ? newVer.current + 1 : 0; }
      // never step backwards to an older cached copy (e.g. right after you post)
      setData((d) => {
        if (d && j.at < (d.at || 0)) return d;
        if (d && JSON.stringify(d.questions) === JSON.stringify(j.questions) && JSON.stringify(d.comments) === JSON.stringify(j.comments) && d.speakers.length === j.speakers.length) return { ...d, at: j.at };
        return j;
      });
      setOffline(false);
    } catch { setOffline(true); } finally { busy.current = false; }
  }, [slug]);
  useEffect(() => {
    load();
    fetch(`/api/e/${slug}/me`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { setVoted(j.voted || []); setVotedC(j.votedC || []); }).catch(() => {});
    const typing = () => [...document.querySelectorAll('textarea')].some((t) => t.value.trim());
    const tick = setInterval(() => {
      if (document.hidden) return;
      // reload into the new app version, but never while someone has text typed
      if (newVer.current >= 2 && !typing()) return window.location.reload();
      const every = staff || Date.now() - lastActive.current < ACTIVE_FOR ? FAST : SLOW;
      if (Date.now() - lastLoad.current >= every) load();
    }, 1000);
    const wake = () => { if (!document.hidden) { lastActive.current = Date.now(); load(); } };
    const active = () => {
      const idle = Date.now() - lastActive.current >= ACTIVE_FOR;
      lastActive.current = Date.now();
      if (idle) load(); // was on slow polling -> catch up right away
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
    for (const e of ['pointerdown', 'keydown', 'scroll', 'touchstart']) window.addEventListener(e, active, { passive: true, capture: true });
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('online', wake);
      for (const e of ['pointerdown', 'keydown', 'scroll', 'touchstart']) window.removeEventListener(e, active, { capture: true });
    };
  }, [load, slug, staff]);
  const merged = useMemo(() => data && { ...data, comments: data.comments || [], voted, votedC }, [data, voted, votedC]);
  return { data: merged, setData, setVoted, setVotedC, missing, offline, reload: () => load(true) };
}

function useHashKey() {
  const [k, setK] = useState(undefined);
  useEffect(() => { const m = window.location.hash.match(/k=([^&]+)/); setK(m ? decodeURIComponent(m[1]) : null); }, []);
  return k;
}

function useLinkCheck(slug, role, sid, k) {
  const [state, setState] = useState({ status: 'checking' });
  useEffect(() => {
    if (k === undefined) return;
    if (!k) return setState({ status: 'invalid' });
    post(`/api/e/${slug}/check`, { role, sid, k })
      .then((r) => setState(r.ok ? { status: 'ok', expiresAt: r.expiresAt } : { status: r.reason, expiresAt: r.expiresAt }))
      .catch(() => setState({ status: 'invalid' }));
  }, [slug, role, sid, k]);
  return state;
}

function Center({ title, children }) {
  return <div className="center"><div className="box"><h1>{title}</h1><p>{children}</p></div></div>;
}

function LinkProblem({ status, expiresAt }) {
  if (status === 'checking') return <Center title="Checking your link…" />;
  if (status === 'expired') return <Center title="This link has expired">Speaker links stop working after the event{expiresAt ? ` (at ${fmtTime(expiresAt)})` : ''}. Ask the organizer if you need more time.</Center>;
  if (status === 'notfound') return <Center title="Event not found">Check the link and try again.</Center>;
  return <Center title="This link isn’t valid">It may have been replaced by a new one. Ask the organizer for your current link.</Center>;
}

function Avatar({ name, i, size }) {
  return <div className="av" style={{ background: COLORS[i % COLORS.length], ...(size ? { width: size, height: size, fontSize: size / 3 } : {}) }}>{initials(name)}</div>;
}

function useName() {
  const [name, setName] = useState('');
  useEffect(() => {
    try { setName(localStorage.getItem('ama-name') || ''); } catch {}
    // a name typed in one box shows up in every other box on the page
    const on = (e) => setName((n) => (fmtName(n) ? n : e.detail));
    window.addEventListener('ama-name', on);
    return () => window.removeEventListener('ama-name', on);
  }, []);
  const save = (n) => { setName(n); try { localStorage.setItem('ama-name', n); } catch {} window.dispatchEvent(new CustomEvent('ama-name', { detail: n })); };
  return [name, setName, save];
}

// inline reply box under a question (guests need a name, speakers post as themselves)
function ReplyBox({ q, mode, speaker, link, slug, prefill, onDone, toast, autoFocus }) {
  const staff = mode !== 'audience';
  const [text, setText] = useState(prefill || '');
  const [name, setName, saveName] = useName();
  const [editName, setEditName] = useState(false);
  const [busy, setBusy] = useState(false);
  const ta = useRef();
  useEffect(() => { setText(prefill || ''); }, [prefill]);
  useEffect(() => { if (autoFocus && ta.current) { ta.current.focus(); const n = ta.current.value.length; ta.current.setSelectionRange(n, n); } }, [autoFocus, prefill]);
  const nice = fmtName(name);
  const ok = !busy && text.trim().length >= 2 && (staff || nice);
  async function send(e) {
    e?.preventDefault();
    if (!ok) return;
    setBusy(true);
    try {
      let id = null;
      if (staff) await post(`/api/e/${link.slug}/reply`, { ...link, qid: q.id, text });
      else { const r = await post(`/api/e/${slug}/comments`, { qid: q.id, text, author: name }); saveName(r.author); id = r.id; }
      setText(''); toast('Reply posted'); onDone(id);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }
  const [nameFocus, setNameFocus] = useState(false);
  // keep the field open while typing, so "Casey L" doesn't swap out before "Casey Lin" is done
  const showName = !staff && (!nice || editName || nameFocus);
  return (
    <form className={'replybox' + (staff ? ' staff' : '')} onSubmit={send}>
      <textarea ref={ta} className="rt" rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={staff ? 1000 : 500}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }}
        placeholder={staff ? `Reply as ${speaker.name.split(' ')[0]}…` : 'Add a follow-up…'} aria-label="Your reply" />
      {staff ? <span /> : showName
        ? <input className="rname" value={name} onChange={(e) => setName(e.target.value)} onFocus={() => setNameFocus(true)} onBlur={() => { setNameFocus(false); if (nice) { saveName(nice); setEditName(false); } }} placeholder="Your name: First L." aria-label="Your name (first name and last initial)" />
        : <div className="hint rposting">Posting as <b>{nice}</b> · <button type="button" className="link" onClick={() => setEditName(true)}>change</button></div>}
      <button className="rsend" disabled={!ok}>{busy ? '…' : 'Reply'}</button>
      {!staff && showName && name.trim() && !nice && <div className="err rerr">Use first name + last initial, e.g. Sam W.</div>}
    </form>
  );
}

function Comment({ c, mode, voted, onVote, onReply, onHide, i }) {
  return (
    <div className={'cm' + (c.is_speaker ? ' sp' : '')}>
      <div className="who"><b>{c.is_speaker ? shortName(c.author) : c.author}</b>{c.is_speaker && <span className="badge">SPEAKER</span>}</div>
      <div className="bubble"><Linked text={c.text} /></div>
      <div className="acts">
        <button className={'mini' + (voted ? ' on' : '')} onClick={() => onVote?.(c.id)} disabled={!onVote} aria-label={`Upvote reply, ${c.votes} votes`}>{UP}<span>{c.votes}</span></button>
        {onReply && <button className="ghost" onClick={() => onReply(c)}>Reply</button>}
        {onHide && <button className="ghost" onClick={() => onHide(c.id)}>Hide</button>}
      </div>
    </div>
  );
}

const SHOW = 3;
function Question({ q, i, mode, speaker, comments, voted, votedC, onVote, onVoteC, onPostedC, closed, link, slug, toast, onChanged }) {
  const staff = mode !== 'audience';
  const answered = comments.some((c) => c.is_speaker);
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState('');
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => {
    // speaker's first answer pinned on top, everything else by votes then time
    const first = comments.filter((c) => c.is_speaker).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0];
    const rest = comments.filter((c) => c !== first).sort((a, b) => b.votes - a.votes || new Date(a.created_at) - new Date(b.created_at));
    return first ? [first, ...rest] : rest;
  }, [comments]);
  const shown = all ? sorted : sorted.slice(0, SHOW);
  const boxOpen = !closed && (open || (staff && !answered));

  async function hide(cid) {
    if (!confirm(cid ? 'Hide this reply from everyone?' : 'Hide this question from everyone?')) return;
    try { await post(`/api/e/${link.slug}/hide`, { ...link, ...(cid ? { cid } : { qid: q.id }) }); toast(cid ? 'Reply hidden' : 'Question hidden'); onChanged(); } catch (e) { toast(e.message); }
  }
  const replyTo = (c) => { setPrefill(c ? `@${shortName(c.author)} ` : ''); setOpen(true); };

  return (
    <div className={'q' + (staff && answered ? ' answered' : '')}>
      <button className={'vote' + (voted ? ' on' : '')} onClick={() => onVote?.(q.id)} disabled={!onVote} aria-label={`Upvote, ${q.votes} votes`}>
        {UP}<span>{q.votes}</span>
      </button>
      <div className="bwrap">
        <div className="who"><b>{q.author}</b>{staff && i < 3 && !answered && <span className="rank">#{i + 1}</span>}</div>
        <div className="bubble qb"><Linked text={q.text} /></div>
        <div className="acts">
          {!closed && !boxOpen && <button className="ghost" onClick={() => replyTo(null)}>Reply</button>}
          {comments.length > 0 && <span className="count">{comments.length} {comments.length === 1 ? 'reply' : 'replies'}</span>}
          {staff && !closed && <button className="ghost" onClick={() => hide(null)}>Hide question</button>}
        </div>
        {sorted.length > 0 && (
          <div className="cms">
            {shown.map((c) => (
              <Comment key={c.id} c={c} mode={mode} voted={votedC.has(c.id)} onVote={onVoteC}
                onReply={closed ? null : replyTo} onHide={staff && !closed ? hide : null} />
            ))}
            {sorted.length > SHOW && <button className="ghost more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${sorted.length - SHOW} more ${sorted.length - SHOW === 1 ? 'reply' : 'replies'}`}</button>}
          </div>
        )}
        {boxOpen && (
          <div className="cms">
            <ReplyBox q={q} mode={mode} speaker={speaker} link={link} slug={slug} prefill={prefill} toast={toast} autoFocus={open}
              onDone={(id) => { if (id) onPostedC?.(id); setOpen(false); setPrefill(''); setAll(true); onChanged(); }} />
            {open && <button className="ghost" onClick={() => { setOpen(false); setPrefill(''); }}>Cancel</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function Composer({ slug, speaker, onPosted, toast }) {
  const [text, setText] = useState('');
  const [name, setName, saveName] = useName();
  const [busy, setBusy] = useState(false);
  const ta = useRef();
  // grow with the text; empty -> let CSS decide (iOS Safari mis-measures empty textareas)
  useEffect(() => {
    const t = ta.current; if (!t) return;
    if (!text) { t.style.height = ''; return; }
    t.style.height = 'auto';
    t.style.height = Math.min(Math.max(t.scrollHeight + 2, 46), 140) + 'px';
  }, [text]);
  const nice = fmtName(name);
  const ok = text.trim().length >= 5 && nice && !busy;
  async function submit(e) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    try {
      const r = await post(`/api/e/${slug}/questions`, { sid: speaker.sid, text, author: name });
      saveName(nice); setText(''); toast('Question posted'); onPosted(r.id);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }
  return (
    <form className="compose" onSubmit={submit} noValidate>
      <textarea ref={ta} className="ask" rows={1} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Ask ${speaker.name.split(' ')[0]} a question…`} aria-label="Your question" />
      <input className="cname" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (nice) saveName(nice); }} placeholder="Your name: First L." autoComplete="name" aria-label="Your name (first name and last initial)" />
      <button className="send" disabled={!ok}>{busy ? '…' : 'Ask'}</button>
      {(!nice || text.length > 240) && (
        <div className={'cstatus' + (name.trim() && !nice ? ' err' : '')}>
          <span>{!name.trim() ? 'Name required: first name + last initial' : !nice ? 'Use first name + last initial, e.g. Sam W.' : ''}</span>
          {text.length > 240 && <span className="left">{300 - text.length} left</span>}
        </div>
      )}
    </form>
  );
}

function ThreadPane({ data, sid, mode, link, banner, onBack, toast, reload, setData, setVoted, setVotedC, offline }) {
  const [sort, setSort] = useState('top');
  const idx = data.speakers.findIndex((s) => s.sid === sid);
  const speaker = data.speakers[idx];
  const closed = new Date(data.event.expires_at) < new Date();
  const voted = useMemo(() => new Set(data.voted || []), [data.voted]);
  const votedC = useMemo(() => new Set(data.votedC || []), [data.votedC]);
  const byQ = useMemo(() => {
    const m = {};
    for (const c of data.comments) (m[c.question_id] ||= []).push(c);
    return m;
  }, [data.comments]);
  const answered = (q) => (byQ[q.id] || []).some((c) => c.is_speaker);
  const list = useMemo(() => {
    const qs = data.questions.filter((q) => q.sid === sid);
    if (mode === 'audience' && sort === 'new') return qs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (mode !== 'audience') return qs.sort((a, b) => (answered(a) - answered(b)) || b.votes - a.votes || new Date(a.created_at) - new Date(b.created_at));
    return qs.sort((a, b) => b.votes - a.votes || new Date(a.created_at) - new Date(b.created_at));
  }, [data.questions, sid, sort, mode, byQ]); // eslint-disable-line

  async function vote(qid) {
    const was = voted.has(qid);
    setVoted((v) => (was ? v.filter((x) => x !== qid) : [...v, qid]));
    setData((d) => ({ ...d, questions: d.questions.map((q) => q.id === qid ? { ...q, votes: q.votes + (was ? -1 : 1) } : q) }));
    try {
      const r = await post(`/api/e/${data.event.slug}/vote`, { qid });
      setVoted((v) => (r.voted ? [...new Set([...v, qid])] : v.filter((x) => x !== qid)));
      reload(); // fresh copy so a cached poll can't undo the vote on screen
    } catch (e) { toast(e.message); reload(); }
  }
  async function voteC(cid) {
    const was = votedC.has(cid);
    setVotedC((v) => (was ? v.filter((x) => x !== cid) : [...v, cid]));
    setData((d) => ({ ...d, comments: d.comments.map((c) => c.id === cid ? { ...c, votes: c.votes + (was ? -1 : 1) } : c) }));
    try {
      const r = await post(`/api/e/${data.event.slug}/vote`, { cid });
      setVotedC((v) => (r.voted ? [...new Set([...v, cid])] : v.filter((x) => x !== cid)));
      reload();
    } catch (e) { toast(e.message); reload(); }
  }
  const canVote = mode === 'audience' && !closed;

  if (!speaker) return <section className="main"><div className="empty">Speaker not found.</div></section>;
  return (
    <section className="main">
      <div className="top">
        {onBack && <button className="back" onClick={onBack} aria-label="All speakers">‹</button>}
        <Avatar name={speaker.name} i={idx} />
        <div className="tt"><h2>{speaker.name}</h2>{speaker.talk && <p>{speaker.talk}</p>}</div>
        {mode === 'audience'
          ? <div className="sort"><button className={sort === 'top' ? 'on' : ''} onClick={() => setSort('top')}>Top</button><button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>New</button></div>
          : <p className="sortnote">Top votes first</p>}
      </div>
      {banner}
      {offline && <div className="banner">Connection lost — retrying…</div>}
      {mode === 'audience' && closed && <div className="banner"><span>🔒 Q&amp;A closed {new Date(data.event.expires_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · read-only</span></div>}
      <div className="feed">
        {list.length ? list.map((q, i) => (
          <Question key={q.id} q={q} i={i} mode={mode} speaker={speaker} comments={byQ[q.id] || []} closed={closed} slug={data.event.slug}
            voted={mode === 'audience' && voted.has(q.id)} votedC={mode === 'audience' ? votedC : new Set()}
            onVote={canVote ? vote : null} onVoteC={canVote ? voteC : null} onPostedC={(id) => setVotedC((v) => [...v, id])} link={link} toast={toast} onChanged={reload} />
        )) : <div className="empty">{mode === 'audience' ? (closed ? 'No questions were asked.' : 'No questions yet. Be the first.') : 'No questions yet. This page updates on its own.'}</div>}
      </div>
      {mode === 'audience' && !closed && <Composer slug={data.event.slug} speaker={speaker} toast={toast} onPosted={(id) => { setSort('new'); setVoted((v) => [...v, id]); reload(); }} />}
    </section>
  );
}

export function Audience({ slug }) {
  const { data, setData, setVoted, setVotedC, missing, offline, reload } = useEvent(slug);
  const [active, setActive] = useState(null);
  const [listOpen, setListOpen] = useState(false);
  const [toast, toastEl] = useToast();
  useEffect(() => {
    if (!data || active) return;
    const fromHash = window.location.hash.replace('#', '');
    setActive(data.speakers.find((s) => s.sid === fromHash)?.sid || data.speakers[0]?.sid || null);
    if (!fromHash && window.innerWidth < 760) setListOpen(true);
  }, [data, active]);

  if (missing) return <Center title="Event not found">Check the link or scan the QR code again.</Center>;
  if (!data) return <Center title="Loading…" />;
  if (!data.speakers.length) return <Center title={data.event.name}>Speakers will appear here soon.</Center>;
  const pick = (sid) => { setActive(sid); setListOpen(false); history.replaceState(null, '', '#' + sid); };

  return (
    <div className={'app' + (listOpen ? ' list' : '')}>
      <aside className="side">
        <header><div className="event">{data.event.name}<small>{data.event.date_label ? data.event.date_label + ' · ' : ''}Ask the speakers</small></div></header>
        <div className="threads">
          {data.speakers.map((s, i) => (
            <button key={s.sid} className={'thread' + (s.sid === active ? ' on' : '')} onClick={() => pick(s.sid)}>
              <Avatar name={s.name} i={i} />
              <div className="meta"><div className="name">{s.name}</div><div className="sub">{s.talk}</div></div>
              <span className="pill">{data.questions.filter((q) => q.sid === s.sid).length}</span>
            </button>
          ))}
        </div>
      </aside>
      {active && <ThreadPane data={data} setData={setData} setVoted={setVoted} setVotedC={setVotedC} offline={offline} reload={reload} sid={active} mode="audience" onBack={() => setListOpen(true)} toast={toast} />}
      {toastEl}
    </div>
  );
}

export function SpeakerApp({ slug, sid }) {
  const k = useHashKey();
  const check = useLinkCheck(slug, 'speaker', sid, k);
  const { data, setData, setVoted, setVotedC, offline, reload } = useEvent(slug, true);
  const [toast, toastEl] = useToast();
  if (check.status !== 'ok') return <LinkProblem {...check} />;
  if (!data) return <Center title="Loading…" />;
  const speaker = data.speakers.find((s) => s.sid === sid);
  const banner = <div className="banner"><span>🔒 Private speaker link for <b>{speaker?.name}</b> · works until <b>{fmtUntil(check.expiresAt)}</b> · don’t share it</span></div>;
  return <div className="app one"><ThreadPane data={data} setData={setData} setVoted={setVoted} setVotedC={setVotedC} offline={offline} reload={reload} sid={sid} mode="speaker" link={{ slug, role: 'speaker', sid, k }} banner={banner} toast={toast} />{toastEl}</div>;
}

export function MasterApp({ slug }) {
  const k = useHashKey();
  const check = useLinkCheck(slug, 'master', null, k);
  const { data, setData, setVoted, setVotedC, offline, reload } = useEvent(slug, true);
  const [who, setWho] = useState(null);
  const [toast, toastEl] = useToast();
  if (check.status !== 'ok') return <LinkProblem {...check} />;
  if (!data) return <Center title="Loading…" />;
  const until = <>works until <b>{fmtUntil(check.expiresAt)}</b></>;

  if (!who) return (
    <div className="app one">
      <section className="main">
        <div className="banner"><span>💻 Shared laptop · {data.event.name} · {until}</span></div>
        <div className="picker">
          <h1>Who’s at the laptop?</h1>
          <p>Tap your name to answer your top questions. Tap “Next speaker” when you’re done.</p>
          <div className="grid">
            {data.speakers.map((s, i) => {
              const open = data.questions.filter((q) => q.sid === s.sid && !data.comments.some((c) => c.question_id === q.id && c.is_speaker)).length;
              return <button key={s.sid} className="card" onClick={() => setWho(s.sid)}><Avatar name={s.name} i={i} size={64} /><b>{s.name}</b><span className="t">{open} unanswered</span></button>;
            })}
          </div>
        </div>
      </section>
      {toastEl}
    </div>
  );
  const speaker = data.speakers.find((s) => s.sid === who);
  const banner = <div className="banner"><span>💻 Shared laptop · replying as <b>{speaker?.name}</b> · {until}</span><button className="handoff" onClick={() => setWho(null)}>Next speaker →</button></div>;
  return <div className="app one"><ThreadPane data={data} setData={setData} setVoted={setVoted} setVotedC={setVotedC} offline={offline} reload={reload} sid={who} mode="master" link={{ slug, role: 'master', sid: who, k }} banner={banner} toast={toast} />{toastEl}</div>;
}
