// hare3 の収支の取り込み（v1.71.0〜。ユーザー指定で開発者だけ）。入口は確認画面（views/moneyReport.js）の題「収支」の長押し（自分の名前が「ノガード」のときだけ）
// hare3 の表をコピーした文字（貼り付けかファイル）を読む。収支のデータそのものは、このフォルダ（公開される）に入れない
import { state, commit } from '../store.js';
import { esc } from '../format.js';
import { openSheet, confirmDialog, toast } from '../ui.js';
import { icon } from '../icons.js';
import { groupMoney, sortMoney } from '../money.js';
import { signed, tone, num } from './money.js';

const SRC = 'hare3';
const pad2 = (n) => String(n).padStart(2, '0');
const hours = (m) => (Math.round((m / 60) * 10) / 10).toLocaleString('ja-JP');
const isDate = (y, m, d) => { const t = new Date(y, m - 1, d); return t.getMonth() === m - 1 && t.getDate() === d; };

/**
 * hare3 の表の文字を読む。1件は「月/日 年 収支 時間 レート」で、間は改行・タブ・空白のどれでもよい。時間・レートはなくてもよい
 * 戻り値：{ list: 収支の記録（古い順）, bad: 読めなかったところの文字 }。日付より前（見出し）は読み飛ばす
 */
export function parseHare(text) {
  const words = String(text).normalize('NFKC').replace(/[−–—]/g, '-').split(/\s+/).filter(Boolean);
  const rows = [], bad = [], n = {};
  let now = null;
  for (const w of words) { if (/^\d{1,2}\/\d{1,2}$/.test(w)) rows.push(now = [w]); else if (now) now.push(w); }
  const list = [];
  for (const r of rows) {
    const [md, y, net, ...rest] = r, [m, d] = md.split('/').map(Number);
    const rate = /^\d+(\.\d+)?-\d+(\.\d+)?$/.test(rest[rest.length - 1] || '') ? rest.pop().split('-').map(Number) : null;
    const h = rest.length ? rest.shift() : null;
    const v = /^[+-]?[\d,]+(\.\d+)?$/.test(net || '') ? Number(net.replace(/,/g, '')) : NaN;
    if (!/^20\d\d$/.test(y || '') || !isDate(+y, m, d) || !Number.isFinite(v) || rest.length || (h != null && !/^\d+(\.\d+)?$/.test(h)) || (rate && !(rate[1] > 0))) { bad.push(r.join(' ')); continue; }
    const day = `${y}-${pad2(m)}-${pad2(d)}`, mins = Number(h) > 0 ? Math.round(Number(h) * 60) : null;
    // 同じ記録には同じ id を付ける（もう一度取り込んでも増えない・直した記録を上書きしない）。同じ日の同じ内容は番号で分ける
    const key = `h3_${day}_${v}_${mins ?? ''}_${rate ? rate.join('-') : ''}`;
    n[key] = (n[key] || 0) + 1;
    list.push({ id: n[key] > 1 ? `${key}_${n[key]}` : key, src: SRC, day, startAt: null, endAt: null, mins, affId: null, shop: '',
      rate: rate ? { sb: rate[0], bb: rate[1], ante: 0 } : null, k: 1, buys: [], out: null, net: v, hands: null });
  }
  return { list: list.reverse(), bad, twice: Object.values(n).filter((c) => c > 1).length };
}

