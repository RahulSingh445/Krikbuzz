import { WebSocketServer } from 'ws';
import { query } from './db.js';

const rooms = new Map();
const MAX_BUFFERED = 1_000_000;

function send(ws, text) {
  if (ws.readyState !== ws.OPEN) return;
  if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate(); // slow client: it reconnects and replays
  ws.send(text);
}

export function broadcast(matchId, msg) {
  const text = JSON.stringify(msg); // serialise once for every fan
  for (const ws of rooms.get(matchId) ?? []) {
    if (ws.queue) ws.queue.push({ msg, text }); else send(ws, text);
  }
}

export const ballsSince = (matchId, since, limit = null) =>
  query('SELECT data FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq LIMIT $3', [matchId, since, limit])
    .then(rows => rows.map(r => r.data));

export function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  wss.on('connection', async (ws, req) => {
    const params = new URL(req.url, 'http://x').searchParams;
    const matchId = params.get('matchId');
    if (matchId !== 'demo') return ws.close(1008, 'unknown match');
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());

    // 1) start buffering  2) replay from the database  3) flush the buffer  4) go live
    ws.queue = [];
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(ws);
    ws.on('close', () => rooms.get(matchId).delete(ws));

    try {
      let last = 0;
      if (params.has('since')) {
        last = Math.max(0, parseInt(params.get('since'), 10) || 0);
        for (; ;) {
          const batch = await ballsSince(matchId, last, 500);
          for (const ball of batch) send(ws, JSON.stringify(ball));
          if (batch.length) last = batch.at(-1).seq;
          if (batch.length < 500 || ws.readyState !== ws.OPEN) break;
        }
      }
      for (const { msg, text } of ws.queue) if (msg.type !== 'ball' || msg.seq > last) send(ws, text);
      ws.queue = null;
    } catch (e) { console.error(e); ws.close(1011, 'replay failed'); }
  });

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
    }
  }, 30_000);
  wss.on('close', () => clearInterval(beat));
  return wss;
}
