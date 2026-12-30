// 収支メモの画面（v1.71.0〜。ユーザー指定）：計測卓の上の帯のボタン・始める・リバイ・終わる・レートが変わったとき
// 計算と記録は js/money.js。計測卓（table.js）から使う。シートは 'tk-side'（広い画面では卓の上）
import { state, commit, businessDay, affName } from '../store.js';
import { esc, rateLabel, compareRate } from '../format.js';
import { openSheet, toast, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { numpadHTML } from '../numpad.js';
import { ensureTable, tableRate, isPrivTable } from '../track.js';
import { cur, invested, sameRate, setBaseRate, startMoney, addBuy, resultOf, endMoney, splitMoney, fixMoney, firstHandAt, isStale, needStart, moneyAff, lastActive } from '../money.js';

const MIN = 60000;
const MAX_LEN = 9;
const pad2 = (n) => String(n).padStart(2, '0');
const hm = (at) => { const d = new Date(at); return `${d.getHours()}:${pad2(d.getMinutes())}`; };
/** 時刻（今日の営業日でなければ日付も） */
const when = (at) => { const d = new Date(at); return `${businessDay(d) === businessDay() ? '' : `${d.getMonth() + 1}/${d.getDate()} `}${hm(at)}`; };
export const elapsed = (ms) => { const m = Math.max(0, Math.floor(ms / MIN)); return `${Math.floor(m / 60)}:${pad2(m % 60)}`; };
export const num = (v) => v.toLocaleString('ja-JP');
const r1 = (v) => (Math.round(Math.abs(v) * 10) / 10).toLocaleString('ja-JP');
export const signed = (v) => (Math.abs(v) < 0.05 ? '±0' : `${v < 0 ? '−' : '+'}${r1(v)}`);
export const tone = (v) => (Math.abs(v) < 0.05 ? '' : v < 0 ? 'is-neg' : 'is-pos');
const bbOf = (v, rate) => `${r1(v / rate.bb)}bb`;

/** 計測卓の上の帯のボタン（リセットの左。ユーザーが B 案を選択）。プライベート卓は、記録中でなければ出さない（ユーザー指定） */
export function moneyButtonHTML(t) {
  const c = cur();
  const priv = isPrivTable(t);
  if (!c && priv) return '';
  const btn = (cls, label, inner) => `<button class="mo-btn ${cls}" data-act="money" aria-label="${label}">${inner}</button>`;
  if (c) return isStale() ? btn('is-warn', '収支を終わる', `${icon.chart}<span>収支を終わる</span>`) : btn('is-run', '収支（記録中）', `<i></i>${icon.chart}<b class="mo-el">${elapsed(Date.now() - c.startAt)}</b>`);
  return needStart(t, priv) ? btn('is-warn', '収支を始める', `${icon.chart}<span>収支<span class="mo-long">を始める</span></span>`) : btn('', '収支', `${icon.chart}<span>収支</span>`);
}

/** シートの共通部分：data-act のボタンを受けて描き直す */
export function sheet({ side = true, onClose, html, act }) {
  return openSheet({
    cls: `${side ? 'tk-side ' : ''}mo-sheet`, onClose, // side：広い画面で卓の上に出す（確認画面からは左の画面の中）
    render(el, close) {
      const draw = () => { el.innerHTML = `<div class="sheet-grip"></div>${html()}`; };
      draw();
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act],[data-np]');
        if (b && !b.disabled) act(b, { draw, close });
      });
    },
  });
}
/** 数字ボタンで額の文字を変える（先頭の 0 は1つだけ） */
const press = (v, k) => (k === 'BS' ? v.slice(0, -1) : (v + k).replace(/^0+(?=\d)/, '').slice(0, MAX_LEN));
const disp = (v, rate, { on = true, act = '', label = '' } = {}) => `<${act ? 'button' : 'div'} class="mo-disp ${on ? 'is-on' : ''}" ${act ? `data-act="${act}" aria-label="${label}"` : ''}><small>${v === '' || !rate ? '' : bbOf(Number(v), rate)}</small><b>${v === '' ? '<span>数字を入力</span>' : num(Number(v))}</b></${act ? 'button' : 'div'}>`;

