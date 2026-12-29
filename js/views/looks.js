// 外見の入力支援：用意した候補をタップして、外見の入力欄に書き足す（v47〜）
// プレイヤーの編集画面と、詳細の外見の「＋ 追加」で使う。
// 外見が空のとき（初回）は入力欄の下に候補を全部並べ、書いてあるときは「＋ 候補から選ぶ」ボタン（押すと下から候補が出る）
import { esc } from '../format.js';
import { openSheet, confirmDialog } from '../ui.js';

/**
 * 候補（multi=false の分類は1つだけ。選び直すと入れ替える）
 * pre がある分類は、入力欄に「pre＋言葉」で書く（例「顔丸」「鼻高」。「丸」だけでは何のことか分からず、顔と鼻で同じ言葉になるため）
 */
// v1.70.0：判断しにくい顔の形・鼻の形・目の形をなくし、年代を3段階（若い・中年・年配）に、髪の色を分類に分けた（質問で入れる openLooksQuiz と同じ言葉。ユーザーが案A を選択・中身は AI 判断）
export const LOOKS = [
  { name: '性別', multi: false, words: ['男性', '女性'] },
  { name: '年代', multi: false, words: ['若い', '中年', '年配'] },
  { name: '体格', multi: true, words: ['細身', '普通', 'がっちり', '太め', '背が高い', '背が低い'] },
  { name: '髪型', multi: false, words: ['短髪', 'ツーブロック', '長髪', '坊主', 'スキンヘッド', '髪薄', 'ショート', 'ボブ', 'セミロング', 'ロング', 'ポニーテール'] },
  { name: '髪の色', multi: false, words: ['茶髪', '金髪', '白髪', 'カラー'] },
  { name: 'その他', multi: true, words: ['メガネ', 'サングラス', 'ひげ', 'マスク', '帽子', 'ヘッドホン', 'イヤホン', 'タトゥー', 'イケメン', '美人', '猫', '初心者', '無口', 'おしゃべり', 'イキリ'] },
];
/** 入力欄に書く文字（pre＋言葉） */
const tokenOf = (c, w) => (c.pre || '') + w;
const tokensOf = (c) => c.words.map((w) => tokenOf(c, w));
const SEP = /([、,，])/; // 区切り（書き足すときは「、」）

/** 入力欄の文字に、その言葉が区切りの1つとして入っているか（「銀縁メガネ」は「メガネ」に数えない） */
export function hasWord(text, word) {
  return String(text || '').split('\n').some((line) => line.split(SEP).some((tok, k) => k % 2 === 0 && tok.trim() === word));
}

/** その言葉を消す（前の区切りごと。行の先頭なら後ろの区切りごと。空になった行は消す） */
export function removeWord(text, word) {
  const all = String(text || '').split('\n');
  const lines = all.map((line, i) => {
    const parts = line.split(SEP); // [言葉, 区切り, 言葉, …]
    let changed = false;
    for (let k = 0; k < parts.length; k += 2) {
      if (parts[k].trim() !== word) continue;
      changed = true;
      if (k > 0) parts.splice(k - 1, 2); else { parts.splice(0, parts.length > 1 ? 2 : 1); if (parts.length) parts[0] = parts[0].replace(/^[ \t　]+/, ''); } // 先頭なら次の言葉の前の空白も消す
      k -= 2;
    }
    const s = parts.join('');
    if (changed && !s.trim()) return i === all.length - 1 ? '' : null; // 最後の行は改行を残す
    return s;
  });
  return lines.filter((l) => l !== null).join('\n');
}

/** 末尾に書き足す（空ならそのまま、改行で終わっていればその行に、そうでなければ「、」で区切る） */
export function appendWord(text, word) {
  const t = String(text || '');
  if (!t.trim()) return word;
  if (t.endsWith('\n')) return t + word;
  return `${t.replace(/[ \t]+$/, '')}、${word}`;
}

