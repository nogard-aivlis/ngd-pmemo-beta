// インフォメーションの「レンジ表」タブ：押して調べる確認画面（v1.65.3〜。ユーザー指定。「詳細」タブ infoTap.js と同じ仕組み）
// レンジ表の画面そのもの（rangeEditor.js の openRange の htmlOnly）で、見本のプレイヤー「ノガード」の RFI を描く。見本は保存しない
import { state } from '../store.js';
import { icon } from '../icons.js';
import { CELLS, topCells, ALL_POS, posColors, sceneOf } from '../range.js';
import { symbolSVG } from '../rangeData.js';
import { openRange } from './rangeEditor.js';
import { refreshAuto } from '../rangeAuto.js';
import { addScreens, tame, samplePlayer, ico, by } from './infoTap.js';

/** 見本のプレイヤー：RFI のレンジ表を塗る（1＝raise・2＝call・4＝fold） */
function rangePlayer() {
  const p = samplePlayer();
  const now = Date.now();
  const paint = (fill) => { const c = Array(CELLS).fill('0'); fill(c); return { c: c.join(''), updatedAt: now }; };
  const set = (c, cells, v) => cells.forEach((i) => { c[i] = String(v); });
  const top = (pct) => [...topCells(pct)];
  const strong = new Set(top(3));
  p.ranges = {
    'rfi:EP': paint((c) => set(c, top(12), 1)),
    'rfi:LJ': paint((c) => set(c, top(17), 1)),
    // CO：一番強いハンドは塗らずに EP から来た raise（暗い色）を見せる。raise の下に少しリンプ（call）、弱いハンドは fold。raise と call の両方のマスも
    'rfi:CO': paint((c) => {
      set(c, top(26).filter((i) => !strong.has(i)), 1);
      set(c, top(32).filter((i) => !top(26).includes(i)), 2);
      set(c, [...topCells(40, true)], 4);
      const mix = top(26).filter((i) => !strong.has(i)).slice(-3);
      set(c, mix, 3);
    }),
    'rfi:BTN': paint((c) => set(c, top(40), 1)),
    'rfi:SB': paint((c) => { set(c, top(30), 1); set(c, top(55).filter((i) => !top(30).includes(i)), 2); }),
  };
  // 自動塗り（v1.68.2〜）：MP は自動、CO は自分で塗った表が自動の形と大きくずれている（警告）。推定はインフォメーションに出さない（ユーザー指定）
  p.stats = { ...p.stats,
    MP: { h: 40, v: 6, p: 5, to: 6, t: 1, ro: 30, rr: 4 },
    CO: { ...p.stats.CO, ro: 30, rr: 4 } };
  refreshAuto(p, ['rfi'], 20);
  return p;
}

/** レンジ表の画面の HTML（見本）。表示の切り替え（平面・段差・斜め）は描くあいだだけ「平面」にする（斜めは画面で余白を詰めるため） */
function rangeScreen(pos) {
  const keep = state.settings.rangeView, keepMin = state.settings.autoMin;
  state.settings.rangeView = 'flat';
  state.settings.autoMin = 20; // 自動塗りの回数も、描くあいだだけ初めの 20回（見本の印・帯がいつも同じに出るように）
  try { return tame(openRange({ player: rangePlayer(), scene: 'rfi', pos, htmlOnly: true }) || ''); } finally { state.settings.rangeView = keep; state.settings.autoMin = keepMin; }
}

export function rangeTapHTML() {
  return `<p class="info-p ix-lead">知りたい箇所をタップしてください</p>
    <h3 class="gd-sub ix-sub">レンジ表の確認画面（ポジションのタブ）</h3>
    <div class="ix-screen ix-screen-range" data-ix-screen="range">${rangeScreen('CO')}</div>
    <h3 class="gd-sub ix-sub">レンジ表の確認画面（統合のタブ）</h3>
    <div class="ix-screen ix-screen-range" data-ix-screen="rangeall">${rangeScreen(ALL_POS)}</div>`;
}

