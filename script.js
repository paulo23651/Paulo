/* TURBO JUNGLE — script.js */
(() => {
  "use strict";

  // O site e o servidor são publicados juntos no Render.
  // Assim, window.location.origin conecta automaticamente ao servidor correto.
  const SERVER_URL = window.location.origin;
  const $ = (id) => document.getElementById(id);

  const canvas = $("gameCanvas");
  const ctx = canvas ? canvas.getContext("2d") : null;
  const ui = {
    connectionText: $("connectionText"),
    connectionDot: $("connectionDot"),
    playerCount: $("playerCount"),
    playerList: $("playerList"),
    roomLabel: $("roomLabel"),
    playerName: $("playerName"),
    carColor: $("carColor"),
    roomCode: $("roomCode"),
    joinBtn: $("joinBtn"),
    leaveBtn: $("leaveBtn"),
    startBtn: $("startBtn"),
    raceState: $("raceState"),
    canvasHint: $("canvasHint")
  };

  let socket = null;
  let myPlayerId = null;
  let joined = false;
  let players = [];
  let raceStarted = false;
  const pressedKeys = Object.create(null);

  function setConnection(message, online = false) {
    if (ui.connectionText) ui.connectionText.textContent = message;
    const status = document.querySelector(".status");
    if (status) status.classList.toggle("online", online);
  }

  function safeColor(color) {
    return /^#[0-9a-f]{6}$/i.test(String(color || "")) ? color : "#27a8ff";
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    }[c]));
  }

  function updateButtons() {
    if (ui.joinBtn) ui.joinBtn.disabled = joined;
    if (ui.leaveBtn) ui.leaveBtn.disabled = !joined;
    if (ui.startBtn) ui.startBtn.disabled = !joined || !socket || !socket.connected || players.length === 0;
  }

  function renderPlayers() {
    if (ui.playerCount) ui.playerCount.textContent = String(players.length);
    if (ui.playerList) {
      ui.playerList.innerHTML = players.length
        ? players.map(p => `<div class="player-chip"><i class="swatch" style="background:${safeColor(p.color)}"></i><span>${escapeHTML(p.name || "Piloto")}${p.id === myPlayerId ? " (você)" : ""}</span></div>`).join("")
        : '<div class="empty">Nenhum piloto na sala ainda.</div>';
    }
    updateButtons();
  }

  function updateRace(started) {
    raceStarted = Boolean(started);
    if (ui.raceState) ui.raceState.textContent = raceStarted ? "CORRIDA EM ANDAMENTO" : "AGUARDANDO LARGADA";
    if (ui.canvasHint) {
      ui.canvasHint.textContent = !joined ? "Entre na sala para aparecer na pista" :
        raceStarted ? "Use WASD ou as setas para dirigir" : "Aguardando o início da corrida";
    }
  }

  function connect() {
    if (typeof window.io !== "function") {
      setConnection("Socket.IO não carregou");
      if (ui.canvasHint) ui.canvasHint.textContent = "Atualize a página. Se persistir, confira o servidor.";
      return;
    }

    socket = window.io(SERVER_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      timeout: 10000
    });

    socket.on("connect", () => {
      setConnection("Servidor conectado", true);
      updateButtons();
    });

    socket.on("disconnect", () => {
      setConnection("Desconectado — reconectando...");
      updateButtons();
    });

    socket.on("connect_error", () => {
      setConnection("Erro ao conectar ao servidor");
      updateButtons();
    });

    socket.on("joined", data => {
      myPlayerId = data.playerId;
      joined = true;
      if (ui.roomLabel) ui.roomLabel.textContent = data.room;
      updateButtons();
    });

    socket.on("room-update", data => {
      players = Array.isArray(data.players) ? data.players : [];
      renderPlayers();
    });

    socket.on("state", data => {
      if (Array.isArray(data.players)) {
        players = data.players;
        renderPlayers();
      }
    });

    socket.on("race-state", data => updateRace(data.started));

    socket.on("join-error", message => alert(message || "Não foi possível entrar na sala."));
  }

  function joinRoom() {
    if (!socket || !socket.connected) {
      alert("O servidor ainda não está conectado. Aguarde ou atualize a página.");
      return;
    }

    const name = (ui.playerName?.value || "Piloto").trim().slice(0, 16);
    const room = (ui.roomCode?.value || "TURBO15").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 12);
    const color = safeColor(ui.carColor?.value);

    if (!name || !room) {
      alert("Informe seu nome e o código da sala.");
      return;
    }
    socket.emit("join-room", { name, room, color });
  }

  function leaveRoom() {
    if (socket && joined) socket.emit("leave-room");
    joined = false;
    myPlayerId = null;
    players = [];
    if (ui.roomLabel) ui.roomLabel.textContent = "—";
    renderPlayers();
    updateRace(false);
  }

  function sendControls() {
    if (!socket || !socket.connected || !joined || !raceStarted) return;
    socket.emit("input", {
      up: Boolean(pressedKeys.w || pressedKeys.arrowup),
      down: Boolean(pressedKeys.s || pressedKeys.arrowdown),
      left: Boolean(pressedKeys.a || pressedKeys.arrowleft),
      right: Boolean(pressedKeys.d || pressedKeys.arrowright)
    });
  }

  function keyChange(event, down) {
    const key = event.key.toLowerCase();
    if (["arrowup","arrowdown","arrowleft","arrowright","w","a","s","d"].includes(key)) {
      event.preventDefault();
      pressedKeys[key] = down;
    }
  }

  function drawTrack() {
    if (!ctx || !canvas) return;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#285c36");
    bg.addColorStop(1, "#102d1c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 34; i++) {
      const x = (i * 137) % w;
      const y = (i * 79) % h;
      ctx.fillStyle = i % 2 ? "#1c472b" : "#32643a";
      ctx.beginPath();
      ctx.arc(x, y, 24 + (i % 4) * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#89917b";
    ctx.beginPath();
    ctx.moveTo(300, 0); ctx.lineTo(600, 0); ctx.lineTo(850, h); ctx.lineTo(50, h);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#343c35";
    ctx.beginPath();
    ctx.moveTo(355, 0); ctx.lineTo(545, 0); ctx.lineTo(710, h); ctx.lineTo(190, h);
    ctx.closePath(); ctx.fill();

    ctx.strokeStyle = "#e9e6d4";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(355, 0); ctx.lineTo(190, h);
    ctx.moveTo(545, 0); ctx.lineTo(710, h);
    ctx.stroke();

    ctx.strokeStyle = "#f5f0d5";
    ctx.lineWidth = 4;
    ctx.setLineDash([20, 18]);
    ctx.beginPath(); ctx.moveTo(450, 0); ctx.lineTo(450, h); ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawCar(x, y, color, isMe, name) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,.4)";
    ctx.beginPath(); ctx.ellipse(0, 15, 22, 9, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = "#090d0c";
    ctx.fillRect(-18, -12, 7, 18); ctx.fillRect(11, -12, 7, 18);
    ctx.fillRect(-18, 8, 7, 15); ctx.fillRect(11, 8, 7, 15);

    ctx.fillStyle = safeColor(color);
    ctx.beginPath();
    ctx.moveTo(-14, 17); ctx.lineTo(-17, -7);
    ctx.quadraticCurveTo(-17, -18, -9, -19);
    ctx.lineTo(9, -19); ctx.quadraticCurveTo(17, -18, 17, -7);
    ctx.lineTo(14, 17); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#b9e6ee";
    ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(-6, -16);
    ctx.lineTo(6, -16); ctx.lineTo(9, -8); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#fff2a8";
    ctx.fillRect(-13, 9, 5, 4); ctx.fillRect(8, 9, 5, 4);
    ctx.restore();

    ctx.fillStyle = isMe ? "#c7fa61" : "#fff";
    ctx.font = "bold 11px Arial";
    ctx.textAlign = "center";
    ctx.fillText(String(name || "Piloto").slice(0, 16), x, y - 27);
  }

  function render() {
    if (ctx && canvas) {
      drawTrack();
      [...players].forEach((p, i) => {
        const lane = (i % 5) - 2;
        const row = Math.floor(i / 5);
        const x = 450 + lane * 54 + (Number(p.x) || 0) * 0.4;
        const y = 420 - row * 70 - (Number(p.y) || 0) * 0.2;
        drawCar(x, y, p.color, p.id === myPlayerId, p.name);
      });
    }
    requestAnimationFrame(render);
  }

  ui.joinBtn?.addEventListener("click", joinRoom);
  ui.leaveBtn?.addEventListener("click", leaveRoom);
  ui.startBtn?.addEventListener("click", () => {
    if (socket && socket.connected && joined) socket.emit("start-race");
  });

  window.addEventListener("keydown", e => keyChange(e, true));
  window.addEventListener("keyup", e => keyChange(e, false));
  window.addEventListener("blur", () => Object.keys(pressedKeys).forEach(k => pressedKeys[k] = false));

  renderPlayers();
  updateRace(false);
  updateButtons();
  connect();
  window.setInterval(sendControls, 50);
  render();
})();
