// Pure cricket rules: no database or network, so they are easy to test.
export const BUCKETS = ['0-5', '6-10', '11+'];
export type Ball = {
  seq: number; cycle: number; innings: number; over: number; ball: number;
  striker: string; nonStriker: string; bowler: string;
  batterRuns: number; total: number; extra: 'wide' | 'no-ball' | null; wicket: boolean;
  runs: number; wickets: number; legal: number; overs: string; runRate: number; overRuns: number;
  next: [number, number]; target: number | null; inningsOver: boolean; overOver: boolean;
  commentary?: string | null;
};
export type Outcome = { runs: number; extra?: 'wide' | 'no-ball'; wicket?: boolean };

export function nextOver(last: Ball | null) {
  if (!last) return { cycle: 1, innings: 1, over: 1 };
  if (!last.inningsOver) return { cycle: last.cycle, innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { cycle: last.cycle, innings: 2, over: 1 } : { cycle: last.cycle + 1, innings: 1, over: 1 };
}

export function score(predicted: string, overRuns: number) {
  const actual = overRuns <= 5 ? 0 : overRuns <= 10 ? 1 : 2;
  const gap = Math.abs(BUCKETS.indexOf(predicted) - actual);
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

export function applyBall(last: Ball | null, o: Outcome): Ball {
  const fresh = !last || last.inningsOver;
  const at = fresh ? nextOver(last) : last;
  const prev = fresh ? null : last;
  const legalBefore = prev?.legal ?? 0;
  const over = Math.floor(legalBefore / 6) + 1;
  const [on, off] = prev?.next ?? [0, 1];
  const extra = o.extra ?? null, wicket = !extra && !!o.wicket;
  const total = extra ? 1 + o.runs : wicket ? 0 : o.runs;
  const legal = legalBefore + (extra ? 0 : 1);
  const runs = (prev?.runs ?? 0) + total;
  const wickets = (prev?.wickets ?? 0) + (wicket ? 1 : 0);
  const target = fresh ? (at.innings === 2 ? last!.runs + 1 : null) : last!.target;
  const overOver = !extra && legal % 6 === 0;
  let next: [number, number] = [on, off];
  if (wicket) next = [Math.min(wickets + 1, 10), off];
  else if (o.runs % 2) next = [off, on];
  if (overOver) next = [next[1], next[0]];
  const side = at.innings - 1;
  const player = (team: number, i: number) => `${team ? 'Comets' : 'Meteors'} ${i + 1}`;
  return {
    seq: (last?.seq ?? 0) + 1, cycle: at.cycle, innings: at.innings, over, ball: legal - (over - 1) * 6,
    striker: player(side, on), nonStriker: player(side, off), bowler: player(1 - side, 10 - ((over - 1) % 5)),
    batterRuns: extra === 'wide' ? 0 : wicket ? 0 : o.runs, total, extra, wicket,
    runs, wickets, legal, overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal ? +((runs * 6) / legal).toFixed(2) : 0,
    // reset on the first delivery after a completed over (or a new innings)
    overRuns: (prev && !prev.overOver ? prev.overRuns : 0) + total,
    next, target, overOver,
    inningsOver: wickets === 10 || legal === 120 || (target !== null && runs >= target),
  };
}
