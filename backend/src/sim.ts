import { applyBall, score, type Outcome } from './game.ts';
import { db, lastBall, withMatchLock } from './db.ts';
import { publish } from './hub.ts';
import { commentary } from './ai.ts';
import { leaderboard } from './stats.ts';

function randomOutcome(): Outcome {
  const n = Math.random();
  if (n < 0.04) return { runs: 0, extra: n < 0.025 ? 'wide' : 'no-ball' };
  if (n < 0.1) return { runs: 0, wicket: true };
  return { runs: [0, 0, 0, 1, 1, 1, 1, 2, 2, 4, 4, 6][Math.floor(Math.random() * 12)] };
}
export async function bowl(matchId = 'demo') {
  const ball = await withMatchLock(matchId, async (tx) => {
    const b = applyBall(await lastBall(matchId, tx), randomOutcome());
    await tx.ball.create({ data: { matchId, seq: b.seq, cycle: b.cycle, data: b } });
    await tx.match.update({ where: { id: matchId }, data: { lastSeq: b.seq } });
    if (b.overOver) { // an over cut short by the innings ending is not scored
      const where = { matchId, cycle: b.cycle, innings: b.innings, over: b.over };
      for (const p of await tx.prediction.findMany({ where }))
        await tx.prediction.update({ where: { id: p.id }, data: { points: score(p.bucket, b.overRuns) } });
    }
    return b;
  });
  publish(matchId, { type: 'ball', ...ball });
  if (ball.overOver) void leaderboard(matchId).then((l) => publish(matchId, { type: 'leaderboard', leaderboard: l })).catch(console.error);
  // Not awaited: the live feed never waits for the LLM.
  void commentary(ball).then(async (line) => {
    await db.ball.update({ where: { matchId_seq: { matchId, seq: ball.seq } }, data: { commentary: line } });
    publish(matchId, { type: 'commentary', seq: ball.seq, commentary: line });
  }).catch(console.error);
  return ball;
}
let timer: NodeJS.Timeout | undefined;
export const pause = () => { clearInterval(timer); timer = undefined; };
export const resume = () => { timer ??= setInterval(() => bowl().catch(console.error), 2500); };
