import { PrismaClient, type Prisma } from '@prisma/client';
import type { Ball } from './game.ts';
export const db = new PrismaClient();
type Client = Prisma.TransactionClient;
const toBall = (r: { data: unknown; commentary: string | null }): Ball => ({ ...(r.data as Ball), commentary: r.commentary });

export async function ballsSince(matchId: string, since: number) {
  const rows = await db.ball.findMany({ where: { matchId, seq: { gt: since } }, orderBy: { seq: 'asc' } });
  return rows.map(toBall);
}
export async function lastBall(matchId: string, client: Client = db) {
  const r = await client.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } });
  return r ? toBall(r) : null;
}
// Row lock: bowling and predicting on one match take turns, even across instances.
export const withMatchLock = <T>(matchId: string, fn: (tx: Client) => Promise<T>) =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
    return fn(tx);
  });
