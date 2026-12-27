import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { Redis } from 'ioredis';
import { ballsSince } from './db.ts';

type Client = { ws: WebSocket; matchId: string; lastSeq: number; queue: Promise<void> };
type Message = { type: string; seq?: number; [key: string]: unknown };
const clients = new Set<Client>();
const url = process.env.REDIS_URL;
const pub = url ? new Redis(url) : null;
const sub = url ? new Redis(url) : null;
sub?.subscribe('krik');
sub?.on('message', (_, raw) => { const { matchId, msg } = JSON.parse(raw); deliver(matchId, msg); });

export function publish(matchId: string, msg: object) {
  if (pub) pub.publish('krik', JSON.stringify({ matchId, msg })).catch(console.error);
  else deliver(matchId, msg as Message);
}
const send = (c: Client, msg: object) => {
  if (c.ws.bufferedAmount > 1_000_000) c.ws.terminate(); // slow client: it can reconnect and replay
  else if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg));
};
async function catchUp(c: Client) {
  for (const b of await ballsSince(c.matchId, c.lastSeq)) { send(c, { type: 'ball', ...b }); c.lastSeq = b.seq; }
}
// Each client has one queue, so replay always finishes before any live message is sent.
const enqueue = (c: Client, job: () => unknown) => {
  c.queue = c.queue.then(async () => { await job(); }).catch(() => c.ws.close(1011));
};
function deliver(matchId: string, msg: Message) {
  for (const c of clients) {
    if (c.matchId !== matchId) continue;
    enqueue(c, () => {
      if (msg.type !== 'ball') return send(c, msg);
      if (msg.seq! <= c.lastSeq) return;           // duplicate of a replayed ball
      if (msg.seq! > c.lastSeq + 1) return catchUp(c); // gap: read it from the database
      send(c, msg); c.lastSeq = msg.seq!;
    });
  }
}
export function attachHub(server: Server) {
  new WebSocketServer({ server, path: '/ws', maxPayload: 1024 }).on('connection', (ws, req) => {
    const q = new URL(req.url!, 'http://x').searchParams;
    const since = Number(q.get('since') ?? 0);
    const matchId = q.get('matchId');
    if (matchId !== 'demo' || !Number.isInteger(since) || since < 0) return ws.close(1008, 'Bad request');
    const c: Client = { ws, matchId, lastSeq: since, queue: Promise.resolve() };
    enqueue(c, () => catchUp(c));
    clients.add(c);
    ws.on('close', () => clients.delete(c));
    ws.on('error', () => {});
  });
}