/** 額を1つ入れる。戻り値：額 | 'del'（消す） | null（やめた）。zero：0 も入れられる、sign：＋／− を選べる（収支） */
export function askAmount({ title, rate = null, value = '', del = '', zero = false, sign = false, side = true }) {
  return new Promise((resolve) => {
    let neg = sign && Number(value) < 0;
    let v = value || (zero && value === 0) ? String(Math.abs(value)) : '', out = null, fresh = true;
    sheet({
      side,
      onClose: () => resolve(out),
      html: () => `<h2 class="sheet-title">${esc(title)}</h2>${sign ? `<div class="mo-grid"><button class="mo-t ${neg ? '' : 'on'}" data-act="plus">＋ 勝ち</button><button class="mo-t ${neg ? 'on' : ''}" data-act="minus">− 負け</button></div>` : ''}${disp(v, rate)}${numpadHTML()}
        <div class="mo-foot">${del ? `<button class="btn mo-del" data-act="del">${esc(del)}</button>` : ''}<button class="btn" data-act="close">やめる</button><button class="btn btn-primary" data-act="ok" ${Number(v) > 0 || (zero && v !== '') ? '' : 'disabled'}>OK</button></div>`,
      act: (b, { draw, close }) => {
        if (b.dataset.act === 'plus' || b.dataset.act === 'minus') { neg = b.dataset.act === 'minus'; draw(); return; }
        if (b.dataset.np) { v = press(fresh && b.dataset.np !== 'BS' ? '' : v, b.dataset.np); fresh = false; draw(); return; }
        if (b.dataset.act === 'ok') out = neg && Number(v) ? -Number(v) : Number(v);
        if (b.dataset.act === 'del') out = 'del';
        close();
      },
    });
  });
}
/** 時刻を選ぶ。戻り値：時刻 | null（やめた）。min〜今 の間だけ */
function askTime({ title, value, min = 0, picks = [] }) {
  return new Promise((resolve) => {
    let out = null, err = '';
    const d = new Date(value);
    let text = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    sheet({
      onClose: () => resolve(out),
      html: () => `<h2 class="sheet-title">${esc(title)}</h2>
        ${picks.length ? `<div class="mo-grid">${picks.map((p) => `<button data-act="pick" data-v="${p.at}">${esc(p.label)}<small>${when(p.at)}</small></button>`).join('')}</div>` : ''}
        <input class="mo-time" type="datetime-local" value="${text}" aria-label="日付と時刻">
        ${err ? `<p class="mo-err">${esc(err)}</p>` : ''}
        <div class="mo-foot"><button class="btn" data-act="close">やめる</button><button class="btn btn-primary" data-act="ok">OK</button></div>`,
      act: (b, { draw, close }) => {
        if (b.dataset.act === 'pick') { out = Number(b.dataset.v); close(); return; }
        if (b.dataset.act === 'ok') {
          text = b.closest('.sheet').querySelector('.mo-time').value;
          const at = new Date(text).getTime();
          err = !Number.isFinite(at) ? '時刻を入れてください' : at > Date.now() ? 'これからの時刻は選べません' : at < Math.floor(min / MIN) * MIN ? `始めた時刻（${when(min)}）より前は選べません` : '';
          if (err) { draw(); return; }
          out = Math.max(at, min);
        }
        close();
      },
    });
  });
}

/** 今の状態を覚えておいて、「元に戻す」で戻す */
function snapshot() {
  const t = ensureTable();
  const s = JSON.stringify({ m: state.money, pre: t.moPre || [], hid: t.hid });
  return (onChange) => {
    const o = JSON.parse(s);
    // 間に「次へ」「戻る」を押していたら、ハンド数が合わなくなるので戻さない
    if (ensureTable().hid !== o.hid) { toast('ハンドが進んだので戻せません。収支のボタンから直してください'); return; }
    state.money = o.m;
    ensureTable().moPre = o.pre;
    onChange();
    toast('元に戻しました');
  };
}
const undoToast = (msg, undo, onChange) => toast(msg, { action: { label: '元に戻す', run: () => undo(onChange) } });

/**
 * 収支のボタンを押したとき：始めていなければ「始める」、記録中なら「リバイ・終わる」、終わらないまま日付が変わっていれば「終わる」
 * ctx：{ onChange（保存して卓を描き直す）, openShop(閉じたあとの処理)（店舗・レートのシートを開く） }
 */
export function openMoney(ctx) {
  document.getElementById('toast')?.classList.remove('show'); // 前の「元に戻す」を残さない（直したあとに押すと、直した分も戻ってしまうため）
  if (!cur()) openStart(ctx);
  else if (isStale()) openEnd(ctx);
  else openNow(ctx);
}