// 説明の見本（レンジ表と同じクラス）
const scene = (t, on = false) => `<span class="rg-scene ${on ? 'on' : ''}">${t}</span>`;
const rtab = (t, on = false, all = false) => `<span class="rg-tab ${all ? 'rg-tab-all' : ''} ${on ? 'on' : ''}">${t}</span>`;
const pc = (cls, a, v) => `<span class="rg-pc ${cls}"><i></i>${a} <b>${v}%</b></span>`;
const pen = (cls, a, on = false) => `<span class="rg-pen ${cls} ${on ? 'on' : ''}"><i></i>${a}</span>`;
const lg = (sym, t, on = false) => `<span class="rg-lg ${on ? 'on' : ''}">${sym ? `<b>${symbolSVG(sym)}</b>` : ''}${t}</span>`;
const mk = (sym, act) => `<i class="mk mk-${act}">${symbolSVG(sym)}</i>`;
/** マス1つの見本（bg＝背景） */
const cell = (name, bg, cls = '', marks = '') => `<span class="rg-cell ix-cell ${cls}" style="background:${bg}"><span>${name}</span>${marks ? `<span class="rg-mks">${marks}</span>` : ''}</span>`;
const half = (a, b) => `linear-gradient(90deg, ${a} 50%, ${b} 50%)`;
const tmk = (cls, t) => `<span class="ix-tmk"><i class="rg-tmk ${cls}">${t}</i></span>`;
const band = (cls, html) => `<span class="rg-auto ${cls} ix-band">${html}</span>`;
const dtabs = (list) => `<span class="rg-dtabs ix-dtabs">${list.map((t, i) => `<span class="rg-dtab ${i ? '' : 'on'}">${t}</span>`).join('')}</span>`;

