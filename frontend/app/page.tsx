'use client';
import { useState } from 'react';
import { useLiveMatch, type Ball } from '@/lib/match';
import { Ask, Auth, ChatPanel, Predict, type Session } from '@/components/panels';

function chip(b: Ball) {
  if (b.wicket) return ['W', 'bg-leather'];
  if (b.extra) return [b.extra === 'wide' ? 'WD' : 'NB', 'bg-turf'];
  if (b.total === 6) return ['6', 'bg-flood text-black'];
  if (b.total === 4) return ['4', 'bg-sky text-black'];
  return [b.total ? String(b.total) : '•', 'bg-turf'];
}
const tabs = ['Feed', 'Predict', 'Chat', 'Ask'] as const;

export default function Page() {
  const { balls, chat, board, status, error } = useLiveMatch();
  const [tab, setTab] = useState<(typeof tabs)[number]>('Feed');
  const [session, setSession] = useState<Session>();
  const last = balls[0];
  return (
    <main className="mx-auto max-w-lg px-4 pb-10">
      <header className="sticky top-0 bg-pitch pt-4 pb-2">
        <p role="status" className="flex items-center gap-2 text-sm">
          <span className={`h-2 w-2 rounded-full ${status === 'live' ? 'bg-leather' : 'bg-flood'}`} />
          {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
        </p>
        {error && <p role="alert" className="rounded bg-leather p-2">{error}</p>}
        {!last ? <div aria-label="Loading score" className="my-2 h-28 animate-pulse rounded-lg bg-turf" /> : (
          <section aria-live="polite" aria-atomic="true">
            <h1>{last.innings === 1 ? 'Meteors' : 'Comets'}{last.target ? `, chasing ${last.target}` : ' batting'}</h1>
            <p className="text-6xl font-black tabular-nums">{last.runs}/{last.wickets}</p>
            <p>{last.overs} overs, run rate {last.runRate}</p>
            <p className="text-sm opacity-80">{last.striker} and {last.nonStriker}. Bowling: {last.bowler}</p>
          </section>
        )}
        <nav className="mt-3 grid grid-cols-4 border-b border-turf">
          {tabs.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`min-h-11 border-b-4 ${tab === t ? 'border-flood font-bold' : 'border-transparent'}`}>{t}</button>)}
        </nav>
      </header>
      <div className="pt-3">
        {tab === 'Feed' && (balls.length === 0 ? <p>Waiting for the next ball.</p> : (
          <ol>{balls.map((b) => {
            const [label, color] = chip(b);
            return (
              <li key={b.seq} className="flex gap-3 border-b border-turf py-3">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-bold ${color}`}>{label}</span>
                <span><b>{b.over - 1}.{b.ball}</b> {b.commentary ?? `${b.bowler} to ${b.striker}`}</span>
              </li>
            );
          })}</ol>
        ))}
        {tab === 'Predict' && <Predict last={last} token={session?.token} board={board} />}
        {tab === 'Chat' && <ChatPanel messages={chat} token={session?.token} />}
        {tab === 'Ask' && <Ask />}
        {!session && (tab === 'Predict' || tab === 'Chat') && <div className="mt-6"><Auth onLogin={setSession} /></div>}
      </div>
    </main>
  );
}
