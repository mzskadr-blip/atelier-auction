/* ==========================================================================
   アトリエ・オークション (Atelier Auction) — Pure Game Engine & CPU AI
   Works in both Browser (window.AtelierEngine) and Node.js (module.exports)
   ========================================================================== */
(function (root) {
  "use strict";

  const ARTISTS = [
    {
      id: "hokusai",
      name: "葛飾北斎",
      short: "北斎",
      en: "Hokusai",
      years: "1760–1849",
      emoji: "🌊",
      color: "#1d4ed8",
      bg: "#dbeafe",
      border: "#1e40af",
      totalCards: 12,
      tieRank: 0, // Leftmost = highest tie-breaker
      counts: { open: 3, once: 2, hidden: 2, fixed: 3, double: 2 }
    },
    {
      id: "gogh",
      name: "ファン・ゴッホ",
      short: "ゴッホ",
      en: "Van Gogh",
      years: "1853–1890",
      emoji: "🌻",
      color: "#d97706",
      bg: "#fef3c7",
      border: "#b45309",
      totalCards: 13,
      tieRank: 1,
      counts: { open: 3, once: 3, hidden: 3, fixed: 2, double: 2 }
    },
    {
      id: "monet",
      name: "クロード・モネ",
      short: "モネ",
      en: "Monet",
      years: "1840–1926",
      emoji: "🪷",
      color: "#059669",
      bg: "#d1fae5",
      border: "#047857",
      totalCards: 14,
      tieRank: 2,
      counts: { open: 3, once: 3, hidden: 3, fixed: 3, double: 2 }
    },
    {
      id: "renoir",
      name: "ルノワール",
      short: "ルノワール",
      en: "Renoir",
      years: "1841–1919",
      emoji: "🌹",
      color: "#e11d48",
      bg: "#ffe4e6",
      border: "#be123c",
      totalCards: 15,
      tieRank: 3,
      counts: { open: 4, once: 3, hidden: 3, fixed: 3, double: 2 }
    },
    {
      id: "degas",
      name: "エドガー・ドガ",
      short: "ドガ",
      en: "Degas",
      years: "1834–1917",
      emoji: "🩰",
      color: "#7c3aed",
      bg: "#ede9fe",
      border: "#6d28d9",
      totalCards: 16,
      tieRank: 4,
      counts: { open: 4, once: 3, hidden: 3, fixed: 3, double: 3 }
    }
  ];

  const ARTIST_MAP = {};
  ARTISTS.forEach(a => { ARTIST_MAP[a.id] = a; });

  const AUCTION_TYPES = {
    open:   { id: "open",   name: "公開競り",       short: "公開", icon: "📢", desc: "誰でも自由に値を吊り上げるリアルタイム競り" },
    once:   { id: "once",   name: "一巡競り",       short: "一巡", icon: "🔄", desc: "左隣から時計回りに1回ずつ入札、最後に出品者が判断" },
    hidden: { id: "hidden", name: "握り競り",       short: "握り", icon: "✊", desc: "全員が秘密裏に入札額を決め一斉公開！同額は出品者優先" },
    fixed:  { id: "fixed",  name: "値付け競り",     short: "値付", icon: "🏷️", desc: "出品者が定価を宣言。買われなければ出品者が銀行から買取" },
    double: { id: "double", name: "ダブル競り",     short: "2枚",  icon: "✨", desc: "同じ画家のカードをもう1枚重ねて2枚同時に競りにかける" }
  };

  // Deal counts per round [round1, round2, round3, round4]
  const DEAL_TABLE = {
    3: [10, 6, 6, 0],
    4: [9, 4, 4, 0],
    5: [8, 3, 3, 0]
  };

  const START_CASH = 100;
  const ROUND_BONUSES = [30, 20, 10]; // 1st, 2nd, 3rd
  const MAX_ROUNDS = 4;
  const CARDS_TO_END_ROUND = 5;

  function toArr(x) {
    if (!x) return [];
    if (Array.isArray(x)) return x.filter(v => v !== null && v !== undefined);
    return Object.keys(x).sort((a, b) => Number(a) - Number(b) || (a < b ? -1 : 1)).map(k => x[k]);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    const rand = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  /**
   * Build the exact 70-card deck.
   * Each card: { id, artist, type, artIdx }
   */
  function createDeck(rng) {
    const deck = [];
    let cid = 1;
    for (const artist of ARTISTS) {
      let artIdx = 0;
      const types = ["open", "once", "hidden", "fixed", "double"];
      for (const t of types) {
        const n = artist.counts[t];
        for (let i = 0; i < n; i++) {
          deck.push({
            id: "c" + cid++,
            artist: artist.id,
            type: t,
            artIdx: artIdx++
          });
        }
      }
    }
    return shuffle(deck, rng);
  }

  const GAHAKU_EMOJIS = ["💙", "💛", "💚", "❤️", "💜"];

  function getArtistInfo(room, artistId) {
    const base = ARTIST_MAP[artistId] || ARTISTS[0];
    if (room && room.settings && room.settings.mode === "gahaku") {
      const preset = (root.ATELIER_GAHAKU_ARTISTS && root.ATELIER_GAHAKU_ARTISTS[artistId]) || null;
      if (preset) {
        return Object.assign({}, base, {
          name: preset.name || base.name,
          short: preset.short || preset.name || base.short,
          emoji: preset.emoji || GAHAKU_EMOJIS[base.tieRank] || "🎨",
          years: preset.years || "画伯コレクション"
        });
      }
    }
    return base;
  }

  function getArtists(room) {
    return ARTISTS.map(a => getArtistInfo(room, a.id));
  }

  /**
   * Normalize Firebase room data (Firebase strips empty arrays/objects).
   */
  function normalizeRoom(r) {
    if (!r) return null;
    r.settings = Object.assign({ secretCash: true, openSec: 8, mode: "master" }, r.settings || {});
    r.players = r.players || {};
    r.order = toArr(r.order);
    r.deck = toArr(r.deck);
    r.board = r.board || {}; // board[roundNum][artistId] = 30 | 20 | 10 | 0
    r.playedCounts = r.playedCounts || {};
    r.playedHistory = toArr(r.playedHistory);
    r.log = toArr(r.log);
    for (const a of ARTISTS) {
      if (typeof r.playedCounts[a.id] !== "number") r.playedCounts[a.id] = 0;
    }
    for (const pid of Object.keys(r.players)) {
      const p = r.players[pid];
      p.hand = toArr(p.hand);
      p.bought = toArr(p.bought);
      if (typeof p.cash !== "number") p.cash = START_CASH;
    }
    if (r.auction) {
      r.auction.cards = toArr(r.auction.cards);
      r.auction.passed = r.auction.passed || {};
      r.auction.bids = r.auction.bids || {};
    }
    if (r.lastResult) {
      r.lastResult.cards = toArr(r.lastResult.cards);
      if (r.lastResult.revealedBids) {
        r.lastResult.revealedBids = toArr(r.lastResult.revealedBids);
      }
    }
    if (r.roundSummary) {
      r.roundSummary.ranking = toArr(r.roundSummary.ranking);
      r.roundSummary.payouts = toArr(r.roundSummary.payouts).map(p => {
        if (!p) return p;
        p.soldCards = toArr(p.soldCards);
        return p;
      });
    }
    return r;
  }

  function addLog(room, text) {
    room.log = toArr(room.log);
    room.log.push({ t: Date.now(), text: text });
    if (room.log.length > 40) room.log = room.log.slice(-40);
  }

  function nextPlayerIndex(order, idx) {
    return (idx + 1) % order.length;
  }

  /**
   * Find the next player (starting from startIdx) who still has cards in hand.
   * Returns -1 if nobody has any cards left.
   */
  function findNextPlayerWithCards(room, startIdx) {
    const n = room.order.length;
    for (let i = 0; i < n; i++) {
      const idx = (startIdx + i) % n;
      const pid = room.order[idx];
      if (room.players[pid] && room.players[pid].hand.length > 0) {
        return idx;
      }
    }
    return -1;
  }

  /**
   * Initialize a new game from lobby room (works identically for Master & Gahaku modes).
   */
  function startGame(room, rng) {
    const r = normalizeRoom(clone(room));
    const pids = Object.keys(r.players);
    if (pids.length < 3 || pids.length > 5) {
      throw new Error("プレイヤー人数は3〜5人である必要があります");
    }
    r.order = shuffle(pids, rng);
    r.deck = createDeck(rng);
    r.round = 1;
    r.phase = "select_card";
    r.turnIdx = 0;
    r.board = {};
    r.playedCounts = {};
    ARTISTS.forEach(a => { r.playedCounts[a.id] = 0; });
    r.playedHistory = [];
    r.auction = null;
    r.lastResult = null;
    r.roundSummary = null;
    r.log = [];

    const dealCount = DEAL_TABLE[r.order.length][0];
    for (const pid of r.order) {
      r.players[pid].cash = START_CASH;
      r.players[pid].bought = [];
      r.players[pid].hand = sortHand(r.deck.splice(0, dealCount));
    }
    const modeLabel = r.settings.mode === "gahaku" ? "🖍️ 新人画伯モード第1シーズン" : "🎨 有名画家モード第1シーズン";
    addLog(r, modeLabel + "開幕！各自に" + dealCount + "枚配られました。");
    return r;
  }

  function sortHand(hand) {
    const typeOrder = { open: 0, once: 1, hidden: 2, fixed: 3, double: 4 };
    return hand.slice().sort((a, b) => {
      const da = ARTIST_MAP[a.artist].tieRank - ARTIST_MAP[b.artist].tieRank;
      if (da !== 0) return da;
      return typeOrder[a.type] - typeOrder[b.type];
    });
  }

  /**
   * Get historical cumulative bonus for an artist from previous rounds (before currentRound).
   */
  function getPastCumulativeValue(room, artistId, upToRoundExclusive) {
    let sum = 0;
    for (let rd = 1; rd < upToRoundExclusive; rd++) {
      const row = room.board && room.board[rd];
      if (row && typeof row[artistId] === "number") {
        sum += row[artistId];
      }
    }
    return sum;
  }

  /**
   * Compute current round rankings based on playedCounts.
   * Returns array of { artistId, count, rank (1..5), roundBonus (30/20/10/0), payoutPerCard }
   */
  function computeRoundValuation(room) {
    const counts = ARTISTS.map(a => ({
      artistId: a.id,
      count: (room.playedCounts && room.playedCounts[a.id]) || 0,
      tieRank: a.tieRank
    }));
    counts.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tieRank - b.tieRank;
    });

    const results = {};
    const ranking = [];
    let awardIdx = 0;
    for (let i = 0; i < counts.length; i++) {
      const item = counts[i];
      let bonus = 0;
      if (item.count > 0 && awardIdx < ROUND_BONUSES.length) {
        bonus = ROUND_BONUSES[awardIdx];
        awardIdx++;
      }
      const past = getPastCumulativeValue(room, item.artistId, room.round);
      const payoutPerCard = bonus > 0 ? (past + bonus) : 0;
      const entry = {
        artistId: item.artistId,
        count: item.count,
        rank: i + 1,
        roundBonus: bonus,
        pastBonus: past,
        payoutPerCard: payoutPerCard
      };
      results[item.artistId] = entry;
      ranking.push(entry);
    }
    return { ranking: ranking, byArtist: results };
  }

  /**
   * Finish the current round: calculate values, pay out all bought paintings, store roundSummary.
   */
  function finishRound(room, triggerInfo) {
    const r = normalizeRoom(clone(room));
    const val = computeRoundValuation(r);
    r.board[r.round] = {};
    for (const a of ARTISTS) {
      r.board[r.round][a.id] = val.byArtist[a.id].roundBonus;
    }

    const playerPayouts = [];
    for (const pid of r.order) {
      const p = r.players[pid];
      let earned = 0;
      const soldCards = [];
      for (const c of p.bought) {
        const unit = val.byArtist[c.artist].payoutPerCard;
        earned += unit;
        soldCards.push({ card: c, value: unit });
      }
      p.cash += earned;
      p.bought = [];
      playerPayouts.push({
        pid: pid,
        name: p.name,
        earned: earned,
        cashAfter: p.cash,
        soldCards: soldCards
      });
    }

    r.auction = null;
    r.lastResult = null;
    r.phase = "round_end";
    r.roundSummary = {
      round: r.round,
      trigger: triggerInfo || "シーズン終了",
      ranking: val.ranking,
      payouts: playerPayouts
    };
    addLog(r, "🔔 第" + r.round + "シーズン終了！" + (triggerInfo || ""));
    return r;
  }

  /**
   * Advance from round_end to next round (or game_over after Round 4).
   */
  function nextRound(room) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "round_end") return r;
    if (r.round >= MAX_ROUNDS) {
      r.phase = "game_over";
      r.roundSummary = null;
      addLog(r, "🏆 全4シーズン完結！最終結果発表！");
      return r;
    }
    r.round += 1;
    r.playedCounts = {};
    ARTISTS.forEach(a => { r.playedCounts[a.id] = 0; });
    r.playedHistory = [];
    r.roundSummary = null;
    r.lastResult = null;
    r.auction = null;

    const dealCount = DEAL_TABLE[r.order.length][r.round - 1] || 0;
    if (dealCount > 0) {
      for (const pid of r.order) {
        const extra = r.deck.splice(0, dealCount);
        r.players[pid].hand = sortHand(r.players[pid].hand.concat(extra));
      }
    }

    // Next turn starts with player to the left of whoever played the round-ending card (already stored in nextTurnIdx)
    const startIdx = typeof r.nextTurnIdx === "number" ? r.nextTurnIdx : 0;
    const activeIdx = findNextPlayerWithCards(r, startIdx);
    if (activeIdx === -1) {
      return finishRound(r, "全員の手札がありません");
    }
    r.turnIdx = activeIdx;
    r.phase = "select_card";
    addLog(r, "🎨 第" + r.round + "シーズン開始！" + (dealCount > 0 ? "各自に" + dealCount + "枚追加配布。" : "残りの手札で最終決戦！"));
    return r;
  }

  /**
   * Helper: start an auction of type `auctionType` for `cards` (1 or 2 cards) with `auctioneerId`.
   */
  function beginAuction(r, auctionType, cards, auctioneerId, nowMs) {
    const now = nowMs || Date.now();
    const aucIdx = r.order.indexOf(auctioneerId);
    const firstBidderIdx = nextPlayerIndex(r.order, aucIdx);

    if (auctionType === "open") {
      const openSec = (r.settings && r.settings.openSec) || 8;
      r.phase = "auction_open";
      r.auction = {
        type: "open",
        cards: cards,
        auctioneer: auctioneerId,
        highBid: 0,
        highBidder: null,
        passed: {},
        startedAt: now,
        endAt: now + openSec * 1000
      };
    } else if (auctionType === "once") {
      r.phase = "auction_once";
      r.auction = {
        type: "once",
        cards: cards,
        auctioneer: auctioneerId,
        highBid: 0,
        highBidder: null,
        currentBidderIdx: firstBidderIdx,
        passed: {},
        turnsTaken: 0
      };
    } else if (auctionType === "hidden") {
      r.phase = "auction_hidden";
      r.auction = {
        type: "hidden",
        cards: cards,
        auctioneer: auctioneerId,
        bids: {}
      };
    } else if (auctionType === "fixed") {
      r.phase = "auction_fixed_set";
      r.auction = {
        type: "fixed",
        cards: cards,
        auctioneer: auctioneerId,
        fixedPrice: null,
        currentBidderIdx: firstBidderIdx,
        passed: {}
      };
    }
    return r;
  }

  /**
   * Active player plays a card from their hand in phase `select_card`.
   */
  function playCard(room, pid, cardId, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "select_card") return r;
    const activePid = r.order[r.turnIdx];
    if (pid !== activePid) return r;

    const p = r.players[pid];
    const cIdx = p.hand.findIndex(c => c.id === cardId);
    if (cIdx === -1) return r;
    const card = p.hand.splice(cIdx, 1)[0];

    r.playedCounts[card.artist] = (r.playedCounts[card.artist] || 0) + 1;
    r.playedHistory.push({ card: card, by: pid, round: r.round });
    r.nextTurnIdx = nextPlayerIndex(r.order, r.turnIdx);

    const aName = getArtistInfo(r, card.artist).name;

    // 5th card of this artist ends round immediately (no auction!)
    if (r.playedCounts[card.artist] >= CARDS_TO_END_ROUND) {
      return finishRound(r, p.name + "が" + aName + "の5枚目を出品！");
    }

    if (card.type === "double") {
      const hasSecond = p.hand.some(c => c.artist === card.artist && c.type !== "double");
      addLog(r, "✨ " + p.name + "が" + aName + "のダブル競りを出品！");
      r.auction = {
        type: "double",
        cards: [card],
        originalPlayer: pid,
        auctioneer: pid,
        offerIdx: r.turnIdx
      };
      if (hasSecond) {
        r.phase = "double_self";
        return r;
      } else {
        // Skip directly to offering other players
        return advanceDoubleOffer(r, nextPlayerIndex(r.order, r.turnIdx), nowMs);
      }
    }

    addLog(r, AUCTION_TYPES[card.type].icon + " " + p.name + "が" + aName + "（" + AUCTION_TYPES[card.type].name + "）を出品");
    return beginAuction(r, card.type, [card], pid, nowMs);
  }

  /**
   * Double auction: original player either pairs a 2nd non-double card of same artist, or passes to others.
   */
  function doubleSelfChoice(room, pid, secondCardId, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "double_self" || !r.auction || r.auction.originalPlayer !== pid) return r;
    const firstCard = r.auction.cards[0];

    if (!secondCardId) {
      addLog(r, r.players[pid].name + "は2枚目を出さず、他プレイヤーへ回しました。");
      return advanceDoubleOffer(r, nextPlayerIndex(r.order, r.turnIdx), nowMs);
    }

    const p = r.players[pid];
    const cIdx = p.hand.findIndex(c => c.id === secondCardId && c.artist === firstCard.artist && c.type !== "double");
    if (cIdx === -1) return r;
    const card2 = p.hand.splice(cIdx, 1)[0];

    r.playedCounts[card2.artist] = (r.playedCounts[card2.artist] || 0) + 1;
    r.playedHistory.push({ card: card2, by: pid, round: r.round });
    r.nextTurnIdx = nextPlayerIndex(r.order, r.turnIdx);

    if (r.playedCounts[card2.artist] >= CARDS_TO_END_ROUND) {
      return finishRound(r, p.name + "がダブルで" + getArtistInfo(r, card2.artist).name + "の5枚目を出品！");
    }

    addLog(r, "✨ " + p.name + "が2枚目を重ねて" + AUCTION_TYPES[card2.type].name + "（2枚セット）！");
    return beginAuction(r, card2.type, [firstCard, card2], pid, nowMs);
  }

  /**
   * Advance clockwise through other players looking for someone who can/will offer a 2nd card.
   */
  function advanceDoubleOffer(r, checkIdx, nowMs) {
    const origIdx = r.order.indexOf(r.auction.originalPlayer);
    const artistId = r.auction.cards[0].artist;
    let idx = checkIdx;

    while (idx !== origIdx) {
      const pid = r.order[idx];
      const hasMatching = r.players[pid].hand.some(c => c.artist === artistId && c.type !== "double");
      if (hasMatching) {
        r.phase = "double_offer";
        r.auction.offerIdx = idx;
        return r;
      }
      idx = nextPlayerIndex(r.order, idx);
    }

    // Nobody offered a 2nd card -> original player gets the 1 double card for FREE!
    const origPid = r.auction.originalPlayer;
    const card = r.auction.cards[0];
    r.players[origPid].bought.push(card);
    const aName = getArtistInfo(r, card.artist).name;
    addLog(r, "🎁 2枚目が出なかったため、" + r.players[origPid].name + "が" + aName + "を無料で獲得！");
    r.lastResult = {
      cards: [card],
      auctionType: "double",
      auctioneer: origPid,
      winner: origPid,
      price: 0,
      paidTo: "free",
      note: "誰も2枚目を出さなかったため無料獲得！",
      at: nowMs || Date.now()
    };
    r.auction = null;
    r.phase = "auction_result";
    return r;
  }

  /**
   * Double auction offer phase: offered player pairs a 2nd card (becoming new auctioneer) or passes.
   */
  function doubleOfferChoice(room, pid, secondCardId, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "double_offer" || !r.auction) return r;
    if (r.order[r.auction.offerIdx] !== pid) return r;
    const firstCard = r.auction.cards[0];

    if (!secondCardId) {
      return advanceDoubleOffer(r, nextPlayerIndex(r.order, r.auction.offerIdx), nowMs);
    }

    const p = r.players[pid];
    const cIdx = p.hand.findIndex(c => c.id === secondCardId && c.artist === firstCard.artist && c.type !== "double");
    if (cIdx === -1) return r;
    const card2 = p.hand.splice(cIdx, 1)[0];

    r.playedCounts[card2.artist] = (r.playedCounts[card2.artist] || 0) + 1;
    r.playedHistory.push({ card: card2, by: pid, round: r.round });
    // New auctioneer is pid -> next turn goes to left of pid!
    const newAucIdx = r.order.indexOf(pid);
    r.nextTurnIdx = nextPlayerIndex(r.order, newAucIdx);

    if (r.playedCounts[card2.artist] >= CARDS_TO_END_ROUND) {
      return finishRound(r, p.name + "が2枚目を重ねて" + getArtistInfo(r, card2.artist).name + "の5枚目に到達！");
    }

    addLog(r, "✨ " + p.name + "が2枚目を提供して新出品者に！" + AUCTION_TYPES[card2.type].name + "（2枚セット）！");
    return beginAuction(r, card2.type, [firstCard, card2], pid, nowMs);
  }

  /**
   * Settle an auction with a winner and price.
   */
  function settleAuction(r, winnerId, price, extraMeta, nowMs) {
    const auc = r.auction;
    const cards = auc.cards;
    const auctioneerId = auc.auctioneer;
    const finalWinner = winnerId || auctioneerId;
    const finalPrice = Math.max(0, Math.min(price || 0, r.players[finalWinner].cash));

    let paidTo = "free";
    if (finalPrice > 0) {
      r.players[finalWinner].cash -= finalPrice;
      if (finalWinner === auctioneerId) {
        paidTo = "bank";
      } else {
        r.players[auctioneerId].cash += finalPrice;
        paidTo = auctioneerId;
      }
    }

    for (const c of cards) {
      r.players[finalWinner].bought.push(c);
    }

    const aName = getArtistInfo(r, cards[0].artist).name + (cards.length > 1 ? "×2枚" : "");
    const wName = r.players[finalWinner].name;
    if (finalPrice === 0) {
      addLog(r, "🔨 " + wName + "が" + aName + "を 0万（無料）で獲得！");
    } else if (paidTo === "bank") {
      addLog(r, "🔨 " + wName + "（出品者）が" + aName + "を " + finalPrice + "万で買い取り（銀行へ支払）");
    } else {
      addLog(r, "🔨 " + wName + "が" + aName + "を " + finalPrice + "万で落札！（" + r.players[auctioneerId].name + "へ支払）");
    }

    r.lastResult = Object.assign({
      cards: cards,
      auctionType: auc.type,
      auctioneer: auctioneerId,
      winner: finalWinner,
      price: finalPrice,
      paidTo: paidTo,
      at: nowMs || Date.now()
    }, extraMeta || {});
    r.auction = null;
    r.phase = "auction_result";
    return r;
  }

  /**
   * Open Auction: bid or pass.
   */
  function openBid(room, pid, amount, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_open" || !r.auction) return r;
    const p = r.players[pid];
    if (!p) return r;
    const bid = Math.floor(Number(amount));
    if (!Number.isFinite(bid) || bid <= r.auction.highBid || bid > p.cash) return r;
    if (r.auction.highBidder === pid) return r;

    const now = nowMs || Date.now();
    const openSec = (r.settings && r.settings.openSec) || 8;
    r.auction.highBid = bid;
    r.auction.highBidder = pid;
    // Anyone who had passed stays passed? No — if a player passed, keep them passed so auctions end cleanly,
    // UNLESS the bidder themselves wasn't passed. Delete bidder from passed just in case.
    delete r.auction.passed[pid];
    r.auction.endAt = now + openSec * 1000;

    // If everyone else has already passed, settle immediately!
    const othersActive = r.order.filter(id => id !== pid && !r.auction.passed[id]);
    if (othersActive.length === 0) {
      return settleAuction(r, pid, bid, null, now);
    }
    return r;
  }

  function openPass(room, pid, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_open" || !r.auction) return r;
    if (r.auction.highBidder === pid) return r; // High bidder doesn't pass on themselves
    r.auction.passed[pid] = true;

    const active = r.order.filter(id => !r.auction.passed[id]);
    if (r.auction.highBidder && active.length <= 1) {
      return settleAuction(r, r.auction.highBidder, r.auction.highBid, null, nowMs);
    }
    if (!r.auction.highBidder && active.length === 0) {
      return settleAuction(r, r.auction.auctioneer, 0, { note: "全員パスのため出品者が無料獲得" }, nowMs);
    }
    return r;
  }

  function openTimeout(room, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_open" || !r.auction) return r;
    if (r.auction.highBidder) {
      return settleAuction(r, r.auction.highBidder, r.auction.highBid, null, nowMs);
    }
    return settleAuction(r, r.auction.auctioneer, 0, { note: "入札なしのため出品者が無料獲得" }, nowMs);
  }

  /**
   * Once Around Auction: current bidder bids (> highBid) or passes (amount = 0 / null).
   */
  function onceBid(room, pid, amount, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_once" || !r.auction) return r;
    const expectedPid = r.order[r.auction.currentBidderIdx];
    if (pid !== expectedPid) return r;

    const p = r.players[pid];
    const bid = amount ? Math.floor(Number(amount)) : 0;
    const isAuctioneer = (pid === r.auction.auctioneer);

    if (bid > 0) {
      if (bid <= r.auction.highBid || bid > p.cash) return r;
      r.auction.highBid = bid;
      r.auction.highBidder = pid;
    } else {
      r.auction.passed[pid] = true;
    }

    r.auction.turnsTaken = (r.auction.turnsTaken || 0) + 1;
    if (isAuctioneer || r.auction.turnsTaken >= r.order.length) {
      if (r.auction.highBidder) {
        return settleAuction(r, r.auction.highBidder, r.auction.highBid, null, nowMs);
      }
      return settleAuction(r, r.auction.auctioneer, 0, { note: "全員パスのため出品者が無料獲得" }, nowMs);
    }

    r.auction.currentBidderIdx = nextPlayerIndex(r.order, r.auction.currentBidderIdx);
    return r;
  }

  /**
   * Hidden (Sealed Bid) Auction: each player submits 0..cash.
   * When all players have submitted, resolve immediately!
   * Tie-break: clockwise starting with the auctioneer.
   */
  function hiddenBid(room, pid, amount, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_hidden" || !r.auction) return r;
    const p = r.players[pid];
    if (!p) return r;
    if (typeof r.auction.bids[pid] === "number") return r;

    const bid = Math.max(0, Math.min(Math.floor(Number(amount) || 0), p.cash));
    r.auction.bids[pid] = bid;

    const allIn = r.order.every(id => typeof r.auction.bids[id] === "number");
    if (!allIn) return r;

    // Resolve tie-break starting from auctioneer clockwise
    const aucIdx = r.order.indexOf(r.auction.auctioneer);
    let bestPid = r.auction.auctioneer;
    let bestBid = -1;
    const revealed = [];
    for (let i = 0; i < r.order.length; i++) {
      const id = r.order[(aucIdx + i) % r.order.length];
      const b = r.auction.bids[id];
      revealed.push({ pid: id, name: r.players[id].name, bid: b });
      if (b > bestBid) {
        bestBid = b;
        bestPid = id;
      }
    }

    return settleAuction(r, bestPid, bestBid, { revealedBids: revealed }, nowMs);
  }

  /**
   * Fixed Price Auction: step 1 — auctioneer sets fixed price (0..cash).
   */
  function fixedSetPrice(room, pid, price, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_fixed_set" || !r.auction) return r;
    if (pid !== r.auction.auctioneer) return r;
    const p = r.players[pid];
    const val = Math.max(0, Math.min(Math.floor(Number(price) || 0), p.cash));
    r.auction.fixedPrice = val;
    r.phase = "auction_fixed_buy";
    const aucIdx = r.order.indexOf(pid);
    r.auction.currentBidderIdx = nextPlayerIndex(r.order, aucIdx);
    addLog(r, "🏷️ " + p.name + "が定価 " + val + "万 を提示！");
    return r;
  }

  /**
   * Fixed Price Auction: step 2 — clockwise other players choose buy (true) or pass (false).
   */
  function fixedDecide(room, pid, buy, nowMs) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_fixed_buy" || !r.auction) return r;
    if (r.order[r.auction.currentBidderIdx] !== pid) return r;

    const price = r.auction.fixedPrice;
    const p = r.players[pid];

    if (buy && p.cash >= price) {
      return settleAuction(r, pid, price, null, nowMs);
    }

    r.auction.passed[pid] = true;
    const nextIdx = nextPlayerIndex(r.order, r.auction.currentBidderIdx);
    if (r.order[nextIdx] === r.auction.auctioneer) {
      // Everyone passed -> auctioneer MUST buy from bank at fixed price!
      return settleAuction(
        r,
        r.auction.auctioneer,
        price,
        { note: "誰も購入しなかったため、出品者が定価で買い取り！" },
        nowMs
      );
    }
    r.auction.currentBidderIdx = nextIdx;
    return r;
  }

  /**
   * Move from `auction_result` to the next player's turn (or round_end if all hands empty).
   */
  function continueAfterAuction(room) {
    const r = normalizeRoom(clone(room));
    if (r.phase !== "auction_result") return r;
    r.lastResult = null;
    const startIdx = typeof r.nextTurnIdx === "number" ? r.nextTurnIdx : 0;
    const activeIdx = findNextPlayerWithCards(r, startIdx);
    if (activeIdx === -1) {
      return finishRound(r, "全員の手札がなくなりました！");
    }
    r.turnIdx = activeIdx;
    r.phase = "select_card";
    return r;
  }

  /* ========================================================================
     Smart CPU Bot AI
     ======================================================================== */

  /**
   * Estimate the expected end-of-round payout value of 1 painting of `artistId`
   * from the perspective of player `pid`.
   */
  function estimateArtistValue(room, pid, artistId) {
    const p = room.players[pid];
    const handCount = {};
    ARTISTS.forEach(a => { handCount[a.id] = 0; });
    if (p && p.hand) {
      p.hand.forEach(c => { handCount[c.artist] = (handCount[c.artist] || 0) + 1; });
    }

    // Estimate final count scores: played count * 1.4 + own hand count * 0.55 + base popularity
    const scores = ARTISTS.map(a => {
      const played = (room.playedCounts && room.playedCounts[a.id]) || 0;
      const past = getPastCumulativeValue(room, a.id, room.round);
      const pastMomentum = past > 0 ? 0.65 : 0;
      const score = played * 1.5 + handCount[a.id] * 0.5 + pastMomentum + (4 - a.tieRank) * 0.08;
      return { id: a.id, played: played, past: past, score: score, tieRank: a.tieRank };
    });
    scores.sort((a, b) => b.score - a.score || a.tieRank - b.tieRank);

    const rankIdx = scores.findIndex(s => s.id === artistId);
    const target = scores[rankIdx];
    const maxPlayed = Math.max.apply(null, scores.map(s => s.played));
    // Early in round (maxPlayed <= 1), values are uncertain -> blend expectations
    let expectedBonus = 0;
    if (rankIdx === 0) expectedBonus = maxPlayed >= 3 ? 28 : 24;
    else if (rankIdx === 1) expectedBonus = maxPlayed >= 3 ? 20 : 18;
    else if (rankIdx === 2) expectedBonus = maxPlayed >= 3 ? 11 : 12;
    else if (rankIdx === 3) expectedBonus = maxPlayed >= 3 ? 3 : 7;
    else expectedBonus = maxPlayed >= 3 ? 1 : 4;

    const top3Prob = rankIdx <= 1 ? 0.85 : rankIdx === 2 ? 0.62 : rankIdx === 3 ? 0.25 : 0.1;
    const expectedTotal = expectedBonus + target.past * top3Prob;
    return Math.round(expectedTotal);
  }

  /**
   * Compute CPU max willingness-to-pay for `cards` given whether CPU is the auctioneer.
   */
  function cpuMaxBid(room, pid, cards, rng) {
    const rand = rng || Math.random;
    const p = room.players[pid];
    if (!p || !cards || cards.length === 0) return 0;
    const artistId = cards[0].artist;
    const isAuctioneer = room.auction && room.auction.auctioneer === pid;
    const unitVal = estimateArtistValue(room, pid, artistId);
    const lotVal = unitVal * cards.length;
    // Buying from someone else: want a profit margin (bid up to ~70-88% of expected value)
    // Buying own auction: paying bank AND losing incoming cash, so fair break-even is ~45-55% of value
    const factor = isAuctioneer ? (0.42 + rand() * 0.16) : (0.68 + rand() * 0.22);
    const raw = Math.floor(lotVal * factor);
    return Math.max(0, Math.min(raw, p.cash));
  }

  /**
   * CPU chooses a card to play during `select_card`.
   */
  function cpuChooseCard(room, pid, rng) {
    const rand = rng || Math.random;
    const p = room.players[pid];
    if (!p || !p.hand || p.hand.length === 0) return null;

    let bestCard = p.hand[0];
    let bestScore = -999;

    for (const c of p.hand) {
      const played = (room.playedCounts && room.playedCounts[c.artist]) || 0;
      const val = estimateArtistValue(room, pid, c.artist);
      let score = val + rand() * 6;

      // If playing 5th card: great if we own paintings of top artists, bad if we own none
      if (played === 4) {
        const myBoughtValue = p.bought.reduce((acc, b) => acc + estimateArtistValue(room, pid, b.artist), 0);
        score = myBoughtValue > 25 ? (80 + rand() * 10) : (5 + rand() * 5);
      } else if (c.type === "double") {
        const hasPartner = p.hand.some(x => x.id !== c.id && x.artist === c.artist && x.type !== "double");
        score += hasPartner ? 12 : -5;
      } else if (c.type === "fixed") {
        score += 3;
      }

      // Bonus if we already hold bought paintings of this artist (pump their rank!)
      const ownedOfArtist = p.bought.filter(b => b.artist === c.artist).length;
      score += ownedOfArtist * 8;

      if (score > bestScore) {
        bestScore = score;
        bestCard = c;
      }
    }
    return bestCard.id;
  }

  /**
   * Execute one CPU step if a CPU needs to act in the current phase.
   * Returns { changed: boolean, room: updatedRoom }.
   */
  function stepCpu(room, nowMs, rng) {
    const r = normalizeRoom(room);
    const rand = rng || Math.random;
    const now = nowMs || Date.now();

    if (r.phase === "select_card") {
      const pid = r.order[r.turnIdx];
      if (r.players[pid] && r.players[pid].isCpu) {
        const cid = cpuChooseCard(r, pid, rand);
        if (cid) return { changed: true, room: playCard(r, pid, cid, now) };
      }
      return { changed: false, room: r };
    }

    if (r.phase === "double_self" && r.auction) {
      const pid = r.auction.originalPlayer;
      if (r.players[pid] && r.players[pid].isCpu) {
        const artistId = r.auction.cards[0].artist;
        const partners = r.players[pid].hand.filter(c => c.artist === artistId && c.type !== "double");
        if (partners.length > 0 && rand() < 0.85) {
          return { changed: true, room: doubleSelfChoice(r, pid, partners[0].id, now) };
        }
        return { changed: true, room: doubleSelfChoice(r, pid, null, now) };
      }
      return { changed: false, room: r };
    }

    if (r.phase === "double_offer" && r.auction) {
      const pid = r.order[r.auction.offerIdx];
      if (r.players[pid] && r.players[pid].isCpu) {
        const artistId = r.auction.cards[0].artist;
        const partners = r.players[pid].hand.filter(c => c.artist === artistId && c.type !== "double");
        const val = estimateArtistValue(r, pid, artistId);
        if (partners.length > 0 && (val >= 14 || rand() < 0.65)) {
          return { changed: true, room: doubleOfferChoice(r, pid, partners[0].id, now) };
        }
        return { changed: true, room: doubleOfferChoice(r, pid, null, now) };
      }
      return { changed: false, room: r };
    }

    if (r.phase === "auction_fixed_set" && r.auction) {
      const pid = r.auction.auctioneer;
      if (r.players[pid] && r.players[pid].isCpu) {
        const val = estimateArtistValue(r, pid, r.auction.cards[0].artist) * r.auction.cards.length;
        const target = Math.max(1, Math.min(r.players[pid].cash, Math.round(val * (0.68 + rand() * 0.22))));
        return { changed: true, room: fixedSetPrice(r, pid, target, now) };
      }
      return { changed: false, room: r };
    }

    if (r.phase === "auction_fixed_buy" && r.auction) {
      const pid = r.order[r.auction.currentBidderIdx];
      if (r.players[pid] && r.players[pid].isCpu) {
        const maxWilling = cpuMaxBid(r, pid, r.auction.cards, rand);
        const price = r.auction.fixedPrice;
        const willBuy = price <= maxWilling && r.players[pid].cash >= price;
        return { changed: true, room: fixedDecide(r, pid, willBuy, now) };
      }
      return { changed: false, room: r };
    }

    if (r.phase === "auction_once" && r.auction) {
      const pid = r.order[r.auction.currentBidderIdx];
      if (r.players[pid] && r.players[pid].isCpu) {
        const maxWilling = cpuMaxBid(r, pid, r.auction.cards, rand);
        const minNext = r.auction.highBid + 1;
        if (maxWilling >= minNext && r.players[pid].cash >= minNext) {
          // Smart increment: bid near optimal if last, else moderate bump
          const isLast = pid === r.auction.auctioneer;
          const bump = isLast ? minNext : Math.min(maxWilling, minNext + Math.floor(rand() * Math.max(1, Math.floor((maxWilling - minNext) * 0.5))));
          return { changed: true, room: onceBid(r, pid, bump, now) };
        }
        return { changed: true, room: onceBid(r, pid, 0, now) };
      }
      return { changed: false, room: r };
    }

    if (r.phase === "auction_hidden" && r.auction) {
      for (const pid of r.order) {
        if (r.players[pid] && r.players[pid].isCpu && typeof r.auction.bids[pid] !== "number") {
          const maxWilling = cpuMaxBid(r, pid, r.auction.cards, rand);
          const bid = Math.max(0, Math.min(r.players[pid].cash, Math.round(maxWilling * (0.75 + rand() * 0.25))));
          return { changed: true, room: hiddenBid(r, pid, bid, now) };
        }
      }
      return { changed: false, room: r };
    }

    if (r.phase === "auction_open" && r.auction) {
      // Pick one eligible CPU who hasn't passed and isn't highBidder
      const cpus = r.order.filter(pid =>
        r.players[pid] && r.players[pid].isCpu &&
        !r.auction.passed[pid] &&
        r.auction.highBidder !== pid
      );
      if (cpus.length > 0) {
        const pid = cpus[Math.floor(rand() * cpus.length)];
        const maxWilling = cpuMaxBid(r, pid, r.auction.cards, rand);
        const minNext = r.auction.highBid + 1;
        if (maxWilling >= minNext && r.players[pid].cash >= minNext) {
          const step = maxWilling - minNext >= 8 ? (rand() < 0.5 ? 5 : 3) : (maxWilling - minNext >= 3 ? 2 : 1);
          const bid = Math.min(maxWilling, r.auction.highBid + step);
          return { changed: true, room: openBid(r, pid, bid, now) };
        } else {
          return { changed: true, room: openPass(r, pid, now) };
        }
      }
      return { changed: false, room: r };
    }

    return { changed: false, room: r };
  }

  const api = {
    ARTISTS: ARTISTS,
    ARTIST_MAP: ARTIST_MAP,
    GAHAKU_EMOJIS: GAHAKU_EMOJIS,
    AUCTION_TYPES: AUCTION_TYPES,
    DEAL_TABLE: DEAL_TABLE,
    START_CASH: START_CASH,
    ROUND_BONUSES: ROUND_BONUSES,
    MAX_ROUNDS: MAX_ROUNDS,
    CARDS_TO_END_ROUND: CARDS_TO_END_ROUND,
    toArr: toArr,
    createDeck: createDeck,
    getArtistInfo: getArtistInfo,
    getArtists: getArtists,
    normalizeRoom: normalizeRoom,
    startGame: startGame,
    sortHand: sortHand,
    getPastCumulativeValue: getPastCumulativeValue,
    computeRoundValuation: computeRoundValuation,
    playCard: playCard,
    doubleSelfChoice: doubleSelfChoice,
    doubleOfferChoice: doubleOfferChoice,
    openBid: openBid,
    openPass: openPass,
    openTimeout: openTimeout,
    onceBid: onceBid,
    hiddenBid: hiddenBid,
    fixedSetPrice: fixedSetPrice,
    fixedDecide: fixedDecide,
    continueAfterAuction: continueAfterAuction,
    nextRound: nextRound,
    estimateArtistValue: estimateArtistValue,
    cpuMaxBid: cpuMaxBid,
    cpuChooseCard: cpuChooseCard,
    stepCpu: stepCpu
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.AtelierEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
