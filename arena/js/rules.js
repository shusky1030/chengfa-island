/*
 * ArenaRules / require('./rules')。左右以 0、1 表示。所有時間是毫秒。
 * create({game, players:[{tables,count,bonus},...], mode, shrink, seed, rng}, t)
 * 於外部時間 t 開局。可傳亂數函式 rng 或整數種子 seed。
 * tick(s,t)、pause(s,t)、resume(s,t)、stop(s,t) 原地更新並回傳 s。
 * answer(s,side,id,index,t) 提交題號與從 0 起算的選項，回傳是否受理。
 * canAnswer(s,side) 看目前可否作答。t 必須單調不減，暫停也可推進外部時間。
 * s.wall 是上次 t，now 是扣掉暫停後的時間。phase 是 countdown/play/end，
 * paused 獨立記錄。start 是倒數結束點，deadline 是整局或本回合截止點。
 * players[i] 含 deck、bonus、q（目前題目）、correct、attempts、errors、
 * streak、feedback（正誤、口訣與解答）、readyAt（下題可答時間）。
 * batch 暫存首筆答對時間 at 和兩側本批的分數 points，rope 正往右、負往左。
 * game 是 tug/tree/bomb 或班級加賽 extra。heights 為左右節數，shrink 啟用連對縮節。
 * stars 是星數，round 從 1 起，holder 是持有人，passes 是本回合傳球數，
 * fuse 是引信長度，fuseEnd 是到期時間，lastRound 記上回合結果與發生時間。
 * winner 為 0/1，平手或未決為 null。reason 是 goal/time/rounds/stopped 或 null。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./questions'));
  else root.ArenaRules = factory(root.ArenaQuestions);
})(globalThis, function (Q) {
  'use strict';
  const START = 3000, WINDOW = 30, GOOD = 320, WRONG = 1500;

  function create({ game = 'tug', players = [], mode = 'forward', shrink = true,
                    seed, rng = seed == null ? Math.random : Q.seeded(seed) } = {}, t = 0) {
    const sides = [0, 1].map(i => {
      const { tables, count, bonus = 0 } = players[i] || {};
      if (![0, 1, 2].includes(bonus)) throw new RangeError('起跑優惠須為 0～2');
      return { deck: Q.deck({ tables, count, mode }, rng), bonus, q: null,
        correct: 0, attempts: 0, errors: [], streak: 0, feedback: null, readyAt: START };
    });
    const s = { game, shrink, players: sides, wall: t, now: 0, start: START,
      phase: 'countdown', paused: false, reason: null, winner: null, batch: null,
      deadline: START + 120000, rope: sides[1].bonus - sides[0].bonus };
    if (!['tug', 'tree', 'bomb', 'extra'].includes(game)) throw new RangeError('沒有這個遊戲');
    if (game==='extra') s.deadline=START+30000;
    s.heights = sides.map(p => p.bonus);
    s.stars = [0, 0];
    s.round = 0;
    s.lastRound = null;
    if (game === 'bomb') startRound(s, START);
    else {
      give(s, 0);
      give(s, 1);
    }
    return s;
  }

  function give(s, i) {
    const other = s.players[1 - i];
    const reserved = [...other.deck.reviews];
    if (other.q) reserved.push(other.q);
    s.players[i].q = Q.next(s.players[i].deck, reserved);
  }

  function finish(s, reason, difference) {
    s.winner = difference === 0 ? null : difference > 0 ? 1 : 0;
    s.reason = reason;
    s.paused = false;
    s.phase = 'end';
  }

  function settle(s) {
    const [left, right] = s.batch.points;
    s.batch = null;
    if (s.game === 'tug') {
      s.rope += right - left;
      if (Math.abs(s.rope) >= 6) finish(s, 'goal', s.rope);
    } else {
      const change = (own, other) => Number(own > 0) - Number(s.shrink && other === 2);
      s.heights[0] = Math.max(0, s.heights[0] + change(left, right));
      s.heights[1] = Math.max(0, s.heights[1] + change(right, left));
      if (Math.max(...s.heights) >= 6) finish(s, 'goal', s.heights[1] - s.heights[0]);
    }
  }

  function hand(s, i, time) {
    s.holder = i;
    const p = s.players[i];
    s.fuse = (Math.max(6, 15 - s.passes) + p.bonus) * 1000;
    s.fuseEnd = time + s.fuse;
    // 快速換手也不能取消答錯的停頓。
    if (p.feedback && !p.feedback.ok && time < p.readyAt) return;
    p.readyAt = time;
    p.feedback = null;
    give(s, i);
  }

  function startRound(s, time) {
    s.round++;
    s.passes = 0;
    s.deadline = time + 60000;
    hand(s, (s.round - 1) % 2, time);
  }

  function endRound(s) {
    const scorer = s.fuseEnd <= s.deadline ? 1 - s.holder : null;
    if (scorer !== null) s.stars[scorer]++;
    s.lastRound = { at: s.now, scorer, holder: s.holder };
    if (Math.max(...s.stars) >= 3 || s.round === 5) {
      finish(s, Math.max(...s.stars) >= 3 ? 'goal' : 'rounds', s.stars[1] - s.stars[0]);
    } else startRound(s, s.now);
  }

  function tick(s, t) {
    if (!Number.isFinite(t) || t < s.wall) throw new RangeError('時間不可倒退');
    const dt = t - s.wall;
    s.wall = t;
    if (s.paused || s.phase === 'end') return s;
    const target = s.now + dt;
    if (target >= s.start) s.phase = 'play';
    if (s.game === 'bomb') {
      while (target >= Math.min(s.fuseEnd, s.deadline)) {
        s.now = Math.min(s.fuseEnd, s.deadline);
        endRound(s);
        if (s.phase === 'end') return s;
      }
    }
    // 30 ms 邊界仍同批。整局截止時提前結清，不再受理到點的輸入。
    if (s.batch && (target > s.batch.at + WINDOW || target >= s.deadline)) {
      s.now = Math.min(s.batch.at + WINDOW, s.deadline);
      settle(s);
      if (s.phase === 'end') return s;
    }
    s.now = Math.min(target, s.deadline);
    if (target >= s.deadline) {
      finish(s, 'time', s.game==='extra' ? s.players[1].correct-s.players[0].correct :
        s.game === 'tree' ? s.heights[1] - s.heights[0] : s.rope);
      return s;
    }
    s.players.forEach((p, i) => {
      if (p.feedback && s.now >= p.readyAt) {
        p.feedback = null;
        if (s.game !== 'bomb' || s.holder === i) give(s, i);
        else p.q = null;
      }
    });
    return s;
  }

  function canAnswer(s, i) {
    const p = s.players[i];
    return s.phase === 'play' && !s.paused && !!p?.q && !p.feedback && s.now >= p.readyAt &&
      (s.game !== 'bomb' || s.holder === i);
  }

  function answer(s, i, id, index, t) {
    tick(s, t);
    const p = s.players[i];
    if (!canAnswer(s, i) || p.q.id !== id || !Number.isInteger(index) ||
        index < 0 || index >= p.q.options.length) return false;
    const q = p.q;
    const ok = Q.grade(q, index);
    p.attempts++;
    p.streak = ok ? p.streak + 1 : 0;
    p.feedback = { ok, index, equation: q.a + ' × ' + q.b + ' = ' + q.product,
      chant: Q.chant(q.a, q.b) };
    p.readyAt = s.now + (ok ? GOOD : WRONG);
    if (!ok) {
      p.errors.push(p.feedback);
      Q.miss(p.deck, q);
    } else {
      p.correct++;
      if (s.game==='extra') return true;
      if (s.game === 'bomb') {
        s.passes++;
        hand(s, 1 - i, s.now);
        return true;
      }
      if (!s.batch) s.batch = { at: s.now, points: [0, 0] };
      s.batch.points[i] = p.streak % 3 === 0 ? 2 : 1;
    }
    return true;
  }

  function pause(s, t) {
    tick(s, t);
    if (s.phase !== 'end') s.paused = true;
    return s;
  }

  function resume(s, t) {
    tick(s, t);
    s.paused = false;
    return s;
  }

  function stop(s, t) {
    tick(s, t);
    if (s.batch) settle(s);
    if (s.phase !== 'end') finish(s, 'stopped', 0);
    return s;
  }

  return { create, tick, canAnswer, answer, pause, resume, stop };
});
