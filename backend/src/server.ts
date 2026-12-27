import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db, ballsSince, lastBall, withMatchLock } from './db.ts';
import { BUCKETS, nextOver } from './game.ts';
import { attachHub, publish } from './hub.ts';
import { bowl, pause, resume } from './sim.ts';
import { leaderboard, matchFacts } from './stats.ts';
import { abusive, answer } from './ai.ts';

const { JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = '4000', SIMULATOR = 'true' } = process.env;
if (!JWT_SECRET) throw new Error('Set JWT_SECRET');

const app = express();
app.use(cors(), express.json({ limit: '10kb' }));
const fail = (res: Response, code: number, error: string) => void res.status(code).json({ error });
const session = (u: { id: number; email: string; name: string; role: string }) => ({
  token: jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: '1d' }),
  user: { id: u.id, email: u.email, name: u.name, role: u.role },
});
async function auth(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = jwt.verify((req.headers.authorization ?? '').replace('Bearer ', ''), JWT_SECRET!) as { id: number };
    res.locals.user = await db.user.findUniqueOrThrow({ where: { id } });
  } catch { return fail(res, 401, 'Log in first'); }
  next();
}

app.get('/api/health', (_, res) => { res.json({ status: 'ok' }); });
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (!/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 6 || typeof name !== 'string' || !name.trim())
    return fail(res, 400, 'Name, valid email and 6+ character password required');
  try { // role is never read from the request
    const u = await db.user.create({ data: { email: email.toLowerCase(), name: name.trim().slice(0, 40), passwordHash: await bcrypt.hash(password, 10) } });
    res.status(201).json(session(u));
  } catch (e: any) { if (e.code !== 'P2002') throw e; fail(res, 409, 'Email already registered'); }
});
app.post('/api/auth/login', async (req, res) => {
  const u = await db.user.findUnique({ where: { email: String(req.body?.email).toLowerCase() } });
  if (!u || !(await bcrypt.compare(String(req.body?.password), u.passwordHash))) return fail(res, 401, 'Wrong email or password');
  res.json(session(u));
});
app.get('/api/matches', async (_, res) => {
  const matches = await db.match.findMany();
  res.json({ matches: await Promise.all(matches.map(async (m) => {
    const last = await lastBall(m.id);
    return { ...m, score: last, nextOver: nextOver(last) };
  })) });
});
app.param('id', (_req, res, next, id) => { id === 'demo' ? next() : fail(res, 404, 'No such match'); });
type P = { id: string };
app.get('/api/matches/:id/balls', async (req: Request<P>, res) => {
  const since = Number(req.query.since ?? 0);
  if (!Number.isInteger(since) || since < 0) return fail(res, 400, 'since must be a whole number');
  res.json({ balls: await ballsSince(req.params.id, since) });
});
app.post('/api/matches/:id/predictions', auth, async (req: Request<P>, res) => {
  const { innings, over, bucket } = req.body ?? {};
  if (!BUCKETS.includes(bucket)) return fail(res, 400, 'bucket must be 0-5, 6-10 or 11+');
  const matchId = req.params.id;
  try {
    const made = await withMatchLock(matchId, async (tx) => {
      const n = nextOver(await lastBall(matchId, tx));
      if (innings !== n.innings || over !== n.over) return null;
      return tx.prediction.create({ data: { userId: res.locals.user.id, matchId, ...n, bucket } });
    });
    if (!made) return fail(res, 409, 'That over is not open for predictions');
    res.status(201).json(made);
  } catch (e: any) { if (e.code !== 'P2002') throw e; fail(res, 409, 'Already predicted this over'); }
});
app.get('/api/matches/:id/leaderboard', async (req: Request<P>, res) => { res.json({ leaderboard: await leaderboard(req.params.id) }); });

const sent = new Map<number, number[]>(); // per instance; move to Redis before scaling out
app.post('/api/matches/:id/chat', auth, async (req: Request<P>, res) => {
  const text = String(req.body?.text ?? '').trim();
  const { id, name } = res.locals.user;
  if (!text || text.length > 200) return fail(res, 400, 'Messages need 1 to 200 characters');
  const times = (sent.get(id) ?? []).filter((t) => t > Date.now() - 10_000);
  if (times.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  sent.set(id, [...times, Date.now()]); // reserve the slot before the slow moderation call
  if (await abusive(text)) return fail(res, 422, 'Message blocked by moderation');
  const message = await db.chatMessage.create({ data: { matchId: req.params.id, name, text } });
  publish(req.params.id, { type: 'chat', ...message });
  res.status(201).json(message);
});
app.post('/api/matches/:id/ask', async (req: Request<P>, res) => {
  const question = String(req.body?.question ?? '').slice(0, 200);
  const facts = await matchFacts(req.params.id);
  if (!facts) return void res.json({ answer: "I don't have that data yet." });
  const s = facts.score;
  const fallback = /top scorer|most runs/i.test(question) ? `${facts.topScorers.map((t) => t[0]).join(' and ')}: ${facts.topScorers[0][1]} runs.`
    : /run ?rate/i.test(question) ? `The current run rate is ${s.runRate}.`
    : "I don't have that data.";
  res.json({ answer: await answer(question, facts, fallback) });
});
app.post('/api/matches/:id/simulate', auth, async (req: Request<P>, res) => {
  if (res.locals.user.role !== 'admin') return fail(res, 403, 'Admins only');
  const action = req.body?.action;
  if (action === 'pause' || action === 'resume') { action === 'pause' ? pause() : resume(); return void res.json({ action }); }
  res.json({ ball: await bowl(req.params.id) });
});

await db.match.upsert({ where: { id: 'demo' }, update: {}, create: { id: 'demo', title: 'Meteors vs Comets' } });
if (ADMIN_EMAIL && ADMIN_PASSWORD) {
  const email = ADMIN_EMAIL.toLowerCase();
  const data = { role: 'admin', passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10) };
  await db.user.upsert({ where: { email }, update: data, create: { email, name: 'Admin', ...data } });
}
const server = http.createServer(app);
attachHub(server);
server.listen(Number(PORT), () => console.log(`API on http://localhost:${PORT}`));
if (SIMULATOR === 'true') resume(); // run on ONE instance only
