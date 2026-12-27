# Krikbuzz Live

A real-time cricket match centre with a ball simulator, predictions, fan chat and AI features.

**Stack:** Node.js, Express, TypeScript, `ws`, PostgreSQL with Prisma, optional Redis, Next.js, Tailwind CSS.

## Run locally

You need Node.js 22 or newer and Docker Desktop (or a hosted PostgreSQL database).

Backend, from the project root (Windows Command Prompt):

```
docker compose up -d
cd backend
copy ..\.env.example .env
npm install
npx prisma generate
npm run db
npm start
```

Set `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env` before `npm start`. `LLM_API_KEY` and `LLM_MODEL` are optional; without them the app uses fallback text.

Frontend, in a second window:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

## Sample output

Backend start:

```
API on http://localhost:4000
```

Contract tests (`node --env-file=.env --import tsx --test test/contract.test.ts`, with the server running):

```
✔ health, matches and balls
✔ auth and roles
✔ reconnect replays missed balls in order, then goes live
✔ predictions, leaderboard, chat and ask
ℹ tests 4
ℹ pass 4
ℹ fail 0
```

Unit tests for the scoring rules: `npm test`.

Load test with 50 clients: `node --env-file=.env scripts/ws-load-test.js`.

## Admin login

The admin account is created, or its password updated, when the backend starts, using `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

- Locally, set both in `backend/.env`. The template email is `admin@example.com`; replace the template password `change-me`.
- On Render, set both under **Environment**.

To see your local values (Windows), run `findstr ADMIN_ .env` in the `backend` folder. To reset the password, change the value and restart or redeploy.

The real password is deliberately not written here. Never commit `.env`.

## API

| Method and path | Access |
|---|---|
| `GET /api/health` | Public |
| `POST /api/auth/signup`, `POST /api/auth/login` | Public |
| `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>` | Public |
| `GET /api/matches/:id/leaderboard`, `POST /api/matches/:id/ask` | Public |
| `POST /api/matches/:id/predictions`, `POST /api/matches/:id/chat` | Logged-in user |
| `POST /api/matches/:id/simulate` | Admin |
| `WS /ws?matchId=demo&since=<seq>` | Public |

## Architecture

```
simulator --> lock match row --> save ball (seq) --> publish --> WebSocket hub --> fans
                                      |                 (Redis if REDIS_URL is set)
                                      +--> LLM (not awaited) --> save and publish commentary

reconnect: since=N --> read balls > N from PostgreSQL --> then queued live messages
```

## Design answers

**How does a reconnecting fan get missed balls?**
The client sends the last `seq` it saw. Each socket has one queue: the database replay is the first job, and live messages wait behind it. Balls already sent are skipped, and a gap in `seq` is filled from the database.

**How is the AI stopped from inventing statistics?**
Code computes the facts from stored balls, and only those are given to the LLM. A reply containing a number that is not in the facts is replaced with fallback text. This does not catch a real number used in the wrong place, or a number written as a word.

**What breaks first at 100,000 fans?**
One ball every 2.5 seconds is about 40,000 messages per second before chat. A single Node process would struggle with connections and fan-out, and mass reconnects would hit the database. The fixes are several hub instances with Redis pub/sub (simulator on one only), a cache of recent balls, reconnect backoff (already in the client), batched chat and database read replicas. Slow clients are already disconnected so they can replay later.

## Deployment

Database on Neon, backend on Render, frontend on Vercel.

- Render: root `backend`, build `npm install && npx prisma generate && npx prisma db push`, start `npm start`.
- Vercel: root `frontend`, set `NEXT_PUBLIC_API_URL` to the backend URL.

## Known limits

- Chat shows only messages sent after the page opens, and a page refresh logs you out.
- The chat rate limit is stored in memory, so it applies per server instance.
- Redis fan-out has not been tested with two instances.
- An over cut short by the end of an innings is not scored.
- No innings summary, push notifications or PWA support.
