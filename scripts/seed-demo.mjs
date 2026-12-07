// Seed a demo event with simulated people and questions (all fictional).
//
//   BASE_URL=http://localhost:3000 ADMIN_KEY=... node scripts/seed-demo.mjs
//   BASE_URL=... ADMIN_KEY=... node scripts/seed-demo.mjs delete <slug>
//
// Prints the audience link, the shared-laptop link and one link per speaker.

const B = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const k = process.env.ADMIN_KEY;
if (!k) { console.error('Set ADMIN_KEY (and BASE_URL if not localhost:3000).'); process.exit(1); }

const adm = (action, d = {}) =>
  fetch(B + '/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ k, action, ...d }) }).then((r) => r.json());

if (process.argv[2] === 'delete') {
  console.log(await adm('deleteEvent', { slug: process.argv[3] }));
  process.exit(0);
}

const hours = Number(process.env.OPEN_HOURS || 48);
const ev = await adm('create', {
  name: 'Robots in the Lab · Demo Night',
  dateLabel: 'Demo event',
  expiresAt: new Date(Date.now() + hours * 3600e3).toISOString(),
  speakers: [
    'Ava Moreno — Teaching robot arms to pipette',
    'Kenji Sato — Cheap sensors, honest data',
    'Nadia Okafor — Open hardware for small labs',
  ].join('\n'),
});
if (!ev.event) { console.error(ev); process.exit(1); }
const slug = ev.event.slug;
const [ava, kenji, nadia] = ev.speakers;

// Each simulated guest gets their own voter cookie.
const jar = {};
const as = async (who) => (jar[who] ||= (await fetch(`${B}/api/e/${slug}/me`)).headers.get('set-cookie').split(';')[0]);
const post = async (who, path, d) =>
  fetch(`${B}/api/e/${slug}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: await as(who) }, body: JSON.stringify(d) }).then((r) => r.json());
const ask = (who, sp, text) => post(who, 'questions', { sid: sp.sid, text, author: who });
const follow = (who, q, text) => post(who, 'comments', { qid: q.id, text, author: who });
const answer = (sp, q, text) => post('_speaker', 'reply', { qid: q.id, role: 'speaker', sid: sp.sid, k: sp.key, text });
const vote = (who, o) => post(who, 'vote', o);

const a1 = await ask('Jordan Park', ava, 'How long did it take before the arm could pipette as accurately as a person?');
const a2 = await ask('Sofia Reyes', ava, 'What broke first when you moved from the bench to a real lab?');
const a3 = await ask('Leo Grant', ava, 'Would you open-source the calibration routine?');
await answer(ava, a1, 'About six weeks. The arm was fine on day one; the hard part was teaching it to notice a bubble in the tip.');
await follow('Mia Chen', a1, 'How does it notice the bubble? Camera or pressure?');
await answer(ava, a1, '@Mia C. Pressure first, camera as a check. Pressure is faster and cheaper.');
await follow('Omar Haddad', a1, 'Same question for viscous liquids. Glycerol ruins everything for us 😅');
await follow('Jordan Park', a2, 'Curious too. Was it the tips, the plates or the software?');
await ask('Ruth Adler', kenji, 'Where do cheap sensors lie the most?');
await ask('Sam Ito', nadia, 'What is the first piece of open hardware a small lab should build?');

for (const [who, o] of [
  ['Mia Chen', { qid: a1.id }], ['Omar Haddad', { qid: a1.id }], ['Leo Grant', { qid: a1.id }], ['Sofia Reyes', { qid: a1.id }],
  ['Mia Chen', { qid: a2.id }], ['Ruth Adler', { qid: a2.id }], ['Sam Ito', { qid: a3.id }],
]) await vote(who, o);

const L = (p) => `${B}${p}`;
console.log(`\nDemo event: ${slug}`);
console.log(`Audience:       ${L(`/e/${slug}`)}`);
console.log(`Shared laptop:  ${L(`/m/${slug}#k=${ev.masterKey}`)}`);
for (const s of ev.speakers) console.log(`${s.name.padEnd(15)} ${L(`/s/${slug}/${s.sid}#k=${s.key}`)}`);
console.log(`\nDelete it later: node scripts/seed-demo.mjs delete ${slug}`);