const TIP_DEFS = () => {
  const pcs = posColors(sceneOf('rfi'));
  return {
    'r-top': { no: 'R1', t: '上の帯', rows: [
      [ico(icon.close), '閉じる', 'レンジ表を閉じる'],
      [null, 'レンジ表 ノガード', 'このレンジ表のプレイヤー'],
      [`<span class="btn btn-sm rg-save">${icon.share}<span>画像で共有</span></span>`, '画像で共有', '表を画像にして共有する（横 720px）。プレイヤー名と記録の記号は入らない。統合は表示中の見た目で作る'],
    ] },
    'r-scene': { no: 'R2', t: '場面', rows: [
      [scene('RFI', true), 'RFI', 'オープン（リンプ込み）。ポジションごと'],
      [scene('vsRFI'), 'vsRFI', 'オープンを受けたとき。自分の席ごと。cc・3cc・3bet・sqz をまとめた表'],
      [scene('vs3bet'), 'vs3bet', 'オープンして 3bet を受けたとき。IP / OOP / bvb（4bet と 3bet へのコールをまとめた表）'],
      [scene('iso'), 'iso', 'リンパーに対するアイソレーション。bvb / その他。計測卓で作った iso の記録も載る（raise した人とリンプした人がみんなブラインドなら bvb）'],
    ] },
    'r-tabs': { no: 'R3', t: 'ポジションのタブ', rows: [
      [rtab('統合', false, true), '統合', 'その場面の全ポジションを重ねて見る（下の「統合のタブ」の確認画面）'],
      [rtab('CO', true), 'ポジション', 'そのポジションの表を塗る'],
      [`${tmk('is-auto', '自')}${tmk('is-warn', '!')}`, '印', '自＝自動で塗った表、!＝自分で塗った表が自動の形と大きくずれている表。レンジ表の一覧の図にも出る'],
    ] },
    'r-stat': { no: 'R4', t: '計測卓の数字', rows: [
      [null, 'VPIP / PFR / 3bet / Ft3', '計測卓で数えたその席の数字（RFI・vsRFI の各ポジションのタブだけ。その席を数えていなければ出ない）。画像には入らない'],
    ] },
    'r-pcs': { no: 'R5', t: '%', rows: [
      [pc('a-r', 'raise', '18.1'), 'raise / call / fold', 'その表で塗った組み合わせの割合（1326 通りのうち）。前のポジションから来た分（暗い色）も入る'],
      [`${pc('a-r is-cur', 'raise', '30.2')}`, '統合', 'どれかのポジションで raise（call）が入っている組み合わせの割合。下の raise / call で選んでいる方が明るい'],
    ] },
    'r-legend': { no: 'R6', t: '記録の記号', rows: [
      [`${mk('●', 0)}${mk('◯', 0)}${mk('▲', 0)}${mk('△', 0)}${mk('■', 0)}`, 'RFI・vs3bet・iso', 'サイズの小さい順（6つ目からはごく小さな点）。色はアクション（赤 raise・緑 call・青 fold）'],
      [`${mk('●', 1)}${mk('◯', 1)}${mk('▲', 0)}${mk('△', 0)}${mk('■', 1)}`, 'vsRFI', '● cc ／ ○ 3cc ／ ▲ 3bet ／ △ sqz（前にコールした人がいる 3bet）／ ■ HH（サイズは問わない）'],
      [lg('', 'L'), 'L', 'リンプ'],
      [lg('■', 'HH'), 'HH', 'HH から拾った記録（長押しの詳細で、オリジナルかコーラーかが分かる）'],
      [null, 'Jam', 'オールイン'],
      [`${lg('', '全て', true)}${lg('●', '2.5')}`, '絞り込み', '押すとその記号だけ表に出す（全てで元に戻す）'],
    ] },
    'r-cell': { no: 'R7', t: 'マス', rows: [
      [`${cell('AKs', 'var(--act-r)', 'is-set')}${cell('76s', 'var(--act-c)', 'is-set')}${cell('72o', 'var(--act-f)', 'is-set')}`, '色', 'raise（赤）・call（緑）・fold（青）'],
      [cell('KJs', half('var(--act-r)', 'var(--act-c)'), 'is-set'), '2色', '1つのマスに複数のアクションを入れると、左から raise・call・fold の順に塗り分ける'],
      [cell('AA', 'var(--act-r-dim)', 'is-set is-inh'), '暗い色', '前のポジションの raise・call（RFI・vsRFI。表示だけで、この表には保存しない）。raise を塗ると上書き、call・fold を塗ると並べる'],
      [cell('AKo', 'var(--act-r)', 'is-set', mk('●', 0) + mk('◯', 0)), '記号', '記録したハンド（上の「記録の記号」）。3つまでは普通の大きさ、4つ以上は小さくして並べる'],
      [null, '長押し', 'そのハンドの記録の詳細を下の欄に出す（統合はタップで、ポジションごとのアクションも）'],
    ] },
    'r-pens': { no: 'R8', t: 'ペン', rows: [
      [`${pen('a-r', 'raise', true)}${pen('a-c', 'call')}${pen('a-f', 'fold')}`, 'raise / call / fold', '選んでマスをタップするか、なぞって塗る。同じアクションのマスをもう一度なぞると外れる。塗るたびに保存'],
      ['<span class="rg-pen rg-erase">消す</span>', '消す', 'なぞったマスを空にする'],
    ] },
    'r-slider': { no: 'R9', t: '% スライダー', rows: [
      [null, '上位', '選んだアクションを強い順の上位から塗る（5% 刻み。RFI・vsRFI は傾向も反映）。raise は範囲内の call のマスも raise にする'],
      [null, 'raise込み', 'call は raise 込みの %。raise のマスはそのまま残し、上回った分だけ call を塗る'],
      [null, '下位', 'fold は弱い順の下位から塗る'],
    ] },
    'r-tools': { no: 'R10', t: '全部消す・ひとつ戻す', rows: [
      ['<span class="btn">↶ ひとつ戻す</span>', 'ひとつ戻す', '塗った操作を戻す（50 回まで）'],
      ['<span class="btn">全部消す</span>', '全部消す', 'その表を全部消す（確認あり。ひとつ戻すで戻せる）。RFI・vsRFI は空の「自分で塗った表」になり、自動では塗らない'],
    ] },
    'r-auto': { no: 'R13', t: '自動で塗る', rows: [
      [band('is-on', '<b>自動</b><span>RFI 13%</span>'), '自動', 'RFI・vsRFI の空の表は、計測卓で数えた回数が設定の回数（システム →「計測卓」）になると自動で塗る。数字が変わるたびに塗り直す'],
      [band('is-warn', '<b>⚠ ずれ大</b>'), '自分で塗った表', '自動の表に塗ると自分で塗った表になり、自動では塗り直さない。自動の形と大きくずれると警告が出る'],
      ['<span class="rg-auto-back">自動塗りに戻す</span>', '自動塗りに戻す', '自分で塗った表を自動の表に戻す（ひとつ戻すで戻せる）'],
      [null, 'vsRFI', '上から raise だけ・raise と call の混合・call だけの順に塗る'],
    ] },
    'r-tilt': { no: 'R14', t: '傾向', rows: [
      [null, 'Ax・pp・スーテッド・2BW・コネクタ', 'その分類のハンドを多め／少なめに（その場面の全ポジション共通）。塗る量は変えず形だけ変える（自動の表と % スライダー）'],
      [null, 'その他', 'どの分類にも入らないハンド。ほかの5本と反対に自動で動く'],
      [null, '混合', 'vsRFI だけ。raise と call を両方入れるマスの量（初めは半分）'],
      ['<span class="rg-tl-reset">全部 並 に戻す</span>', '全部 並 に戻す', '5本を「並」に戻す（混合はそのまま）'],
      ['<i class="rg-tl-gi"></i>', '推測（点線の薄い丸）', '見たハンド（RFI・cc・3bet・HH の記録のハンド）が自動の表から外れるのが一番少なくなる傾向を推測して、スライダーの上に薄い丸で出す。見たハンドが少ないうちは少しだけ動かし、見るほど大きく。少なめにするのは主に「その他」。スライダーは動かさないので、合わせるかはお好みで'],
    ] },
    'r-dock': { no: 'R15', t: '下の欄', rows: [
      [dtabs(['傾向', '塗る', '説明']), '下の欄', '表の下（広い画面は右）。タブで「傾向」（RFI・vsRFI）・「塗る」（ペン・% スライダー・全部消す・ひとつ戻す）・「説明」を切り替える。開いたときは「傾向」。画面はスクロールしない。表を塗れるのは「塗る」のときだけ（ほかのタブでは、マスを押すと記録を見る）'],
      [dtabs(['表示', '説明']), '統合', '「表示」（raise / call・平面／段差／斜め）と「説明」'],
    ] },
    'r-all': { no: 'R11', t: '統合のマス', rows: [
      [`${cell('AA', pcs[0].color, 'is-set')}${cell('A5s', pcs[2].color, 'is-set is-light')}${cell('K9s', pcs[4].color, 'is-set')}`, 'マスの色', 'そのアクションが入っている一番早いポジションの色（見るだけ。直すときは各ポジションのタブで）'],
      [`${pen('a-r', 'raise', true)}${pen('a-c', 'call')}`, 'raise / call', '統合で見るアクションを切り替える（fold はない）'],
      [`<span class="rg-view-seg"><button class="on" tabindex="-1">平面</button><button tabindex="-1">段差</button><button tabindex="-1">斜め</button></span>`, '表示', '平面・段差（早いポジションほど高い）・斜めを切り替える（RFI・vsRFI の統合だけ）。画像も今の表示で作る'],
    ] },
    'r-poslg': { no: 'R12', t: 'ポジションの色', rows: [
      [`<span class="rg-poslg ix-poslg">${pcs.map((x) => `<span><i style="background:${x.color}"></i>${x.label}</span>`).join('')}</span>`, '早い順', '紺 → 朱 → 金 → 深緑 → シアン → 白 → 赤紫（vsRFI の BB は灰）。vs3bet は OOP → IP → bvb、iso は その他 → bvb の順'],
    ] },
  };
};

