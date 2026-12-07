# Talk AMA

Post-talk Q&A for events. People ask from their phones, upvote the questions they want answered, and reply under answers. Each speaker answers from a private link, during the event or after it.

![Asking from a phone; the question appears on the speaker's screen and the answer comes back](docs/demo.gif)

Demo videos (simulated data): [side by side](docs/talk-ama-live.mp4) · [phone walkthrough](docs/talk-ama-phone.mp4)

Built for a one-day science summit with 16 speakers.

## How it works

- **One link for the audience.** Put it on a slide or a QR code. People pick a speaker and see that speaker's thread.
- **No accounts.** Questions need a name as "First L." Votes are one per browser (a cookie), which is good enough for a room of people, but it isn't fraud-proof.
- **Threads, one level deep.** Anyone can reply under a question, and replies can be upvoted. The speaker's first answer is pinned to the top.
- **Private speaker links that expire.** Each speaker gets their own link, signed with HMAC and kept in the URL fragment so it never reaches server logs. Speakers can answer and hide questions in their own thread.
- **Shared-laptop link.** Speakers can take turns on one machine at the venue.
- **Read-only after the event.** Posting closes at the time you set, and the page stays up as a record.
- **Auto-refresh.** Pages refresh every 3 seconds while someone is active and every 10 seconds when idle, and pause in background tabs. Responses are cached at the CDN for 2 seconds, so a full room stays cheap.
- **Organizer page.** Create events, add speakers, copy links, show a QR code, hide anything that shouldn't be there, and issue a new link if one leaks.

## Pages

| Path | Who |
|---|---|
| `/e/<slug>` | Audience |
| `/s/<slug>/<sid>#k=…` | One speaker (private, expires) |
| `/m/<slug>#k=…` | Shared laptop (private, expires) |
| `/admin#k=<ADMIN_KEY>` | Organizer |

## Run it yourself

You need a Postgres database ([Neon](https://neon.tech) free tier works) and, to deploy, a [Vercel](https://vercel.com) account. The tables are created on the first request.

```bash
cp .env.example .env.local   # fill in the three values
npm install
npm run dev
```

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `LINK_SECRET` | Random string used to sign speaker links. Changing it voids every link. |
| `ADMIN_KEY` | Random string; the organizer page is `/admin#k=<ADMIN_KEY>` |

Make random values with `openssl rand -base64 32`.

### Try it with fake data

```bash
BASE_URL=http://localhost:3000 ADMIN_KEY=... node scripts/seed-demo.mjs
```

This creates "Robots in the Lab · Demo Night" with three fictional speakers, questions, replies and votes, and prints every link. Remove it with `node scripts/seed-demo.mjs delete <slug>`.

### Deploy

```bash
vercel deploy --prod
```

Add the three environment variables in the Vercel project first. A load test with 75 people active at once for two minutes ran with no errors, with page refreshes answered in about 20 ms. At that level a full event fits in Vercel's Hobby plan and Neon's free tier. Vercel's Hobby plan is for non-commercial use.

## Stack

Next.js (App Router), React, Neon serverless Postgres. No other services.

## Before an event

- Open the audience page about ten minutes early so the database is awake.
- Venue wifi is the most likely point of failure. Phones on mobile data are fine.
- Don't show a speaker link or the shared-laptop link on the projector. If one gets out, use "New link" on the organizer page and the old one stops working.
- If the Q&A runs late, push the close time back on the organizer page.

## License

MIT