/** タップしたときの文字：入っていれば消す。入っていなければ書き足す（1つだけの分類は、ほかの言葉を消してから） */
export function toggleWord(text, word) {
  if (hasWord(text, word)) return removeWord(text, word);
  const cat = LOOKS.find((c) => tokensOf(c).includes(word));
  let t = text;
  if (cat && !cat.multi) for (const w of tokensOf(cat)) if (w !== word && hasWord(t, w)) t = removeWord(t, w);
  return appendWord(t, word);
}

/** 候補を分類ごとに並べた HTML（入力欄に入っている言葉は色付き） */
function listHTML(text) {
  return LOOKS.map((c) => `
    <div class="lk-cat"><span class="lk-name">${esc(c.name)}${c.multi ? '<small>複数</small>' : ''}</span>
      <div class="lk-chips">${c.words.map((w) => { const tk = tokenOf(c, w); return `<button type="button" class="chip chip-toggle ${hasWord(text, tk) ? 'on' : ''}" data-look="${esc(tk)}">${esc(w)}</button>`; }).join('')}</div>
    </div>`).join('');
}
const HINT = '<small class="lk-hint">タップで入力欄に書き足す（もう一度押すと消す）</small>';
const QUIZ_BTN = '<button type="button" class="lk-quiz-open" data-look-quiz>？ 質問に答えて入れる</button>';

/**
 * 外見の入力欄に候補を付ける。box：候補を入れる要素（入力欄の外に置く。label の中だとキーボードが出るため）
 * ta：入力欄。書き換えたら input イベントを出す（呼ぶ側の保存・高さ合わせはそのまま動く）
 */
export function attachLooks(box, ta) {
  const inline = !ta.value.trim(); // 開いたときに空なら、候補を並べたまま（途中で切り替えない）
  const set = (word) => {
    ta.value = toggleWord(ta.value, word);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const draw = () => {
    box.innerHTML = inline
      ? `${QUIZ_BTN}<div class="lk-box">${listHTML(ta.value)}${HINT}</div>`
      : `<div class="lk-btns">${QUIZ_BTN}<button type="button" class="lk-open" data-look-open>＋ 候補から選ぶ</button></div>`;
  };
  draw();
  ta.addEventListener('input', () => { if (inline) draw(); });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-look]');
    if (b) { set(b.dataset.look); return; }
    // 質問に答えて入れる（v1.70.0〜）：答えを入力欄に書き足す（同じ分類の言葉は入れ替え）
    if (e.target.closest('[data-look-quiz]')) {
      openLooksQuiz({ onDone: (words) => {
        ta.value = addWords(ta.value, words);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        if (inline) draw();
      } });
      return;
    }
    if (!e.target.closest('[data-look-open]')) return;
    openSheet({
      cls: 'lk-sheet',
      render(el, close) {
        const paint = () => {
          el.innerHTML = `<div class="sheet-grip"></div><h2 class="sheet-title">外見の候補</h2>${HINT}
            <div class="lk-box">${listHTML(ta.value)}</div>
            <button class="btn btn-block" data-act="close">閉じる</button>`;
        };
        paint();
        el.addEventListener('click', (ev) => {
          const w = ev.target.closest('[data-look]');
          if (w) { set(w.dataset.look); paint(); return; }
          if (ev.target.closest('[data-act="close"]')) close();
        });
      },
    });
  });
}

