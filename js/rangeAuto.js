// レンジ表の自動塗り（v1.68.2〜。ユーザー指定。TODO「スタッツからレンジ表」）
// ・RFI（ポジションごと）と vsRFI（自分の席ごと）だけ。計測卓で数えた回数（stats の ro・rr・rl・oo・oc・o3）から割合を出し、
//   強い順の上から塗る。新しい数え方の機会が設定の回数（autoMin）に届くまでは、今までの数字（VPIP・PFR・3bet）から推定する
// ・傾向（Ax・pp・スーテッド・2BW・コネクタ。プレイヤーごと・場面ごと）で強い順を並べ替える：強い順の位置（組み合わせの累積の割合）に
//   多 1目盛り ×0.7・少 1目盛り ×1.4 を掛ける（重なるハンドは同じ向きなら一番強いものだけ）。どれにも入らないハンド（その他）は −(分類の合計)
// ・vsRFI は上から raise だけ・raise と call の混合・call だけ。混合のマスは半分ずつ数える（actionPercents と同じ）
//   raise だけ R・混合 M・call だけ C：R + M/2 = 3bet%、C + M/2 = cc%、M = 2 × 3bet% × 混合の量（cc が足りなければ M を減らす）
import { CELLS, combos, cellOrder, rangeKey, effectiveCells } from './range.js';
import { state, TILT_KEYS, TILT_MAX, TILT_STEP, MIX_DEF, tiltOf, autoMin, addLoadHook } from './store.js';
import { rangeMarks } from './rangeData.js';

