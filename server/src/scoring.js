
export const TEAMS = [
  { name: 'Delhi Chargers', players: ['A Verma','R Khanna','S Bedi','K Malhotra','N Saini','P Arora','V Tyagi','M Dahiya','H Rana','J Bhati','T Sethi'] },
  { name: 'Mumbai Mariners', players: ['D Naik','F Shaikh','G Patil','O Desai','L Pereira','Y Sawant','C Menon','I Qureshi','B Gokhale','U Shetty','E Dsouza'] },
];

export const bucketIndex = runs => (runs <= 5 ? 0 : runs <= 10 ? 1 : 2);
export const BUCKETS = ['0-5', '6-10', '11+'];
export const points = (predicted, runs) => {
  const gap = Math.abs(BUCKETS.indexOf(predicted) - bucketIndex(runs));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
};

export function totals(balls) {
  const runs = balls.reduce((n, b) => n + b.totalRuns, 0);
  const wickets = balls.filter(b => b.wicket).length;
  const legal = balls.filter(b => b.legal).length;
  return {
    runs, wickets, legal,
    overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal ? Number((runs * 6 / legal).toFixed(2)) : 0,
  };
}

export function inningsOver(balls, maxOvers, target) {
  const t = totals(balls);
  return t.wickets >= 10 || t.legal >= maxOvers * 6 || (target != null && t.runs >= target);
}

export function openWindow(gameBalls, maxOvers) {
  const last = gameBalls.at(-1);
  if (!last) return { game: 1, innings: 1, over: 1 };
  const { game, innings } = last;
  const following = innings === 1 ? { game, innings: 2, over: 1 } : { game: game + 1, innings: 1, over: 1 };
  const current = gameBalls.filter(b => b.innings === innings);
  const target = innings === 2 ? totals(gameBalls.filter(b => b.innings === 1)).runs + 1 : null;
  if (inningsOver(current, maxOvers, target)) return following;
  const over = Math.floor(totals(current).legal / 6) + 1;
  const next = current.some(b => b.over === over) ? over + 1 : over;
  return next > maxOvers ? following : { game, innings, over: next };
}

function outcome(rng) {
  const r = rng();
  if (r < 0.04) return { runs: 0, extras: 1, extraType: 'wide', legal: false };
  if (r < 0.06) return { runs: rng() < 0.5 ? 1 : 4, extras: 1, extraType: 'noball', legal: false };
  if (r < 0.11) return { runs: 0, extras: 0, wicket: true };
  const s = rng();
  const runs = s < 0.34 ? 0 : s < 0.68 ? 1 : s < 0.79 ? 2 : s < 0.81 ? 3 : s < 0.93 ? 4 : 6;
  return { runs, extras: 0 };
}

export function nextBall(gameBalls, maxOvers, rng = Math.random) {
  const prev = gameBalls.at(-1);
  let game = prev?.game ?? 1, innings = prev?.innings ?? 1;
  let current = gameBalls.filter(b => b.innings === innings);
  const firstTotal = () => totals(gameBalls.filter(b => b.innings === 1)).runs;
  if (prev && inningsOver(current, maxOvers, innings === 2 ? firstTotal() + 1 : null)) {
    if (innings === 1) innings = 2; else { innings = 1; game += 1; gameBalls = []; }
    current = [];
  }
  const batting = TEAMS[innings - 1], bowling = TEAMS[2 - innings];
  const target = innings === 2 ? firstTotal() + 1 : null;
  const before = totals(current);
  const last = current.at(-1);

  let striker = batting.players[0], nonStriker = batting.players[1];
  if (last) {
    ({ batter: striker, nonStriker } = last);
    if (last.wicket) striker = batting.players[before.wickets + 1];
    if (last.runs % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    if (last.legal && before.legal % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
  }

  const o = { wicket: false, legal: true, extraType: null, ...outcome(rng) };
  const ball = {
    game, innings, over: Math.floor(before.legal / 6) + 1, ball: before.legal % 6 + 1,
    battingTeam: batting.name, batter: striker, nonStriker,
    bowler: bowling.players[10 - Math.floor(before.legal / 6) % 5],
    ...o, totalRuns: o.runs + o.extras, dismissed: o.wicket ? striker : null,
  };
  const after = totals([...current, ball]);
  ball.score = { runs: after.runs, wickets: after.wickets, overs: after.overs, runRate: after.runRate, target };
  return ball;
}

export function templateLine(b) {
  const who = `${b.bowler} to ${b.batter}`;
  if (b.wicket) return `${who}: OUT! ${b.batter} has to go.`;
  if (b.extraType === 'wide') return `${who}: wide ball.`;
  if (b.extraType === 'noball') return `${who}: no-ball, and ${b.runs} off the bat.`;
  if (b.runs === 6) return `${who}: SIX!`;
  if (b.runs === 4) return `${who}: FOUR!`;
  return `${who}: ${b.runs === 0 ? 'dot ball' : `${b.runs} run${b.runs > 1 ? 's' : ''}`}.`;
}
