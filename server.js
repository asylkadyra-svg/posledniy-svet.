// Простая серверная синхронизация игроков. Node.js 18+
const { createServer } = require('http');
const { Server } = require('socket.io');
const http=createServer((req,res)=>{res.writeHead(200,{'content-type':'text/plain; charset=utf-8'});res.end('Последний свет — игровой сервер работает')});
const io=new Server(http,{cors:{origin:'*'}});
const players={};
io.on('connection',socket=>{
  players[socket.id]={x:0,z:0,rot:0};
  socket.emit('state',players);socket.broadcast.emit('state',players);
  socket.on('move',p=>{if(!p||![p.x,p.z,p.rot].every(Number.isFinite))return;players[socket.id]={x:Math.max(-125,Math.min(125,p.x)),z:Math.max(-125,Math.min(125,p.z)),rot:p.rot};io.emit('state',players)});
  socket.on('disconnect',()=>{delete players[socket.id];io.emit('state',players)});
});
const port=process.env.PORT||3000;http.listen(port,'0.0.0.0',()=>console.log('Game server on '+port));
