'use client';
import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';

const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const defaultExpiry = () => { const d = new Date(); d.setHours(18, 0, 0, 0); if (d < new Date()) d.setHours(23, 59); return toLocalInput(d); };
function Tz() { const [tz, setTz] = useState(''); useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone), []); return tz ? ` (${tz} time)` : ''; }
const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function Admin() {
  const [k, setK] = useState(undefined);
  const [events, setEvents] = useState(null);
  const [cur, setCur] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [qr, setQr] = useState(null);

  useEffect(() => { const m = window.location.hash.match(/k=([^&]+)/); setK(m ? decodeURIComponent(m[1]) : null); }, []);

  const call = useCallback(async (action, data = {}) => {
    const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k, action, ...data }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  }, [k]);

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 2000); };
  const loadList = useCallback(() => call('list').then((j) => setEvents(j.events)).catch((e) => setErr(e.message)), [call]);
  useEffect(() => { if (k) loadList(); }, [k, loadList]);
  // keep the organizer view current: refresh every 10s while the tab is visible
  const curSlug = cur?.event.slug;
  useEffect(() => {
    if (!k) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      if (curSlug) call('get', { slug: curSlug }).then((d) => setCur((c) => (c && c.event.slug === curSlug && d?.event ? d : c))).catch(() => {});
      else loadList();
    }, 10000);
    return () => clearInterval(t);
  }, [k, curSlug, call, loadList]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const links = cur && {
    audience: `${origin}/e/${cur.event.slug}`,
    master: `${origin}/m/${cur.event.slug}#k=${cur.masterKey}`,
    speaker: (s) => `${origin}/s/${cur.event.slug}/${s.sid}#k=${s.key}`,
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); flash('Copied'); } catch { prompt('Copy this link', t); } };
  const run = (p) => p.then((d) => { if (d?.event) setCur(d); }).catch((e) => flash(e.message));
  const showQr = async (url) => setQr({ url, img: await QRCode.toDataURL(url, { width: 840, margin: 1 }) });

  if (k === undefined) return null;
  if (!k || err === 'Not allowed.') return <div className="center"><div className="box"><h1>Organizer link needed</h1><p>Open this page with your organizer link.</p></div></div>;

  return (
    <div className="admin">
      {msg && <div className="toast show">{msg}</div>}
      {qr && (
        <div className="qr" onClick={() => setQr(null)}>
          <div className="box"><img src={qr.img} alt="QR code" /><div style={{ fontSize: 22, fontWeight: 700 }}>Ask the speakers</div><div style={{ color: '#555', marginTop: 4 }}>{qr.url.replace(/^https?:\/\//, '')}</div></div>
        </div>
      )}

      {!cur ? (
        <>
          <h1>Talk AMA · Organizer</h1>
          <p className="lead">Make an event, then share the audience QR code and send each speaker their private link.</p>
          <NewEvent onCreate={(d) => run(call('create', d)).then(loadList)} />
          <h3>Events</h3>
          {events === null ? <p className="lead">Loading…</p> : events.length === 0 ? <p className="lead">No events yet.</p> :
            events.map((e) => (
              <div key={e.slug} className="row click" onClick={() => run(call('get', { slug: e.slug }))}>
                <span className="lbl">{e.name}</span>
                <span className="hint" style={{ flex: 1 }}>{e.speakers} speakers · {e.questions} questions · links end {when(e.expires_at)}</span>
                <span>›</span>
              </div>
            ))}
        </>
      ) : (
        <EventDetail cur={cur} links={links} copy={copy} showQr={showQr}
          back={() => { setCur(null); loadList(); }}
          act={(action, data) => run(call(action, { slug: cur.event.slug, ...data }))}
          remove={() => { if (confirm(`Delete “${cur.event.name}” and all its questions? This can't be undone.`)) call('deleteEvent', { slug: cur.event.slug }).then(() => { setCur(null); loadList(); }); }} />
      )}
    </div>
  );
}

function NewEvent({ onCreate }) {
  const [name, setName] = useState('');
  const [dateLabel, setDateLabel] = useState('');
  const [exp, setExp] = useState('');
  const [speakers, setSpeakers] = useState('');
  useEffect(() => { setExp(defaultExpiry()); setDateLabel(new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })); }, []);
  return (
    <form className="panel form" onSubmit={(e) => { e.preventDefault(); onCreate({ name, dateLabel, expiresAt: new Date(exp).toISOString(), speakers }); setName(''); setSpeakers(''); }}>
      <b>New event</b>
      <label>Event name<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="SF Hardware Meetup" required /></label>
      <div className="two">
        <label>Date shown to the audience<input className="input" value={dateLabel} onChange={(e) => setDateLabel(e.target.value)} /></label>
        <label>Speaker links stop working at<Tz /><input className="input" type="datetime-local" value={exp} onChange={(e) => setExp(e.target.value)} required /></label>
      </div>
      <label>Speakers, one per line: Name — Talk title<textarea className="input" rows={5} value={speakers} onChange={(e) => setSpeakers(e.target.value)} placeholder={'Priya Shah — Building robot hands that don’t break\nMarcus Lee — Shipping firmware OTA to 10k devices'} /></label>
      <div><button className="btn" disabled={!name.trim()}>Create event</button></div>
    </form>
  );
}

