// 画面の描画と操作
const list = document.getElementById('lineup');
let lineup = [];

function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function formatAverage(average) {
  return average.toFixed(3).replace(/^0/, '');
}

// 各段階の下限（金、オレンジ、水色の順）。どれにも届かなければ白のまま
const TIERS = {
  average: [0.300, 0.280, 0.260],
  homeRuns: [30, 20, 10],
  steals: [30, 20, 10],
};
const TIER_CLASSES = ['gold', 'orange', 'blue'];

function statElement(className, label, key, value, text) {
  const tier = TIERS[key].findIndex((min) => value >= min);
  const el = element('span', className, label);
  el.append(element('span', `value ${TIER_CLASSES[tier] || ''}`.trim(), text));
  return el;
}

// 古い記録には年齢などがないので、ある項目だけを並べる
function metaText(player) {
  return [player.position, player.age && `${player.age}歳`].filter(Boolean).join('・');
}

function moveButton(label, ariaLabel, from, to) {
  const button = element('button', 'move', label);
  button.type = 'button';
  button.setAttribute('aria-label', ariaLabel);
  button.disabled = to < 0 || to >= lineup.length;
  button.addEventListener('click', () => {
    [lineup[from], lineup[to]] = [lineup[to], lineup[from]];
    render();
  });
  return button;
}

const toast = document.getElementById('toast');
let previousLineup = null; // 引き直す直前の9人

// 「元に戻す」は、次の操作をしたら消す
function hideUndo() {
  toast.hidden = true;
  previousLineup = null;
}

function render() {
  hideUndo();
  // 打順や選手が変わったら、前の結果は消す
  result.replaceChildren();
  list.replaceChildren(...lineup.map((player, i) => {
    const card = element('li', '');
    card.player = player;

    const handle = element('span', 'handle', '≡');
    card.addEventListener('pointerdown', (event) => pressCard(event, card));

    const stats = element('div', 'stats');
    stats.append(
      statElement('average', '', 'average', player.average, formatAverage(player.average)),
      statElement('home-runs', '本塁打 ', 'homeRuns', player.homeRuns, player.homeRuns),
      statElement('steals', '盗塁 ', 'steals', player.steals, player.steals),
    );
    const info = element('div', 'info');
    const title = element('div', 'title');
    title.append(element('span', 'name', player.name), element('span', 'meta', metaText(player)));
    info.append(title, stats);

    card.append(handle, element('span', 'order', i + 1), info,
      moveButton('↑', `${player.name}を上へ`, i, i - 1),
      moveButton('↓', `${player.name}を下へ`, i, i + 1));
    return card;
  }));
}

// 指で掴むまでの長押し時間（ミリ秒）と、その間に許すぶれ（px）
const HOLD_MS = 250;
const MOVE_TOLERANCE = 8;
let dragging = false;

// ドラッグ中だけ画面スクロールを止める（passive: false でないと止められない）
list.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
// 長押しで出るメニューを抑える
list.addEventListener('contextmenu', (e) => e.preventDefault());

// ≡ はすぐ掴む。それ以外の場所は、指なら長押し、マウスなら少し動かすと掴む。
// 長押しの前に指を動かした場合は、通常の画面スクロールになる
function pressCard(event, card) {
  if (!event.isPrimary || event.button !== 0 || dragging || event.target.closest('button')) return;
  if (event.target.closest('.handle')) {
    event.preventDefault();
    startDrag(event.pointerId, card, event.clientY);
    return;
  }
  const touch = event.pointerType === 'touch';
  let timer = 0;
  const cancel = () => {
    clearTimeout(timer);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', cancel);
    window.removeEventListener('pointercancel', cancel);
  };
  const grab = () => {
    cancel();
    if (card.isConnected && !dragging) startDrag(event.pointerId, card, event.clientY);
  };
  const onMove = (e) => {
    if (e.pointerId !== event.pointerId) return;
    if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) <= MOVE_TOLERANCE) return;
    if (touch) cancel(); else grab();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', cancel);
  window.addEventListener('pointercancel', cancel);
  if (touch) timer = setTimeout(grab, HOLD_MS);
}

