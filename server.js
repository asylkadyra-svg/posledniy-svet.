import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { createGame, COLORS, MAX_PLAYERS } from '../docs/js/sim.js';

const app = express();
app.use(express.static(fileURLToPath(new URL('../docs', import.meta.url))));
const http = createServer(app);
// ORIGIN=https://user.github.io ограничит подключения вашим сайтом.
const io = new Server(http, { cors: { origin: process.env.ORIGIN || '*' }, maxHttpBufferSize: 2000 });
const game = createGame();
const humans = new Map(); // socket.id -> playerId
const bots = [];
const FILL = Math.min(MAX_PLAYERS, Number(process.env.FILL ?? 4)); // боты добирают арену

function balance() {
  const want = humans.size ? Math.max(0, FILL - humans.size) : 0;
  while (bots.length < want) bots.push(game.addBot());
  while (bots.length > want) game.removePlayer(bots.pop());
}

io.on('connection', socket => {
  socket.on('join', data => {
    if (humans.has(socket.id)) return;
    if (humans.size >= MAX_PLAYERS) return socket.emit('full');
    const name = String(data?.name ?? '').replace(/[\x00-\x1f]/g, '').trim().slice(0, 14) || 'PILOT';
    const color = COLORS.includes(data?.color) ? data.color : COLORS[0];
    const id = game.addPlayer(name, color);
    humans.set(socket.id, id);
    balance();
    socket.join('arena');
    socket.emit('joined', { id });
  });
  socket.on('input', i => game.setInput(humans.get(socket.id), i));
  socket.on('disconnect', () => {
    if (!humans.has(socket.id)) return;
    game.removePlayer(humans.get(socket.id));
    humans.delete(socket.id);
    balance();
  });
});

// Физика 60 Гц, снимки 30 Гц.
const STEP = 1000 / 60;
let last = performance.now(), acc = 0, tick = 0;
setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + now - last, 250); last = now;
  while (acc >= STEP) {
    acc -= STEP;
    if (!humans.size) continue;
    game.step(STEP / 1000);
    if (++tick % 2 === 0) io.to('arena').emit('state', game.snapshot());
  }
}, STEP / 2);

const port = process.env.PORT || 3000;
http.listen(port, () => console.log(`NEON DRIFT: http://localhost:${port}`));