function EventDetail({ cur, links, copy, showQr, back, act, remove }) {
  const [exp, setExp] = useState(() => toLocalInput(new Date(cur.event.expires_at)));
  const [more, setMore] = useState('');
  const expired = new Date(cur.event.expires_at) < new Date();
  const name = (sid) => cur.speakers.find((s) => s.sid === sid)?.name || sid;
  return (
    <>
      <button className="btn sec" onClick={back}>‹ All events</button>
      <h1 style={{ marginTop: 16 }}>{cur.event.name}</h1>
      <p className="lead">{cur.event.date_label} · private links {expired ? 'expired' : 'work until'} {when(cur.event.expires_at)}</p>

      <h3>Links</h3>
      <div className="row"><span className="lbl">🌐 Audience</span><code>{links.audience}</code>
        <button className="btn sec" onClick={() => copy(links.audience)}>Copy</button><button className="btn sec" onClick={() => showQr(links.audience)}>QR</button><a className="btn sec" href={links.audience} target="_blank" rel="noreferrer">Open</a></div>
      <div className="row"><span className="lbl">💻 Shared laptop</span><code>{links.master}</code>
        <button className="btn sec" onClick={() => copy(links.master)}>Copy</button>
        <button className="btn sec" onClick={() => confirm('Make a new shared-laptop link? The old one stops working.') && act('revoke', { sid: '__master' })}>New link</button></div>
      {cur.speakers.map((s) => (
        <div key={s.sid} className="row"><span className="lbl">🎤 {s.name}</span><code>{links.speaker(s)}</code>
          <button className="btn sec" onClick={() => copy(links.speaker(s))}>Copy</button>
          <button className="btn sec" onClick={() => confirm(`Make a new link for ${s.name}? The old one stops working.`) && act('revoke', { sid: s.sid })}>New link</button>
          <button className="btn sec danger" onClick={() => confirm(`Remove ${s.name} and their questions?`) && act('removeSpeaker', { sid: s.sid })}>Remove</button></div>
      ))}

      <div className="panel form" style={{ marginTop: 16 }}>
        <div className="two">
          <label>Private links stop working at<Tz /><input className="input" type="datetime-local" value={exp} onChange={(e) => setExp(e.target.value)} /></label>
          <label>&nbsp;<button className="btn sec" style={{ height: 44 }} onClick={() => act('update', { expiresAt: new Date(exp).toISOString() })}>Save time</button></label>
        </div>
        <label>Add speakers (Name — Talk title, one per line)<textarea className="input" rows={2} value={more} onChange={(e) => setMore(e.target.value)} /></label>
        <div><button className="btn sec" disabled={!more.trim()} onClick={() => { act('addSpeakers', { speakers: more }); setMore(''); }}>Add speakers</button></div>
      </div>

      <h3>Questions ({cur.questions.length}) · replies ({(cur.comments || []).length})</h3>
      <div className="panel">
        {cur.questions.length === 0 ? <span className="hint">None yet.</span> : cur.questions.map((q) => (
          <div key={q.id} className={'mq' + (q.hidden ? ' hid' : '')}>
            <b style={{ width: 28, textAlign: 'right' }}>{q.votes}</b>
            <div className="txt"><span className="hint">{q.author} → {name(q.sid)}</span><div>{q.text}</div>
              {(cur.comments || []).filter((c) => c.question_id === q.id).map((c) => (
                <div key={c.id} className={'mc' + (c.hidden ? ' hid' : '')}>
                  <span className="hint">↳ {c.votes} · {c.author}{c.is_speaker ? ' (speaker)' : ''}</span>
                  <span className="ctxt">{c.text}</span>
                  <button className="btn sec" onClick={() => act('hide', { cid: c.id, hidden: !c.hidden })}>{c.hidden ? 'Unhide' : 'Hide'}</button>
                </div>
              ))}
            </div>
            <button className="btn sec" onClick={() => act('hide', { qid: q.id, hidden: !q.hidden })}>{q.hidden ? 'Unhide' : 'Hide'}</button>
          </div>
        ))}
      </div>
      <p style={{ marginTop: 30 }}><button className="btn sec danger" onClick={remove}>Delete event</button></p>
    </>
  );
}
