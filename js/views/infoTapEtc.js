// インフォメーションの「そのほか」タブ：押して調べる確認画面（v1.65.3〜。ユーザー指定。「詳細」タブ infoTap.js と同じ仕組み）
// システムの画面そのもの（system.js の sysBodyHTML・sysTabsHTML）で、4つのタブを描く。プライベート卓は見本の数字（描くあいだだけ足して戻す。保存しない）
import { state } from '../store.js';
import { icon } from '../icons.js';
import { APP_VERSION } from '../version.js';
import { IS_BETA } from '../channel.js';
import { sysBodyHTML, sysTabsHTML } from './system.js';
import { addScreens, tame, ico } from './infoTap.js';

const PRIV_DAY = '2026-12-20';
const R = (name, h, v, p, to, t, fo, ff, kind = 'anon') => ({ who: kind === 'me' ? { kind: 'me' } : { kind: 'anon', aid: `ix-${name}` }, name, h, v, p, to, t, fo, ff });
const PRIV_SAMPLE = [
  { day: PRIV_DAY, rows: { me: R('自分', 64, 15, 11, 9, 2, 3, 2, 'me'), a: R('ノガード', 64, 21, 16, 13, 3, 4, 3), b: R('アイヴリス', 58, 30, 9, 12, 1, 2, 0), c: R('サンプル', 22, 12, 2, 4, 0, 0, 0) } },
  { day: '2026-12-13', rows: { me: R('自分', 40, 9, 7, 6, 1, 1, 1, 'me') } },
];

/** システムの画面（見本）。tab＝基本・一覧・計測卓・プライベート卓 */
function sysScreen(tab) {
  const keep = state.privDays;
  state.privDays = PRIV_SAMPLE;
  try {
    const html = tame(`<header class="page-bar">
        <span class="ic">${icon.back}</span><h1>システム</h1>
        <span class="sys-head-ver">${APP_VERSION}${IS_BETA ? ' β' : ''}</span>${ico(icon.info)}
      </header>
      <nav class="tabs sys-tabs">${sysTabsHTML(tab)}</nav>
      <div class="page-inner">${sysBodyHTML(tab, { privDay: PRIV_DAY })}</div>`).replace(/\sinert(?=[\s>])/g, ''); // 一覧の見本も押して調べられるように
    const box = document.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('.sys-beta').forEach((el) => el.remove()); // テスト用アプリの欄は出さない（開発者しか使わないため。ユーザー指定）
    return box.innerHTML;
  } finally { state.privDays = keep; }
}

export function etcTapHTML() {
  const scr = (tab, label) => `<h3 class="gd-sub ix-sub">システムの確認画面（${label}）</h3><div class="ix-screen ix-screen-sys" data-ix-screen="sys-${tab}">${sysScreen(tab)}</div>`;
  return `<p class="info-p ix-lead">知りたい箇所をタップしてください</p>
    <p class="info-p">一覧の右上の歯車（システム）の画面です。タブごとに並べています</p>
    ${scr('base', '基本')}${scr('list', '一覧')}${scr('table', '計測卓')}${scr('priv', 'プライベート卓')}`;
}

const stepper = (v) => `<span class="stepper"><button tabindex="-1">−</button><span class="stepper-val">${v}</span><button tabindex="-1">＋</button></span>`;

