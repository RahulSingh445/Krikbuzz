// node server/test/load.js https://your-app.example.com
import WebSocket from 'ws';

const url = (process.argv[2] || 'http://localhost:8080').replace(/^http/, 'ws') + '/ws?matchId=demo';
const seen = new Map();
const sockets = Array.from({ length: 50 }, () => {
  const ws = new WebSocket(url);
  ws.on('message', d => {
    const m = JSON.parse(d);
    if (m.type !== 'ball') return;
    if (!seen.has(m.seq)) seen.set(m.seq, []);
    seen.get(m.seq).push(Date.now());
  });
  return ws;
});
await Promise.all(sockets.map(ws => new Promise((ok, no) => ws.once('open', ok).once('error', no))));
seen.clear();
await new Promise(r => setTimeout(r, 15000));
sockets.forEach(ws => ws.close());
const rows = [...seen.values()].slice(0, -1);
const spread = Math.max(...rows.map(t => Math.max(...t) - Math.min(...t)));
const complete = rows.every(t => t.length === 50);
console.log({ balls: rows.length, allClientsGotEveryBall: complete, worstSpreadMs: spread });
process.exit(complete && spread < 1000 ? 0 : 1);