// ---------- 質問に答えて外見を入れる（v1.70.0〜。ユーザーが案A＝1問ずつ答えるモンタージュ式を選択。質問の中身は AI 判断） ----------
// 形を正確に言葉にする代わりに、ぱっと見て分かることを大まかに答える。押すとすぐ次へ・分からなければ飛ばす。
// word が null の答え（「なし」「普通」「黒」）は何も書かない（見分けるのに効くのは、ほかの人と違うところだけのため）
export const QUIZ = [
  { id: 'sex', q: '性別は？', opts: [{ label: '男性' }, { label: '女性' }] },
  { id: 'age', q: '年代は？（ぱっと見で）', opts: [{ label: '若い', sub: '〜30代' }, { label: '中年', sub: '40〜50代' }, { label: '年配', sub: '60代〜' }] },
  { id: 'glass', q: 'メガネは？', opts: [{ label: 'なし', word: null }, { label: 'メガネ' }, { label: 'サングラス' }] },
  { id: 'hair', q: '髪は？', opts: [{ label: '普通', word: null }, { label: '短い', word: '短髪' }, { label: '長い', word: '長髪' }, { label: '坊主・スキン', word: '坊主' }, { label: '薄め', word: '髪薄' }] },
  { id: 'color', q: '髪の色は？', opts: [{ label: '黒', word: null }, { label: '茶', word: '茶髪' }, { label: '金', word: '金髪' }, { label: '白・灰', word: '白髪' }, { label: 'ほかの色', word: 'カラー' }] },
  { id: 'body', q: '体格は？', opts: [{ label: '普通', word: null }, { label: '細い', word: '細身' }, { label: 'がっちり' }, { label: '太め' }] },
  { id: 'wear', q: '当てはまるものは？（いくつでも）', multi: true, opts: [{ label: 'ひげ' }, { label: '帽子' }, { label: 'マスク' }, { label: 'イヤホン' }, { label: 'ヘッドホン' }, { label: 'タトゥー' }] },
  { id: 'free', q: '最後にひと言（空でよい）', free: true },
];
const wordOf = (o) => (o.word === undefined ? o.label : o.word);
/** 似ている人の書き方：「〇〇似」（「似」「っぽい」で終わっていればそのまま） */
const lookalike = (v) => (/(似|っぽい)$/.test(v) ? v : `${v}似`);

/** 答え（{ id: 選んだ番号 | 番号の配列 | { mark, like } }）から、外見に書く言葉の配列 */
export function quizWords(ans) {
  const out = [];
  for (const q of QUIZ) {
    const a = ans[q.id];
    if (a == null) continue;
    if (q.free) {
      const mark = String(a.mark || '').trim(); const like = String(a.like || '').trim();
      if (mark) out.push(mark);
      if (like) out.push(lookalike(like));
    } else if (q.multi) a.forEach((k) => out.push(wordOf(q.opts[k])));
    else { const w = wordOf(q.opts[a]); if (w) out.push(w); }
  }
  return out.filter(Boolean);
}

/** 言葉を外見の文字に書き足す（入っていれば足さない。候補の1つだけの分類は入れ替え） */
export function addWords(text, words) {
  let t = String(text || '');
  for (const w of words) if (!hasWord(t, w)) t = toggleWord(t, w);
  return t;
}

/**
 * 質問の画面（下から出るシート）。onDone(words)：保存を押したとき（言葉が1つもなければ呼ばない）
 * cls：計測卓から開くときは 'tk-side'（広い画面で卓の上に出す）
 * onPause(state)：途中で閉じたとき（×・外を押す・戻る）に、答えと何問目か { ans, step } を渡す（何も答えていなければ null）。
 *   resume にその state を渡すと続きから開く（計測卓の顔のアイコン。v1.70.0〜。ユーザー指定）。onPause がなければ、答えがあるとき閉じる前に確かめる
 */
