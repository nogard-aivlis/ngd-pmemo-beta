// 収支メモの確認画面（v1.71.0〜。ユーザー指定）：累計・年ごとの収支、グラフ、表、記録を直す・後から足す
// 計算は js/money.js。開く所は、計測卓の収支のシートの「記録を見る」と、システム →「基本」→「収支の記録」
import { state, commit, businessDay, uid, affName, normName } from '../store.js';
import { esc, rateLabel, compareRate } from '../format.js';
import { openSheet, confirmDialog, toast } from '../ui.js';
import { icon } from '../icons.js';
import { infoButtonHTML } from './info.js';
import { openRateForm } from './hhEditor.js';
import { setShopList } from './rakeSets.js';
import { sameRate, baseRate, denomOf, setBaseRate, valueOf, summary, groupMoney, putRecord, removeRecord, dayTime, invested } from '../money.js';
import { askAmount, askBase, signed, tone, num } from './money.js';
import { openMoneyImport } from './moneyImport.js';

const PAGE = 20; // 記録の一覧に一度に出す数
const DAY = 864e5;
const pad2 = (n) => String(n).padStart(2, '0');
const hours = (h) => (Math.round(h * 10) / 10).toLocaleString('ja-JP');
const slash = (day) => day.split('-').map(Number).join('/');
const dayAt = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const uName = (u) => (u === 'b' ? 'bb' : '実値');
const hhmm = (at) => { if (at == null) return ''; const d = new Date(at); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

export function openMoneyReport() {
  let period = 'all', xBy = 'd', by = 's', shown = PAGE, ro = null, pts = [];
  openSheet({
    kind: 'page',
    onClose: () => ro?.disconnect(),
    render(el, close) {
      el.innerHTML = `
        <header class="page-bar">
          <button class="ic" data-act="close" aria-label="戻る">${icon.back}</button>
          <h1 class="mr-title">収支</h1>
          <span class="mr-seg" id="mr-unit" role="group" aria-label="単位"></span>
          ${infoButtonHTML('', 'etc')}
          <button class="ic" data-act="new" aria-label="記録を足す">${icon.plus}</button>
        </header>
        <nav class="tabs mr-tabs" id="mr-tabs"></nav>
        <div class="page-body scroll"><div class="page-inner" id="mr-body"></div></div>`;
      const body = el.querySelector('#mr-body');
      const unit = () => state.money.unit;
      const seg = (act, now, items) => items.map(([v, l]) => `<button class="${now === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}</button>`).join('');
      const yearOf = (r) => r.day.slice(0, 4);
      const listOf = () => (period === 'all' ? state.money.list : state.money.list.filter((r) => yearOf(r) === period));

      const table = (rows, head) => {
        const u = unit(), n = uName(u);
        return `<table class="mr-tbl"><thead><tr><th>${head}</th><th>収支<br>（${n}）</th><th>1時間<br>（${n}/h）</th><th>時間<br>（h）</th><th>回数<br>（回）</th></tr></thead><tbody>${rows.map(([k, l]) => {
          const s = summary(l, u);
          const none = s.noRate === s.n;
          return `<tr><td>${esc(k)}</td><td><b class="${none ? '' : tone(s.sum)}">${none ? '-' : signed(Math.round(s.sum))}</b></td><td>${s.perHour == null ? '-' : signed(s.perHour)}</td><td>${s.hours ? hours(s.hours) : '-'}</td><td>${s.n}</td></tr>`;
        }).join('')}</tbody></table>`;
      };

      const draw = () => {
        const u = unit(), n = uName(u), all = state.money.list;
        const years = [...new Set(all.map(yearOf))].sort().reverse();
        if (period !== 'all' && !years.includes(period)) period = 'all';
        el.querySelector('#mr-unit').innerHTML = seg('unit', u, [['r', '実値'], ['b', 'bb']]);
        el.querySelector('#mr-tabs').innerHTML = [['all', '累計'], ...years.map((y) => [y, `${y}年`])].map(([v, l]) => `<button class="tab ${v === period ? 'active' : ''}" data-act="period" data-v="${v}">${l}</button>`).join('');
        if (!all.length) { body.innerHTML = '<div class="dt-none">まだ記録がありません。計測卓の「収支」から始めるか、右上の ＋ で足せます</div>'; ro?.disconnect(); return; }
        const list = listOf(), s = summary(list, u);
        const box = (l, v, w) => `<div class="mr-card"><span class="mr-lb">${l}</span><b>${v}</b><span class="mr-lb">${w}</span></div>`;
        const notes = [
          u === 'b' && s.noRate ? `レートのない ${s.noRate}回は、bb の数字に入れていません` : '',
          s.noTime ? `時間のない ${s.noTime}回は、1時間あたりの計算に入れていません` : '',
          s.noHands && s.per100 != null ? `ハンド数のない ${s.noHands}回は、100ハンドあたりの計算に入れていません` : '',
        ].filter(Boolean);
        const groups = period === 'all'
          ? groupMoney([...list].reverse(), (r) => `${yearOf(r)}年`)
          : groupMoney([...list].reverse(), (r) => `${Number(r.day.slice(5, 7))}月`);
        const parts = by === 's'
          ? groupMoney(list, (r) => (r.affId && affName(r.affId)) || r.shop || '店舗なし').sort((a, b) => b[1].length - a[1].length)
          : groupMoney([...list].sort((a, b) => (a.rate && b.rate ? compareRate(a.rate, b.rate) : a.rate ? -1 : b.rate ? 1 : 0)), (r) => (r.rate ? `${r.rate.sb}-${r.rate.bb}` : 'レートなし'));
        const recs = [...list].reverse();
        body.innerHTML = `
          <div class="mr-card"><div class="mr-lb">${period === 'all' ? '累計収支' : `${period}年の収支`}（${s.n}回）${u === 'r' ? '・1-2 換算' : ''}</div>
            <div class="mr-hero"><span class="${tone(s.sum)}">${signed(Math.round(s.sum))}</span><small>${n}</small></div></div>
          <div class="mr-3">${box('1時間あたり', s.perHour == null ? '-' : signed(s.perHour), `${n}/h`)}${box('プレイ時間', s.hours ? hours(s.hours) : '-', 'h')}${box('100ハンドあたり', s.per100 == null ? '-' : signed(s.per100), `${n}/100`)}</div>
          ${notes.length ? `<p class="mr-note">${notes.join('<br>')}</p>` : ''}
          <div class="mr-card"><div class="mr-head"><span class="mr-lb">累計収支の動き（縦：${n}）</span><span class="mr-seg">${seg('x', xBy, [['d', '日付'], ['h', '時間']])}</span></div>
            <div class="mr-tip" id="mr-tip"></div><svg class="mr-chart" id="mr-chart" role="img" aria-label="累計収支の折れ線グラフ"></svg></div>
          <div class="mr-card">${table(groups, period === 'all' ? '年' : '月')}</div>
          <div class="mr-card"><div class="mr-head"><span class="mr-lb">内訳</span><span class="mr-seg">${seg('by', by, [['s', '店舗'], ['t', 'レート']])}</span></div>${table(parts, by === 's' ? '店舗' : 'レート')}</div>
          <div class="mr-card"><div class="mr-lb mr-head">記録（${n}・押すと直せる）</div>${recs.slice(0, shown).map((r) => {
            const v = valueOf(r, u);
            return `<button class="mr-rec" data-act="rec" data-id="${r.id}"><span>${slash(r.day)}<small>${esc([(r.affId && affName(r.affId)) || r.shop, r.rate ? rateLabel(r.rate) : ''].filter(Boolean).join(' ') || '店舗なし')}</small></span><span>${r.mins > 0 ? `${hours(r.mins / 60)}h` : ''}</span><b class="${v == null ? '' : tone(v)}">${v == null ? '-' : signed(v)}</b>${icon.pen}</button>`;
          }).join('')}</div>
          ${recs.length > shown ? `<button class="btn btn-block" data-act="more">前の記録も出す（残り ${recs.length - shown}回）</button>` : ''}`;
        chart();
        ro?.disconnect();
        ro = new ResizeObserver(() => { const c = el.querySelector('#mr-chart'); if (c && Math.abs(c.clientWidth - Number(c.dataset.w)) > 1) chart(); });
        ro.observe(el.querySelector('#mr-chart'));
      };

      /** 折れ線：横は日付か、積み上げた時間。縦は累計収支（年を選んだら、その年の始めを 0 に） */
      const chart = () => {
        const svg = el.querySelector('#mr-chart');
        if (!svg) return;
        const u = unit(), list = listOf().filter((r) => valueOf(r, u) != null);
        const W = Math.max(200, svg.clientWidth), H = 210;
        svg.dataset.w = W; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        if (!list.length) { svg.innerHTML = ''; pts = []; el.querySelector('#mr-tip').textContent = 'グラフにできる記録がありません'; return; }
        let y = 0, h = 0;
        const x0 = xBy === 'h' ? 0 : period === 'all' ? dayAt(list[0].day) - DAY : dayAt(`${period}-01-01`) - DAY;
        pts = [{ x: x0, y: 0 }];
        for (const r of list) { y += valueOf(r, u); h += (r.mins || 0) / 60; pts.push({ x: xBy === 'h' ? h : dayAt(r.day), y, r }); }
        const x1 = Math.max(pts[pts.length - 1].x, x0 + (xBy === 'h' ? 1 : DAY));
        const lo = Math.min(...pts.map((p) => p.y)), hi = Math.max(...pts.map((p) => p.y));
        const raw = Math.max((hi - lo) / 4, 0.25), e = 10 ** Math.floor(Math.log10(raw)), g = [1, 2, 5, 10].map((v) => v * e).find((v) => v >= raw - 1e-9);
        const y0 = Math.floor(lo / g + 1e-9) * g, y1 = Math.max(Math.ceil(hi / g - 1e-9) * g, y0 + g);
        const lab = (v) => (Math.round(v * 100) / 100).toLocaleString('ja-JP');
        const ys = []; for (let v = y0; v <= y1 + g / 1e6; v += g) ys.push(Math.abs(v) < g / 1e6 ? 0 : v);
        const L = Math.max(...ys.map((v) => lab(v).length)) * 6.6 + 10, R = W - 8, T = 10, B = H - 24;
        const X = (v) => L + ((v - x0) / (x1 - x0)) * (R - L), Y = (v) => B - ((v - y0) / (y1 - y0)) * (B - T);
        pts.forEach((p) => { p.px = X(p.x); p.py = Y(p.y); });
        // 横の目盛り
        let xs = [];
        if (xBy === 'h') {
          const q = x1 / 4, e2 = 10 ** Math.floor(Math.log10(q)), st = [1, 2, 5, 10].map((v) => v * e2).find((v) => v >= q - 1e-9);
          for (let v = 0; v <= x1 + 1e-9; v += st) xs.push([v, `${lab(v)}h`]);
        } else {
          const span = (x1 - x0) / DAY, a = new Date(x0);
          if (span >= 700) for (let k = a.getFullYear() + 1; new Date(k, 0, 1).getTime() <= x1; k++) xs.push([new Date(k, 0, 1).getTime(), `${k}年`]);
          else if (span >= 100) for (let k = 0; k <= 24; k++) { const d = new Date(a.getFullYear(), k * 3, 1), t = d.getTime(); if (t >= x0 && t <= x1) xs.push([t, d.getMonth() ? `${d.getMonth() + 1}月` : period === 'all' ? `${d.getFullYear()}年` : '1月']); }
          else { const step = Math.max(1, Math.ceil(span / 4)); for (let k = 1; k <= span + 0.5; k += step) { const d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + k); xs.push([d.getTime(), `${d.getMonth() + 1}/${d.getDate()}`]); } }
          const every = Math.ceil(xs.length / Math.max(2, Math.floor((R - L) / 56))); xs = xs.filter((_, k) => k % every === 0);
        }
        const line = pts.map((p) => `${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(' '), z = Y(Math.min(Math.max(0, y0), y1));
        svg.innerHTML = `${ys.map((v) => `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? '#2b323d' : '#5a6678'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${lab(v)}</text>`).join('')}
          ${xs.map(([v, l]) => { const px = X(v); return `<text x="${px}" y="${H - 6}" text-anchor="${px > R - 18 ? 'end' : px < L + 14 ? 'start' : 'middle'}">${l}</text>`; }).join('')}
          <polygon points="${pts[0].px},${z} ${line} ${pts[pts.length - 1].px},${z}" fill="#4fb3a9" opacity=".12"/>
          <polyline points="${line}" fill="none" stroke="#4fb3a9" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
          <line class="mr-cr" y1="${T}" y2="${B}" stroke="#aab4c3" visibility="hidden"/><circle class="mr-dt" r="5" fill="#4fb3a9" stroke="#191d23" stroke-width="2"/>`;
        point(pts.length - 1, true);
      };
      /** グラフの点を選ぶ（quiet：最後の点に丸だけ） */
      const point = (i, quiet = false) => {
        const p = pts[i], svg = el.querySelector('#mr-chart');
        if (!p || !svg) return;
        const c = svg.querySelector('.mr-dt'), l = svg.querySelector('.mr-cr'), n = uName(unit());
        c.setAttribute('cx', p.px); c.setAttribute('cy', p.py); l.setAttribute('x1', p.px); l.setAttribute('x2', p.px);
        l.setAttribute('visibility', quiet ? 'hidden' : 'visible');
        el.querySelector('#mr-tip').textContent = quiet ? 'グラフに触れると、その日の数字が出ます' : p.r ? `${slash(p.r.day)}　累計 ${signed(Math.round(p.y))} ${n}（この回 ${signed(valueOf(p.r, unit()))}）` : '始め ±0';
      };
      const onPoint = (e) => {
        const svg = e.target.closest?.('#mr-chart');
        if (!svg || !pts.length) return;
        const x = e.clientX - svg.getBoundingClientRect().left;
        let b = 0;
        pts.forEach((p, i) => { if (Math.abs(p.px - x) < Math.abs(pts[b].px - x)) b = i; });
        point(b);
      };
      body.addEventListener('pointerdown', onPoint);
      body.addEventListener('pointermove', onPoint);

      // 題「収支」の長押しで hare3 の取り込み（開発者だけ＝システムの「自分」の名前が「ノガード」のときだけ開く。説明にも書かない。ユーザー指定）
      const title = el.querySelector('.mr-title');
      let hold = null;
      const off = () => clearTimeout(hold);
      title.addEventListener('pointerdown', () => { off(); if (normName(state.me.name) === normName('ノガード')) hold = setTimeout(() => openMoneyImport(draw), 800); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((k) => title.addEventListener(k, off));
      title.addEventListener('contextmenu', (e) => e.preventDefault());

      draw();
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        switch (b.dataset.act) {
          case 'close': close(); break;
          case 'unit': state.money.unit = b.dataset.v === 'b' ? 'b' : 'r'; commit(); draw(); break;
          case 'period': period = b.dataset.v; shown = PAGE; draw(); el.querySelector('.page-body').scrollTop = 0; break;
          case 'x': xBy = b.dataset.v; draw(); break;
          case 'by': by = b.dataset.v; draw(); break;
          case 'more': shown += PAGE * 5; draw(); break;
          case 'new': openRecord(null, draw); break;
          case 'rec': { const r = state.money.list.find((x) => x.id === b.dataset.id); if (r) openRecord(r, draw); break; }
        }
      });
    },
  });
}

/** 記録を直す・後から足す（日付と収支だけでもよい）。onDone：保存・削除のあと */
export function openRecord(rec, onDone) {
  const last = state.money.list[state.money.list.length - 1];
  const f = {
    day: rec?.day || businessDay(), start: hhmm(rec?.startAt), end: hhmm(rec?.endAt), mins: rec?.mins ?? null,
    affId: rec ? rec.affId : last?.affId ?? null, shop: rec?.shop || '', rate: rec ? rec.rate : last?.rate ?? null,
    inv: rec?.buys?.length ? invested(rec) : null, out: rec?.out ?? null, net: rec?.net ?? null, hands: rec?.hands ?? null,
  };
  const first = JSON.stringify(f);
  let base = null; // この画面で選んだ店の最低レート
  let saved = false;
  const dirty = () => !saved && (base != null || JSON.stringify(f) !== first);
  // 実値の倍率：店舗・レートを変えていなければ、記録したときのまま（取り込んだ記録は換算済みのことがあるため）
  const kOf = () => {
    if (base) return denomOf(base);
    if (rec && f.affId === rec.affId && (sameRate(f.rate, rec.rate) || (!f.rate && !rec.rate))) return rec.k;
    const b = baseRate(f.affId, f.rate);
    return b.rate ? denomOf(b.rate) : 1;
  };
  openSheet({
    kind: 'page',
    dirty,
    guard: async () => !dirty() || confirmDialog({ title: '入力内容を破棄しますか？', message: '保存していない内容は失われます。', okText: '破棄', danger: true }),
    render(el, close) {
      el.innerHTML = `<header class="page-bar"><button class="ic" data-act="close" aria-label="キャンセル">${icon.close}</button><h1>${rec ? '収支を直す' : '収支を足す'}</h1><button class="btn btn-primary btn-sm" data-act="save">保存</button></header>
        <div class="page-body scroll"><div class="page-inner" id="mf"></div></div>`;
      const body = el.querySelector('#mf');
      const numBtn = (k, v, text, none = '入力') => `<button class="mf-num ${v == null ? 'is-none' : k === 'net' ? tone(v) : ''}" data-act="num" data-v="${k}">${v == null ? none : text}</button>`;
      const draw = () => {
        const shops = setShopList(), rates = [...state.rates, ...(f.rate && !state.rates.some((r) => sameRate(r, f.rate)) ? [f.rate] : [])].sort(compareRate);
        const chip = (act, on, v, l) => `<button class="chip chip-toggle ${on ? 'on' : ''}" data-act="${act}" data-v="${v}">${esc(l)}</button>`;
        const k = kOf();
        body.innerHTML = `
          <div class="mf-row"><div class="mo-lbl">日付</div><input class="mf-in" type="date" data-f="day" value="${f.day}" max="${businessDay()}" aria-label="日付"></div>
          <div class="mf-row"><div class="mo-lbl"><span>時間（始め・終わりか、時間だけでもよい）</span></div>
            <div class="mf-times"><input class="mf-in" type="time" data-f="start" value="${f.start}" aria-label="始めた時刻">〜<input class="mf-in" type="time" data-f="end" value="${f.end}" aria-label="終わりの時刻">=<span class="mf-h"><input class="mf-in" type="text" inputmode="decimal" data-f="hours" value="${f.mins != null ? Math.round((f.mins / 60) * 100) / 100 : ''}" placeholder="4.5" aria-label="時間（h）">h</span></div></div>
          <div class="mf-row"><div class="mo-lbl">店舗</div><div class="chips chips-pick">${shops.map((a) => chip('shop', a.id === f.affId, a.id, a.name)).join('')}${f.shop && !shops.some((a) => a.id === f.affId) && f.affId !== null ? chip('shop-keep', true, '', f.shop) : ''}${chip('shop', !f.affId, '', 'なし')}</div></div>
          <div class="mf-row"><div class="mo-lbl">レート</div><div class="chips chips-pick">${rates.map((r, i) => chip('rate', sameRate(r, f.rate), i, rateLabel(r))).join('')}${chip('rate', !f.rate, -1, 'なし')}<button class="chip chip-toggle chip-add" data-act="rate-new">＋ レートを追加</button></div></div>
          <div class="mf-row mf-2"><div><div class="mo-lbl">投資（リバイも合わせて）</div>${numBtn('inv', f.inv, num(f.inv ?? 0))}</div><div><div class="mo-lbl">回収</div>${numBtn('out', f.out, num(f.out ?? 0))}</div></div>
          <div class="mf-row"><div class="mo-lbl"><span>収支（投資と回収から自動。ここだけ入れてもよい）</span></div>${numBtn('net', f.net, signed(f.net ?? 0))}
            ${f.net != null ? `<button class="mo-base" data-act="base">実値 ${signed(f.net * k)}（×${Math.round(k * 1e5) / 1e5}）${f.rate ? `・${signed(f.net / f.rate.bb)}bb` : ''} ${icon.pen}</button>` : ''}</div>
          <div class="mf-row"><div class="mo-lbl">ハンド数</div>${numBtn('hands', f.hands, num(f.hands ?? 0), 'なし')}</div>
          ${rec ? '<button class="btn btn-block mo-del" data-act="del">この記録を消す</button>' : ''}`;
        draw.rates = rates;
      };
      draw();
      const timeSpan = () => { if (f.start && f.end) { const a = dayTime(f.day, f.start); f.mins = Math.round((dayTime(f.day, f.end, a) - a) / 60000); } };
      el.addEventListener('change', (e) => {
        const k = e.target.dataset.f;
        if (!k) return;
        const v = e.target.value;
        if (k === 'hours') {
          const h = Number(v.normalize('NFKC'));
          f.mins = v.trim() && h > 0 && h <= 99 ? Math.round(h * 60) : null;
          // 時間を直したら、終わりの時刻を始めの時刻に合わせる
          f.end = f.start && f.mins ? hhmm(dayTime(f.day, f.start) + f.mins * 60000) : '';
        } else if (k === 'day') { if (v) f.day = v; } else { f[k] = v; timeSpan(); }
        draw();
      });
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        switch (b.dataset.act) {
          case 'close': close(); break;
          case 'shop': f.affId = b.dataset.v || null; f.shop = f.affId ? affName(f.affId) : ''; base = null; draw(); break;
          case 'rate': f.rate = draw.rates[Number(b.dataset.v)] || null; if (f.rate) f.rate = { sb: +f.rate.sb, bb: +f.rate.bb, ante: +f.rate.ante || 0 }; draw(); break;
          case 'rate-new': openRateForm((r) => { f.rate = { sb: +r.sb, bb: +r.bb, ante: +r.ante || 0 }; draw(); }); break;
          case 'num': {
            const k = b.dataset.v;
            const v = await askAmount({ side: false, title: { inv: '投資', out: '回収', net: '収支', hands: 'ハンド数' }[k], rate: k === 'hands' ? null : f.rate, value: f[k] ?? '', zero: k !== 'hands', sign: k === 'net', del: f[k] != null && k !== 'net' ? '空にする' : '' });
            if (v == null) break;
            f[k] = v === 'del' ? null : v;
            if (k === 'net') { f.inv = null; f.out = null; }
            if ((k === 'inv' || k === 'out') && f.inv != null && f.out != null) f.net = f.out - f.inv;
            draw(); break;
          }
          case 'base': {
            const c = { affId: f.affId, shop: f.shop, rate: f.rate || { sb: 1, bb: 2, ante: 0 } };
            const r = await askBase(c, base || null, { side: false });
            if (r) { base = { sb: +r.sb, bb: +r.bb }; draw(); }
            break;
          }
          case 'save': {
            if (f.net == null) { toast('収支（か、投資と回収）を入れてください'); break; }
            if (f.day > businessDay()) { toast('これからの日付は選べません'); break; }
            const k = kOf();
            const startAt = f.start ? dayTime(f.day, f.start) : null;
            const same = rec && rec.buys.length && invested(rec) === f.inv;
            const r = {
              ...(rec || { id: uid('m') }), day: f.day, startAt, endAt: startAt != null && f.mins != null ? startAt + f.mins * 60000 : null, mins: f.mins,
              affId: f.affId, shop: f.affId ? affName(f.affId) || f.shop : '', rate: f.rate, k, out: f.out, net: f.net, hands: f.hands,
              buys: same ? rec.buys : f.inv != null ? [{ id: uid('y'), at: startAt, v: f.inv }] : [],
            };
            saved = true;
            putRecord(r);
            if (base && f.affId) setBaseRate(r, base);
            commit(); onDone?.(); close();
            toast(rec ? '直しました' : '足しました');
            break;
          }
          case 'del':
            if (!(await confirmDialog({ title: 'この記録を消しますか？', message: `${slash(rec.day)} の収支 ${signed(rec.net)} を消します。`, okText: '消す', danger: true }))) break;
            saved = true;
            { const old = JSON.stringify(rec); removeRecord(rec.id); commit(); onDone?.(); close();
              toast('消しました', { action: { label: '元に戻す', run: () => { putRecord(JSON.parse(old)); commit(); onDone?.(); } } }); }
            break;
        }
      });
    },
  });
}