export function openMoneyImport(onDone) {
  let text = '', res = null, skip = true;
  const mine = () => state.money.list.filter((r) => r.src === SRC);
  const sum = (l) => l.reduce((a, r) => a + r.net, 0), mins = (l) => l.reduce((a, r) => a + (r.mins || 0), 0);
  /** 取り込むもの：もう入っている記録は除く。アプリで付けた記録がある日は、選んでいれば除く */
  const plan = () => {
    const ids = new Set(state.money.list.map((r) => r.id)), days = new Set(state.money.list.filter((r) => r.src !== SRC).map((r) => r.day));
    const fresh = res.list.filter((r) => !ids.has(r.id)), same = fresh.filter((r) => days.has(r.day));
    return { fresh, same, add: skip ? fresh.filter((r) => !days.has(r.day)) : fresh };
  };
  openSheet({
    kind: 'page',
    render(el, close) {
      el.innerHTML = `<header class="page-bar"><button class="ic" data-act="close" aria-label="戻る">${icon.back}</button><h1>hare3 の取り込み</h1></header>
        <div class="page-body scroll"><div class="page-inner">
          <p class="mr-note">hare3 の「日々の収支」の表をコピーして貼るか、その文字のファイルを選んでください。今の記録はそのまま残ります。</p>
          <textarea class="mi-text" id="mi-text" rows="5" placeholder="ここに貼り付け" aria-label="hare3 の表" spellcheck="false"></textarea>
          <label class="btn btn-block mi-file">ファイルを選ぶ<input type="file" accept=".txt,.csv,.tsv,text/plain" hidden></label>
          <div id="mi-out"></div></div></div>`;
      const out = el.querySelector('#mi-out');
      const draw = () => {
        const old = mine();
        const del = old.length ? `<button class="btn btn-block mo-del" data-act="clear">取り込んだ記録を全部消す（${old.length}件）</button>` : '';
        if (!res) { out.innerHTML = del; return; }
        const l = res.list, p = plan();
        const row = (k, x, b = false) => `<tr><td>${b ? `<b>${k}</b>` : k}</td><td>${num(x.length)}</td><td><b class="${tone(sum(x))}">${signed(sum(x))}</b></td><td>${hours(mins(x))}</td></tr>`;
        const been = l.length - p.fresh.length;
        const miss = [['時間', l.filter((r) => !r.mins).length], ['レート', l.filter((r) => !r.rate).length]].filter(([, c]) => c).map(([k, c]) => `${k}のない記録 ${c}件`);
        out.innerHTML = `
          ${res.bad.length ? `<div class="mr-card mi-bad"><b>読めなかったところ ${res.bad.length}件（取り込みません）</b>${res.bad.slice(0, 10).map((x) => `<div>${esc(x.slice(0, 60))}</div>`).join('')}${res.bad.length > 10 ? `<div>ほか ${res.bad.length - 10}件</div>` : ''}</div>` : ''}
          ${l.length ? `<div class="mr-card"><div class="mr-lb mr-head">読み取った記録（hare3 の表示と比べてください）</div>
            <table class="mr-tbl"><thead><tr><th>年</th><th>件数<br>（件）</th><th>収支<br>（実値）</th><th>時間<br>（h）</th></tr></thead><tbody>${row('合計', l, true)}${groupMoney([...l].sort((a, b) => (a.day < b.day ? 1 : -1)), (r) => r.day.slice(0, 4)).map(([y, x]) => row(`${y}年`, x)).join('')}</tbody></table></div>`
            : res.bad.length ? '' : '<p class="mr-note">記録が見つかりませんでした</p>'}
          ${[...miss, res.twice ? `同じ日に同じ内容の記録が ${res.twice}組あります（重ねて貼っていないか確かめてください）` : '', been ? `${been}件は、もう取り込んであります` : ''].filter(Boolean).map((x) => `<p class="mr-note">${x}</p>`).join('')}
          ${p.same.length ? `<label class="mi-skip"><input type="checkbox" id="mi-skip" ${skip ? 'checked' : ''}>アプリで付けた記録がある日は取り込まない（${p.same.length}件）</label>` : ''}
          ${l.length ? `<button class="btn btn-primary btn-block" data-act="go" ${p.add.length ? '' : 'disabled'}>${p.add.length ? `${p.add.length}件を取り込む` : '取り込むものがありません'}</button>` : ''}
          ${del}`;
      };
      const read = (t) => { text = t; res = text.trim() ? parseHare(text) : null; draw(); };
      draw();
      el.addEventListener('input', (e) => { if (e.target.id === 'mi-text') read(e.target.value); });
      el.addEventListener('change', async (e) => {
        if (e.target.id === 'mi-skip') { skip = e.target.checked; draw(); return; }
        const f = e.target.type === 'file' && e.target.files[0];
        if (!f) return;
        const t = await f.text();
        e.target.value = '';
        el.querySelector('#mi-text').value = t;
        read(t);
      });
      el.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'close') close();
        else if (act === 'go') {
          const { add } = plan(), ids = new Set(add.map((r) => r.id));
          state.money.list.push(...add); sortMoney(); commit(); onDone?.(); close();
          toast(`${add.length}件を取り込みました`, { action: { label: '元に戻す', run: () => { state.money.list = state.money.list.filter((r) => !ids.has(r.id)); commit(); onDone?.(); } } });
        } else if (act === 'clear') {
          const old = mine();
          if (!(await confirmDialog({ title: '取り込んだ記録を消しますか？', message: `hare3 から取り込んだ ${old.length}件を消します（あとで直したものも消えます）。アプリで付けた記録は残ります。`, okText: '消す', danger: true }))) return;
          state.money.list = state.money.list.filter((r) => r.src !== SRC); commit(); onDone?.(); draw();
          toast(`${old.length}件を消しました`, { action: { label: '元に戻す', run: () => { state.money.list.push(...old); sortMoney(); commit(); onDone?.(); if (el.isConnected) draw(); } } });
        }
      });
    },
  });
}
