import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const base = process.env.BASE_URL || 'http://localhost:8080';
const call = async (path, { token, body } = {}) => {
  const res = await fetch(base + path, { method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const collect = (since, ms) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
  const seqs = [];
  ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'ball') seqs.push(m.seq); });
  ws.on('error', reject);
  setTimeout(() => { ws.close(); resolve(seqs); }, ms);
});

test('health and matches', async () => {
  assert.deepEqual((await call('/api/health')).body, { status: 'ok' });
  assert.equal((await call('/api/matches')).body.matches[0].id, 'demo');
});

test('auth, roles, predictions, chat, ask', async () => {
  const creds = { email: `t${Date.now()}@example.com`, password: 'secret123' };
  const signup = await call('/api/auth/signup', { body: { ...creds, name: 'Tester', role: 'admin' } });
  assert.equal(signup.body.user.role, 'fan');
  const { token } = (await call('/api/auth/login', { body: creds })).body;
  assert.ok(token);
  assert.equal((await call('/api/matches/demo/simulate', { token, body: {} })).status, 403);

  const { next } = (await call('/api/matches/demo')).body;
  const pick = { innings: next.innings, over: next.over, bucket: '6-10' };
  const first = await call('/api/matches/demo/predictions', { token, body: pick });
  assert.equal(first.status, 201);
  assert.equal((await call('/api/matches/demo/predictions', { token, body: pick })).status, 409);

  assert.equal((await call('/api/matches/demo/chat', { token, body: { text: 'you idiot' } })).status, 422);
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await call('/api/matches/demo/chat', { token, body: { text: `go ${i}` } })).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 429]);
  assert.ok((await call('/api/matches/demo/ask', { token, body: { question: 'what is the score?' } })).body.answer);
  assert.ok(Array.isArray((await call('/api/matches/demo/leaderboard')).body.leaderboard));
});

test('reconnect replays every missed ball in order, then live', async () => {
  const seqs = await collect(0, 7000);
  assert.ok(seqs.length > 2);
  seqs.forEach((s, i) => assert.equal(s, i + 1));
  const { balls } = (await call('/api/matches/demo/balls?since=2')).body;
  assert.equal(balls[0].seq, 3);
});