/** 確認画面を開く（シートを閉じてから。広い画面では左の画面） */
const openReport = () => import('./moneyReport.js').then((m) => m.openMoneyReport());

const whereHTML = (shop, rate, act = '') => `<${act ? `button data-act="${act}"` : 'div'} class="mo-where"><b>${shop ? esc(shop) : '店舗 ?'}</b>${esc(rateLabel(rate))}${act ? '<span>変える ›</span>' : ''}</${act ? 'button' : 'div'}>`;

/** 前回の記録の1行 */
function lastHTML() {
  const r = state.money.list[state.money.list.length - 1];
  if (!r) return '';
  const d = r.day.split('-');
  return `<p class="mo-last">前回：${+d[1]}/${+d[2]} ${esc(r.shop || '')} ${r.rate ? esc(rateLabel(r.rate)) : ''}　${r.mins != null ? elapsed(r.mins * MIN) : ''}　<b class="${tone(r.net)}">${signed(r.net)}${r.rate ? `（${signed(r.net / r.rate.bb)}bb）` : ''}</b></p>`;
}

function openStart(ctx) {
  let mode = firstHandAt(ensureTable()) ? 'first' : 'now', custom = null;
  const atOf = () => { const now = Date.now(); return mode === 'first' ? firstHandAt(ensureTable()) ?? now : mode === 'ten' ? now - 10 * MIN : mode === 'custom' ? custom : now; };
  sheet({
    html: () => {
      const t = ensureTable(), rate = tableRate(t), aff = moneyAff(t), now = Date.now(), first = firstHandAt(t);
      const tb = (m, label) => `<button class="mo-t ${mode === m ? 'on' : ''}" data-act="time" data-v="${m}">${label}</button>`;
      // バイイン：前回と同じ（bb で比べる）・150bb・200bb・ほかの額（ユーザー指定）。前回が 150・200bb ならその代わりに 100bb
      const last = state.money.buyBb;
      const list = [last || 100, ...[150, 200].map((x) => (last && Math.abs(last - x) < 0.05 ? 100 : x))];
      return `<h2 class="sheet-title">収支を始める</h2>
        ${whereHTML(aff ? affName(aff) : '', rate, 'shop')}
        <div class="mo-lbl">始めた時刻</div>
        <div class="mo-grid ${first ? '' : 'is-3'}">${first ? tb('first', `最初のハンド（${when(first)}）`) : ''}${tb('now', `今（${hm(now)}）`)}${tb('ten', `10分前（${hm(now - 10 * MIN)}）`)}${tb('custom', custom ? when(custom) : 'ほかの時刻')}</div>
        <div class="mo-lbl">バイイン（押すとすぐ開始）</div>
        <div class="mo-grid">${list.map((x, k) => { const v = Math.round(x * rate.bb); return `<button class="mo-amt ${k ? '' : 'on'}" data-act="buy" data-v="${v}">${num(v)}<small>${!k && last ? '前回と同じ・' : ''}${bbOf(v, rate)}</small></button>`; }).join('')}<button class="mo-amt" data-act="buy-other">ほかの額<small>数字で入力</small></button></div>
        ${lastHTML()}
        <div class="mo-foot"><button class="btn" data-act="report">記録を見る</button>${needStart(t, isPrivTable(t)) ? '<button class="btn" data-act="off">今日は記録しない</button>' : ''}</div>`;
    },
    act: async (b, { draw, close }) => {
      const start = (amount) => {
        const t = ensureTable();
        const undo = snapshot();
        startMoney(t, { rate: tableRate(t), affId: moneyAff(t), at: atOf(), amount });
        ctx.onChange();
        close();
        undoToast('収支を始めました', undo, ctx.onChange);
      };
      switch (b.dataset.act) {
        case 'shop': ctx.openShop(() => { if (isPrivTable(ensureTable())) close(); else draw(); }); break;
        case 'time':
          if (b.dataset.v === 'custom') {
            const at = await askTime({ title: '始めた時刻', value: atOf() });
            if (at == null) return;
            custom = at;
          }
          mode = b.dataset.v; draw();
          break;
        case 'buy': start(Number(b.dataset.v)); break;
        case 'buy-other': { const v = await askAmount({ title: 'バイイン', rate: tableRate(ensureTable()) }); if (v) start(v); break; }
        case 'report': close(); openReport(); break;
        case 'off': state.money.off = businessDay(); ctx.onChange(); close(); break;
      }
    },
  });
}