const TOTAL = 1326;
/** 場面ごとのポジション（自動で塗る表） */
export const AUTO_POS = {
  rfi: ['EP', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB'],
  vsrfi: ['EP', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
};
export const isAutoScene = (sc) => !!AUTO_POS[sc];

// ---------- 傾向 ----------
/**
 * マスが入る傾向の分類。Ax＝A2〜AK（s・o。AA は除く）、pp＝22〜AA、s＝スーテッド、bw＝T 以上の2枚でペア以外、
 * cn＝コネクタ KQ〜54（s・o。AK・32 は除く。ユーザー指定）。どれにも入らなければ []
 */
export function cellGroups(i) {
  const r = Math.floor(i / 13), c = i % 13;
  const g = [];
  if (r !== c && (r === 0 || c === 0)) g.push('ax');
  if (r === c) g.push('pp');
  if (r < c) g.push('s');
  if (r !== c && r <= 4 && c <= 4) g.push('bw');
  if (Math.abs(r - c) === 1 && Math.min(r, c) >= 1 && Math.max(r, c) <= 10) g.push('cn');
  return g;
}
const isCn = (i) => cellGroups(i).includes('cn');
/** その他（どの分類にも入らないハンド）の値＝ −(分類の合計) */
export const otherTilt = (tilt) => -TILT_KEYS.reduce((a, k) => a + (tilt?.[k] || 0), 0);
const fac = (w) => (w > 0 ? 0.7 ** w : w < 0 ? 1.4 ** -w : 1);
/**
 * マスの係数（強い順の位置に掛ける。小さいほど強い側へ）
 * 重なるハンド（例 KQs＝スーテッド・2BW・コネクタ）は、同じ向きなら一番強いものだけ、逆向きは打ち消し合う（効きすぎないように。ユーザー OK）
 */
export function tiltFactor(i, tilt) {
  const g = cellGroups(i);
  if (!g.length) return fac(otherTilt(tilt));
  const ws = g.map((k) => tilt?.[k] || 0);
  return fac(Math.max(0, ...ws) + Math.min(0, ...ws));
}
/**
 * x が y の上位互換か：ペア同士は上のペア。ペア以外は、高いカード・低いカードとも同じか強く、スートの形が同じ（スーテッドは同じハンドのオフスートの上位互換も）
 * 例：A9o は K9o の、QTo は Q9o の、AKs は AKo の上位互換
 */
export function dominates(x, y) {
  if (x === y) return false;
  const [xr, xc] = [Math.floor(x / 13), x % 13], [yr, yc] = [Math.floor(y / 13), y % 13];
  const xp = xr === xc, yp = yr === yc;
  if (xp || yp) return xp && yp && xr < yr;
  const xs = xr < xc, ys = yr < yc;
  if (!xs && ys) return false; // オフスートはスーテッドの上位互換にならない
  const [xh, xl] = xs ? [xr, xc] : [xc, xr]; // 高いカード・低いカード（小さいほど強い）
  const [yh, yl] = ys ? [yr, yc] : [yc, yr];
  return xh <= yh && xl <= yl;
}
let domCache = null;
/** 上位互換の組（今の強い順でも上にあるものだけ。A5s が A6s より上などの例外は残す）。x → 下に来るべきマスの配列 */
function domEdges() {
  if (domCache) return domCache;
  const base = cellOrder();
  const out = Array.from({ length: CELLS }, () => []);
  // コネクタは、つながっていることに意味があるので、高いカードが違うコネクタ以外のハンド（K4s・64s など）に引っ張らせない
  // （54s が上がっても K4s・64s は上げない。65s〜KQs と、高いカードが同じハンドは上げる。AI 判断）
  const hi = (i) => Math.min(Math.floor(i / 13), i % 13);
  const skip = (x, y) => isCn(y) && !isCn(x) && hi(x) !== hi(y);
  base.forEach((x, a) => { for (let b = a + 1; b < base.length; b++) if (dominates(x, base[b]) && !skip(x, base[b])) out[x].push(base[b]); });
  domCache = out;
  return out;
}
const orderCache = new Map();
/**
 * 傾向を効かせた強い順のマス番号の並び（傾向がすべて 0 なら cellOrder と同じ）
 * 不自然な形にしないため（重み付けより優先。ユーザー指定）、上位互換のハンドより下には行かない：
 * 強い側に動いたハンドは、上位互換のハンドも同じ位置まで引き上げる（値＝自分と、自分が上位互換になるハンドの値の小さい方）
 */
export function tiltOrder(tilt) {
  const key = TILT_KEYS.map((k) => tilt?.[k] || 0).join(',');
  if (orderCache.has(key)) return orderCache.get(key);
  const base = cellOrder();
  const pos = Array(CELLS), rank = Array(CELLS);
  let cum = 0;
  base.forEach((i, k) => { pos[i] = (cum + combos(i) / 2) / TOTAL; cum += combos(i); rank[i] = k; });
  const v = Array(CELLS);
  for (const i of base) v[i] = pos[i] * tiltFactor(i, tilt);
  // 弱い方から：自分が上位互換になるハンド（今の強い順で下にあるものだけ）の値を引き継ぐ
  const edges = domEdges();
  for (let k = base.length - 1; k >= 0; k--) {
    const x = base[k];
    for (const y of edges[x]) if (v[y] < v[x]) v[x] = v[y];
  }
  const out = [...base].sort((a, b) => v[a] - v[b] || rank[a] - rank[b]);
  orderCache.set(key, out);
  return out;
}
/** 並びの中でのマスの真ん中の位置（%）。[169] */
export function midPositions(order) {
  const out = Array(CELLS).fill(0);
  let cum = 0;
  for (const i of order) { const c = (combos(i) / TOTAL) * 100; out[i] = cum + c / 2; cum += c; }
  return out;
}
/** 傾向を効かせた上位 pct% のマス（topCells と同じ数え方。境目のハンドは半分以上入るなら含める）。bottom=true で下位から */
export function topCellsTilt(pct, bottom, tilt) {
  const out = new Set();
  let cum = 0;
  const limit = (pct / 100) * TOTAL;
  const order = bottom ? [...tiltOrder(tilt)].reverse() : tiltOrder(tilt);
  for (const i of order) {
    if (cum + combos(i) / 2 > limit) break;
    cum += combos(i);
    out.add(i);
  }
  return out;
}

// ---------- 割合 ----------
const clampPct = (x) => Math.min(100, Math.max(0, x));
function sumPos(stats, list) {
  const o = { h: 0, v: 0, p: 0, to: 0, t: 0, ro: 0, rr: 0, rl: 0, oo: 0, oc: 0, o3: 0 };
  for (const pos of list) { const d = stats?.[pos]; if (d) for (const k of Object.keys(o)) o[k] += Number(d[k]) || 0; }
  return o;
}
/**
 * 数えた回数から割合を出す。min＝塗り始める回数
 * 戻り値：{ mode: 'exact'|'est'|null, n（新しい数え方の機会）, h（ハンド数）, min, RFI は raise・limp、vsRFI は three・cc（%）, hits（回数） }
 * mode null＝回数が足りない（推定もできない）
 */
export function autoRates(stats, scene, pos, min = autoMin()) {
  if (!isAutoScene(scene)) return null;
  // vsRFI の EP には UTG のストラドルの人（STR）も入れる（記録と同じ）。RFI の STR は機会がない
  const s = sumPos(stats, scene === 'vsrfi' && pos === 'EP' ? ['EP', 'STR'] : [pos]);
  if (scene === 'rfi') {
    const base = { n: s.ro, h: s.h, min };
    if (s.ro >= min) return { ...base, mode: 'exact', raise: clampPct((s.rr / s.ro) * 100), limp: clampPct((s.rl / s.ro) * 100), hits: { r: s.rr, l: s.rl } };
    // 推定：(PFR − 3bet) ÷ (ハンド数 − 前にオープンがあった回数)。リンプは分からないので 0（AI 判断）
    const den = s.h - s.to;
    if (s.h >= min && den > 0) return { ...base, mode: 'est', raise: clampPct((Math.max(0, s.p - s.t) / den) * 100), limp: 0 };
    return { ...base, mode: null };
  }
  const base = { n: s.oo, h: s.h, min };
  if (s.oo >= min) return { ...base, mode: 'exact', three: clampPct((s.o3 / s.oo) * 100), cc: clampPct((s.oc / s.oo) * 100), hits: { t: s.o3, c: s.oc } };
  // 推定：3bet＝t / to、cc＝(VPIP − PFR) / to（リンプも入るので少し多め。AI 判断）
  if (s.h >= min && s.to > 0) {
    const three = clampPct((s.t / s.to) * 100);
    return { ...base, mode: 'est', three, cc: Math.min(100 - three, clampPct((Math.max(0, s.v - s.p) / s.to) * 100)) };
  }
  return { ...base, mode: null };
}

// ---------- 塗る ----------
/** 上から塗る帯 [{ pct, bit }]。RFI＝raise・リンプ（call）、vsRFI＝raise だけ・混合・call だけ */
export function autoBands(scene, rates, tilt) {
  if (scene === 'rfi') return [{ pct: rates.raise, bit: 1 }, { pct: rates.limp, bit: 2 }];
  const m = Math.min(1, Math.max(0, tilt?.mix ?? MIX_DEF));
  const M = Math.min(2 * rates.three * m, 2 * rates.cc); // cc が足りなければ混合を減らす
  return [{ pct: rates.three - M / 2, bit: 1 }, { pct: M, bit: 3 }, { pct: rates.cc - M / 2, bit: 2 }];
}
/** 帯で塗った表（[169] の数値）。マスの真ん中が入った帯のビット（境目は topCells と同じく半分以上入るなら含める） */
export function fillBands(order, bands) {
  const mid = midPositions(order);
  const cells = Array(CELLS).fill(0);
  for (let i = 0; i < CELLS; i++) {
    let lo = 0;
    for (const b of bands) {
      const hi = lo + Math.max(0, b.pct);
      if (b.pct > 0 && mid[i] > lo && mid[i] <= hi + 1e-9) { cells[i] = b.bit; break; }
      lo = hi;
    }
  }
  return cells;
}
/**
 * プレイヤーのその表の自動の結果。{ rates, bands, tilt, cells: '169文字' | null（回数が足りない） }
 * 場面が RFI・vsRFI でなければ null
 */
export function autoFor(player, scene, pos, min = autoMin()) {
  if (!isAutoScene(scene) || !AUTO_POS[scene].includes(pos)) return null;
  const rates = autoRates(player?.stats, scene, pos, min);
  const tilt = tiltOf(player, scene);
  if (!rates.mode) return { rates, bands: null, tilt, cells: null };
  const bands = autoBands(scene, rates, tilt);
  return { rates, bands, tilt, cells: fillBands(tiltOrder(tilt), bands).join('') };
}

// ---------- ずれの判定（自分で塗った表） ----------
export const DRIFT_BAND = 10; // 境目の上下2目盛り（%）
export const DRIFT_RATE = 0.45; // 帯の中で違う割合がこれ以上なら大きい
/**
 * 自分で塗った表と自動の形のずれ。own＝実際の表（[169] の数値。前のポジションから来た分も含む）
 * raise と call それぞれ、自動の境目（帯の始まりと終わり。始まりが 0 なら終わりだけ）の上下 DRIFT_BAND% に真ん中があるマスで、
 * そのアクションの有無が自動と違うマスが半分ほどになったら大きい（ユーザー指定：境目のあたりだけで見る・2目盛りの差で半分）
 * マスは組み合わせの数で重みを付ける（%と同じ数え方）。境目がそのままずれたときは、帯の中で違う割合が「ずれ ÷ 20%」になり、
 * 2目盛り（10%）で半分ちょうどで頭打ちになる。マスの切れ目で半分を少し下回ることがあるので、DRIFT_RATE（45%）以上で大きいとする（AI 判断）
 * 戻り値 { big, parts: { 1: { n, bad }, 2: { n, bad } } }（n・bad は組み合わせの数）
 */
export function drift(own, bands, tilt) {
  const order = tiltOrder(tilt);
  const mid = midPositions(order);
  const auto = fillBands(order, bands);
  const parts = {};
  let big = false;
  for (const bit of [1, 2]) {
    let lo = 0, start = null, end = null;
    for (const b of bands) {
      const hi = lo + Math.max(0, b.pct);
      if (b.bit & bit) { if (start == null) start = lo; end = hi; }
      lo = hi;
    }
    if (start == null) continue;
    const edges = start > 0 ? [start, end] : [end];
    let n = 0, bad = 0;
    for (let i = 0; i < CELLS; i++) {
      if (!edges.some((e) => Math.abs(mid[i] - e) <= DRIFT_BAND)) continue;
      n += combos(i);
      if (!!(Number(own[i]) & bit) !== !!(auto[i] & bit)) bad += combos(i);
    }
    parts[bit] = { n, bad };
    if (n && bad >= n * DRIFT_RATE) big = true;
  }
  return { big, parts };
}

// ---------- 見たハンドから傾向を推測（v1.71.0〜。ユーザー指定。TODO「見たハンドにより、傾向を自動推測」） ----------
// 記録に入っているハンド（RFI・cc・3bet・HH。レンジ表に重ねる記録と同じ rangeMarks）が、自動の表の範囲から外れる数が一番少なくなる傾向を探す。
// スライダーを勝手に動かさず、推測した値を薄い丸で出すだけ（合わせるかどうかは使う人が決める。ユーザー指定）
// ・範囲：RFI の raise は raise の帯の中、リンプは raise＋リンプの帯の中。vsRFI の 3bet は raise だけ＋混合、call は3つの帯の中（強すぎる側は外れにしない）
// ・自動の割合が出るポジション（autoRates の mode がある）の記録だけ使う。範囲が 0% の記録は使わない（どの傾向でも外れる）
// ・外れ方は、範囲の端からの距離 d（%）で d ÷ (d + GUESS_D)（少し外れただけなら小さく、大きく外れても1つ分まで。1個目から少しずつ動くように）
// ・傾向を動かす重さ（1目盛りごとに GUESS_UP・GUESS_DOWN）と比べて一番よい値。少なめにするのは「その他」を優先（ユーザー指定）＝
//   5本を少なめに動かすのは多めの4倍の重さ（多めにすると「その他」が自動で少なめになる）。AI 判断
// ・見たハンドが少ないうちは少しずつ効かせる（ユーザー指定：1個目から）：一番合う値に n ÷ (n + GUESS_K) を掛けて目盛りに丸める。AI 判断
const GUESS_UP = 0.1, GUESS_DOWN = 0.4, GUESS_K = 5, GUESS_D = 15;
const guessCache = new Map();
/** 推測に使う見たハンド [{ pos, cell, limit（%） }] */
export function guessHands(player, scene) {
  const out = [];
  if (!isAutoScene(scene) || !player) return out;
  const tilt = tiltOf(player, scene);
  for (const pos of AUTO_POS[scene]) {
    const rates = autoRates(player.stats, scene, pos);
    if (!rates?.mode) continue;
    const b = autoBands(scene, rates, tilt).map((x) => Math.max(0, x.pct));
    const lim = scene === 'rfi' ? [b[0], b[0] + b[1]] : [b[0] + b[1], b[0] + b[1] + b[2]];
    for (const m of rangeMarks(player, scene, pos)) {
      const limit = lim[m.act];
      if (limit > 0) out.push({ pos, cell: m.cell, limit });
    }
  }
  return out;
}
/**
 * 推測した傾向 → { n（使った見たハンドの数）, tilt: { ax, pp, s, bw, cn }（少しずつ効かせた値。見たハンドがなければ null）, full（一番合う値）, miss（full で外れる数）, miss0（並のときの外れる数） }
 * 並（すべて 0）から1本ずつ、-2〜2 の目盛りで一番よい値に動かすのを、変わらなくなるまで繰り返す
 */
export function guessTilt(player, scene) {
  const hands = guessHands(player, scene);
  const n = hands.length;
  if (!n) return { n, tilt: null };
  const key = `${scene}|${hands.map((h) => `${h.cell}:${h.limit.toFixed(3)}`).join(',')}`;
  if (guessCache.has(key)) return guessCache.get(key);
  const missOf = (t) => {
    const mid = midPositions(tiltOrder(t));
    let miss = 0, loss = 0;
    for (const h of hands) { const d = mid[h.cell] - h.limit; if (d > 1e-9) { miss++; loss += d / (d + GUESS_D); } }
    return { miss, loss };
  };
  const cost = (t) => { const m = missOf(t); return m.loss + TILT_KEYS.reduce((a, k) => a + (t[k] > 0 ? t[k] * GUESS_UP : -t[k] * GUESS_DOWN), 0); };
  const steps = [];
  for (let v = -TILT_MAX; v <= TILT_MAX + 1e-9; v += TILT_STEP) steps.push(Math.round(v / TILT_STEP) * TILT_STEP);
  const t = Object.fromEntries(TILT_KEYS.map((k) => [k, 0]));
  let best = cost(t);
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (const k of TILT_KEYS) {
      const keep = t[k];
      let bv = keep;
      for (const v of steps) {
        if (v === keep) continue;
        t[k] = v;
        const c = cost(t);
        if (c < best - 1e-9) { best = c; bv = v; }
      }
      t[k] = bv;
      if (bv !== keep) moved = true;
    }
    if (!moved) break;
  }
  const w = n / (n + GUESS_K);
  const soft = Object.fromEntries(TILT_KEYS.map((k) => [k, Math.round((t[k] * w) / TILT_STEP) * TILT_STEP || 0]));
  const res = { n, tilt: soft, full: { ...t }, miss: missOf(t).miss, miss0: missOf(Object.fromEntries(TILT_KEYS.map((k) => [k, 0]))).miss };
  if (guessCache.size > 200) guessCache.clear();
  guessCache.set(key, res);
  return res;
}

// ---------- 塗り直し（v1.68.2〜。ユーザー指定：数字が変わったときに塗り直して保存する） ----------
// 表の種類：ranges に印 auto がある＝自動の表、印がない＝自分で塗った表（空でも）、表がない＝空（回数が届けば自動で塗る）
/**
 * プレイヤーの自動の表を塗り直す（自分で塗った表は触らない）。回数が足りない・塗るマスがない表は消す（空に戻す）
 * scenes＝塗り直す場面。プレイヤーの更新日時は変えない（数えたときに変わっている。設定を変えたときに更新順に並ばないように。AI 判断）
 * 変わったら true（保存は呼ぶ側）
 */
export function refreshAuto(player, scenes = Object.keys(AUTO_POS), min = autoMin()) {
  if (!player) return false;
  let changed = false;
  for (const sc of scenes) {
    if (!AUTO_POS[sc]) continue;
    for (const pos of AUTO_POS[sc]) {
      const key = rangeKey(sc, pos);
      const cur = player.ranges?.[key];
      if (cur && !cur.auto) continue; // 自分で塗った表
      const a = autoFor(player, sc, pos, min);
      const c = a?.cells && /[1-7]/.test(a.cells) ? a.cells : null;
      if (!c) { if (cur) { delete player.ranges[key]; changed = true; } continue; }
      if (cur && cur.c === c && cur.auto === a.rates.mode) continue;
      (player.ranges ||= {})[key] = { c, updatedAt: Date.now(), auto: a.rates.mode };
      changed = true;
    }
  }
  return changed;
}
/** 全員の自動の表を塗り直す（回数の設定を変えたとき・読み込んだとき） */
export function refreshAllAuto() {
  let changed = false;
  for (const p of state.players || []) if (refreshAuto(p)) changed = true;
  return changed;
}
/** 表の種類：'auto'（自動）| 'manual'（自分で塗った表。空でも）| 'empty'（表がない） */
export function tableKind(player, scene, pos) {
  const cur = player?.ranges?.[rangeKey(scene, pos)];
  return !cur ? 'empty' : cur.auto ? 'auto' : 'manual';
}
/**
 * 表の状態（レンジ表の画面のタブ・帯と、一覧の小さな図の印）：kind（auto・manual・empty）、a（自動の結果）、
 * est（推定の自動の表・推定で塗れる）、big（自分で塗った表で、自動の形と大きくずれている。前のポジションから来た分も含めて比べる）
 */
export function tableStatus(player, scene, pos) {
  const kind = tableKind(player, scene, pos);
  const a = autoFor(player, scene, pos);
  const est = kind === 'auto' ? player.ranges[rangeKey(scene, pos)].auto === 'est' : a?.rates?.mode === 'est';
  const big = kind === 'manual' && !!a?.cells && drift(effectiveCells(player, scene, pos), a.bands, a.tilt).big;
  return { kind, a, est, big };
}
/** 印：'auto'（自）| 'est'（推）| 'warn'（!）| null */
export const tableMark = (st) => (st.kind === 'auto' ? (st.est ? 'est' : 'auto') : st.big ? 'warn' : null);

/** 自分で塗った表を自動塗りに戻す（そこから自動で塗り直す）。保存は呼ぶ側 */
export function backToAuto(player, scene, pos) {
  if (player?.ranges) delete player.ranges[rangeKey(scene, pos)];
  refreshAuto(player, [scene]);
}
// 読み込んだ・置き換えたら全員を塗り直す（計算を変えた版でも自動の表をそろえるため）
addLoadHook(() => { refreshAllAuto(); });
