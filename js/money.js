// 収支メモの計算と記録の操作（v1.71.0〜。ユーザー指定）。画面は views/money.js。データの形は store.js の冒頭のコメント（state.money）
// ここでは commit しない（呼ぶ側で行う）
import { state, businessDay, uid, affName, shopAff, isPrivAff } from './store.js';

export const cur = () => state.money.cur;
const sum = (buys) => buys.reduce((a, b) => a + b.v, 0);
export const invested = (c) => sum(c.buys);
const copyRate = (r) => (r ? { sb: Number(r.sb) || 0, bb: Number(r.bb), ante: Number(r.ante) || 0 } : null);
export const sameRate = (a, b) => !!a && !!b && +a.sb === +b.sb && +a.bb === +b.bb && +(a.ante || 0) === +(b.ante || 0);

// ---------- デノミ（1-2 換算）。ユーザー指定 ----------
/**
 * 店の最低レートから、額に掛ける倍率を決める。最低レートの BB を 2 にそろえる（2-5 → ×0.4、5-10 → ×0.2、100-200 → ×0.01）
 * 1-1・1-3 はそのまま。100-100・100-300 のように桁だけ違うものは 1-1・1-3 にそろえる（SB を 1 に）
 */
export function denomOf(base) {
  const sb = Number(base?.sb) || 0, bb = Number(base?.bb) || 0;
  if (!(bb > 0)) return 1;
  if (sb > 0 && (bb === sb || bb === sb * 3)) return 1 / sb;
  return 2 / bb;
}
/**
 * その店の最低レート（{ rate, sure }）。手で決めたもの（money.base）→ 店舗の組と、その店で前に打ったレート・今のレートで一番小さいもの
 * sure=false：組がないので、今のレートなどから仮に決めた
 */
export function baseRate(affId, rate, own = null) {
  if (own) return { rate: own, sure: true };
  const fix = affId && state.money.base[affId];
  if (fix) return { rate: fix, sure: true };
  const sets = affId ? state.rakeSets.filter((e) => e.affId === affId).map((e) => e.rate) : [];
  const past = affId ? state.money.list.filter((r) => r.affId === affId && r.rate).map((r) => r.rate) : [];
  const all = [...sets, ...past, ...(rate ? [rate] : [])].sort((a, b) => a.bb - b.bb || a.sb - b.sb);
  return { rate: all[0] || null, sure: sets.length > 0 };
}
/** 店の最低レートを手で決める（その店の前の記録の実値も計算し直す）。店舗がなければ、この記録だけ */
export function setBaseRate(c, rate) {
  const base = { sb: Number(rate.sb) || 0, bb: Number(rate.bb) };
  if (!c.affId) { c.base = base; return; }
  state.money.base[c.affId] = base;
  for (const r of state.money.list) if (r.affId === c.affId) r.k = denomOf(base);
}

// ---------- 始める・リバイ・終わる ----------
/** 「次へ」で数えたが、まだ収支を始めていないハンドの時刻（卓の moPre） */
const pre = (t) => (Array.isArray(t.moPre) ? t.moPre : (t.moPre = []));
export const firstHandAt = (t) => pre(t)[0] ?? null;