// 押したときの説明（ID：S）。各行は［見本・項目・説明］
const TIP_DEFS = () => ({
  's-top': { no: 'S1', t: '上の帯とタブ', rows: [
    [ico(icon.back), '戻る', '一覧に戻る'],
    [`<span class="sys-head-ver">${APP_VERSION}</span>`, 'バージョン', '今のアプリのバージョン（テスト用アプリは β が付く）'],
    [null, 'タブ', '基本（自分・タグ・所属・レート・日付の切り替え時刻・バックアップ）／一覧（表示の大きさ・ハンドの表示・古い記録を薄くする）／計測卓（店舗・レート・レーキ・マーカーの大きさ・卓の色）／プライベート卓（日付ごとの数字）'],
    ['<i class="alert-dot"></i>', '赤い点', 'バックアップの時期（「基本」のタブとバックアップの行にも付く）'],
  ] },
  's-me': { no: 'S2', t: '自分', rows: [
    [null, '自分', '自分の名前'],
  ] },
  's-names': { no: 'S3', t: 'タグ・所属・レート', rows: [
    [null, 'タグの編集', 'プレイヤーに付けるタグを足す・名前を変える・並べ替える・消す'],
    [null, '所属の編集', '店舗などの所属。REGは削除不可。プライベートは計測卓での使用のみ'],
    [null, 'レートの編集', 'レートを足す・消す。右は今の初期値'],
  ] },
  's-hour': { no: 'S4', t: '日付の切り替え時刻（営業日）', rows: [
    [stepper('5:00'), '切り替え時刻', '日付の区切り（初めは朝 5 時）。計測卓・履歴・古い記録を薄くするの「今日」はこの区切りに従う（更新順タブだけは 0 時区切り）'],
  ] },
  's-backup': { no: 'S5', t: 'バックアップ', rows: [
    [null, '最終', '最後に「共有して保存」した日時'],
    [null, 'ファイルとして保存', '.json をダウンロード（最終バックアップには数えない）'],
    [null, '共有して保存', '.txt で共有メニューへ。共有先を選んだ時点で最終バックアップとして記録'],
    ['<i class="alert-dot"></i>', '通知', '最終バックアップより後の更新が 15 営業日以上たまると、赤い点が付く'],
    [null, 'アイコンの通知', 'オンにすると、赤い点の条件で音なし通知を出す'],
    [null, '復元', '.json / .txt どちらでも読める。今のデータは全部置き換わる'],
    [null, '元に戻す', '復元してから 7 日のあいだは、復元の前のデータに戻せる（戻すと、復元の後に入れた記録は消える）'],
    [null, 'この端末の保存', '「消されない」なら、ブラウザの空きが少なくなってもデータを消されない。「通常」のとき意図しないタイミングで消される可能性があります'],
  ] },
  's-data': { no: 'S6', t: 'データ', rows: [
    [null, 'この端末の中だけ', 'データは端末の中だけに保存する（外には送らない）'],
    [null, '同じ記録', '完全に同じ記録は追加しない。同じ名前のプレイヤーは別人として追加し、警告を出す'],
  ] },
  's-scale': { no: 'S8', t: '一覧の表示の大きさ', rows: [
    [stepper('100%'), '大きさ', '一覧の名前・VPIP の行・RFI などの欄'],
  ] },
  's-hands': { no: 'S9', t: 'ハンドの表示', rows: [
    [stepper('8個'), 'ハンドの数', '一覧のハンドの行に出す数。残りは「+5」のように数だけ出す'],
  ] },
  's-fade': { no: 'S10', t: '古い記録を薄くする', rows: [
    [stepper('1ヶ月'), '期間', 'これより前の記録の額・ハンドを一覧で薄く出す'],
  ] },
  's-lsample': { no: 'S11', t: '一覧の見本', rows: [
    [null, '見本', '設定の確認見本'],
  ] },
  's-shops': { no: 'S12', t: '店舗・レート・レーキ', rows: [
    [null, '組', '店舗ごとに、レートとレーキの組を登録する。計測卓で店舗を選ぶと、その店舗の組が出る（押すとレートとレーキが卓に入る）'],
    [null, 'レーキ', '% レーキ（上限・端数の切り上げ／切り捨て）か、タイムレーキ（/h・/0.5h）。単位は bb か点数'],
  ] },
  's-mark': { no: 'S13', t: '計測卓のマーカーの大きさ', rows: [
    [stepper('12px'), '大きさ', '分割マーカー（R・I・O・B）の丸の大きさ'],
  ] },
  's-color': { no: 'S14', t: '計測卓の色', rows: [
    [null, 'テーブル', '緑・青・ワインレッド・紫・チャコール'],
    [null, 'プレイヤー（席）', '濃い灰・紺・明るい灰・黒・茶・白'],
    [null, 'ディーラー', '茶・黒×金・紺×銀・赤×金・白×黒'],
  ] },
  's-tsample': { no: 'S15', t: '計測卓の見本', rows: [
    [null, '見本', '設定の確認見本'],
  ] },
  's-priv': { no: 'S16', t: 'プライベート卓', rows: [
    [null, '日付', '店舗が「プライベート」の計測卓で数えた日（新しい日付から10日分）。押すとその日の表'],
    [null, '表', 'その日の1人1行の合計（ポジションは分けない）。自分・REG の人・名前なしも出す。ハンドの多い順'],
    [null, 'コピー', 'Excel にそのまま貼れる形（タブ区切り・1行目が見出し）'],
    [null, 'ファイルで保存（CSV）', 'その日の数字を CSV で保存。割合と回数（VPIP・PFR の回数、3bet と Ft3 の回数と機会）'],
  ] },
});

// 押す所 → 説明（上から順に調べる。細かいものを先に）
const HEAD = [['.page-bar, .sys-tabs', 's-top']];
const MAPS = {
  'sys-base': [...HEAD, ['[data-ix-act="me"]', 's-me'], ['[data-ix-act="tags"], [data-ix-act="affs"], [data-ix-act="rates"]', 's-names'],
    ['[data-ix-act="hour"], .sys-row-static', 's-hour'], ['[data-ix-act="backup"]', 's-backup'], ['.sys-foot', 's-data']],
  'sys-list': [...HEAD, ['.sys-ls-sample', 's-lsample'], ['[data-ix-act="ls"]', 's-scale'], ['[data-ix-act="hm"]', 's-hands'], ['[data-ix-act="fm"]', 's-fade'],
    ['.sys-row-static:nth-of-type(1)', 's-scale'], ['.sys-row-static:nth-of-type(2)', 's-hands'], ['.sys-row-static:nth-of-type(3)', 's-fade']],
  'sys-table': [...HEAD, ['[data-ix-act="shops"]', 's-shops'], ['.sys-tk-sample', 's-tsample'], ['.tkc-row', 's-color'], ['.sys-row-static', 's-mark']],
  'sys-priv': [...HEAD, ['.sys-note, .pv-days, .pv-wrap, .pv-btns, .pv-hint, .dt-none', 's-priv']],
};
addScreens(Object.keys(MAPS), { map: MAPS, tips: TIP_DEFS });
