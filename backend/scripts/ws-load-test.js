// 50 fans connect; an admin bowls balls; we time each ball from request to every socket.
import WebSocket from 'ws';

const { BASE_URL: base = 'http://localhost:4000', ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
const CLIENTS = 50, BALLS = 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, body, token) {
  const r = await fetch(base + path, body && { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
  if (!r.ok) throw new Error(`${path} returned ${r.status}`);
  return r.json();
}

const { token } = await api('/api/auth/login', { email, password });
const since = (await api('/api/matches')).matches.find((m) => m.id === 'demo').lastSeq;
const fans = await Promise.all(Array.from({ length: CLIENTS }, () => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${since}`);
  const got = new Map(); // seq -> arrival time
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.type === 'ball') got.set(m.seq, performance.now()); });
  ws.once('open', () => resolve({ ws, got }));
  ws.once('error', reject);
})));

const bowled = [];
for (let i = 0; i < BALLS; i++) {
  const start = performance.now();
  const { ball } = await api('/api/matches/demo/simulate', {}, token);
  bowled.push({ seq: ball.seq, start });
  await sleep(1000);
}
await sleep(1000);

const times = [];
let missed = 0;
for (const { seq, start } of bowled)
  for (const fan of fans) fan.got.has(seq) ? times.push(fan.got.get(seq) - start) : missed++;
fans.forEach((f) => f.ws.close());
times.sort((a, b) => a - b);
const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))] ?? NaN);
console.log(`${CLIENTS} clients, ${BALLS} balls: median ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms, missed ${missed}`);
const pass = missed === 0 && at(1) < 1000;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