/** 始める。前に数えたハンドのうち、始めた時刻から後のものは収支のハンド数に入れる */
export function startMoney(t, { rate, affId, at, amount, now = Date.now() }) {
  const hs = pre(t).filter((x) => x >= at);
  state.money.cur = {
    id: uid('m'), startAt: at, affId: affId || null, shop: affId ? affName(affId) : '', rate: copyRate(rate),
    buys: [{ id: uid('y'), at, v: amount }], hands: hs.length, lastAt: hs[hs.length - 1] || null,
  };
  state.money.buyBb = amount / rate.bb;
  state.money.off = null;
  t.moPre = [];
  // 卓のレートを決めておく（未設定だと、ほかの入力でレートを変えたときに卓のレートも変わってしまうため）
  if (!t.rate) { const r = state.rates.find((x) => sameRate(x, rate)); t.rate = { id: r?.id ?? null, ...copyRate(rate) }; }
  return now;
}
export function addBuy(amount, at = Date.now()) {
  const b = { id: uid('y'), at, v: amount };
  cur().buys.push(b);
  return b;
}
/** 終わったときの収支：{ net, bb, real, k, base, sure } */
export function resultOf(c, out) {
  const net = out - invested(c);
  const b = baseRate(c.affId, c.rate, c.base || null);
  const k = denomOf(b.rate);
  return { net, bb: net / c.rate.bb, real: net * k, k, base: b.rate, sure: b.sure };
}
/** 終わる（記録を残す）。残した記録を返す */
export function endMoney(out, endAt = Date.now()) {
  const c = cur();
  const r = resultOf(c, out);
  const end = Math.max(c.startAt, endAt);
  const rec = {
    id: c.id, day: businessDay(new Date(c.startAt)), startAt: c.startAt, endAt: end, mins: Math.round((end - c.startAt) / 60000),
    affId: c.affId, shop: c.affId ? affName(c.affId) || c.shop : c.shop, rate: c.rate, k: r.k, buys: c.buys, out, net: r.net, hands: c.hands,
    ...(c.from ? { from: c.from } : {}),
  };
  state.money.list.push(rec);
  state.money.cur = null;
  return rec;
}
/** レート・店舗が変わったところで区切る。start が 0 なら前の記録を終わるだけ */
export function splitMoney(out, start, { rate, affId }, now = Date.now()) {
  const rec = endMoney(out, now);
  if (start > 0) {
    state.money.cur = {
      id: uid('m'), startAt: now, affId: affId || null, shop: affId ? affName(affId) : '', rate: copyRate(rate),
      buys: [{ id: uid('y'), at: now, v: start }], hands: 0, lastAt: null, from: rec.id,
    };
  }
  return rec;
}
/** 区切らずに、最初からこのレート・店舗だったことにする */
export function fixMoney({ rate, affId }) {
  const c = cur();
  c.rate = copyRate(rate);
  if (affId) { c.affId = affId; c.shop = affName(affId); }
}

// ---------- 計測卓の「次へ」「戻る」とのつなぎ ----------
/** 自分が打っているハンドか（自分が座っていて一時離席中でない。自分を座らせていなければ全部数える） */
const playing = (t) => { const me = t.seats.find((s) => s?.kind === 'me'); return !me || !me.away; };
/** 「次へ」：収支のハンド数を足す（始めていなければ卓に時刻を残す）。戻り値は「戻る」で使う時刻（数えなければ null） */
export function noteHand(t, now) {
  if (!playing(t)) return null;
  const c = cur();
  if (c) { c.hands += 1; c.lastAt = now; return now; }
  const p = pre(t);
  const at = p.length ? Math.max(now, p[p.length - 1] + 1) : now;
  p.push(at);
  return at;
}
/** 「戻る」：noteHand の分を引く（始める前のハンド → 記録中 → 終わった記録の順に探す） */
export function unnoteHand(t, at) {
  if (!at) return;
  const k = pre(t).indexOf(at);
  if (k >= 0) { t.moPre.splice(k, 1); return; }
  const c = cur();
  const r = c && at >= c.startAt ? c : state.money.list.find((x) => x.startAt <= at && at <= x.endAt);
  if (r && r.hands > 0) r.hands -= 1;
}

// ---------- 知らせる ----------
const STALE = 2 * 3600000;
/** 最後に動きがあった時刻（ハンド・リバイ・始めた時刻） */
export const lastActive = (c) => Math.max(c.startAt, c.lastAt || 0, ...c.buys.map((b) => b.at));
/** 終わらないまま日付が変わったか（日付が変わっても、2時間以内に動きがあれば続けて打っているとみなす。AI 判断） */
export const isStale = (now = Date.now()) => {
  const c = cur();
  return !!c && businessDay(new Date(c.startAt)) !== businessDay(new Date(now)) && now - lastActive(c) > STALE;
};
/** 収支を始めずに計測を進めているか（黄色で強調する） */
export const needStart = (t, priv) => !cur() && !priv && pre(t).length > 0 && state.money.off !== businessDay();

/** 卓の店舗（プライベートは収支に使わない） */
export const moneyAff = (t) => { const a = t.shop && shopAff(t.shop.affId); return a && !isPrivAff(a) ? a.id : null; };