function openNow(ctx) {
  sheet({
    html: () => {
      const c = cur();
      const add = [100, 50].map((x) => Math.round(x * c.rate.bb));
      return `<h2 class="sheet-title">収支<small class="tk-m-sub">${esc([c.shop, rateLabel(c.rate)].filter(Boolean).join(' '))}</small></h2>
        <div class="mo-big"><button data-act="start-at">時間 ${icon.pen}<b>${elapsed(Date.now() - c.startAt)}</b></button><div>ハンド<b>${c.hands}</b></div><div>投資<b>${num(invested(c))}<small>${bbOf(invested(c), c.rate)}</small></b></div></div>
        <div class="mo-lbl">リバイ（押すとすぐ足す）</div>
        <div class="mo-grid is-3">${add.map((v, k) => `<button class="mo-amt ${k ? '' : 'on'}" data-act="add" data-v="${v}">＋${num(v)}<small>${bbOf(v, c.rate)}</small></button>`).join('')}<button class="mo-amt" data-act="add-other">ほかの額<small>数字で入力</small></button></div>
        <div class="mo-buys">${c.buys.map((x, k) => `<button data-act="edit" data-id="${x.id}"><span>${when(x.at)}</span>${k ? 'リバイ' : c.from ? '始めのチップ' : 'バイイン'}<b>${num(x.v)}</b>${icon.pen}</button>`).join('')}</div>
        <div class="mo-foot"><button class="btn" data-act="report">記録を見る</button><button class="btn" data-act="shop">レートを変える</button></div>
        <div class="mo-foot"><button class="btn mo-del" data-act="drop">取り消す</button><button class="btn btn-primary mo-wide" data-act="end">終わる</button></div>`;
    },
    act: async (b, { draw, close }) => {
      const c = cur();
      if (!c) { close(); return; }
      const add = (v) => { const undo = snapshot(); addBuy(v); ctx.onChange(); close(); undoToast(`リバイ ${num(v)} を足しました`, undo, ctx.onChange); };
      switch (b.dataset.act) {
        case 'add': add(Number(b.dataset.v)); break;
        case 'add-other': { const v = await askAmount({ title: 'リバイ', rate: c.rate }); if (v) add(v); break; }
        case 'edit': {
          const k = c.buys.findIndex((x) => x.id === b.dataset.id);
          if (k < 0) break;
          const v = await askAmount({ title: k ? 'リバイを直す' : 'バイインを直す', rate: c.rate, value: c.buys[k].v, del: k ? 'このリバイを消す' : '' });
          if (v == null) break;
          if (v === 'del') c.buys.splice(k, 1); else c.buys[k].v = v;
          ctx.onChange(); draw();
          break;
        }
        case 'start-at': {
          const at = await askTime({ title: '始めた時刻', value: c.startAt });
          if (at == null) break;
          c.startAt = at; c.buys[0].at = at;
          ctx.onChange(); draw();
          break;
        }
        case 'report': close(); openReport(); break;
        case 'shop': close(); ctx.openShop(); break;
        case 'drop':
          if (await confirmDialog({ title: 'この収支を取り消しますか？', message: '始めた時刻・バイイン・リバイの記録を消します。前の記録は残ります。', okText: '取り消す', cancelText: 'やめる', danger: true, cls: 'tk-side' })) { state.money.cur = null; ctx.onChange(); close(); }
          break;
        case 'end': close(); openEnd(ctx); break;
      }
    },
  });
}

