import test from 'node:test';
import assert from 'node:assert/strict';
import { totals, points, nextBall, openWindow, inningsOver } from '../src/scoring.js';
import { answer, REFUSAL } from '../src/ask.js';
import { safeLine } from '../src/ai.js';

const b = x => ({ game: 1, innings: 1, over: 1, legal: true, wicket: false, runs: 0, extras: 0, totalRuns: 0, batter: 'A Verma', bowler: 'E Dsouza', ...x });

test('wides add runs but not balls', () => {
  const t = totals([b({ runs: 4, totalRuns: 4 }), b({ legal: false, extras: 1, totalRuns: 1 })]);
  assert.deepEqual([t.runs, t.overs, t.runRate], [5, '0.1', 30]);
});
test('prediction points', () => {
  assert.deepEqual([points('0-5', 5), points('6-10', 5), points('11+', 5), points('11+', 11)], [10, 3, 0, 10]);
});
test('a wide starts the over, so it locks', () => {
  assert.equal(openWindow([b({ legal: false })], 10).over, 2);
});
test('simulator keeps scorecards consistent across many games', () => {
  let balls = [];
  for (let i = 0; i < 3000; i++) {
    const next = nextBall(balls, 5);
    if (balls.length && next.game !== balls[0].game) balls = [];
    balls.push(next);
    const inn = balls.filter(x => x.innings === next.innings);
    assert.equal(next.score.runs, totals(inn).runs);
    assert.ok(next.batter && next.nonStriker && next.batter !== next.nonStriker);
    assert.ok(totals(inn).legal <= 30 && totals(inn).wickets <= 10);
    if (next.over > 1) assert.ok(!inningsOver(inn.slice(0, -1), 5, next.score.target));
  }
});
test('ask computes from data and refuses the rest', () => {
  const balls = [b({ runs: 6, totalRuns: 6 })];
  assert.match(answer('who is the top scorer?', balls), /A Verma with 6/);
  assert.equal(answer('who will win?', balls), REFUSAL);
  assert.equal(answer('top scorer in the 2011 world cup?', balls), REFUSAL);
});
test('commentary guard rejects invented facts', () => {
  const ball = b({ runs: 1, totalRuns: 1, ball: 2 });
  assert.equal(safeLine('Pushed away for a single.', ball), true);
  assert.equal(safeLine('That brings up his 50!', ball), false);
  assert.equal(safeLine('OUT! What a catch.', ball), false);
});
