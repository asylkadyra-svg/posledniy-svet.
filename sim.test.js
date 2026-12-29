import test from 'node:test';
import assert from 'node:assert';
import { createGame, WORLD } from '../docs/js/sim.js';

test('боты играют целый матч без ошибок', () => {
  const g = createGame();
  for (let i = 0; i < 8; i++) g.addBot();
  let kills = 0;
  for (let i = 0; i < 60 * 260; i++) {
    g.step(1 / 60);
    const s = g.snapshot();
    kills += s.events.filter(e => e.t === 'kill').length;
    for (const p of s.players) assert(p.x >= 0 && p.x <= WORLD.w && p.y >= 0 && p.y <= WORLD.h);
  }
  assert(kills > 10);
});

test('мусорный ввод не ломает физику', () => {
  const g = createGame(), id = g.addPlayer('a', '#00f0ff');
  g.setInput(id, { angle: NaN, weapon: 99, fire: true });
  g.setInput(id, null);
  g.step(1 / 60);
  assert(Number.isFinite(g.snapshot().players[0].x));
});
