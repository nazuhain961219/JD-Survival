const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  transports: ['websocket', 'polling']
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ status: 'OK', uptime: process.uptime() }));

const rooms = new Map();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

io.on('connection', (socket) => {
  socket.on('room:create', (data, cb) => {
    const code = generateCode();
    const token = crypto.randomUUID();
    const room = {
      code,
      hostSocket: socket.id,
      state: 'LOBBY',
      roundIdx: 0,
      durationScale: 100,
      sequence: ['RED_GREEN', 'COLOR_PANIC', 'MYSTERY_BRIDGE', 'MAZE_ESCAPE', 'DODGE_ARENA', 'GOLDEN_RUSH'],
      players: []
    };
    room.players.push({
      token,
      socketId: socket.id,
      num: '001',
      nickname: String(data.nickname || 'HosJuara').slice(0, 16),
      color: data.color || 'emerald',
      accessory: data.accessory || 'crown',
      isHost: true,
      isSpectator: data.hostRole === 'admin',
      ready: true,
      connected: true,
      x: 120,
      y: 270,
      score: 0,
      bonusScore: 0,
      roundScores: [0, 0, 0, 0, 0, 0]
    });
    rooms.set(code, room);
    socket.join(code);
    if (cb) cb({ ok: true, code, token, room });
  });

  socket.on('room:join', (data, cb) => {
    const code = String(data.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return cb && cb({ ok: false, error: 'Bilik tidak ditemui. Sila semak kod 6-aksara.' });
    if (room.players.length >= 20) return cb && cb({ ok: false, error: 'Bilik sudah penuh (20/20 pemain).' });

    const token = crypto.randomUUID();
    const num = String(room.players.length + 1).padStart(3, '0');
    room.players.push({
      token,
      socketId: socket.id,
      num,
      nickname: String(data.nickname || 'Peserta' + num).slice(0, 16),
      color: data.color || 'pink',
      accessory: data.accessory || 'visor',
      isHost: false,
      isSpectator: false,
      ready: true,
      connected: true,
      x: 120,
      y: 270,
      score: 0,
      bonusScore: 0,
      roundScores: [0, 0, 0, 0, 0, 0]
    });
    socket.join(code);
    io.to(code).emit('room:update', room);
    if (cb) cb({ ok: true, code, token, room });
  });

  socket.on('room:sync', ({ code, room }) => {
    if (!code || !room) return;
    rooms.set(code, room);
    socket.to(code).emit('room:update', room);
  });

  socket.on('player:state', ({ code, token, x, y, vx, vy, score, bonusScore, roundMetric, finishedTime }) => {
    const room = rooms.get(code);
    if (!room) return;
    const p = room.players.find(pl => pl.token === token);
    if (p) {
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      if (typeof score === 'number') p.score = score;
      if (typeof bonusScore === 'number') p.bonusScore = bonusScore;
      if (typeof roundMetric === 'number') p.roundMetric = roundMetric;
      if (finishedTime !== undefined) p.finishedTime = finishedTime;
    }
  });

  socket.on('disconnect', () => {
    rooms.forEach((room, code) => {
      const p = room.players.find(pl => pl.socketId === socket.id);
      if (p) {
        p.connected = false;
        io.to(code).emit('room:update', room);
      }
    });
  });
});

setInterval(() => {
  rooms.forEach((room, code) => {
    if (room.state === 'PLAYING') {
      io.to(code).emit('state:snapshot', { players: room.players });
    }
  });
}, 40);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('JABATAN DASAR SURVIVAL LIVE di port ' + PORT);
});