export function openLooksQuiz({ onDone, cls = '', resume = null, onPause = null } = {}) {
  const ans = resume?.ans ? structuredClone(resume.ans) : {};
  let step = Math.min(Math.max(resume?.step || 0, 0), QUIZ.length - 1);
  const has = () => quizWords(ans).length > 0;
  const started = () => step > 0 || Object.keys(ans).length > 0;
  openSheet({
    cls: `lk-quiz-sheet ${cls}`.trim(),
    // 外を押して閉じるとき：続きから開けるなら答えを残して閉じる。そうでなければ、答えがあれば確かめる（うっかり閉じて答えが消えないように。AI 判断）
    guard: async () => {
      if (onPause) { onPause(started() ? { ans: structuredClone(ans), step } : null); return true; }
      return !has() || confirmDialog({ title: '答えを捨てて閉じますか？', okText: '捨てる', danger: true, cls });
    },
    render(el, close) {
      const finish = () => {
        const words = quizWords(ans);
        close({ force: true });
        if (words.length) onDone?.(words);
      };
      const next = () => { if (step < QUIZ.length - 1) { step++; paint(); } else finish(); };
      const paint = () => {
        const q = QUIZ[step];
        const a = ans[q.id];
        const n = q.opts?.length || 0;
        const cols = n <= 3 ? n : n === 4 ? 2 : 3;
        let body;
        if (q.free) {
          body = `<label class="lk-q-f"><span>一番目立つところ</span><input type="text" data-q-f="mark" autocomplete="off" enterkeyhint="next" placeholder="例：声が大きい・時計が派手・関西弁" value="${esc(a?.mark || '')}"></label>
            <label class="lk-q-f"><span>似ている人（芸能人・知り合いなど）</span><input type="text" data-q-f="like" autocomplete="off" enterkeyhint="done" placeholder="例：〇〇（「似」は自動で付きます）" value="${esc(a?.like || '')}"></label>
            <button class="btn btn-primary btn-block lk-q-save" data-q="save">保存</button>`;
        } else {
          body = `<div class="lk-q-opts" style="grid-template-columns:repeat(${cols},1fr)">${q.opts.map((o, k) => {
            const on = q.multi ? (a || []).includes(k) : a === k;
            return `<button class="lk-q-opt ${on ? 'on' : ''}" data-q-opt="${k}">${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`;
          }).join('')}</div>
            ${q.multi ? `<button class="btn btn-primary btn-block lk-q-next" data-q="next">次へ${(a || []).length ? '' : '（なければそのまま）'}</button>` : '<button class="lk-q-skip" data-q="skip">分からない・飛ばす</button>'}`;
        }
        const words = quizWords(ans);
        el.innerHTML = `<div class="sheet-grip"></div>
          <div class="lk-q-head"><button class="lk-q-back" data-q="back" ${step ? '' : 'disabled'}>‹ 戻る</button>
            <span class="lk-q-no">${step + 1} / ${QUIZ.length}</span><button class="lk-q-close" data-q="close" aria-label="やめる">✕</button></div>
          <div class="lk-q-dots">${QUIZ.map((_, k) => `<i class="${k <= step ? 'on' : ''}"></i>`).join('')}</div>
          <h2 class="lk-q-q">${esc(q.q)}</h2>
          ${body}
          <div class="lk-q-res"><small>外見に入る文字</small><span>${words.length ? esc(words.join('、')) : '（まだなし）'}</span></div>
          ${!q.free && words.length ? '<button class="lk-q-done" data-q="save">ここまでで保存</button>' : ''}`;
      };
      paint();
      el.addEventListener('input', (e) => {
        const f = e.target.closest('[data-q-f]');
        if (!f) return;
        ans.free = { ...(ans.free || {}), [f.dataset.qF]: f.value };
        const w = quizWords(ans); const r = el.querySelector('.lk-q-res span');
        if (r) r.textContent = w.length ? w.join('、') : '（まだなし）';
      });
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.target.closest('[data-q-f]')) return;
        e.preventDefault();
        if (e.target.dataset.qF === 'mark') el.querySelector('[data-q-f="like"]')?.focus(); else e.target.blur();
      });
      el.addEventListener('click', (e) => {
        const q = QUIZ[step];
        const o = e.target.closest('[data-q-opt]');
        if (o) {
          const k = +o.dataset.qOpt;
          if (q.multi) { const cur = ans[q.id] || []; ans[q.id] = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k].sort((x, y) => x - y); paint(); }
          else { ans[q.id] = k; next(); } // 押すとすぐ次の質問へ
          return;
        }
        const b = e.target.closest('[data-q]');
        if (!b || b.disabled) return;
        const v = b.dataset.q;
        if (v === 'back') { step = Math.max(0, step - 1); paint(); }
        else if (v === 'skip') { delete ans[q.id]; next(); }
        else if (v === 'next') next();
        else if (v === 'save') finish();
        else if (v === 'close') close();
      });
    },
  });
}
