import { db, ballsSince } from './db.ts';
import type { Ball } from './game.ts';

export async function leaderboard(matchId: string) {
  const rows = await db.prediction.findMany({ where: { matchId }, include: { user: true } });
  const table = new Map<number, { userId: number; name: string; points: number; exactHits: number }>();
  for (const p of rows) {
    const e = table.get(p.userId) ?? { userId: p.userId, name: p.user.name, points: 0, exactHits: 0 };
    e.points += p.points; e.exactHits += p.points === 10 ? 1 : 0;
    table.set(p.userId, e);
  }
  return [...table.values()].sort((a, b) => b.points - a.points || b.exactHits - a.exactHits).slice(0, 20);
}
// Every number the AI may use is computed here, from stored balls of the current match cycle.
export async function matchFacts(matchId: string) {
  const all = await ballsSince(matchId, 0);
    const last = await lastBall(matchId);
    if (!last) return null;
    const rows = await db.ball.findMany({ where: { matchId, cycle: last.cycle }, orderBy: { seq: 'asc' } });
    const balls = rows.map((r) => r.data as unknown as Ball);

  const sum = (key: (b: Ball) => string, value: (b: Ball) => number) => {
    const m: Record<string, number> = {};
    for (const b of balls) m[key(b)] = (m[key(b)] ?? 0) + value(b);
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const runs = sum((b) => b.striker, (b) => b.batterRuns);
  return {
    score: { innings: last.innings, runs: last.runs, wickets: last.wickets, overs: last.overs, runRate: last.runRate, target: last.target },
    topScorers: runs.filter((r) => r[1] === runs[0][1]),
    batterRuns: Object.fromEntries(runs),
    bowlerWickets: Object.fromEntries(sum((b) => b.bowler, (b) => (b.wicket ? 1 : 0))),
    bowlerRunsConceded: Object.fromEntries(sum((b) => b.bowler, (b) => b.total)),
    atCrease: last.inningsOver ? [] : [last.striker, last.nonStriker],
    bowler: last.bowler,
    recent: balls.slice(-6).map((b) => (b.wicket ? 'W' : b.extra ?? b.total)),
  };
}
