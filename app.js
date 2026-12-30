/* ==========================================================================
   アトリエ・オークション (Atelier Auction) — App Controller & Firebase Sync
   ========================================================================== */
(function () {
  "use strict";

  const E = window.AtelierEngine;
  const PAINTINGS = window.ATELIER_PAINTINGS || {};
  const GAHAKU_PAINTINGS = window.ATELIER_GAHAKU_PAINTINGS || {};

  /* ---------- Firebase Config (shared baro-online project, isolated path) ---------- */
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyDQadstKnBzvGzWKiKrQsVFS0j_KdPZEHk",
    authDomain: "baro-online.firebaseapp.com",
    databaseURL: "https://baro-online-default-rtdb.firebaseio.com",
    projectId: "baro-online",
    storageBucket: "baro-online.firebasestorage.app",
    messagingSenderId: "1027440375861",
    appId: "1:1027440375861:web:4f87ba6a8133e00c81197c"
  };

  let db = null;
  try {
    if (typeof firebase !== "undefined") {
      if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      db = firebase.database();
    }
  } catch (err) {
    console.warn("Firebase init fallback to local mode:", err);
  }

  /* ---------- Local Persistence ---------- */
  const LS_PID = "atelier_pid";
  const LS_PNAME = "atelier_pname";
  const LS_ROOM = "atelier_room";
  const LS_SOUND = "atelier_sound";

  function genId(len) {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let s = "";
    for (let i = 0; i < (len || 8); i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function genRoomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  let myId = localStorage.getItem(LS_PID);
  if (!myId) {
    myId = "p_" + genId(8);
    localStorage.setItem(LS_PID, myId);
  }
  let myName = localStorage.getItem(LS_PNAME) || "";
  let soundOn = localStorage.getItem(LS_SOUND) !== "0";

  /* ---------- App State ---------- */
  let localMode = false;
  let roomCode = null;
  let roomRef = null;
  let room = null;
  let selectedCardId = null;
  let draftBid = null;
  let draftPhaseKey = null;
  let showRulesModal = false;
  let lightboxCard = null;
  let showAllLog = false;
  let lastPhaseSeen = null;
  let lastHighBidSeen = -1;
  let cpuTimer = null;
  let uiTickTimer = null;
  let autoAdvanceTimer = null;
  let toastTimer = null;

  const CPU_NAMES = ["ボット・リュカ", "ボット・ソフィ", "ボット・アンリ", "ボット・クレア"];

  /* ---------- Web Audio SFX ---------- */
  let audioCtx = null;
  function playTone(freq, dur, type, vol) {
    if (!soundOn) return;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol || 0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.12));
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (dur || 0.12));
    } catch (e) {}
  }

  function sfxBid() { playTone(520, 0.09, "triangle", 0.09); setTimeout(() => playTone(680, 0.09, "triangle", 0.07), 55); }
  function sfxGavel() { playTone(180, 0.11, "square", 0.08); setTimeout(() => playTone(140, 0.16, "triangle", 0.10), 110); }
  function sfxRoundEnd() {
    [440, 554, 659, 880].forEach((f, i) => setTimeout(() => playTone(f, 0.22, "sine", 0.08), i * 80));
  }
  function sfxTap() { playTone(420, 0.05, "sine", 0.05); }

  /* ---------- Helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    let el = document.getElementById("toast-el");
    if (el) el.remove();
    el = document.createElement("div");
    el.id = "toast-el";
    el.className = "toast";
    el.textContent = msg;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (el && el.parentNode) el.remove(); }, 2400);
  }

  function getArtist(artistId) {
    return E.getArtistInfo(room, artistId);
  }

  function getArtistsList() {
    return E.getArtists(room);
  }

  function getPaintingInfo(card) {
    const isGahaku = room && room.settings && room.settings.mode === "gahaku";
    const list = isGahaku
      ? (GAHAKU_PAINTINGS[card.artist] || [])
      : (PAINTINGS[card.artist] || []);
    if (!list.length) return { file: "", title: getArtist(card.artist).name, date: "", source: "" };
    return list[card.artIdx % list.length];
  }

  function isHost() {
    if (!room) return false;
    if (localMode) return true;
    return room.host === myId;
  }

  function roomPath(code) {
    return "baroRooms/atelier" + (code || roomCode);
  }

  function getInviteUrl() {
    const base = window.location.origin + window.location.pathname;
    return base + "?room=" + encodeURIComponent(roomCode);
  }

  /* ---------- Room State Mutation (Local or Firebase Transaction) ---------- */
  async function saveRoomState(nextRoom) {
    if (localMode) {
      onRoomSnapshot(E.normalizeRoom(nextRoom));
      return;
    }
    if (!db || !roomCode) return;
    await db.ref(roomPath()).set(nextRoom);
  }

  async function mutateRoom(transformFn) {
    if (localMode) {
      if (!room) return;
      const next = transformFn(E.normalizeRoom(room));
      if (next) onRoomSnapshot(E.normalizeRoom(next));
      return;
    }
    if (!db || !roomCode) return;
    await db.ref(roomPath()).transaction(cur => {
      if (!cur) return cur;
      return transformFn(E.normalizeRoom(cur));
    });
  }

  function subscribeRoom(code) {
    unsubscribeRoom();
    roomCode = code;
    localMode = false;
    localStorage.setItem(LS_ROOM, code);
    roomRef = db.ref(roomPath(code));
    roomRef.on("value", snap => {
      const val = snap.val();
      if (!val) {
        showToast("部屋が解散されました");
        leaveRoomSilent();
        render();
        return;
      }
      onRoomSnapshot(E.normalizeRoom(val));
    });
  }

  function unsubscribeRoom() {
    if (roomRef) {
      roomRef.off();
      roomRef = null;
    }
    clearTimeout(cpuTimer);
    clearTimeout(autoAdvanceTimer);
  }

  function leaveRoomSilent() {
    unsubscribeRoom();
    room = null;
    roomCode = null;
    localMode = false;
    selectedCardId = null;
    draftBid = null;
    localStorage.removeItem(LS_ROOM);
  }

  function onRoomSnapshot(next) {
    const prevPhase = lastPhaseSeen;
    const prevHigh = lastHighBidSeen;
    room = next;

    // Sound cues on transitions
    if (prevPhase && prevPhase !== room.phase) {
      if (room.phase === "auction_result") sfxGavel();
      else if (room.phase === "round_end" || room.phase === "game_over") sfxRoundEnd();
      else if (room.phase.startsWith("auction_")) sfxTap();
    } else if (room.phase === "auction_open" && room.auction && room.auction.highBid > prevHigh && prevHigh >= 0) {
      sfxBid();
    }

    lastPhaseSeen = room.phase;
    lastHighBidSeen = (room.auction && typeof room.auction.highBid === "number") ? room.auction.highBid : -1;

    // Reset draftBid when auction phase/card changes
    const pKey = room.phase + ":" + room.round + ":" +
      (room.auction ? (room.auction.cards.map(c => c.id).join(",") + ":" + (room.auction.highBid || 0) + ":" + (room.auction.currentBidderIdx ?? "")) : "");
    if (pKey !== draftPhaseKey) {
      draftPhaseKey = pKey;
      draftBid = null;
      if (room.phase !== "select_card") selectedCardId = null;
    }

    render();
    scheduleHostAutomation();
  }

  /* ---------- Host Automation (CPUs, Open Auction Timeout, Auto-Continue) ---------- */
  function scheduleHostAutomation() {
    clearTimeout(cpuTimer);
    clearTimeout(autoAdvanceTimer);
    if (!room || !isHost()) return;

    // Auto-advance from auction_result after 3.4 seconds
    if (room.phase === "auction_result") {
      autoAdvanceTimer = setTimeout(() => {
        if (room && room.phase === "auction_result" && isHost()) {
          mutateRoom(r => r.phase === "auction_result" ? E.continueAfterAuction(r) : r);
        }
      }, 3400);
      return;
    }

    // Natural human-like CPU pacing (slower while humans are still active in open auction)
    let delay = 1600 + Math.random() * 700;
    if (room.phase === "auction_open" && room.auction) {
      const openSec = (room.settings && room.settings.openSec) || 8;
      const anyHumanActive = room.order.some(pid => {
        const p = room.players[pid];
        return p && !p.isCpu && !room.auction.passed[pid];
      });
      if (anyHumanActive) {
        delay = Math.min(openSec * 520, 2400 + Math.random() * 1400);
      } else {
        delay = 1100 + Math.random() * 500;
      }
    } else if (room.phase === "auction_once" || room.phase === "auction_fixed_set" || room.phase === "auction_fixed_buy") {
      delay = 1700 + Math.random() * 800;
    } else if (room.phase === "auction_hidden") {
      delay = 1200 + Math.random() * 800;
    }

    cpuTimer = setTimeout(() => {
      if (!room || !isHost()) return;
      if (room.phase === "auction_open" && room.auction && Date.now() >= room.auction.endAt) {
        mutateRoom(r => r.phase === "auction_open" ? E.openTimeout(r, Date.now()) : r);
        return;
      }
      mutateRoom(r => {
        const res = E.stepCpu(r, Date.now());
        return res.changed ? res.room : undefined;
      });
    }, Math.round(delay));
  }

  // Lightweight live countdown bar updater (does NOT rebuild full DOM!)
  function startUiTicker() {
    if (uiTickTimer) clearInterval(uiTickTimer);
    uiTickTimer = setInterval(() => {
      if (!room || room.phase !== "auction_open" || !room.auction) return;
      const now = Date.now();
      const totalMs = ((room.settings && room.settings.openSec) || 8) * 1000;
      const remMs = Math.max(0, room.auction.endAt - now);
      const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
      const fill = document.getElementById("open-timer-fill");
      const txt = document.getElementById("open-timer-text");
      if (fill) fill.style.width = pct.toFixed(1) + "%";
      if (txt) txt.textContent = (remMs / 1000).toFixed(1) + "秒";

      if (remMs <= 0 && isHost()) {
        mutateRoom(r => r.phase === "auction_open" ? E.openTimeout(r, now) : r);
      }
    }, 150);
  }

  /* ---------- Lobby & Entry Actions ---------- */
  function saveName(name) {
    myName = (name || "").trim().slice(0, 14) || "画商" + myId.slice(-3);
    localStorage.setItem(LS_PNAME, myName);
    return myName;
  }

  async function createOnlineRoom(nameInput) {
    if (!db) {
      showToast("オンライン接続不可のため1人モードで起動します");
      startLocalSolo(nameInput, 4, "master");
      return;
    }
    const name = saveName(nameInput);
    let code = genRoomCode();
    for (let tries = 0; tries < 5; tries++) {
      const snap = await db.ref(roomPath(code)).once("value");
      if (!snap.exists()) break;
      code = genRoomCode();
    }
    const initRoom = E.normalizeRoom({
      code: code,
      host: myId,
      phase: "lobby",
      createdAt: Date.now(),
      settings: { secretCash: true, openSec: 8, mode: "master" },
      players: {
        [myId]: { name: name, isCpu: false, cash: E.START_CASH, hand: [], bought: [] }
      }
    });
    await db.ref(roomPath(code)).set(initRoom);
    subscribeRoom(code);
  }

  async function joinOnlineRoom(codeInput, nameInput) {
    if (!db) { showToast("オンライン接続が利用できません"); return; }
    const code = (codeInput || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length < 4) { showToast("4桁の部屋コードを入力してください"); return; }
    const name = saveName(nameInput);
    const snap = await db.ref(roomPath(code)).once("value");
    if (!snap.exists()) {
      if (localStorage.getItem(LS_ROOM) === code) {
        localStorage.removeItem(LS_ROOM);
        render();
      }
      showToast("部屋「" + code + "」が見つかりません");
      return;
    }
    const existing = E.normalizeRoom(snap.val());

    // Already in room -> reconnect
    if (existing.players[myId]) {
      await db.ref(roomPath(code) + "/players/" + myId + "/name").set(name);
      subscribeRoom(code);
      return;
    }
    if (existing.phase !== "lobby") {
      showToast("この部屋はすでに対戦中です");
      return;
    }
    if (Object.keys(existing.players).length >= 5) {
      showToast("満員（最大5人）のため参加できません");
      return;
    }
    await db.ref(roomPath(code) + "/players/" + myId).set({
      name: name, isCpu: false, cash: E.START_CASH, hand: [], bought: []
    });
    subscribeRoom(code);
  }

  function startLocalSolo(nameInput, totalPlayers, mode) {
    unsubscribeRoom();
    const name = saveName(nameInput);
    localMode = true;
    roomCode = "SOLO";
    const players = {
      [myId]: { name: name, isCpu: false, cash: E.START_CASH, hand: [], bought: [] }
    };
    const count = Math.max(3, Math.min(5, totalPlayers || 4));
    for (let i = 1; i < count; i++) {
      players["cpu_" + i] = { name: CPU_NAMES[i - 1], isCpu: true, cash: E.START_CASH, hand: [], bought: [] };
    }
    const initRoom = E.normalizeRoom({
      code: "SOLO",
      host: myId,
      phase: "lobby",
      createdAt: Date.now(),
      settings: { secretCash: true, openSec: 8, mode: mode || "master" },
      players: players
    });
    onRoomSnapshot(E.startGame(initRoom));
  }

  async function addCpuBot() {
    if (!room || !isHost() || room.phase !== "lobby") return;
    const pids = Object.keys(room.players);
    if (pids.length >= 5) { showToast("最大5人までです"); return; }
    const usedNames = new Set(pids.map(id => room.players[id].name));
    const botName = CPU_NAMES.find(n => !usedNames.has(n)) || ("ボット" + (pids.length + 1));
    const botId = "cpu_" + genId(4);
    const next = JSON.parse(JSON.stringify(room));
    next.players[botId] = { name: botName, isCpu: true, cash: E.START_CASH, hand: [], bought: [] };
    await saveRoomState(next);
  }

  async function removePlayer(pid) {
    if (!room || !isHost() || room.phase !== "lobby" || pid === myId) return;
    const next = JSON.parse(JSON.stringify(room));
    delete next.players[pid];
    await saveRoomState(next);
  }

  async function toggleSetting(key, val) {
    if (!room || !isHost() || room.phase !== "lobby") return;
    const next = JSON.parse(JSON.stringify(room));
    next.settings[key] = val;
    await saveRoomState(next);
  }

  async function startFromLobby() {
    if (!room || !isHost()) return;
    const n = Object.keys(room.players).length;
    if (n < 3 || n > 5) { showToast("3〜5人で開始できます（ボット追加もOK）"); return; }
    await saveRoomState(E.startGame(room));
  }

  async function returnToLobby() {
    if (!room || !isHost()) return;
    const next = JSON.parse(JSON.stringify(room));
    next.phase = "lobby";
    next.round = 0;
    next.auction = null;
    next.lastResult = null;
    next.roundSummary = null;
    next.board = {};
    next.playedCounts = {};
    next.playedHistory = [];
    for (const pid of Object.keys(next.players)) {
      next.players[pid].cash = E.START_CASH;
      next.players[pid].hand = [];
      next.players[pid].bought = [];
    }
    await saveRoomState(next);
  }

  async function leaveRoom() {
    if (!room) return;
    if (!localMode && db && roomCode) {
      const others = Object.keys(room.players).filter(id => id !== myId && !room.players[id].isCpu);
      if (others.length === 0) {
        await db.ref(roomPath()).remove();
      } else if (room.phase === "lobby") {
        const next = JSON.parse(JSON.stringify(room));
        delete next.players[myId];
        if (next.host === myId) next.host = others[0];
        await db.ref(roomPath()).set(next);
      } else if (room.host === myId) {
        await db.ref(roomPath() + "/host").set(others[0]);
      }
    }
    leaveRoomSilent();
    render();
  }

  /* ---------- Host Rescue (Skip AFK human player) ---------- */
  async function hostForceAdvance() {
    if (!room || !isHost()) return;
    const now = Date.now();
    if (room.phase === "select_card") {
      const pid = room.order[room.turnIdx];
      const cid = E.cpuChooseCard(room, pid);
      if (cid) await saveRoomState(E.playCard(room, pid, cid, now));
    } else if (room.phase === "double_self" && room.auction) {
      await saveRoomState(E.doubleSelfChoice(room, room.auction.originalPlayer, null, now));
    } else if (room.phase === "double_offer" && room.auction) {
      const pid = room.order[room.auction.offerIdx];
      await saveRoomState(E.doubleOfferChoice(room, pid, null, now));
    } else if (room.phase === "auction_open") {
      await saveRoomState(E.openTimeout(room, now));
    } else if (room.phase === "auction_once" && room.auction) {
      const pid = room.order[room.auction.currentBidderIdx];
      await saveRoomState(E.onceBid(room, pid, 0, now));
    } else if (room.phase === "auction_hidden" && room.auction) {
      let next = room;
      for (const pid of next.order) {
        if (typeof next.auction.bids[pid] !== "number") {
          next = E.hiddenBid(next, pid, 0, now);
          if (next.phase !== "auction_hidden") break;
        }
      }
      await saveRoomState(next);
    } else if (room.phase === "auction_fixed_set" && room.auction) {
      const pid = room.auction.auctioneer;
      const val = Math.min(room.players[pid].cash, 10);
      await saveRoomState(E.fixedSetPrice(room, pid, val, now));
    } else if (room.phase === "auction_fixed_buy" && room.auction) {
      const pid = room.order[room.auction.currentBidderIdx];
      await saveRoomState(E.fixedDecide(room, pid, false, now));
    } else if (room.phase === "auction_result") {
      await saveRoomState(E.continueAfterAuction(room));
    }
    showToast("代理進行しました");
  }

  /* ========================================================================
     Rendering
     ======================================================================== */
  function render() {
    const root = document.getElementById("app");
    if (!root) return;

    const topSound = document.getElementById("btn-sound");
    if (topSound) topSound.textContent = soundOn ? "🔊" : "🔇";

    let html = "";
    if (!room) {
      html = renderHome();
    } else if (room.phase === "lobby") {
      html = renderLobby();
    } else if (room.phase === "round_end") {
      html = renderRoundEnd();
    } else if (room.phase === "game_over") {
      html = renderGameOver();
    } else {
      html = renderGamePlay();
    }

    if (showRulesModal) html += renderRulesModal();
    if (lightboxCard) html += renderLightboxModal(lightboxCard);

    root.innerHTML = html;
    bindEvents();
  }

  function renderHome() {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = (params.get("room") || "").toUpperCase();
    const savedRoom = localStorage.getItem(LS_ROOM) || "";

    const sampleFrames = E.ARTISTS.map(a => {
      const p = (PAINTINGS[a.id] && PAINTINGS[a.id][0]) || null;
      return `<div class="hero-mini-frame" title="${esc(a.name)}">${p ? `<img src="${esc(p.file)}" alt="${esc(a.name)}">` : a.emoji}</div>`;
    }).join("");

    return `
      <div class="hero-banner">
        <div class="hero-kicker">Masterpieces &amp; Gahaku Edition</div>
        <h2 class="hero-title">アトリエ・オークション</h2>
        <p class="hero-desc">🖼️ 巨匠の名画「有名画家モード」と<br>🖍️ みんなの絵「新人画伯モード」を切替可能！</p>
        <div class="hero-gallery-strip">${sampleFrames}</div>
      </div>

      ${savedRoom && !inviteCode ? `
        <div class="panel" style="border-color:var(--gold);background:#fffcf4;">
          <div class="row" style="justify-content:space-between;">
            <div>
              <div style="font-weight:800;font-size:13.5px;">前回の部屋に復帰できます</div>
              <div class="muted">部屋コード：<b>${esc(savedRoom)}</b></div>
            </div>
            <button class="btn btn-gold btn-sm" id="btn-rejoin" data-code="${esc(savedRoom)}">復帰する ▶</button>
          </div>
        </div>
      ` : ""}

      <div class="panel">
        <label class="field-label" for="inp-name">あなたの画商名（ニックネーム）</label>
        <input id="inp-name" class="input" type="text" maxlength="14" placeholder="ニックネームを入力してね" value="${esc(myName)}">

        ${inviteCode ? `
          <div class="mt-12" style="padding:10px;background:#fffbeb;border:1.5px solid var(--gold);border-radius:11px;">
            <div style="font-size:12px;font-weight:800;color:#92400e;margin-bottom:6px;">📩 招待リンクからアクセス中（部屋：${esc(inviteCode)}）</div>
            <button class="btn btn-gold" id="btn-join-invite" data-code="${esc(inviteCode)}">この部屋に参加する ▶</button>
          </div>
        ` : ""}

        <div class="mt-12">
          <button class="btn btn-gold" id="btn-create-room">🏛️ 新しく部屋を作る（オンライン）</button>
        </div>

        <div class="divider">または部屋コードで参加</div>

        <div class="row">
          <input id="inp-code" class="input" type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="部屋コード（数字4桁）" value="${esc(inviteCode)}" style="letter-spacing:0.2em;font-weight:800;">
          <button class="btn btn-velvet btn-sm" id="btn-join-room" style="padding:12px 18px;white-space:nowrap;">参加</button>
        </div>

        <div class="divider">1人で今すぐ遊ぶ（4人戦 / CPU×3）</div>

        <div class="mode-grid" style="margin:0;">
          <button class="btn btn-outline" id="btn-solo-4" style="flex-direction:column;gap:2px;font-size:12.5px;padding:10px 6px;">
            <span style="white-space:nowrap;">🖼️ 有名画家モード</span>
            <small style="font-weight:500;font-size:10.5px;color:var(--ink-muted);">巨匠の名画70点</small>
          </button>
          <button class="btn btn-outline" id="btn-solo-gahaku" style="flex-direction:column;gap:2px;font-size:12.5px;padding:10px 6px;border-color:var(--gold);background:#fffbeb;">
            <span style="white-space:nowrap;">🖍️ 新人画伯モード</span>
            <small style="font-weight:500;font-size:10.5px;color:var(--ink-muted);">5人の画伯アート</small>
          </button>
        </div>
      </div>

      <div class="text-center muted" style="font-size:11px;padding:4px 8px;">
        有名画家モード収録名画70点はパブリックドメイン（CC0）作品です<br>
        Art Institute of Chicago / The Metropolitan Museum of Art Open Access
      </div>
    `;
  }

  function renderLobby() {
    const pids = Object.keys(room.players);
    const host = isHost();
    const canStart = pids.length >= 3 && pids.length <= 5;
    const mode = (room.settings && room.settings.mode) || "master";
    const previewArtists = getArtistsList();

    return `
      <div class="panel">
        <div class="room-code-box">
          <div style="font-size:11px;opacity:0.8;">部屋コード</div>
          <div class="room-code-val">${esc(room.code)}</div>
          ${!localMode ? `
            <div class="mt-8">
              <button class="btn btn-gold btn-sm" id="btn-copy-invite">📋 招待リンクをコピー</button>
            </div>
          ` : ""}
        </div>

        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">🎨 モード選択</div>
        <div class="mode-grid">
          <button class="mode-card ${mode === "master" ? "active" : ""}" id="btn-mode-master" ${host ? "" : "disabled"}>
            <div class="mode-card-ico">🖼️</div>
            <div class="mode-card-title">有名画家モード</div>
            <div class="mode-card-sub">北斎・ゴッホ等 名画70点</div>
          </button>
          <button class="mode-card ${mode === "gahaku" ? "active" : ""}" id="btn-mode-gahaku" ${host ? "" : "disabled"}>
            <div class="mode-card-ico">🖍️</div>
            <div class="mode-card-title">新人画伯モード</div>
            <div class="mode-card-sub">5人の画伯オリジナル絵！</div>
          </button>
        </div>

        <div style="background:${mode === "gahaku" ? "#fffbeb" : "var(--bg)"};border:1px solid ${mode === "gahaku" ? "var(--gold)" : "var(--border)"};border-radius:10px;padding:8px 10px;margin-bottom:10px;">
          <div style="font-size:11px;font-weight:800;color:var(--ink-muted);margin-bottom:5px;">
            ${mode === "gahaku" ? "🖍️ 今回の5人の新人画伯ラインナップ" : "🖼️ 今回の5人の有名画家ラインナップ"}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;">
            ${previewArtists.map(a =>
              `<span class="badge" style="background:${a.bg};color:${a.color};border:1px solid ${a.color};">${a.emoji} ${esc(a.short)}</span>`
            ).join("")}
          </div>
        </div>

        <div class="row" style="justify-content:space-between;margin-bottom:8px;">
          <div style="font-weight:800;font-size:14px;">参加メンバー（${pids.length} / 5人）</div>
          ${host && pids.length < 5 ? `<button class="btn btn-outline btn-sm" id="btn-add-cpu">🤖 CPU追加</button>` : ""}
        </div>

        <div>
          ${pids.map(pid => {
            const p = room.players[pid];
            return `
              <div class="lobby-player">
                <div class="row" style="gap:6px;">
                  <span style="font-weight:800;font-size:14px;">${p.isCpu ? "🤖" : "🎩"} ${esc(p.name)}</span>
                  ${pid === room.host ? `<span class="badge badge-host">ホスト</span>` : ""}
                  ${p.isCpu ? `<span class="badge badge-cpu">CPU</span>` : ""}
                  ${pid === myId ? `<span class="badge badge-me">あなた</span>` : ""}
                </div>
                ${host && pid !== myId ? `<button class="icon-btn" data-remove-pid="${esc(pid)}" style="padding:4px 8px;color:#b91c1c;">削除</button>` : ""}
              </div>
            `;
          }).join("")}
        </div>

        <div class="mt-12">
          <div class="setting-row">
            <div>
              <div style="font-weight:700;">🔒 所持金を非公開にする（公式ルール）</div>
              <div class="muted" style="font-size:11px;">OFFにすると全員の残高が見えるようになります</div>
            </div>
            <input type="checkbox" id="chk-secret" ${room.settings.secretCash ? "checked" : ""} ${host ? "" : "disabled"} style="width:20px;height:20px;accent-color:var(--gold);">
          </div>
          <div class="setting-row">
            <div>
              <div style="font-weight:700;">⏱️ 公開競りのカウントダウン</div>
              <div class="muted" style="font-size:11px;">入札があるたびに秒数がリセット</div>
            </div>
            <select id="sel-open-sec" class="input" style="width:auto;padding:6px 10px;font-size:13px;" ${host ? "" : "disabled"}>
              ${[6, 8, 10, 12].map(s => `<option value="${s}" ${room.settings.openSec === s ? "selected" : ""}>${s}秒</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="mt-12">
          ${host ? `
            <button class="btn btn-gold" id="btn-start-game" ${canStart ? "" : "disabled"}>
              ${canStart ? "🔨 オークションを開始する！" : "あと " + (3 - pids.length) + "人 必要です（CPU追加可）"}
            </button>
          ` : `
            <div class="text-center muted" style="padding:10px;font-weight:700;">ホストがゲームを開始するのを待っています…</div>
          `}
        </div>

        <div class="mt-8">
          <button class="btn btn-outline btn-sm" id="btn-leave-room" style="width:100%;">退出する</button>
        </div>
      </div>
    `;
  }

  function renderMarketBoard() {
    const val = E.computeRoundValuation(room);
    const artists = getArtistsList();
    return `
      <div class="market-board">
        <div class="market-header">
          <span>🏛️ 市場相場ボード（5枚目でシーズン終了）</span>
          <span>← 同数時は左が上位</span>
        </div>
        <div class="market-grid">
          ${artists.map(a => {
            const info = val.byArtist[a.id];
            const cnt = info.count;
            const past = info.pastBonus;
            const livePay = info.payoutPerCard;
            const hot = cnt >= 4;
            const crown = info.roundBonus === 30 ? "🥇" : info.roundBonus === 20 ? "🥈" : info.roundBonus === 10 ? "🥉" : "";
            const pips = [0, 1, 2, 3, 4].map(i =>
              `<span class="pip ${i < cnt ? "filled" : ""}" style="${i < cnt ? "background:" + a.color : ""}"></span>`
            ).join("");
            return `
              <div class="market-col ${hot ? "hot" : ""}" style="border-top-color:${a.color};">
                <div class="market-artist-bar" style="background:${a.color};"></div>
                <div class="market-artist-name">${a.emoji}${esc(a.short)}</div>
                <div class="market-pips">${pips}</div>
                <div class="market-val" style="color:${livePay > 0 ? a.color : "#8c8277"};">
                  ${crown}${livePay > 0 ? livePay + "万" : "0万"}
                </div>
                <div class="market-val-sub">${past > 0 ? "過去+" + past : cnt + "/5枚"}</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderPlayersStrip() {
    const activePid = getActiveActorPid();
    const artists = getArtistsList();
    return `
      <div class="players-strip">
        ${room.order.map(pid => {
          const p = room.players[pid];
          const isMe = pid === myId;
          const isAct = pid === activePid;
          const showCash = isMe || !room.settings.secretCash;
          // Count bought paintings per artist
          const boughtByArtist = {};
          p.bought.forEach(c => { boughtByArtist[c.artist] = (boughtByArtist[c.artist] || 0) + 1; });
          const boughtChips = artists.filter(a => boughtByArtist[a.id]).map(a =>
            `<span class="bought-dot" style="background:${a.color};">${a.emoji}${boughtByArtist[a.id]}</span>`
          ).join("");

          return `
            <div class="p-chip ${isAct ? "active" : ""} ${isMe ? "me" : ""}">
              <div class="p-name">${p.isCpu ? "🤖" : "🎩"}${esc(p.name)}</div>
              <div class="p-meta">
                <span>${showCash ? "💰" + p.cash + "万" : "🔒非公開"}</span>
                <span>🃏${p.hand.length}</span>
              </div>
              <div class="p-bought">${boughtChips || `<span style="font-size:9.5px;color:#b2a799;">落札なし</span>`}</div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function getActiveActorPid() {
    if (!room) return null;
    if (room.phase === "select_card") return room.order[room.turnIdx];
    if (room.phase === "double_self" && room.auction) return room.auction.originalPlayer;
    if (room.phase === "double_offer" && room.auction) return room.order[room.auction.offerIdx];
    if (room.phase === "auction_once" && room.auction) return room.order[room.auction.currentBidderIdx];
    if (room.phase === "auction_fixed_set" && room.auction) return room.auction.auctioneer;
    if (room.phase === "auction_fixed_buy" && room.auction) return room.order[room.auction.currentBidderIdx];
    if (room.phase === "auction_open" && room.auction) return room.auction.highBidder || room.auction.auctioneer;
    return null;
  }

  function renderFeaturedCards(cards) {
    const compact = cards.length > 1;
    return `
      <div class="stage-cards">
        ${cards.map((c, idx) => {
          const artist = getArtist(c.artist);
          const art = getPaintingInfo(c);
          const atype = E.AUCTION_TYPES[c.type];
          return `
            <div class="featured-card ${compact ? "compact" : ""}" style="border-color:${artist.color};" data-zoom-card="${esc(JSON.stringify(c))}">
              <div class="featured-img-wrap">
                <img src="${esc(art.file)}" alt="${esc(art.title)}">
                <span class="zoom-hint">🔍 拡大</span>
              </div>
              <div class="featured-info">
                <div class="featured-artist" style="color:${artist.color};">
                  <span>${artist.emoji} ${esc(artist.name)}</span>
                  <span>${atype.icon}</span>
                </div>
                <div class="featured-title">${esc(art.title)}</div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderStage() {
    const me = room.players[myId];
    const phase = room.phase;

    /* 1. Select Card */
    if (phase === "select_card") {
      const turnPid = room.order[room.turnIdx];
      const turnP = room.players[turnPid];
      const isMyTurn = turnPid === myId;
      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">🎨 出品カード選択</span>
            <span class="stage-auctioneer">手番：<b>${esc(turnP.name)}</b></span>
          </div>
          <div class="text-center" style="padding:18px 8px;">
            ${isMyTurn ? `
              <div style="font-family:var(--font-serif);font-size:18px;font-weight:800;color:var(--gold-bright);">あなたの出品ターンです！</div>
              <div style="font-size:12.5px;opacity:0.88;margin-top:6px;">下の手札からオークションに出す作品を選んでください。<br>（同じ${room.settings.mode === "gahaku" ? "画伯" : "画家"}の5枚目を出すと即シーズン終了！）</div>
            ` : `
              <div style="font-size:15px;font-weight:800;">${turnP.isCpu ? "🤖" : "🎩"} ${esc(turnP.name)} が出品する作品を選んでいます…</div>
            `}
          </div>
        </div>
      `;
    }

    /* 2. Double Auction Self / Offer */
    if (phase === "double_self" || phase === "double_offer") {
      const auc = room.auction;
      const artist = getArtist(auc.cards[0].artist);
      const actorPid = phase === "double_self" ? auc.originalPlayer : room.order[auc.offerIdx];
      const actorP = room.players[actorPid];
      const isMe = actorPid === myId;
      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">✨ ダブル競り（2枚目募集）</span>
            <span class="stage-auctioneer">元出品：${esc(room.players[auc.originalPlayer].name)}</span>
          </div>
          ${renderFeaturedCards(auc.cards)}
          <div class="bid-banner">
            <div style="font-size:14px;font-weight:800;color:var(--gold-bright);">
              ${isMe ? `あなたの番！${artist.emoji}${esc(artist.name)}の2枚目を出しますか？` : `${esc(actorP.name)} が2枚目を出すか考え中…`}
            </div>
            <div class="bid-who">
              ${phase === "double_self"
                ? "下の手札から光っているカードを選ぶと2枚セットで競り開始！出さない場合は左隣へ回ります。"
                : "2枚目を出すとあなたが新出品者になり、2枚セットの売上があなたのものに！"}
            </div>
          </div>
          ${isMe ? `
            <button class="btn btn-outline" id="btn-double-pass" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.35);">
              出さない（パス）
            </button>
          ` : ""}
        </div>
      `;
    }

    /* 3. Open Auction */
    if (phase === "auction_open") {
      const auc = room.auction;
      const aucName = room.players[auc.auctioneer].name;
      const highName = auc.highBidder ? room.players[auc.highBidder].name : "まだ入札なし";
      const minBid = auc.highBid + 1;
      const amHigh = auc.highBidder === myId;
      const amPass = !!auc.passed[myId];
      const canBid = !amHigh && !amPass && me.cash >= minBid;
      const totalMs = ((room.settings && room.settings.openSec) || 8) * 1000;
      const remMs = Math.max(0, auc.endAt - Date.now());
      const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
      const curVal = draftBid !== null ? draftBid : Math.min(me.cash, minBid);

      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">📢 公開競り${auc.cards.length > 1 ? "（2枚セット）" : ""}</span>
            <span class="stage-auctioneer">出品：<b>${esc(aucName)}</b></span>
          </div>
          ${renderFeaturedCards(auc.cards)}
          <div class="bid-banner">
            <div class="bid-amount">${auc.highBid > 0 ? auc.highBid + "万" : "入札待ち"}</div>
            <div class="bid-who">${auc.highBidder ? "最高入札：" + esc(highName) : "誰でも自由に声を上げられます"} ・ 残り <b id="open-timer-text">${(remMs / 1000).toFixed(1)}秒</b></div>
            <div class="timer-track"><div class="timer-fill" id="open-timer-fill" style="width:${pct.toFixed(1)}%;"></div></div>
          </div>

          <div class="turn-pills">
            ${room.order.map(pid => {
              const cls = pid === auc.highBidder ? "now" : auc.passed[pid] ? "pass" : "";
              return `<span class="tpill ${cls}">${esc(room.players[pid].name)}${pid === auc.highBidder ? " 👑" : auc.passed[pid] ? " (降)" : ""}</span>`;
            }).join("")}
          </div>

          <div class="bid-controls">
            ${amHigh ? `
              <div class="text-center" style="font-weight:800;color:var(--gold-bright);padding:8px 0;">👑 あなたが現在の最高入札者です！</div>
            ` : amPass ? `
              <div class="text-center" style="opacity:0.75;padding:8px 0;">この競りから降りました（決着待ち…）</div>
            ` : `
              <div class="quick-bids">
                ${[1, 3, 5, 10].map(inc => {
                  const target = auc.highBid + inc;
                  const ok = target <= me.cash;
                  return `<button class="qbtn" data-open-bid="${target}" ${ok ? "" : "disabled"}>+${inc}<br><small>${target}万</small></button>`;
                }).join("")}
              </div>
              <div class="stepper-row">
                <button class="stepper-btn" id="btn-step-minus">−</button>
                <input class="stepper-input" id="inp-bid" type="number" min="${minBid}" max="${me.cash}" value="${curVal}">
                <button class="stepper-btn" id="btn-step-plus">＋</button>
              </div>
              <div class="row">
                <button class="btn btn-gold" id="btn-submit-open" ${canBid ? "" : "disabled"}>🔨 入札する</button>
                <button class="btn btn-outline btn-sm" id="btn-open-pass" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.3);padding:12px 14px;white-space:nowrap;">降りる</button>
              </div>
            `}
          </div>
        </div>
      `;
    }

    /* 4. Once Around Auction */
    if (phase === "auction_once") {
      const auc = room.auction;
      const aucName = room.players[auc.auctioneer].name;
      const curPid = room.order[auc.currentBidderIdx];
      const isMyTurn = curPid === myId;
      const minBid = auc.highBid + 1;
      const curVal = draftBid !== null ? draftBid : Math.min(me.cash, minBid);
      const isAucLast = isMyTurn && myId === auc.auctioneer;

      // Order starting left of auctioneer
      const aucIdx = room.order.indexOf(auc.auctioneer);
      const seq = room.order.map((_, i) => room.order[(aucIdx + 1 + i) % room.order.length]);

      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">🔄 一巡競り${auc.cards.length > 1 ? "（2枚セット）" : ""}</span>
            <span class="stage-auctioneer">出品：<b>${esc(aucName)}</b></span>
          </div>
          ${renderFeaturedCards(auc.cards)}
          <div class="bid-banner">
            <div class="bid-amount">${auc.highBid > 0 ? auc.highBid + "万" : "入札なし"}</div>
            <div class="bid-who">${auc.highBidder ? "現在の最高額：" + esc(room.players[auc.highBidder].name) : "まだ誰も入札していません"}</div>
          </div>

          <div class="turn-pills">
            ${seq.map((pid, i) => {
              const cls = pid === curPid ? "now" : i < auc.turnsTaken ? (auc.passed[pid] ? "pass" : "done") : "";
              return `<span class="tpill ${cls}">${i + 1}.${esc(room.players[pid].name)}</span>`;
            }).join("")}
          </div>

          <div class="bid-controls">
            ${isMyTurn ? `
              <div style="font-size:12px;text-align:center;margin-bottom:8px;color:var(--gold-bright);font-weight:700;">
                ${isAucLast
                  ? (auc.highBidder ? "最終判断！上乗せして買い取るか、このまま売るか選んでください" : "全員パス！パスを押すと0万（無料）で獲得できます")
                  : "あなたの番です！（1回だけ入札できます）"}
              </div>
              <div class="quick-bids">
                ${[minBid, minBid + 4, minBid + 9, minBid + 19].map(v =>
                  `<button class="qbtn" data-set-bid="${v}" ${v <= me.cash ? "" : "disabled"}>${v}万</button>`
                ).join("")}
              </div>
              <div class="stepper-row">
                <button class="stepper-btn" id="btn-step-minus">−</button>
                <input class="stepper-input" id="inp-bid" type="number" min="${minBid}" max="${me.cash}" value="${curVal}">
                <button class="stepper-btn" id="btn-step-plus">＋</button>
              </div>
              <div class="row">
                <button class="btn btn-gold" id="btn-submit-once" ${me.cash >= minBid ? "" : "disabled"}>
                  ${isAucLast ? "💰 買い取る（銀行払）" : "🔨 この額で入札"}
                </button>
                <button class="btn btn-outline btn-sm" id="btn-once-pass" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.3);padding:12px 14px;white-space:nowrap;">
                  ${isAucLast ? (auc.highBidder ? "売る" : "無料獲得") : "パス"}
                </button>
              </div>
            ` : `
              <div class="text-center" style="padding:8px 0;font-weight:700;">⏳ ${esc(room.players[curPid].name)} の入札を待っています…</div>
            `}
          </div>
        </div>
      `;
    }

    /* 5. Hidden (Sealed Bid) Auction */
    if (phase === "auction_hidden") {
      const auc = room.auction;
      const aucName = room.players[auc.auctioneer].name;
      const submitted = typeof auc.bids[myId] === "number";
      const curVal = draftBid !== null ? draftBid : Math.min(me.cash, 10);

      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">✊ 握り競り${auc.cards.length > 1 ? "（2枚セット）" : ""}</span>
            <span class="stage-auctioneer">出品：<b>${esc(aucName)}</b></span>
          </div>
          ${renderFeaturedCards(auc.cards)}
          <div class="bid-banner">
            <div style="font-size:13.5px;font-weight:800;color:var(--gold-bright);">全員で秘密の金額を握って一斉オープン！</div>
            <div class="bid-who">同額の場合は出品者（${esc(aucName)}）に近い人が優先されます</div>
          </div>

          <div class="turn-pills">
            ${room.order.map(pid => {
              const done = typeof auc.bids[pid] === "number";
              return `<span class="tpill ${done ? "done" : ""}">${esc(room.players[pid].name)} ${done ? "✅" : "⏳"}</span>`;
            }).join("")}
          </div>

          <div class="bid-controls">
            ${submitted ? `
              <div class="text-center" style="padding:10px 0;font-weight:800;color:var(--gold-bright);">
                ✊ ${auc.bids[myId]}万 で確定済み！他プレイヤーを待っています…
              </div>
            ` : `
              <div class="quick-bids">
                ${[0, 10, 20, 35].map(v =>
                  `<button class="qbtn" data-set-bid="${Math.min(me.cash, v)}">${Math.min(me.cash, v)}万</button>`
                ).join("")}
              </div>
              <div class="stepper-row">
                <button class="stepper-btn" id="btn-step-minus">−</button>
                <input class="stepper-input" id="inp-bid" type="number" min="0" max="${me.cash}" value="${curVal}">
                <button class="stepper-btn" id="btn-step-plus">＋</button>
              </div>
              <button class="btn btn-gold" id="btn-submit-hidden">✊ この金額で握る（確定）</button>
            `}
          </div>
        </div>
      `;
    }

    /* 6. Fixed Price Auction */
    if (phase === "auction_fixed_set" || phase === "auction_fixed_buy") {
      const auc = room.auction;
      const aucName = room.players[auc.auctioneer].name;
      const isAuc = myId === auc.auctioneer;

      if (phase === "auction_fixed_set") {
        const curVal = draftBid !== null ? draftBid : Math.min(me.cash, 15);
        return `
          <div class="stage">
            <div class="stage-head">
              <span class="stage-type-badge">🏷️ 値付け競り${auc.cards.length > 1 ? "（2枚セット）" : ""}</span>
              <span class="stage-auctioneer">出品：<b>${esc(aucName)}</b></span>
            </div>
            ${renderFeaturedCards(auc.cards)}
            <div class="bid-controls">
              ${isAuc ? `
                <div style="font-size:12.5px;text-align:center;margin-bottom:8px;color:var(--gold-bright);font-weight:700;">
                  定価を決めてください（上限：所持金 ${me.cash}万）<br>
                  <span style="font-weight:400;font-size:11px;color:#fff;">※誰も買わなければ、あなたが銀行にこの額を払って買い取ります！</span>
                </div>
                <div class="quick-bids">
                  ${[10, 20, 30, 45].map(v =>
                    `<button class="qbtn" data-set-bid="${Math.min(me.cash, v)}" ${v > me.cash ? "disabled" : ""}>${v}万</button>`
                  ).join("")}
                </div>
                <div class="stepper-row">
                  <button class="stepper-btn" id="btn-step-minus">−</button>
                  <input class="stepper-input" id="inp-bid" type="number" min="0" max="${me.cash}" value="${curVal}">
                  <button class="stepper-btn" id="btn-step-plus">＋</button>
                </div>
                <button class="btn btn-gold" id="btn-submit-fixed-set">🏷️ この定価で売りに出す</button>
              ` : `
                <div class="text-center" style="padding:12px 0;font-weight:700;">⏳ ${esc(aucName)} が定価を決めています…</div>
              `}
            </div>
          </div>
        `;
      }

      // auction_fixed_buy
      const curPid = room.order[auc.currentBidderIdx];
      const isMyTurn = curPid === myId;
      const canAfford = me.cash >= auc.fixedPrice;
      const aucIdx = room.order.indexOf(auc.auctioneer);
      const buyersSeq = room.order.slice(1).map((_, i) => room.order[(aucIdx + 1 + i) % room.order.length]);

      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">🏷️ 値付け競り${auc.cards.length > 1 ? "（2枚セット）" : ""}</span>
            <span class="stage-auctioneer">出品：<b>${esc(aucName)}</b></span>
          </div>
          ${renderFeaturedCards(auc.cards)}
          <div class="bid-banner">
            <div class="bid-amount">定価 ${auc.fixedPrice}万</div>
            <div class="bid-who">早い者勝ち！左隣から順に「買う／パス」を選びます</div>
          </div>

          <div class="turn-pills">
            ${buyersSeq.map((pid, i) => {
              const cls = pid === curPid ? "now" : auc.passed[pid] ? "pass" : "";
              return `<span class="tpill ${cls}">${i + 1}.${esc(room.players[pid].name)}</span>`;
            }).join("")}
          </div>

          <div class="bid-controls">
            ${isMyTurn ? `
              <div class="row">
                <button class="btn btn-gold" id="btn-fixed-buy" ${canAfford ? "" : "disabled"}>
                  ${canAfford ? "🏷️ " + auc.fixedPrice + "万 で買う！" : "所持金不足"}
                </button>
                <button class="btn btn-outline btn-sm" id="btn-fixed-pass" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.3);padding:12px 18px;white-space:nowrap;">パス</button>
              </div>
            ` : `
              <div class="text-center" style="padding:8px 0;font-weight:700;">⏳ ${esc(room.players[curPid].name)} が購入を検討中…</div>
            `}
          </div>
        </div>
      `;
    }

    /* 7. Auction Result */
    if (phase === "auction_result" && room.lastResult) {
      const res = room.lastResult;
      const wName = room.players[res.winner] ? room.players[res.winner].name : "";
      const payText = res.price === 0
        ? "0万（無料獲得）"
        : res.paidTo === "bank"
          ? res.price + "万 → 🏛️ 銀行へ支払い"
          : res.price + "万 → 🎩 " + esc(room.players[res.paidTo].name) + " へ支払い";

      return `
        <div class="stage">
          <div class="stage-head">
            <span class="stage-type-badge">🔨 落札決定！</span>
            <span class="stage-auctioneer">${E.AUCTION_TYPES[res.auctionType].icon} ${E.AUCTION_TYPES[res.auctionType].name}</span>
          </div>
          ${renderFeaturedCards(res.cards)}
          <div class="bid-banner">
            <div class="bid-amount">🎉 ${esc(wName)} が落札！</div>
            <div class="bid-who" style="font-size:13.5px;font-weight:800;margin-top:4px;">${payText}</div>
            ${res.note ? `<div class="bid-who" style="margin-top:4px;color:var(--gold-bright);">${esc(res.note)}</div>` : ""}
          </div>
          ${res.revealedBids ? `
            <div style="text-align:center;font-size:11px;opacity:0.85;margin-bottom:4px;">✊ 一斉公開の結果（左ほど同額優先）</div>
            <div class="reveal-list">
              ${res.revealedBids.map(b =>
                `<span class="reveal-chip ${b.pid === res.winner ? "win" : ""}">${esc(b.name)}: ${b.bid}万</span>`
              ).join("")}
            </div>
          ` : ""}
          ${isHost() ? `<button class="btn btn-gold mt-8" id="btn-next-turn">次の手番へ ▶</button>` : `<div class="text-center" style="font-size:11.5px;opacity:0.8;">まもなく次の手番へ進みます…</div>`}
        </div>
      `;
    }

    return "";
  }

  function renderHandSection() {
    const me = room.players[myId];
    if (!me) return "";
    const isSelectTurn = room.phase === "select_card" && room.order[room.turnIdx] === myId;
    const isDoubleTurn =
      (room.phase === "double_self" && room.auction && room.auction.originalPlayer === myId) ||
      (room.phase === "double_offer" && room.auction && room.order[room.auction.offerIdx] === myId);
    const neededArtist = isDoubleTurn ? room.auction.cards[0].artist : null;

    const selectedCard = selectedCardId ? me.hand.find(c => c.id === selectedCardId) : null;

    return `
      <div class="hand-section">
        <div class="hand-head">
          <div class="hand-title">🃏 あなたの手札（${me.hand.length}枚）</div>
          <div class="muted" style="font-size:11px;">
            ${isSelectTurn ? "出品するカードをタップ" : isDoubleTurn ? "光っているカードで2枚目を重ねる" : "タップで作品を拡大"}
          </div>
        </div>

        ${me.hand.length === 0 ? `
          <div class="text-center muted" style="padding:14px 0;">手札はありません（次のシーズン開始時に補充されます）</div>
        ` : `
          <div class="hand-grid">
            ${me.hand.map(c => {
              const artist = getArtist(c.artist);
              const art = getPaintingInfo(c);
              const atype = E.AUCTION_TYPES[c.type];
              const isSelected = c.id === selectedCardId;
              const eligiblePair = isDoubleTurn && c.artist === neededArtist && c.type !== "double";
              const dimmed = isDoubleTurn && !eligiblePair;
              const isFifthWarning = isSelectTurn && (room.playedCounts[c.artist] || 0) === 4;

              return `
                <div class="art-card ${isSelected ? "selected" : ""} ${dimmed ? "dimmed" : ""} ${eligiblePair ? "highlight-pair" : ""}"
                     style="border-color:${artist.color};"
                     data-hand-card="${esc(c.id)}">
                  <div class="art-card-bar" style="background:${artist.color};">
                    <span>${artist.emoji}${esc(artist.short)}</span>
                    <span>${isFifthWarning ? "🔥5枚目" : atype.icon}</span>
                  </div>
                  <img class="art-card-img" src="${esc(art.file)}" alt="${esc(art.title)}" loading="lazy">
                  <div class="art-card-foot">
                    <div class="art-card-type">
                      <span>${atype.icon} ${atype.short}</span>
                    </div>
                    <div class="art-card-title">${esc(art.title)}</div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        `}

        ${isSelectTurn && selectedCard ? (() => {
          const a = getArtist(selectedCard.artist);
          const at = E.AUCTION_TYPES[selectedCard.type];
          const willEnd = (room.playedCounts[selectedCard.artist] || 0) === 4;
          return `
            <div class="play-confirm-bar">
              <div style="min-width:0;">
                <div style="font-weight:800;font-size:13px;color:${a.color};">${a.emoji} ${esc(a.name)}（${at.icon}${at.name}）</div>
                <div class="muted" style="font-size:11px;">${willEnd ? "🔥 5枚目なので即シーズン終了になります！" : at.desc}</div>
              </div>
              <div class="row" style="flex-shrink:0;">
                <button class="icon-btn" id="btn-zoom-selected">🔍</button>
                <button class="btn btn-gold btn-sm" id="btn-confirm-play">${willEnd ? "終了させる" : "出品する 🔨"}</button>
              </div>
            </div>
          `;
        })() : ""}
      </div>
    `;
  }

  function renderGamePlay() {
    const me = room.players[myId];
    const logs = E.toArr(room.log).slice().reverse();
    const visibleLogs = showAllLog ? logs : logs.slice(0, 4);
    const modeBadge = room.settings && room.settings.mode === "gahaku" ? "🖍️ 新人画伯" : "🖼️ 有名画家";

    return `
      <div class="season-bar">
        <span class="season-pill">${modeBadge} ・ 第 ${room.round} / ${E.MAX_ROUNDS} シーズン</span>
        <span class="cash-pill">💰 あなた：${me ? me.cash : 0}万</span>
        ${isHost() && !localMode ? `<button class="icon-btn" id="btn-host-rescue" title="放置プレイヤーを代理進行">⏭️ 代理進行</button>` : ""}
      </div>

      ${renderMarketBoard()}
      ${renderPlayersStrip()}
      ${renderStage()}
      ${renderHandSection()}

      <div class="log-box">
        <div class="row" style="justify-content:space-between;margin-bottom:4px;">
          <b style="font-size:11px;color:var(--ink);">📜 オークション記録</b>
          ${logs.length > 4 ? `<button class="icon-btn" id="btn-toggle-log" style="padding:2px 6px;font-size:10px;">${showAllLog ? "閉じる" : "すべて見る(" + logs.length + ")"}</button>` : ""}
        </div>
        ${visibleLogs.map(item => `<div class="log-item">${esc(item.text)}</div>`).join("")}
      </div>

      <div class="row mt-8" style="justify-content:space-between;">
        <span class="muted" style="font-size:11px;">部屋：<b>${esc(room.code)}</b></span>
        <button class="icon-btn" id="btn-leave-room" style="font-size:11px;color:#991b1b;">退出する</button>
      </div>
    `;
  }

  function renderRoundEnd() {
    const sum = room.roundSummary;
    if (!sum) return "";
    const isFinal = room.round >= E.MAX_ROUNDS;
    const roleWord = room.settings && room.settings.mode === "gahaku" ? "画伯" : "画家";

    return `
      <div class="hero-banner" style="padding:16px 14px;">
        <div class="hero-kicker">Season ${sum.round} Settlement</div>
        <h2 class="hero-title" style="font-size:22px;">🔔 第${sum.round}シーズン 市場決算</h2>
        <p class="hero-desc" style="margin-bottom:0;">${esc(sum.trigger)}</p>
      </div>

      <div class="panel">
        <div style="font-weight:800;font-size:14px;margin-bottom:4px;">📊 今シーズンの${roleWord}ランク＆買取単価</div>
        <div class="muted" style="font-size:11px;">上位3人のみ過去の価値が加算！4位以下は今回0万になります。</div>
        <table class="ledger-table">
          <thead>
            <tr>
              <th>順位</th>
              <th>${roleWord}</th>
              <th class="num">出品数</th>
              <th class="num">今季</th>
              <th class="num">買取単価</th>
            </tr>
          </thead>
          <tbody>
            ${sum.ranking.map(r => {
              const a = getArtist(r.artistId);
              const medal = r.roundBonus === 30 ? "🥇" : r.roundBonus === 20 ? "🥈" : r.roundBonus === 10 ? "🥉" : "—";
              return `
                <tr style="${r.payoutPerCard === 0 ? "opacity:0.55;" : ""}">
                  <td><b>${medal}</b></td>
                  <td><b style="color:${a.color};">${a.emoji} ${esc(a.name)}</b></td>
                  <td class="num">${r.count}枚</td>
                  <td class="num">${r.roundBonus > 0 ? "+" + r.roundBonus : "0"}</td>
                  <td class="num"><b style="color:${r.payoutPerCard > 0 ? a.color : "#888"};">${r.payoutPerCard}万</b></td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>

      <div class="panel">
        <div style="font-weight:800;font-size:14px;margin-bottom:4px;">💰 各画商の売却収入</div>
        <table class="ledger-table">
          <thead>
            <tr>
              <th>画商</th>
              <th>売却した作品</th>
              <th class="num">今期収入</th>
            </tr>
          </thead>
          <tbody>
            ${E.toArr(sum.payouts).map(p => {
              const sold = E.toArr(p.soldCards);
              const chips = sold.length
                ? sold.map(sc => {
                    const a = getArtist(sc.card.artist);
                    return `<span class="bought-dot" style="background:${a.color};margin:1px;opacity:${sc.value > 0 ? 1 : 0.4};">${a.emoji}${sc.value}</span>`;
                  }).join("")
                : `<span class="muted">なし</span>`;
              return `
                <tr>
                  <td><b>${esc(p.name)}</b>${p.pid === myId ? ` <span class="badge badge-me">あなた</span>` : ""}</td>
                  <td>${chips}</td>
                  <td class="num"><b style="color:#047857;">+${p.earned}万</b></td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>

        <div class="mt-12">
          ${isHost() ? `
            <button class="btn btn-gold" id="btn-next-round">
              ${isFinal ? "🏆 最終結果を発表する！" : "🎨 第" + (room.round + 1) + "シーズンへ進む ▶"}
            </button>
          ` : `
            <div class="text-center muted" style="font-weight:700;padding:8px;">ホストが次へ進むのを待っています…</div>
          `}
        </div>
      </div>
    `;
  }

  function renderGameOver() {
    const standings = room.order.map(pid => ({
      pid: pid,
      name: room.players[pid].name,
      isCpu: room.players[pid].isCpu,
      cash: room.players[pid].cash
    })).sort((a, b) => b.cash - a.cash);

    const winner = standings[0];
    const artists = getArtistsList();
    const isGahaku = room.settings && room.settings.mode === "gahaku";

    return `
      <div class="hero-banner">
        <div class="hero-kicker">Grand Finale</div>
        <h2 class="hero-title">🏆 優勝：${esc(winner.name)}！</h2>
        <p class="hero-desc" style="margin-bottom:0;">最終資産 <b>${winner.cash}万</b> で最高峰の画商に輝きました！</p>
      </div>

      <div class="panel">
        <div style="font-weight:800;font-size:14px;margin-bottom:10px;">👑 最終ランキング（全員の資産を公開）</div>
        ${standings.map((p, idx) => {
          const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : (idx + 1) + "位";
          return `
            <div class="podium-card ${idx === 0 ? "first" : ""}">
              <div class="row" style="gap:8px;">
                <span style="font-size:18px;font-weight:800;">${medal}</span>
                <div>
                  <div style="font-weight:800;font-size:14.5px;">${p.isCpu ? "🤖" : "🎩"} ${esc(p.name)} ${p.pid === myId ? `<span class="badge badge-me">あなた</span>` : ""}</div>
                </div>
              </div>
              <div style="font-family:var(--font-serif);font-size:20px;font-weight:800;color:var(--gold-dark);">${p.cash}万</div>
            </div>
          `;
        }).join("")}
      </div>

      ${isGahaku ? `
        <div class="panel">
          <div style="font-weight:800;font-size:14px;margin-bottom:6px;">🖍️ 新人画伯ギャラリー（タップで拡大）</div>
          <div class="gallery-grid">
            ${artists.map(a => {
              const list = GAHAKU_PAINTINGS[a.id] || [];
              return list.map((art, i) => `
                <div class="gallery-item" style="border-color:${a.color};" data-zoom-card="${esc(JSON.stringify({ artist: a.id, type: "open", artIdx: i }))}">
                  <img src="${esc(art.file)}" alt="${esc(art.title)}">
                  <div class="gallery-item-cap" style="color:${a.color};">${a.emoji} ${esc(a.short)}「${esc(art.title)}」</div>
                </div>
              `).join("");
            }).join("")}
          </div>
        </div>
      ` : ""}

      <div class="panel">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:6px;">📈 全4シーズン 市場価値の推移</div>
        <table class="ledger-table">
          <thead>
            <tr>
              <th>${isGahaku ? "画伯" : "画家"}</th>
              <th class="num">S1</th>
              <th class="num">S2</th>
              <th class="num">S3</th>
              <th class="num">S4</th>
            </tr>
          </thead>
          <tbody>
            ${artists.map(a => `
              <tr>
                <td><b style="color:${a.color};">${a.emoji} ${esc(a.short)}</b></td>
                ${[1, 2, 3, 4].map(rd => {
                  const v = (room.board && room.board[rd] && room.board[rd][a.id]) || 0;
                  return `<td class="num" style="${v > 0 ? "font-weight:800;color:" + a.color : "opacity:0.4;"}">${v > 0 ? "+" + v : "—"}</td>`;
                }).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>

        <div class="mt-12">
          ${isHost() ? `
            <button class="btn btn-gold" id="btn-back-lobby">🔄 もう1回遊ぶ</button>
          ` : `<div class="muted text-center" style="width:100%;">ホストの再戦操作を待っています…</div>`}
        </div>
        <div class="mt-8">
          <button class="btn btn-outline btn-sm" id="btn-leave-room" style="width:100%;">退出してトップへ</button>
        </div>
      </div>
    `;
  }

  function renderRulesModal() {
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <button class="modal-close" id="btn-close-modal">✕</button>
          <h3 style="font-family:var(--font-serif);margin:0 0 6px;font-size:19px;">📖 アトリエ・オークションの遊び方</h3>
          <p class="muted" style="margin:0 0 8px;">全4シーズンを通して、5人の画家（または画伯！）の作品を売買し、最も多くのお金（初期100万）を稼いだプレイヤーの勝利です！</p>

          <div class="rule-h">🎨 2つのモードを切り替え可能！</div>
          <ul class="rule-list">
            <li><b>🖼️ 有名画家モード</b>：葛飾北斎・ゴッホ・モネ・ルノワール・ドガのパブリックドメイン名画 70 点で本格オークション！</li>
            <li><b>🖍️ 新人画伯モード</b>：事前に登録された5人の新人画伯たちのオリジナルイラストで盛り上がる特別モード！</li>
          </ul>

          <div class="rule-h">💰 お金の動き（超重要！）</div>
          <ul class="rule-list">
            <li><b>他の人が落札したとき</b>：落札額は<b>出品者</b>の収入になります。</li>
            <li><b>出品者自身が落札したとき</b>：落札額を<b>銀行</b>に支払います。</li>
          </ul>

          <div class="rule-h">🔨 5種類のオークション方式</div>
          <ul class="rule-list">
            <li><b>📢 公開競り</b>：誰でも自由に金額を吊り上げます。残り時間が0になるか、他全員が降りたら決着。</li>
            <li><b>🔄 一巡競り</b>：出品者の左隣から時計回りに1回だけ入札（またはパス）。最後に出品者が買い取るか売るか決めます。</li>
            <li><b>✊ 握り競り</b>：全員が秘密裏に金額を決めて一斉公開！最高額が落札（同額なら出品者に近い順で優先）。</li>
            <li><b>🏷️ 値付け競り</b>：出品者が定価を宣言。左隣から順に買うか選び、誰も買わなければ<b>出品者が銀行から買い取ります</b>。</li>
            <li><b>✨ ダブル競り</b>：同じ画家のカードをもう1枚重ねて2枚同時に競ります（2枚目の方式で実施）。自分が出さなければ他人に権利が回り、誰も出さなければ無料獲得！</li>
          </ul>

          <div class="rule-h">🔔 シーズン終了と名画の価値</div>
          <ul class="rule-list">
            <li>いずれかの画家のカードが<b>5枚目</b>に出た瞬間、そのシーズンは即終了！（5枚目は競りにかけません）</li>
            <li>そのシーズンに出された枚数が多い順に<b>上位3人</b>に価値がつきます（🥇+30万 / 🥈+20万 / 🥉+10万）。同数ならボードの左側が上位！</li>
            <li><b>価値の累積</b>：過去のシーズンで上位3人に入った画家が今回も上位3人に入ると、過去の価値もすべて上乗せされます！ただし、<b>今シーズン圏外なら過去の価値があっても0万</b>になります。</li>
          </ul>

          <div class="rule-h">🏛️ 収録アートワークについて</div>
          <p class="muted" style="font-size:11.5px;margin:4px 0 0;">
            有名画家モード全70枚の絵画はすべてパブリックドメイン（CC0 1.0）作品を使用しています（出典：Art Institute of Chicago Open Access / The Metropolitan Museum of Art Open Access）。カードをタップすると作品詳細を拡大鑑賞できます。
          </p>
        </div>
      </div>
    `;
  }

  function renderLightboxModal(card) {
    const artist = getArtist(card.artist);
    const art = getPaintingInfo(card);
    const atype = E.AUCTION_TYPES[card.type] || E.AUCTION_TYPES.open;
    const isGahaku = room && room.settings && room.settings.mode === "gahaku";
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box" style="text-align:center;">
          <button class="modal-close" id="btn-close-modal">✕</button>
          <img class="lightbox-img" src="${esc(art.file)}" alt="${esc(art.title)}">
          <div style="font-family:var(--font-serif);font-size:17px;font-weight:800;color:${artist.color};">
            ${artist.emoji} ${esc(artist.name)}${isGahaku ? "" : "（" + artist.years + "）"}
          </div>
          <div style="font-size:14px;font-weight:800;margin-top:4px;">『${esc(art.title)}』</div>
          <div class="muted" style="margin-top:2px;">制作：${esc(art.date || "不詳")} ・ ${esc(art.source || "")}</div>
          ${room && room.phase !== "game_over" ? `
            <div class="mt-8" style="display:inline-block;padding:4px 12px;border-radius:999px;background:var(--bg-deep);font-size:12px;font-weight:800;">
              カード種別：${atype.icon} ${atype.name}
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     Event Binding
     ======================================================================== */
  function bindEvents() {
    const on = (id, ev, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener(ev, fn);
    };

    // Home screen
    on("btn-create-room", "click", () => {
      const name = (document.getElementById("inp-name") || {}).value;
      createOnlineRoom(name);
    });
    on("btn-join-room", "click", () => {
      const name = (document.getElementById("inp-name") || {}).value;
      const code = (document.getElementById("inp-code") || {}).value;
      joinOnlineRoom(code, name);
    });
    on("btn-join-invite", "click", e => {
      const name = (document.getElementById("inp-name") || {}).value;
      joinOnlineRoom(e.currentTarget.dataset.code, name);
    });
    on("btn-rejoin", "click", e => {
      const name = (document.getElementById("inp-name") || {}).value;
      joinOnlineRoom(e.currentTarget.dataset.code, name);
    });
    on("btn-solo-4", "click", () => {
      const name = (document.getElementById("inp-name") || {}).value;
      startLocalSolo(name, 4, "master");
    });
    on("btn-solo-gahaku", "click", () => {
      const name = (document.getElementById("inp-name") || {}).value;
      startLocalSolo(name, 4, "gahaku");
    });

    // Lobby
    on("btn-copy-invite", "click", () => {
      const url = getInviteUrl();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast("招待リンクをコピーしました！"));
      } else {
        prompt("招待リンクをコピーしてください", url);
      }
    });
    on("btn-mode-master", "click", () => { sfxTap(); toggleSetting("mode", "master"); });
    on("btn-mode-gahaku", "click", () => { sfxTap(); toggleSetting("mode", "gahaku"); });
    on("btn-add-cpu", "click", addCpuBot);
    on("btn-start-game", "click", startFromLobby);
    on("btn-leave-room", "click", leaveRoom);
    on("chk-secret", "change", e => toggleSetting("secretCash", e.target.checked));
    on("sel-open-sec", "change", e => toggleSetting("openSec", Number(e.target.value)));
    document.querySelectorAll("[data-remove-pid]").forEach(btn => {
      btn.addEventListener("click", () => removePlayer(btn.dataset.removePid));
    });

    // Host rescue & log toggle
    on("btn-host-rescue", "click", hostForceAdvance);
    on("btn-toggle-log", "click", () => { showAllLog = !showAllLog; render(); });

    // Hand cards
    document.querySelectorAll("[data-hand-card]").forEach(el => {
      el.addEventListener("click", () => {
        const cid = el.dataset.handCard;
        const me = room && room.players[myId];
        if (!me) return;
        const card = me.hand.find(c => c.id === cid);
        if (!card) return;

        const isSelectTurn = room.phase === "select_card" && room.order[room.turnIdx] === myId;
        const isDoubleSelf = room.phase === "double_self" && room.auction && room.auction.originalPlayer === myId;
        const isDoubleOffer = room.phase === "double_offer" && room.auction && room.order[room.auction.offerIdx] === myId;

        if (isSelectTurn) {
          sfxTap();
          selectedCardId = (selectedCardId === cid) ? null : cid;
          render();
        } else if (isDoubleSelf) {
          if (card.artist === room.auction.cards[0].artist && card.type !== "double") {
            sfxTap();
            saveRoomState(E.doubleSelfChoice(room, myId, cid, Date.now()));
          } else {
            showToast("光っているカード（同じ画家の✨ダブル以外）を選んでね");
          }
        } else if (isDoubleOffer) {
          if (card.artist === room.auction.cards[0].artist && card.type !== "double") {
            sfxTap();
            saveRoomState(E.doubleOfferChoice(room, myId, cid, Date.now()));
          } else {
            showToast("光っているカード（同じ画家の✨ダブル以外）を選んでね");
          }
        } else {
          lightboxCard = card;
          render();
        }
      });
    });

    on("btn-confirm-play", "click", () => {
      if (!selectedCardId) return;
      const cid = selectedCardId;
      selectedCardId = null;
      sfxTap();
      saveRoomState(E.playCard(room, myId, cid, Date.now()));
    });

    on("btn-zoom-selected", "click", () => {
      const me = room && room.players[myId];
      if (!me || !selectedCardId) return;
      const card = me.hand.find(c => c.id === selectedCardId);
      if (card) { lightboxCard = card; render(); }
    });

    // Featured stage card & gallery lightbox
    document.querySelectorAll("[data-zoom-card]").forEach(el => {
      el.addEventListener("click", () => {
        try {
          lightboxCard = JSON.parse(el.dataset.zoomCard);
          render();
        } catch (e) {}
      });
    });

    // Double pass
    on("btn-double-pass", "click", () => {
      if (room.phase === "double_self") saveRoomState(E.doubleSelfChoice(room, myId, null, Date.now()));
      else if (room.phase === "double_offer") saveRoomState(E.doubleOfferChoice(room, myId, null, Date.now()));
    });

    // Bid input stepper
    const bidInp = document.getElementById("inp-bid");
    if (bidInp) {
      bidInp.addEventListener("input", () => { draftBid = Number(bidInp.value); });
      on("btn-step-minus", "click", () => {
        const min = Number(bidInp.min || 0);
        const v = Math.max(min, (Number(bidInp.value) || min) - 1);
        bidInp.value = v;
        draftBid = v;
      });
      on("btn-step-plus", "click", () => {
        const max = Number(bidInp.max || 999);
        const v = Math.min(max, (Number(bidInp.value) || 0) + 1);
        bidInp.value = v;
        draftBid = v;
      });
    }

    // Quick set-bid buttons
    document.querySelectorAll("[data-set-bid]").forEach(btn => {
      btn.addEventListener("click", () => {
        const v = Number(btn.dataset.setBid);
        if (bidInp) bidInp.value = v;
        draftBid = v;
      });
    });

    // Open auction quick bid & actions
    document.querySelectorAll("[data-open-bid]").forEach(btn => {
      btn.addEventListener("click", () => {
        const v = Number(btn.dataset.openBid);
        mutateRoom(r => E.openBid(r, myId, v, Date.now()));
      });
    });
    on("btn-submit-open", "click", () => {
      const v = Number((document.getElementById("inp-bid") || {}).value);
      mutateRoom(r => E.openBid(r, myId, v, Date.now()));
    });
    on("btn-open-pass", "click", () => mutateRoom(r => E.openPass(r, myId, Date.now())));

    // Once Around actions
    on("btn-submit-once", "click", () => {
      const v = Number((document.getElementById("inp-bid") || {}).value);
      saveRoomState(E.onceBid(room, myId, v, Date.now()));
    });
    on("btn-once-pass", "click", () => saveRoomState(E.onceBid(room, myId, 0, Date.now())));

    // Hidden auction submit
    on("btn-submit-hidden", "click", () => {
      const v = Number((document.getElementById("inp-bid") || {}).value);
      sfxTap();
      mutateRoom(r => E.hiddenBid(r, myId, v, Date.now()));
    });

    // Fixed Price actions
    on("btn-submit-fixed-set", "click", () => {
      const v = Number((document.getElementById("inp-bid") || {}).value);
      saveRoomState(E.fixedSetPrice(room, myId, v, Date.now()));
    });
    on("btn-fixed-buy", "click", () => saveRoomState(E.fixedDecide(room, myId, true, Date.now())));
    on("btn-fixed-pass", "click", () => saveRoomState(E.fixedDecide(room, myId, false, Date.now())));

    // Result / Round End / Game Over
    on("btn-next-turn", "click", () => saveRoomState(E.continueAfterAuction(room)));
    on("btn-next-round", "click", () => saveRoomState(E.nextRound(room)));
    on("btn-back-lobby", "click", () => {
      if (localMode) {
        startLocalSolo(myName, room.order.length, (room.settings && room.settings.mode) || "master");
      } else {
        returnToLobby();
      }
    });

    // Modal close
    on("btn-close-modal", "click", () => {
      showRulesModal = false;
      lightboxCard = null;
      render();
    });
    on("modal-backdrop", "click", e => {
      if (e.target.id === "modal-backdrop") {
        showRulesModal = false;
        lightboxCard = null;
        render();
      }
    });
  }

  /* ---------- Topbar Static Buttons & Init ---------- */
  function init() {
    const btnRules = document.getElementById("btn-rules");
    if (btnRules) {
      btnRules.addEventListener("click", () => {
        showRulesModal = true;
        lightboxCard = null;
        render();
      });
    }
    const btnSound = document.getElementById("btn-sound");
    if (btnSound) {
      btnSound.addEventListener("click", () => {
        soundOn = !soundOn;
        localStorage.setItem(LS_SOUND, soundOn ? "1" : "0");
        if (soundOn) sfxTap();
        render();
      });
    }
    startUiTicker();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