const SLIDE_MS = 160;
const SCROLL_EDGE = 80; // 画面の上下端からこの距離に入ると自動スクロール
const SCROLL_MAX = 14; // 1フレームあたりの最大スクロール量（px）

function vibrate(ms) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

// DOM を並べ替え、位置が変わったカードを元の位置からすべらせる
function slide(except, change) {
  const items = [...list.children].filter((el) => el !== except);
  const before = items.map((el) => el.getBoundingClientRect().top);
  items.forEach((el) => el.getAnimations().forEach((animation) => animation.cancel()));
  change();
  items.forEach((el, i) => {
    const delta = before[i] - el.getBoundingClientRect().top;
    if (delta) el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: 'ease-out' });
  });
}

function bounce(card) {
  card.animate(
    [{ transform: 'scale(1.04)' }, { transform: 'scale(0.97)' }, { transform: 'scale(1.01)' }, { transform: 'none' }],
    { duration: 260, easing: 'ease-out' },
  );
}

function startDrag(pointerId, card, startY) {
  dragging = true;
  vibrate(15);

  // カードは指に追従させ、元の位置には隙間（プレースホルダ）を置く
  const rect = card.getBoundingClientRect();
  const grabOffset = startY - rect.top;
  const gap = element('li', 'placeholder');
  gap.style.height = `${rect.height}px`;
  card.before(gap);
  Object.assign(card.style, { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  card.classList.add('dragging');

  let y = startY;
  let frame = 0;
  const others = () => [...list.children].filter((el) => el !== card && el !== gap);

  // 浮いたカードの中心より上にあるカードの数が、隙間の入る位置になる
  const place = () => {
    card.style.top = `${y - grabOffset}px`;
    const center = y - grabOffset + rect.height / 2;
    const cards = others();
    const listTop = list.getBoundingClientRect().top - list.offsetTop;
    // すべっている途中の位置ではなく、並び終えた位置（offsetTop）で判定する
    const index = cards.filter((el) => listTop + el.offsetTop + el.offsetHeight / 2 < center).length;
    const target = cards[index] || null;
    const current = others().filter((el) => gap.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).length;
    if (index !== current) slide(card, () => list.insertBefore(gap, target));
    cards.forEach((el, i) => { el.querySelector('.order').textContent = i < index ? i + 1 : i + 2; });
    card.querySelector('.order').textContent = index + 1;
  };

  // 端に寄せている間は、指が止まっていてもスクロールし続ける
  const autoScroll = () => {
    const depth = y < SCROLL_EDGE ? y - SCROLL_EDGE : Math.max(0, y - (window.innerHeight - SCROLL_EDGE));
    if (depth) {
      const from = window.scrollY;
      window.scrollBy(0, Math.max(-1, Math.min(1, depth / SCROLL_EDGE)) * SCROLL_MAX);
      if (window.scrollY !== from) place();
    }
    frame = requestAnimationFrame(autoScroll);
  };

  const onMove = (e) => {
    if (e.pointerId !== pointerId) return;
    y = e.clientY;
    place();
  };

  const finish = () => {
    dragging = false;
    // ドラッグ中に引き直しなどで描き直された場合は、何もしない
    if (!card.isConnected || !gap.isConnected) return;
    gap.replaceWith(card);
    card.classList.remove('dragging');
    card.removeAttribute('style');
    const moved = card.player;
    const next = [...list.children].map((li) => li.player);
    // 順番が変わらなければ、シミュレーション結果を残す
    if (next.some((player, i) => player !== lineup[i])) {
      lineup = next;
      render();
    }
    bounce([...list.children].find((li) => li.player === moved));
    vibrate(10);
  };

  const onEnd = (e) => {
    if (e.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onEnd);
    window.removeEventListener('pointercancel', onEnd);
    cancelAnimationFrame(frame);
    // 隙間の位置まで戻してから、並びを確定する
    const from = card.getBoundingClientRect().top;
    const to = gap.getBoundingClientRect().top;
    card.animate([{ top: `${from}px` }, { top: `${to}px` }], { duration: SLIDE_MS, easing: 'ease-out', fill: 'forwards' })
      .finished.then((animation) => { animation.cancel(); finish(); });
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onEnd);
  window.addEventListener('pointercancel', onEnd);
  frame = requestAnimationFrame(autoScroll);
}

const result = document.getElementById('result');
const recordList = document.getElementById('records');
const notice = document.getElementById('notice');
const clearButton = document.getElementById('clear');
const STORAGE_KEY = '002-top10';

function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

let records = loadRecords();

function saveRecords() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false; // 保存できない設定の端末でも、画面上では使える
  }
}

