// Runs against a server that is already started (npm start).
import { test } from 'node:test';
import assert from 'node:assert';
import WebSocket from 'ws';

const base = process.env.BASE_URL ?? 'http://localhost:4000';
const m = '/api/matches/demo';

async function call(path: string, body?: object, token?: string) {
  const r = await fetch(base + path, body && {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
  });
  return { status: r.status, body: (await r.json()) as any };
}
const newFan = () => call('/api/auth/signup', { email: `fan${Date.now()}@test.com`, password: 'secret123', name: 'Fan', role: 'admin' });

test('health, matches and balls', async () => {
  assert.deepEqual((await call('/api/health')).body, { status: 'ok' });
  assert.ok((await call('/api/matches')).body.matches.some((x: any) => x.id === 'demo'));
  const { balls } = (await call(`${m}/balls?since=2`)).body;
  assert.ok(balls.every((b: any, i: number) => b.seq === 3 + i));
});

test('auth and roles', async () => {
  const fan = await newFan();
  assert.equal(fan.status, 201);
  assert.equal(fan.body.user.role, 'fan'); // the client-sent role is ignored
  const login = await call('/api/auth/login', { email: fan.body.user.email, password: 'secret123' });
  assert.equal(login.status, 200);
  assert.equal((await call(`${m}/simulate`, {})).status, 401);
  assert.equal((await call(`${m}/simulate`, {}, fan.body.token)).status, 403);
  const admin = await call('/api/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  assert.equal((await call(`${m}/simulate`, {}, admin.body.token)).status, 200);
});

test('reconnect replays missed balls in order, then goes live', { timeout: 30_000 }, async () => {
  const since = (await call('/api/matches')).body.matches[0].lastSeq - 3;
  assert.ok(since >= 0, 'wait a few seconds for balls, then retry');
  const seqs: number[] = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${since}`);
  await new Promise<void>((done, reject) => {
    ws.on('error', reject);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball' && seqs.push(msg.seq) === 6) done();
    });
  });
  ws.close();
  assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6].map((n) => since + n));
});

test('predictions, leaderboard, chat and ask', async () => {
  const { token } = (await newFan()).body;
  const { innings, over } = (await call('/api/matches')).body.matches[0].nextOver;
  const prediction = { innings, over, bucket: '6-10' };
  assert.equal((await call(`${m}/predictions`, prediction, token)).status, 201);
  assert.equal((await call(`${m}/predictions`, prediction, token)).status, 409);
  assert.ok(Array.isArray((await call(`${m}/leaderboard`)).body.leaderboard));

  const codes: number[] = [];
  for (const text of ['you idiot', 'nice shot', 'great over', 'come on', 'what a match', 'one more'])
    codes.push((await call(`${m}/chat`, { text }, token)).status);
  assert.deepEqual(codes, [422, 201, 201, 201, 201, 429]);

  const ask = await call(`${m}/ask`, { question: 'Who is the top scorer?' });
  assert.equal(typeof ask.body.answer, 'string');
});