/** 店の最低レートを選ぶ（実値の換算に使う） */
export function askBase(c, now, { side = true } = {}) {
  return new Promise((resolve) => {
    const all = [...state.rates, ...state.rakeSets.filter((e) => e.affId === c.affId).map((e) => e.rate), c.rate, ...(now ? [now] : [])];
    const list = all.filter((r, k) => all.findIndex((x) => +x.sb === +r.sb && +x.bb === +r.bb) === k).sort(compareRate);
    let out = null;
    sheet({
      side,
      onClose: () => resolve(out),
      html: () => `<h2 class="sheet-title">店の最低レート<small class="tk-m-sub">${esc(c.shop || 'この記録だけ')}</small></h2>
        <p class="mo-note">実値は、この店の最低レートを 1-2 に合わせて換算します（1-1・1-3 はそのまま）。${c.affId ? 'この店の前の記録も計算し直します。' : ''}</p>
        <div class="mo-grid is-3">${list.map((r, k) => `<button class="mo-t ${now && +now.sb === +r.sb && +now.bb === +r.bb ? 'on' : ''}" data-act="pick" data-v="${k}">${esc(`${r.sb}-${r.bb}`)}</button>`).join('')}</div>
        <div class="mo-foot"><button class="btn" data-act="close">やめる</button></div>`,
      act: (b, { close }) => { if (b.dataset.act === 'pick') out = list[Number(b.dataset.v)]; close(); },
    });
  });
}

function openEnd(ctx) {
  const c0 = cur();
  let v = '';
  // 終わりの時刻：2時間以上動きがなければ、最後の動き（ハンドなど）の時刻。そうでなければ今（AI 判断）
  let endAt = Date.now() - lastActive(c0) > 120 * MIN ? lastActive(c0) : null;
  sheet({
    html: () => {
      const c = cur() || c0;
      const r = v === '' ? null : resultOf(c, Number(v));
      const cell = (label, x) => `<div>${label}<b class="${r ? tone(x) : ''}">${r ? signed(x) : '-'}</b></div>`;
      const b = resultOf(c, 0);
      return `<h2 class="sheet-title">収支を終わる<small class="tk-m-sub">${esc([c.shop, rateLabel(c.rate)].filter(Boolean).join(' '))}　投資 ${num(invested(c))}</small></h2>
        <div class="mo-lbl"><span>手元のチップ（回収）</span><button data-act="time">終わり ${when(endAt ?? Date.now())} ${icon.pen}</button></div>
        ${disp(v, c.rate)}
        <div class="mo-res">${cell('収支', r?.net)}${cell('bb', r?.bb)}${cell('実値', r?.real)}</div>
        <button class="mo-base ${b.sure ? '' : 'is-q'}" data-act="base">実値は 1-2 換算（店の最低レート ${b.base.sb}-${b.base.bb}${b.sure ? '' : ' ?'}）${icon.pen}</button>
        ${numpadHTML()}
        <div class="mo-foot"><button class="btn" data-act="zero">0 で終わる</button><button class="btn btn-primary mo-wide" data-act="save" ${v === '' ? 'disabled' : ''}>保存</button></div>
        ${isStale() ? '<button class="btn btn-block" data-act="still">まだ続けている</button>' : ''}`;
    },
    act: async (b, { draw, close }) => {
      const c = cur();
      if (!c) { close(); return; }
      if (b.dataset.np) { v = press(v, b.dataset.np); draw(); return; }
      const save = (out) => { const undo = snapshot(); endMoney(out, endAt ?? Date.now()); ctx.onChange(); close(); undoToast('収支を記録しました', undo, ctx.onChange); };
      switch (b.dataset.act) {
        case 'time': {
          const at = await askTime({ title: '終わりの時刻', value: endAt ?? Date.now(), min: c.startAt, picks: [{ label: '今', at: Date.now() }, ...(c.lastAt ? [{ label: '最後のハンド', at: c.lastAt }] : [])] });
          if (at != null) { endAt = Date.now() - at < MIN ? null : at; draw(); }
          break;
        }
        case 'base': { const r = await askBase(c, resultOf(c, 0).base); if (r) { setBaseRate(c, r); ctx.onChange(); draw(); } break; }
        case 'zero': save(0); break;
        case 'save': save(Number(v)); break;
        case 'still': c.lastAt = Date.now(); ctx.onChange(); close(); break;
      }
    },
  });
}

/**
 * 計測卓の店舗・レートのシートを閉じたとき：記録中の収支と違っていれば合わせる（ユーザー指定）
 * before：シートを開いたときの { rate, affId }、restore：卓をそのときに戻す
 */
