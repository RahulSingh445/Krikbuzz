import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { query } from './db.js';
import { broadcast, ballsSince } from './hub.js';
import * as match from './match.js';
import * as ai from './ai.js';
import { answer, matchIntent, REFUSAL } from './ask.js';
import { BUCKETS } from './scoring.js';

const secret = () => process.env.JWT_SECRET;
const fail = (status, message) => Object.assign(new Error(message), { status });
const session = u => {
  const user = { id: u.id, email: u.email, name: u.name, role: u.role };
  return { token: jwt.sign(user, secret(), { expiresIn: '1d' }), user };
};
const auth = (role) => (req, res, next) => {
  try { req.user = jwt.verify(req.get('authorization')?.replace(/^Bearer /, ''), secret()); }
  catch { return next(fail(401, 'Please log in')); }
  next(role && req.user.role !== role ? fail(403, 'Not allowed') : undefined);
};
const str = (v, min, max, name) => {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw fail(400, `Invalid ${name}`);
  return v.trim();
};

const hits = new Map(); // userId -> send times (single instance only)
export function allow(userId, now = Date.now()) {
  const recent = (hits.get(userId) ?? []).filter(t => now - t < 10_000);
  const ok = recent.length < 5;
  if (ok) recent.push(now);
  hits.set(userId, recent);
  return ok;
}

export const app = express();
app.use(express.json({ limit: '10kb' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.post('/api/auth/signup', async (req, res) => {
  const email = str(req.body?.email, 3, 200, 'email').toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw fail(400, 'Invalid email');
  const password = str(req.body?.password, 6, 72, 'password (6 to 72 characters)');
  const name = str(req.body?.name, 1, 40, 'name');
  const [user] = await query('INSERT INTO users (email,name,password_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *',
    [email, name, await bcrypt.hash(password, 10)]); // role is never taken from the request
  if (!user) throw fail(409, 'Email already registered');
  res.status(201).json(session(user));
});

app.post('/api/auth/login', async (req, res) => {
  const [user] = await query('SELECT * FROM users WHERE email=$1', [String(req.body?.email ?? '').trim().toLowerCase()]);
  if (!user || !await bcrypt.compare(String(req.body?.password ?? '').trim(), user.password_hash)) throw fail(401, 'Wrong email or password');
  res.json(session(user));
});

app.get('/api/matches', (req, res) => res.json({
  matches: [
    { id: match.MATCH_ID, teams: ['Delhi Chargers', 'Mumbai Mariners'], overs: match.OVERS, status: 'live' }]
}));

app.param('id', (req, res, next, id) => next(id === match.MATCH_ID ? undefined : fail(404, 'No such match')));

app.get('/api/matches/:id', (req, res) => {
  const balls = match.current();
  res.json({ recent: balls.slice(-30), lastSeq: balls.at(-1)?.seq ?? 0, next: match.windowNow() });
});
app.get('/api/matches/:id/balls', async (req, res) =>
  res.json({ balls: await ballsSince(req.params.id, Math.max(0, parseInt(req.query.since, 10) || 0)) }));

app.post('/api/matches/:id/predictions', auth('fan'), async (req, res) => {
  const { innings, over, bucket } = req.body ?? {};
  if (![1, 2].includes(innings) || !Number.isInteger(over) || !BUCKETS.includes(bucket)) throw fail(400, 'Invalid prediction');
  await match.locked(async () => {
    const open = match.windowNow();
    if (innings !== open.innings || over !== open.over) throw fail(409, `Locked. Open now: innings ${open.innings}, over ${open.over}`);
    const rows = await query('INSERT INTO predictions (user_id,match_id,game,innings,over,bucket) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING 1',
      [req.user.id, req.params.id, open.game, innings, over, bucket]);
    if (!rows.length) throw fail(409, 'You already predicted this over');
  });
  res.status(201).json({ prediction: { innings, over, bucket } });
});

app.get('/api/matches/:id/leaderboard', async (req, res) => res.json({ leaderboard: await match.leaderboard() }));

app.get('/api/matches/:id/chat', async (req, res) => res.json({
  messages: (await query(
    `SELECT c.id, u.name, c.text FROM chat c JOIN users u ON u.id=c.user_id WHERE match_id=$1 ORDER BY c.id DESC LIMIT 50`,
    [req.params.id])).reverse()
}));

app.post('/api/matches/:id/chat', auth(), async (req, res) => {
  const text = str(req.body?.text, 1, 300, 'message');
  if (!allow(req.user.id)) throw fail(429, 'Slow down: 5 messages per 10 seconds');
  if (await ai.isAbusive(text)) throw fail(422, 'Message blocked by moderation');
  const [row] = await query('INSERT INTO chat (match_id,user_id,text) VALUES ($1,$2,$3) RETURNING id', [req.params.id, req.user.id, text]);
  const message = { id: row.id, name: req.user.name, text };
  broadcast(req.params.id, { type: 'chat', message });
  res.status(201).json({ message });
});

app.post('/api/matches/:id/ask', auth(), async (req, res) => {
  const question = str(req.body?.question, 1, 200, 'question');
  const intent = matchIntent(question) ?? await ai.classify(question);
  res.json({ answer: intent ? answer(question, match.current(), intent) : REFUSAL });
});

app.post('/api/matches/:id/simulate', auth('admin'), async (req, res) => {
  const n = Math.min(Math.max(parseInt(req.body?.balls, 10) || 1, 1), 60);
  const balls = [];
  for (let i = 0; i < n; i++) balls.push(await match.bowl());
  res.json({ balls });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
const dist = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (existsSync(dist)) app.use(express.static(dist));

app.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong' });
});
