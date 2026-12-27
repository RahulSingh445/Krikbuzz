import { useState } from 'react';
import { api } from './api';

function useSubmit(fn) {
  const [state, set] = useState({ busy: false, error: '' });
  const run = async e => {
    e?.preventDefault();
    set({ busy: true, error: '' });
    try { await fn(); set({ busy: false, error: '' }); }
    catch (err) { set({ busy: false, error: err.message }); }
  };
  return [run, state];
}
const Err = ({ text }) => text ? <p className="error" role="alert">{text}</p> : null;

export function Auth({ onDone }) {
  const [signup, setSignup] = useState(false);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [submit, { busy, error }] = useSubmit(async () => onDone(await api(`/auth/${signup ? 'signup' : 'login'}`, { body: f })));
  const field = (key, label, type) => (
    <label>{label}<input type={type} required minLength={key === 'password' ? 6 : 1} value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })} /></label>
  );
  return (
    <form className="card" onSubmit={submit}>
      <h2>{signup ? 'Create account' : 'Log in to join'}</h2>
      {signup && field('name', 'Name', 'text')}
      {field('email', 'Email', 'email')}
      {field('password', 'Password', 'password')}
      <Err text={error} />
      <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
      <button type="button" className="link" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'New here? Sign up'}</button>
    </form>
  );
}

export function Feed({ balls }) {
  if (!balls.length) return <p>No balls yet.</p>;
  return (
    <ol className="feed">
      {[...balls].reverse().map(b => (
        <li key={b.seq}>
          <span className={`chip ${b.wicket ? 'w' : b.runs >= 4 ? 'b' : ''}`} aria-label={b.wicket ? 'wicket' : `${b.totalRuns} runs`}>
            {b.wicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runs}
          </span>
          <div><strong>{b.over - 1}.{b.ball}</strong> <small>Innings {b.innings}</small><p>{b.commentary}</p></div>
        </li>
      ))}
    </ol>
  );
}

export function Predict({ next, leaderboard, session, call }) {
  const [sent, setSent] = useState({});
  const key = next && `${next.game}-${next.innings}-${next.over}`;
  const mine = sent[`${session?.user.id}:${key}`];
  const [error, setError] = useState('');
  const pick = async bucket => {
    setError('');
    try {
      await call('/matches/demo/predictions', { innings: next.innings, over: next.over, bucket });
      setSent(s => ({ ...s, [`${session.user.id}:${key}`]: bucket }));
    } catch (e) { setError(e.message); }
  };
  return (
    <>
      {session && next && <div className="card">
        <h2>Runs in over {next.over}, innings {next.innings}?</h2>
        <div className="row">
          {['0-5', '6-10', '11+'].map(b => <button key={b} disabled={!!mine} aria-pressed={mine === b} onClick={() => pick(b)}>{b}</button>)}
        </div>
        <p>{mine ? `Your pick: ${mine}. Locked in.` : '10 points if right, 3 for a neighbouring range.'}</p>
        <Err text={error} />
      </div>}
      <h2>Leaderboard</h2>
      {leaderboard.length ? <ol>{leaderboard.map(r => <li key={r.userId}>{r.name}: <strong>{r.points}</strong></li>)}</ol> : <p>No points scored yet.</p>}
    </>
  );
}

export function Chat({ messages, session, call }) {
  const [text, setText] = useState('');
  const [send, { busy, error }] = useSubmit(async () => { await call('/matches/demo/chat', { text }); setText(''); });
  return (
    <>
      <ul className="chat" aria-live="polite">
        {messages.length ? messages.map(m => <li key={m.id}><strong>{m.name}</strong> {m.text}</li>) : <li>No messages yet. Say hello.</li>}
      </ul>
      {session && <form className="row" onSubmit={send}>
        <input aria-label="Chat message" value={text} maxLength={300} required onChange={e => setText(e.target.value)} />
        <button disabled={busy}>Send</button>
      </form>}
      <Err text={error} />
    </>
  );
}

export function Ask({ call }) {
  const [q, setQ] = useState('');
  const [reply, setReply] = useState('');
  const [ask, { busy, error }] = useSubmit(async () => setReply((await call('/matches/demo/ask', { question: q })).answer));
  return (
    <form className="card" onSubmit={ask}>
      <label>Ask the match<input value={q} maxLength={200} required placeholder="Who is the top scorer?" onChange={e => setQ(e.target.value)} /></label>
      <button disabled={busy}>{busy ? 'Checking…' : 'Ask'}</button>
      <p aria-live="polite">{reply}</p>
      <Err text={error} />
    </form>
  );
}
