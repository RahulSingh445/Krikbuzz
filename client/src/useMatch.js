import { useEffect, useState } from 'react';
import { api } from './api';

const merge = (list, items, key) => {
  const map = new Map(list.map(x => [x[key], x]));
  items.forEach(x => map.set(x[key], x));
  return [...map.values()].sort((a, b) => a[key] - b[key]);
};

export function useMatch() {
  const [s, set] = useState({ balls: [], chat: [], leaderboard: [], next: null, status: 'loading', error: '' });

  useEffect(() => {
    let ws, timer, stopped = false, last = 0, tries = 0;
    const addBall = ball => {
      last = Math.max(last, ball.seq);
      set(p => ({ ...p, balls: merge(p.balls, [ball], 'seq').slice(-60), next: ball.next ?? p.next }));
    };
    const loadSide = async () => {
      const [c, l] = await Promise.all([api('/matches/demo/chat'), api('/matches/demo/leaderboard')]);
      set(p => ({ ...p, chat: merge(p.chat, c.messages, 'id').slice(-100), leaderboard: l.leaderboard }));
    };
    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${last}`);
      ws.onopen = () => { tries = 0; set(p => ({ ...p, status: 'live' })); loadSide().catch(() => { }); };
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.type === 'ball') addBall(m);
        else if (m.type === 'commentary') set(p => ({ ...p, balls: p.balls.map(b => (b.seq === m.seq ? { ...b, commentary: m.commentary } : b)) }));
        else if (m.type === 'chat') set(p => ({ ...p, chat: merge(p.chat, [m.message], 'id').slice(-100) }));
        else if (m.type === 'leaderboard') set(p => ({ ...p, leaderboard: m.leaderboard }));
      };
      ws.onclose = () => {
        if (stopped) return;
        set(p => ({ ...p, status: 'reconnecting' }));
        timer = setTimeout(connect, Math.min(500 * 2 ** tries++, 8000) + Math.random() * 500);
      };
    };
    const start = async () => {
      try {
        const data = await api('/matches/demo');
        if (stopped) return;
        data.recent.forEach(addBall);
        set(p => ({ ...p, next: data.next, error: '' }));
        last = data.lastSeq;
        connect();
      } catch (e) {
        set(p => ({ ...p, status: 'error', error: e.message }));
        timer = setTimeout(start, 3000);
      }
    };
    start();
    return () => { stopped = true; clearTimeout(timer); ws?.close(); };
  }, []);

  return s;
}
