'use client';
import { useEffect, useState } from 'react';

export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export type Ball = { seq: number; cycle: number; innings: number; over: number; ball: number; striker: string; nonStriker: string;
  bowler: string; total: number; extra: 'wide' | 'no-ball' | null; wicket: boolean; runs: number; wickets: number; legal: number;
  overs: string; runRate: number; target: number | null; inningsOver: boolean; overOver: boolean; commentary?: string | null };
export type Row = { userId: number; name: string; points: number; exactHits: number };
export type Chat = { id: number; name: string; text: string };

// One place for HTTP: sends the token and turns error responses into readable messages.
export async function api<T>(path: string, body?: object, token?: string): Promise<T> {
  const res = await fetch(API + path, body && { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
  return data;
}

export function useLiveMatch() {
  const [balls, setBalls] = useState<Ball[]>([]); // newest first
  const [chat, setChat] = useState<Chat[]>([]);
  const [board, setBoard] = useState<Row[]>([]);
  const [status, setStatus] = useState<'connecting' | 'live' | 'reconnecting'>('connecting');
  const [error, setError] = useState('');

  useEffect(() => {
    let ws: WebSocket | undefined, timer: ReturnType<typeof setTimeout>, stopped = false, tries = 0, lastSeq = 0;
    function connect() {
      // Sending lastSeq makes the server replay only what we missed.
      ws = new WebSocket(`${API.replace('http', 'ws')}/ws?matchId=demo&since=${lastSeq}`);
      ws.onopen = () => { tries = 0; setStatus('live'); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === 'ball' && m.seq > lastSeq) { lastSeq = m.seq; setBalls((b) => [m, ...b].slice(0, 36)); }
        if (m.type === 'commentary') setBalls((b) => b.map((x) => (x.seq === m.seq ? { ...x, commentary: m.commentary } : x)));
        if (m.type === 'chat') setChat((c) => [...c, m].slice(-50));
        if (m.type === 'leaderboard') setBoard(m.leaderboard);
      };
      ws.onclose = () => {
        if (stopped) return;
        setStatus('reconnecting'); // backoff with jitter so fans do not all return at once
        timer = setTimeout(connect, Math.min(1000 * 2 ** tries++, 15000) * (0.5 + Math.random()));
      };
    }
    async function start() {
      try {
        const { matches } = await api<{ matches: { id: string; lastSeq: number }[] }>('/api/matches');
        lastSeq = Math.max(0, (matches.find((m) => m.id === 'demo')?.lastSeq ?? 0) - 30);
        setBoard((await api<{ leaderboard: Row[] }>('/api/matches/demo/leaderboard')).leaderboard);
        setError('');
        if (!stopped) connect();
      } catch {
        setError('Cannot reach the match server. Retrying…');
        if (!stopped) timer = setTimeout(start, 3000);
      }
    }
    start();
    return () => { stopped = true; clearTimeout(timer); ws?.close(); };
  }, []);
  return { balls, chat, board, status, error };
}