export function syncMoney(ctx, before, restore) {
  const c = cur();
  if (!c) return;
  const t = ensureTable();
  const rate = tableRate(t), affId = moneyAff(t);
  if (isPrivTable(t)) {
    if (before.priv) return;
    confirmDialog({ title: '収支を終わりますか？', message: 'プライベート卓では収支を記録しません。今の記録を終わるなら、手元のチップを入れてください。', okText: '終わる', cancelText: 'あとで', cls: 'tk-side' }).then((ok) => { if (ok && cur()) openEnd(ctx); });
    return;
  }
  // 店舗を外しただけのときは、収支の店舗はそのまま
  const shopNew = !!affId && affId !== c.affId;
  const rateNew = !sameRate(rate, c.rate);
  const moved = affId !== before.affId || !sameRate(rate, before.rate);
  if (!moved || (!shopNew && !rateNew)) return;
  // 店舗を決めずに始めていて、あとから店舗を選んだだけなら、その店舗にする
  if (shopNew && !rateNew && !c.affId) { fixMoney({ rate, affId }); ctx.onChange(); toast(`収支の店舗も「${affName(affId)}」にしました`); return; }
  openSplit(ctx, { rate, affId: affId || c.affId, shopChanged: shopNew && !!c.affId, restore });
}

/** レート（店舗）が変わった：前の終わりのチップと、新しい始めのチップを入れて区切る（ユーザー指定） */
function openSplit(ctx, { rate, affId, shopChanged, restore }) {
  // 始めのチップは、触るまで終わりのチップと同じ額（店舗が変わったときはチップが別なので空）
  let a = '', b2 = null, on = 'a', done = false;
  const startV = () => (b2 != null ? b2 : shopChanged ? '' : a);
  const nameOf = (id, r, shop) => [shopChanged ? (id ? affName(id) || shop : shop) : '', rateLabel(r)].filter(Boolean).join(' ');
  sheet({
    // 外を押す・「戻る」で閉じたら、卓を元のレートに戻す（卓と収支が食い違わないように。AI 判断）
    onClose: () => { if (!done) { restore(); ctx.onChange(); toast('レートを戻しました'); } },
    html: () => {
      const c = cur();
      const from = nameOf(c.affId, c.rate, c.shop), to = nameOf(affId, rate, '');
      const r = a === '' ? null : resultOf(c, Number(a));
      const sv = startV();
      return `<h2 class="sheet-title">${shopChanged ? '店舗' : 'レート'}が変わりました<small class="tk-m-sub">収支の記録も合わせます</small></h2>
        <div class="mo-change"><span>${esc(from)}</span>→<b>${esc(to)}</b></div>
        <div class="mo-lbl"><span>① ${esc(rateLabel(c.rate))} の終わりのチップ</span>${r ? `<em class="${tone(r.net)}">${signed(r.net)}・${signed(r.bb)}bb</em>` : ''}</div>
        ${disp(a, c.rate, { on: on === 'a', act: 'sel-a', label: '終わりのチップ' })}
        <div class="mo-lbl"><span>② ${esc(rateLabel(rate))} の始めのチップ</span>${shopChanged ? '<em>空なら、前の記録を終わるだけ</em>' : '<em>初めは ① と同じ額</em>'}</div>
        ${disp(sv, rate, { on: on === 'b', act: 'sel-b', label: '始めのチップ' })}
        ${numpadHTML()}
        <button class="btn btn-block btn-primary" data-act="split" ${a === '' ? 'disabled' : ''}>${a !== '' && !(Number(sv) > 0) ? '前の記録を終わる' : 'ここで区切って続ける'}</button>
        <div class="mo-foot"><button class="btn" data-act="fix">最初から ${esc(rateLabel(rate))}</button><button class="btn" data-act="close">${shopChanged ? '元に戻す' : 'レートを戻す'}</button></div>`;
    },
    act: (b, { draw, close }) => {
      if (b.dataset.np) {
        if (on === 'a') a = press(a, b.dataset.np);
        // ② を初めて押したときは新しく入れ直す（⌫ は1文字消す）
        else b2 = press(b2 == null && b.dataset.np !== 'BS' ? '' : startV(), b.dataset.np);
        draw(); return;
      }
      switch (b.dataset.act) {
        case 'sel-a': on = 'a'; draw(); break;
        case 'sel-b': on = 'b'; draw(); break;
        case 'split': done = true; splitMoney(Number(a), Number(startV()) || 0, { rate, affId }); ctx.onChange(); close(); toast(cur() ? '区切って続けます' : '収支を記録しました'); break;
        case 'fix': done = true; fixMoney({ rate, affId }); ctx.onChange(); close(); toast(`収支を ${rateLabel(rate)} に直しました`); break;
        case 'close': close(); break;
      }
    },
  });
}
