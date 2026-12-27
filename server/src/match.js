import { pool, query } from './db.js';
import { broadcast } from './hub.js';
import { nextBall, openWindow, inningsOver, points, templateLine } from './scoring.js';
import * as ai from './ai.js';

export const MATCH_ID = 'demo';
export const OVERS = Number(process.env.DEMO_OVERS || 10);

let gameBalls = []; 
let seq = 0;
let chain = Promise.resolve();

export function locked(fn) {
  const run = chain.then(fn);
  chain = run.catch(() => {});
  return run;
}
export const current = () => gameBalls;
export const windowNow = () => openWindow(gameBalls, OVERS);

export async function load() {
  const [last] = await query('SELECT seq, game FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1', [MATCH_ID]);
  seq = last?.seq ?? 0;
  gameBalls = last
    ? (await query('SELECT data FROM balls WHERE match_id=$1 AND game=$2 ORDER BY seq', [MATCH_ID, last.game])).map(r => r.data)
    : [];
}

export const leaderboard = () => query(
  `SELECT u.id AS "userId", u.name, sum(p.points)::int AS points FROM predictions p JOIN users u ON u.id=p.user_id
   WHERE p.match_id=$1 AND p.points IS NOT NULL GROUP BY u.id ORDER BY points DESC, u.name LIMIT 50`, [MATCH_ID]);

export const bowl = () => locked(async () => {
  const ball = nextBall(gameBalls, OVERS);
  const same = gameBalls.filter(b => b.game === ball.game);
  const all = [...same, ball];
  Object.assign(ball, { type: 'ball', matchId: MATCH_ID, seq: seq + 1, ts: Date.now() });
  ball.commentary = templateLine(ball);
  ball.next = openWindow(all, OVERS);

  const inInnings = all.filter(b => b.innings === ball.innings);
  const overDone = (ball.legal && ball.ball === 6) || inningsOver(inInnings, OVERS, ball.score.target);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('INSERT INTO balls VALUES ($1,$2,$3,$4)', [MATCH_ID, ball.seq, ball.game, ball]);
    if (overDone) {
      const runs = inInnings.filter(b => b.over === ball.over).reduce((n, b) => n + b.totalRuns, 0);
      for (const bucket of ['0-5', '6-10', '11+']) {
        await db.query('UPDATE predictions SET points=$1 WHERE match_id=$2 AND game=$3 AND innings=$4 AND over=$5 AND bucket=$6 AND points IS NULL',
          [points(bucket, runs), MATCH_ID, ball.game, ball.innings, ball.over, bucket]);
      }
    }
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  finally { db.release(); }

  seq = ball.seq;
  gameBalls = all;
  broadcast(MATCH_ID, ball);
  if (overDone) broadcast(MATCH_ID, { type: 'leaderboard', leaderboard: await leaderboard() });
  enrich(ball); 
  return ball;
});

let inFlight = 0;
async function enrich(ball) {
  if (!ai.aiEnabled || inFlight >= 3) return;
  inFlight++;
  try {
    const line = await ai.commentary(ball);
    if (!line) return;
    ball.commentary = line;
    await query(`UPDATE balls SET data = jsonb_set(data, '{commentary}', to_jsonb($1::text)) WHERE match_id=$2 AND seq=$3`,
      [line, MATCH_ID, ball.seq]);
    broadcast(MATCH_ID, { type: 'commentary', seq: ball.seq, commentary: line });
  } catch (e) { console.error(e); }
  finally { inFlight--; }
}