const percent = (rate) => `${(rate * 100).toFixed(1)}%`;

// Top10に入れば記録して順位を返す。入らなければ 0
function addRecord(players, stats) {
  // 裏の能力値も保存する（呼び出して再シミュレーションすると同じ結果になる）
  const snapshot = players.map(({ name, position, age, average, homeRuns, steals, eye, clutch }) => ({ name, position, age, average, homeRuns, steals, eye, clutch }));
  const key = JSON.stringify(snapshot);
  const same = records.findIndex((r) => JSON.stringify(r.players) === key);
  if (same >= 0) return same + 1;
  const today = new Date();
  const record = {
    players: snapshot,
    ...stats,
    date: `${today.getFullYear()}/${String(today.getMonth() + 1).padStart(2, '0')}/${String(today.getDate()).padStart(2, '0')}`,
  };
  records = [...records, record].sort((a, b) => b.average - a.average).slice(0, 10);
  return records.indexOf(record) + 1;
}

function statsText(stats) {
  return `完封される確率 ${percent(stats.shutoutRate)}／5点以上 ${percent(stats.fivePlusRate)}`;
}

function simulate() {
  hideUndo();
  const stats = simulateLineup(lineup);
  const rank = addRecord(lineup, stats);
  const saved = saveRecords();
  renderRecords();
  result.replaceChildren(
    element('p', '', '1試合の平均得点'),
    element('p', 'big', `${stats.average.toFixed(2)}点`),
    element('p', '', statsText(stats)),
    element('p', 'note', rank ? `Top10の${rank}位に入っています` : 'Top10には入りませんでした'),
  );
  if (!saved) result.append(element('p', 'note', 'この端末では記録を保存できませんでした'));
}

function actionButton(label, onClick) {
  const button = element('button', '', label);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

function renderRecords() {
  notice.textContent = records.length ? '記録はこの端末のブラウザに保存されます' : 'まだ記録はありません';
  clearButton.hidden = records.length === 0;
  recordList.replaceChildren(...records.map((record, i) => {
    const item = element('li', '');
    const details = element('details', '');
    details.append(element('summary', '', '打順を見る'), ...record.players.map((p, n) =>
      element('div', '', `${n + 1}. ${p.name} ${metaText(p)} ${formatAverage(p.average)} 本塁打 ${p.homeRuns} 盗塁 ${p.steals}`)));
    const actions = element('div', 'actions');
    actions.append(
      actionButton('呼び出す', () => {
        lineup = record.players.map((p) => ({ ...p }));
        render();
        list.scrollIntoView({ block: 'start' });
      }),
      actionButton('削除', () => {
        if (!confirm(`${i + 1}位の記録を削除しますか？`)) return;
        records.splice(i, 1);
        saveRecords();
        renderRecords();
        result.replaceChildren();
      }),
    );
    item.append(
      element('div', 'name', `${i + 1}位　${record.average.toFixed(2)}点（${record.date}）`),
      element('div', 'stats', statsText(record)),
      details,
      actions,
    );
    return item;
  }));
}

document.getElementById('simulate').addEventListener('click', simulate);
clearButton.addEventListener('click', () => {
  if (!confirm('Top10の記録をすべて削除しますか？')) return;
  records = [];
  saveRecords();
  renderRecords();
  result.replaceChildren();
});
renderRecords();

function reroll() {
  if (dragging) return;
  const before = lineup;
  lineup = generateLineup();
  render();
  previousLineup = before;
  toast.hidden = false;
}

document.getElementById('undo').addEventListener('click', () => {
  if (dragging || !previousLineup) return;
  lineup = previousLineup;
  render();
});

document.getElementById('reroll').addEventListener('click', reroll);
document.getElementById('auto').addEventListener('click', () => {
  if (dragging) return;
  lineup = autoLineup(lineup);
  render();
});
reroll();
hideUndo(); // 最初の表示には、戻る先がない
