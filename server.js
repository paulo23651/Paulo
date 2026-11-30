// TURBO JUNGLE — servidor Node.js + Socket.IO
// Até 15 jogadores por sala. O site e o servidor são servidos pela mesma aplicação.

const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
  pingInterval: 25000,
  pingTimeout: 20000
});

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS_PER_ROOM = 15;
const rooms = new Map();

app.use(express.static(path.join(__dirname)));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "turbo-jungle", rooms: rooms.size });
});

function getRoom(code) {
  if (!rooms.has(code)) {
    rooms.set(code, { players: new Map(), started: false });
  }
  return rooms.get(code);
}

function publicPlayers(room) {
  return [...room.players.values()].map(p => ({
    id: p.id,
    name: p.name,
    color: p.color,
    x: p.x,
    y: p.y,
    position: p.position
  }));
}

function broadcast(code) {
  const room = rooms.get(code);
  if (!room) return;

  io.to(code).emit("room-update", { players: publicPlayers(room) });
  io.to(code).emit("state", { players: publicPlayers(room) });
  io.to(code).emit("race-state", { started: room.started });
}

function removePlayer(socket) {
  const code = socket.data.room;
  if (!code) return;

  const room = rooms.get(code);
  if (room) {
    room.players.delete(socket.id);
    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      broadcast(code);
    }
  }

  socket.leave(code);
  delete socket.data.room;
}

io.on("connection", socket => {
  socket.on("join-room", data => {
    const code = String(data?.room || "TURBO15")
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 12);

    const name = String(data?.name || "Piloto").trim().slice(0, 16) || "Piloto";
    const color = /^#[0-9a-f]{6}$/i.test(String(data?.color || ""))
      ? data.color
      : "#27a8ff";

    if (!code) {
      socket.emit("join-error", "Código de sala inválido.");
      return;
    }

    if (socket.data.room) removePlayer(socket);

    const room = getRoom(code);
    if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
      socket.emit("join-error", "Esta sala já está cheia (15/15).");
      if (room.players.size === 0) rooms.delete(code);
      return;
    }

    const player = {
      id: socket.id,
      name,
      color,
      x: 0,
      y: 0,
      position: room.players.size,
      input: {}
    };

    room.players.set(socket.id, player);
    socket.data.room = code;
    socket.join(code);

    socket.emit("joined", { playerId: socket.id, room: code });
    broadcast(code);
  });

  socket.on("input", input => {
    const code = socket.data.room;
    const room = rooms.get(code);
    const player = room?.players.get(socket.id);

    if (!player || !room.started) return;

    const controls = input || {};
    const acceleration = controls.up ? 2.4 : controls.down ? -1.5 : 0;

    player.y = Math.max(-260, Math.min(200, player.y + acceleration));
    if (controls.left) player.x = Math.max(-180, player.x - 5);
    if (controls.right) player.x = Math.min(180, player.x + 5);
    player.position = Math.max(0, player.position + Math.max(0, acceleration) * 0.05);
  });

  socket.on("start-race", () => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room || !room.players.has(socket.id)) return;

    room.started = true;
    broadcast(code);
  });

  socket.on("leave-room", () => removePlayer(socket));
  socket.on("disconnect", () => removePlayer(socket));
});

// Publica estados periodicamente para todos os participantes.
setInterval(() => {
  for (const code of rooms.keys()) broadcast(code);
}, 100);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Turbo Jungle online na porta ${PORT}`);
});
