import { useEffect, useState } from 'react';
import { api } from './api';
import { useMatch } from './useMatch';
import { Auth, Feed, Predict, Chat, Ask } from './panels';

const TABS = ['Feed', 'Predict', 'Chat', 'Ask'];
const stored = () => { try { return JSON.parse(localStorage.getItem('session')); } catch { return null; } };

export default function App() {
  const match = useMatch();
  const [tab, setTab] = useState('Feed');
  const [session, setSession] = useState(stored);
  const save = s => {
    setSession(s);
    s ? localStorage.setItem('session', JSON.stringify(s)) : localStorage.removeItem('session');
  };
  // api call that logs out on an expired token
  const call = async (path, body) => {
    try { return await api(path, { token: session?.token, body }); }
    catch (e) { if (e.status === 401) save(null); throw e; }
  };
  const last = match.balls.at(-1);
  const needsLogin = !session && tab !== 'Feed';

  return (
    <>
      <header>
        <h1>Krikbuzz Live</h1>
        <span className={`status ${match.status}`} role="status">{match.status}</span>
        {session && <button className="link" onClick={() => save(null)}>Log out</button>}
      </header>
      <section className="score" aria-live="polite" aria-atomic="true">
        {last ? <>
          <p>{last.battingTeam}</p>
          <p className="big">{last.score.runs}/{last.score.wickets} <small>({last.score.overs} ov)</small></p>
          <p>Run rate {last.score.runRate}{last.score.target ? ` · Target ${last.score.target}` : ''}</p>
        </> : <p>{match.error ? `Could not load the match: ${match.error}. Retrying…` : 'Waiting for the first ball…'}</p>}
      </section>
      <nav aria-label="Match sections">
        {TABS.map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      <main>
        {needsLogin && <Auth onDone={save} />}
        {tab === 'Feed' && <Feed balls={match.balls} />}
        {tab === 'Predict' && <Predict next={match.next} leaderboard={match.leaderboard} session={session} call={call} />}
        {tab === 'Chat' && <Chat messages={match.chat} session={session} call={call} />}
        {tab === 'Ask' && session && <Ask call={call} />}
      </main>
    </>
  );
}
