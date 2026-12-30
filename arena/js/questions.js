/*
 * ArenaQuestions / require('./questions')。只操作傳入的題庫，不讀取畫面。
 * seeded(seed) → 回傳 [0,1) 的亂數函式。deck({tables, count, mode}, rng)
 * 建立單側題庫。tables 為非空左因數陣列，count 是 2/3/4，
 * mode 為 forward（選積）、reverse（選算式）或 mixed。
 * facts 是所有 {a,b,product}，byProduct 依積分組。serial 是已發題數，
 * recent 留最後三個積，reviews 是依 due 題號排列的錯題。
 * make(deck, fact, direction) 指定出題，不改題序。next(deck, blocked)
 * 發下一題，blocked 是另一側保留中的算式陣列。題目含 id、a、b、product、
 * direction、review、options（數字或算式物件）。grade(q, index) 以 0 起算。
 * miss(deck, q) 在本題答錯時呼叫一次。複習題不再排回。chant(a,b) 回傳口訣。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArenaQuestions = factory();
})(globalThis, function () {
  'use strict';

  function seeded(seed) {
    let n = seed >>> 0;
    return () => {
      n = (Math.imul(1664525, n) + 1013904223) >>> 0;
      return n / 4294967296;
    };
  }

  function deck({ tables = [2, 5, 4, 8], count = 3, mode = 'forward' } = {}, rng = Math.random) {
    if (!Array.isArray(tables) || !tables.length ||
        tables.some(a => !Number.isInteger(a) || a < 2 || a > 9) ||
        ![2, 3, 4].includes(count) || !['forward', 'reverse', 'mixed'].includes(mode)) {
      throw new RangeError('請選 2～9 的乘法、題型和選項數');
    }
    const facts = [], byProduct = new Map();
    for (const a of new Set(tables)) {
      for (let b = 1; b <= 9; b++) {
        const fact = { a, b, product: a * b };
        facts.push(fact);
        if (!byProduct.has(fact.product)) byProduct.set(fact.product, []);
        byProduct.get(fact.product).push(fact);
      }
    }
    return { facts, byProduct, mode, count, rng, serial: 0, recent: [], reviews: [] };
  }

  function draw(list, rng) {
    return list[Math.floor(rng() * list.length)];
  }

  function make(d, fact, direction) {
    const { a, b } = fact;
    const product = a * b;
    const items = [{ a, b, product }];
    // 先等機率選可行的大小名次，再從兩側由近到遠取同表倍數。
    const needed = d.count - 1;
    const radius = Math.max(2, needed);
    const below = Math.min(radius, b - 1), above = Math.min(radius, 9 - b);
    const min = Math.max(0, needed - above), max = Math.min(needed, below);
    const smaller = min + Math.floor(d.rng() * (max - min + 1));
    for (let k = b - smaller; k <= b + needed - smaller; k++) {
      if (k !== b) items.push({ a, b: k, product: a * k });
    }
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(d.rng() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    const options = direction === 'forward' ? items.map(f => f.product) : items;
    return { a, b, product, direction, options };
  }

  function next(d, blocked = []) {
    const id = ++d.serial;
    const review = d.reviews[0]?.due === id;
    // 對方當前題與待複習題都保留，避免到期的複習題剛好撞題。
    const fact = review ? d.reviews.shift() : draw(d.facts.filter(f =>
      !d.recent.includes(f.product) && !blocked.some(g => f.product === g.a * g.b)
    ), d.rng);
    const direction = review ? fact.direction : d.mode === 'mixed'
      ? (d.rng() < 0.5 ? 'forward' : 'reverse') : d.mode;
    d.recent.push(fact.a * fact.b);
    if (d.recent.length > 3) d.recent.shift();
    return { ...make(d, fact, direction), id, review };
  }

  function grade(q, index) {
    if (!Number.isInteger(index) || index < 0 || index >= q.options.length) return false;
    const v = q.options[index];
    return (q.direction === 'forward' ? v : v.a * v.b) === q.a * q.b;
  }

  function miss(d, q) {
    if (!q.review) d.reviews.push({ a: q.a, b: q.b, direction: q.direction, due: q.id + 4 });
  }

  const digits = '〇一二三四五六七八九';
  function chant(a, b) {
    const p = a * b;
    const value = p < 10 ? digits[p] :
      (p >= 20 ? digits[Math.floor(p / 10)] : '') + '十' + (p % 10 ? digits[p % 10] : '');
    return digits[a] + digits[b] + (p <= 10 ? '得' : '') + value;
  }

  return { seeded, deck, make, next, grade, miss, chant };
});
