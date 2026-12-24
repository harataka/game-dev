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

function render() {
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
    info.append(element('div', 'name', player.name), stats);

    card.append(handle, element('span', 'order', i + 1), info,
      moveButton('↑', `${player.name}を上へ`, i, i - 1),
      moveButton('↓', `${player.name}を下へ`, i, i + 1));
    return card;
  }));
}

function renumber() {
  [...list.children].forEach((card, i) => { card.querySelector('.order').textContent = i + 1; });
}

// 指で掴むまでの長押し時間（ミリ秒）と、その間に許すぶれ（px）
const HOLD_MS = 200;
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
    startDrag(event.pointerId, card);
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
    if (card.isConnected) startDrag(event.pointerId, card);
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

function startDrag(pointerId, card) {
  dragging = true;
  card.classList.add('dragging');

  // 指の位置に合わせて、カードの順番を入れ替える。ドラッグ中のカード自体は
  // 動かすとポインタの追跡が切れるため、まわりのカードを移動する
  const onMove = (e) => {
    if (e.pointerId !== pointerId) return;
    const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    while (card.previousElementSibling && e.clientY < middle(card.previousElementSibling)) {
      card.after(card.previousElementSibling);
    }
    while (card.nextElementSibling && e.clientY > middle(card.nextElementSibling)) {
      card.before(card.nextElementSibling);
    }
    renumber();
    // 画面の端まで来たらスクロールする
    if (e.clientY < 60) window.scrollBy(0, -12);
    if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12);
  };
  const onEnd = (e) => {
    if (e.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onEnd);
    window.removeEventListener('pointercancel', onEnd);
    dragging = false;
    const next = [...list.children].map((li) => li.player);
    // 順番が変わらなければ、シミュレーション結果を残す
    if (next.some((player, i) => player !== lineup[i])) {
      lineup = next;
      render();
    } else {
      card.classList.remove('dragging');
    }
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onEnd);
  window.addEventListener('pointercancel', onEnd);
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
  const snapshot = players.map(({ name, average, homeRuns, steals }) => ({ name, average, homeRuns, steals }));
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
      element('div', '', `${n + 1}. ${p.name} ${formatAverage(p.average)} 本塁打 ${p.homeRuns} 盗塁 ${p.steals}`)));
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
  lineup = generateLineup();
  render();
}

document.getElementById('reroll').addEventListener('click', reroll);
reroll();
