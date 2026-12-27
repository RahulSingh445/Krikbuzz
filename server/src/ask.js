import { totals, TEAMS } from './scoring.js';

export const REFUSAL = "I can't answer that from this match's data. Try: score, top scorer, top bowler, sixes, fours, run rate, target or last wicket.";
export const INTENTS = ['score', 'top_scorer', 'top_bowler', 'player_runs', 'player_wickets', 'sixes', 'fours', 'run_rate', 'target', 'last_wicket', 'extras'];
const OUT_OF_SCOPE = /\b(will|predict|win|career|yesterday|tomorrow|world cup|ipl|last (match|game|season)|average|ever|19\d\d|20\d\d)\b/i;

export function findPlayer(q) {
  const text = q.toLowerCase();
  return TEAMS.flatMap(t => t.players).find(p =>
    new RegExp(`\\b(${p.toLowerCase()}|${p.split(' ').at(-1).toLowerCase()})\\b`).test(text)) ?? null;
}

export function matchIntent(q) {
  const player = findPlayer(q);
  const rules = [
    [/top (run[- ]?)?scorer|most runs|highest scorer/, 'top_scorer'],
    [/top (wicket|bowler)|most wickets|best bowler/, 'top_bowler'],
    [/last (wicket|out)|who got out/, 'last_wicket'],
    [/\bsix(es)?\b/, 'sixes'], [/\bfours?\b|boundar/, 'fours'],
    [/run ?rate/, 'run_rate'], [/target|need|chas/, 'target'], [/extras|wides|no[- ]?balls/, 'extras'],
    [/wickets?/, player ? 'player_wickets' : 'score'],
    [/score|runs/, player ? 'player_runs' : 'score'],
  ];
  return rules.find(([re]) => re.test(q.toLowerCase()))?.[1] ?? null;
}

const tally = (balls, key, value) => balls.reduce((m, b) => m.set(b[key], (m.get(b[key]) ?? 0) + value(b)), new Map());
const leaders = map => {
  const best = Math.max(...map.values());
  return { best, names: [...map].filter(([, v]) => v === best).map(([k]) => k).join(' and ') };
};

export function answer(q, balls, intent = matchIntent(q)) {
  if (OUT_OF_SCOPE.test(q) || !INTENTS.includes(intent)) return REFUSAL;
  if (!balls.length) return 'No balls have been bowled in this match yet.';
  const player = findPlayer(q);
  const which = /first innings|1st innings/i.test(q) ? 1 : /second innings|2nd innings/i.test(q) ? 2 : null;
  const scope = which ? balls.filter(b => b.innings === which) : balls;
  if (!scope.length) return 'That innings has not started yet.';
  const last = balls.at(-1);
  const now = totals(balls.filter(b => b.innings === last.innings));
  const label = which ? `In innings ${which}` : 'In this match';

  switch (intent) {
    case 'score': {
      const t = which ? totals(scope) : now;
      const team = which ? scope[0].battingTeam : last.battingTeam;
      return `${team}: ${t.runs}/${t.wickets} in ${t.overs} overs.`;
    }
    case 'top_scorer': {
      const l = leaders(tally(scope, 'batter', b => b.runs));
      return `${label}, the top scorer is ${l.names} with ${l.best} runs.`;
    }
    case 'top_bowler': {
      const l = leaders(tally(scope, 'bowler', b => (b.wicket ? 1 : 0)));
      return l.best ? `${label}, the most wickets are with ${l.names}: ${l.best}.` : `${label}, no wickets have fallen.`;
    }
    case 'player_runs':
      return player ? `${label}, ${player} has ${scope.filter(b => b.batter === player).reduce((n, b) => n + b.runs, 0)} runs.` : REFUSAL;
    case 'player_wickets':
      return player ? `${label}, ${player} has ${scope.filter(b => b.bowler === player && b.wicket).length} wickets.` : REFUSAL;
    case 'sixes': case 'fours': {
      const n = intent === 'sixes' ? 6 : 4;
      const count = scope.filter(b => b.runs === n && (!player || b.batter === player)).length;
      return `${label}, ${player ? `${player} has hit` : 'there have been'} ${count} ${intent}.`;
    }
    case 'run_rate': return `The current run rate is ${now.runRate}.`;
    case 'target':
      return last.innings === 1 ? 'There is no target yet: the first innings is in progress.'
        : `The target is ${last.score.target}. ${Math.max(last.score.target - now.runs, 0)} more runs are needed.`;
    case 'last_wicket': {
      const w = scope.filter(b => b.wicket).at(-1);
      return w ? `${w.dismissed} was the last to fall, to ${w.bowler}.` : `${label}, no wickets have fallen.`;
    }
    case 'extras': return `${label}, there have been ${scope.reduce((n, b) => n + b.extras, 0)} extras.`;
  }
}
