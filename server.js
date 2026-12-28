const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
app.use(express.static(__dirname));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const http = createServer(app);
const io = new Server(http);
const players = {};

io.on('connection', socket => {
  players[socket.id] = { x: 0, z: 0, rot: 0 };
  socket.emit('state', players);
  socket.broadcast.emit('state', players);

  socket.on('move', p => {
    if (!p || ![p.x, p.z, p.rot].every(Number.isFinite)) return;
    players[socket.id] = {
      x: Math.max(-125, Math.min(125, p.x)),
      z: Math.max(-125, Math.min(125, p.z)),
      rot: p.rot
    };
    io.emit('state', players);
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
    io.emit('state', players);
  });
});

const port = process.env.PORT || 3000;
http.listen(port, '0.0.0.0', () => {
  console.log(`Game server listening on ${port}`);
});