// 押す所 → 説明の行（上から順に調べる。細かいものを先に。v1.65.3〜 押した部品の行だけ。押す部品がない行は関係の深い行と一緒に）
const BASE = [
  ['.page-bar [data-ix-act="close"]', 'r-top:1'], ['.page-bar h1', 'r-top:2'], ['.rg-save', 'r-top:3'],
  ['.rg-scene', by(['r-scene:1', 'r-scene:2', 'r-scene:3', 'r-scene:4'], (el) => `r-scene:${{ rfi: 1, vsrfi: 2, vs3: 3, iso: 4 }[el.dataset.v] || 1}`)],
  // タブの印（自動塗り。v1.68.2〜）：印の種類の説明と一緒に
  ['.rg-tmk.is-auto', 'r-tabs:3+r-auto:1,4'], ['.rg-tmk.is-warn', 'r-tabs:3+r-auto:2,3'],
  ['.rg-tab-all', 'r-tabs:1'], ['.rg-tab', 'r-tabs:2'], ['.rg-stat', 'r-stat:1'],
  // 記号の絞り込み：見本は RFI なので、vsRFI の記号・L・Jam の説明もサイズの記号と一緒に
  ['.rg-lg', by(['r-legend:6', 'r-legend:4,6', 'r-legend:3,6', 'r-legend:1,2,3,5,6'], (el) => {
    const v = el.dataset.v;
    return v === 'all' ? 'r-legend:6' : v === 'HH' ? 'r-legend:4,6' : v === 'L' ? 'r-legend:3,6' : 'r-legend:1,2,3,5,6';
  })],
];
const RANGE_MAP = [...BASE,
  ['.rg-pc', 'r-pcs:1'],
  // マス（ハンド）は探しにくいので、まとめて出す（ユーザー指定）
  ['.rg-grid', 'r-cell'],
  ['.rg-erase', 'r-pens:2'], ['.rg-pen', 'r-pens:1'], ['.rg-slider', 'r-slider:1,2,3'],
  // 表の上の帯と傾向のスライダー（v1.68.2〜）
  ['.rg-auto-back', 'r-auto:3'],
  ['.rg-auto', by(['r-auto:1,4', 'r-auto:2,3'], (el) => (el.classList.contains('is-warn') || el.classList.contains('is-manual') ? 'r-auto:2,3' : 'r-auto:1,4'))],
  ['.rg-tl-reset', 'r-tilt:4'], ['.rg-tl-row.is-auto', 'r-tilt:2,5'], ['.rg-tl-row', 'r-tilt:1,3,5'], ['.rg-tilt', 'r-tilt:1,2,3,5'],
  ['.rg-dtabs', 'r-dock:1'], // 下の欄のタブ（v1.69.0〜）
  ['.rg-tools [data-ix-act="undo"]', 'r-tools:1'], ['.rg-tools [data-ix-act="clear"]', 'r-tools:2'],
  ['.rg-hint', by(['r-cell:5', 'r-cell:3', 'r-auto:1,2', 'r-tilt:1,2,5', 'r-pens:1+r-slider:1,3'], (el) => {
    const t = el.textContent;
    return t.startsWith('マスを長押し') ? 'r-cell:5' : t.includes('暗い色') ? 'r-cell:3' : t.includes('自動で塗ります') ? 'r-auto:1,2' : t.startsWith('傾向スライダー') ? 'r-tilt:1,2,5' : 'r-pens:1+r-slider:1,3';
  })],
];
const ALL_MAP = [...BASE,
  ['.rg-dtabs', 'r-dock:2'], ['.rg-pc', 'r-pcs:2'], ['.rg-view', 'r-all:3'], ['.rg-poslg', 'r-poslg:1'],
  ['.rg-grid .rg-mks', 'r-cell:4,5'], ['.rg-grid', 'r-all:1+r-cell:5'], ['.rg-cmodes', 'r-all:2'], ['.rg-hint', 'r-all:1'],
];
addScreens(['range', 'rangeall'], { map: { range: RANGE_MAP, rangeall: ALL_MAP }, tips: TIP_DEFS });
