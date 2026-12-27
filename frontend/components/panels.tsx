'use client';
import { useState, type FormEvent } from 'react';
import { api, type Ball, type Chat, type Row } from '@/lib/match';

export type Session = { token: string; user: { name: string } };
const m = '/api/matches/demo';

export function Auth({ onLogin }: { onLogin: (s: Session) => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    try { onLogin(await api<Session>(`/api/auth/${signup ? 'signup' : 'login'}`, fields)); }
    catch (err) { setError((err as Error).message); }
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <p>{signup ? 'Create an account' : 'Log in'} to join in.</p>
      {signup && <input className="input" name="name" aria-label="Name" placeholder="Name" required />}
      <input className="input" name="email" type="email" aria-label="Email" placeholder="Email" required />
      <input className="input" name="password" type="password" aria-label="Password" placeholder="Password" minLength={6} required />
      <p role="alert" className="text-flood">{error}</p>
      <button className="btn">{signup ? 'Sign up' : 'Log in'}</button>
      <button type="button" className="ml-3 underline" onClick={() => setSignup(!signup)}>
        {signup ? 'I have an account' : 'Create account'}
      </button>
    </form>
  );
}

export function Predict({ last, token, board }: { last?: Ball; token?: string; board: Row[] }) {
  const [note, setNote] = useState('');
  // Same rule as the server: the next over that has not started.
  const next = !last ? null : !last.inningsOver ? { innings: last.innings, over: last.over + 1 }
    : { innings: last.innings === 1 ? 2 : 1, over: 1 };
  const left = !last || last.overOver || last.inningsOver ? 0 : 6 - (last.legal % 6);
  async function pick(bucket: string) {
    try { await api(`${m}/predictions`, { ...next, bucket }, token); setNote(`Saved ${bucket} for over ${next!.over}`); }
    catch (err) { setNote((err as Error).message); }
  }
  return (
    <div className="space-y-4">
      {token && next && (
        <div>
          <h2 className="font-bold">Runs in innings {next.innings}, over {next.over}?</h2>
          <p className="text-sm opacity-80">{left ? `Locks after ${left} more legal ball(s)` : 'Locks with the next ball'}</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {['0-5', '6-10', '11+'].map((b) => <button key={b} className="btn" onClick={() => pick(b)}>{b}</button>)}
          </div>
          <p role="status" className="mt-2">{note}</p>
        </div>
      )}
      <h2 className="font-bold">Leaderboard</h2>
      {board.length === 0 && <p>No scores yet. Points appear when a predicted over ends.</p>}
      <ol>{board.map((r, i) => <li key={r.userId} className="flex justify-between border-b border-turf py-2"><span>{i + 1}. {r.name}</span><span>{r.points} pts</span></li>)}</ol>
    </div>
  );
}

export function ChatPanel({ messages, token }: { messages: Chat[]; token?: string }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  async function send(e: FormEvent) {
    e.preventDefault();
    try { await api(`${m}/chat`, { text }, token); setText(''); setError(''); }
    catch (err) { setError((err as Error).message); } // shows 422 moderation and 429 limit
  }
  return (
    <div className="space-y-2">
      <ul aria-live="polite" className="max-h-80 overflow-y-auto">
        {messages.length === 0 && <li>No messages since you joined. Say hello.</li>}
        {[...messages].reverse().map((c) => <li key={c.id} className="py-1 break-words"><b className="text-sky">{c.name}</b> {c.text}</li>)}
      </ul>
      {token && (
        <form onSubmit={send} className="flex gap-2">
          <input className="input" aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} required />
          <button className="btn">Send</button>
        </form>
      )}
      <p role="alert" className="text-flood">{error}</p>
    </div>
  );
}

export function Ask() {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  async function ask(q: string) {
    setBusy(true); setQuestion(q);
    try { setReply((await api<{ answer: string }>(`${m}/ask`, { question: q })).answer); }
    catch (err) { setReply((err as Error).message); }
    setBusy(false);
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {['Who is the top scorer?', 'Current run rate?'].map((q) => <button key={q} className="rounded-full border border-flood px-4 py-2" onClick={() => ask(q)} disabled={busy}>{q}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }} className="flex gap-2">
        <input className="input" aria-label="Your question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} required />
        <button className="btn" disabled={busy}>Ask</button>
      </form>
      <p aria-live="polite">{busy ? 'Checking the scorebook…' : reply}</p>
    </div>
  );
}
