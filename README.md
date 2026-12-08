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

You need Node.js 20 or newer and a free [Neon](https://neon.tech) Postgres database. The app talks to Postgres through Neon's serverless driver, so the database has to be on Neon. The tables are created on the first request.

### 1. Get the code and a database

1. Fork or clone this repo.
2. Create a free project at [neon.tech](https://neon.tech) and copy its connection string. It starts with `postgres://`.

### 2. Run it on your computer

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `.env.local`:

| Variable | What it is |
|---|---|
| `DATABASE_URL` | The Neon connection string |
| `LINK_SECRET` | A random string used to sign speaker links. Changing it voids every link. |
| `ADMIN_KEY` | A random string. The organizer page is `/admin#k=<ADMIN_KEY>`. |
| `APP_VERSION` | Optional. Set it to something new on each deploy (a commit hash works) and open pages reload themselves onto the new version. |

Make each random value with `openssl rand -base64 32`.

Then open `http://localhost:3000/admin#k=<ADMIN_KEY>`.

### 3. Try it with fake data

```bash
BASE_URL=http://localhost:3000 ADMIN_KEY=... node scripts/seed-demo.mjs
```

This creates "Robots in the Lab · Demo Night" with three fictional speakers, questions, replies and votes, and prints every link. Remove it with `node scripts/seed-demo.mjs delete <slug>`.

### 4. Deploy it

It's a standard Next.js app, so any host that runs Node works. Set the same environment variables on the host (`DATABASE_URL`, `LINK_SECRET`, `ADMIN_KEY`) before the first deploy.

**Vercel (free Hobby plan for non-commercial use)**
1. Sign in at [vercel.com](https://vercel.com) and choose **Add New → Project**.
2. Import your fork from GitHub. Vercel detects Next.js; keep the defaults.
3. Under **Environment Variables**, add the three values, then **Deploy**.
4. Each push to your fork deploys again. Vercel sets its own deployment id, so you can skip `APP_VERSION`.

**Render, Railway, Fly.io or your own server**
1. Create a Node web service from your fork.
2. Build command: `npm install && npm run build`
3. Start command: `npm start` (it listens on `PORT` if the host sets one).
4. Add the environment variables, plus `APP_VERSION` if you want open pages to reload after a deploy.

The public event endpoint sends `CDN-Cache-Control: max-age=2`, so a CDN in front (Vercel, Cloudflare and Netlify read this header) absorbs most of the refresh traffic. Without a CDN every refresh reaches your server, which is still fine for a few hundred people.

### 5. Set up your event

1. Open `https://<your-domain>/admin#k=<ADMIN_KEY>`.
2. Create the event: a name, the date to show, the time posting closes, and one speaker per line (`Name — Talk title`).
3. Share the audience link or its QR code on a slide. Send each speaker their own link privately.
4. Use the shared-laptop link if speakers will answer from one machine at the venue.

A load test with 75 people active at once for two minutes ran with no errors, with page refreshes answered in about 20 ms.

## Stack

Next.js (App Router), React, Neon serverless Postgres. No other services, and no host-specific code.

## Before an event

- Open the audience page about ten minutes early so the database is awake.
- Venue wifi is the most likely point of failure. Phones on mobile data are fine.
- Don't show a speaker link or the shared-laptop link on the projector. If one gets out, use "New link" on the organizer page and the old one stops working.
- If the Q&A runs late, push the close time back on the organizer page.

## License

MIT
