// 画面の描画と操作（lifecycle.js、chart.js を先に読み込む）
const COLORS = { highschool: '#338ced', college: '#e76624', society: '#00a888' };
const METRICS = [
  { key: 'average', label: '打率', step: 0.02, fromZero: false, format: (v) => v.toFixed(3).replace(/^0/, '') },
  { key: 'homeRuns', label: '本塁打', step: 2, fromZero: true, format: (v) => String(Math.round(v * 10) / 10) },
  { key: 'steals', label: '盗塁', step: 2, fromZero: true, format: (v) => String(Math.round(v * 10) / 10) },
];
const ENTRY_YEAR = 2026;
const SAMPLE = 2000;   // 平均の曲線に使う人数（ルートごと）
const MAX_PLAYERS = 6;
const byId = (id) => document.getElementById(id);
let metric = METRICS[0];
const curves = Object.keys(ROUTES).map((key) => ({ key, ...routeCurve(key, SAMPLE) }));
let players = [];

function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function row(cells, tag = 'td', className = '') {
  const tr = element('tr', className);
  tr.append(...cells.map((cell) => {
    const td = element(tag, '');
    td.append(cell);
    return td;
  }));
  return tr;
}

function routeName(key) {
  const name = element('span', 'route');
  const dot = element('i', '');
  dot.style.background = COLORS[key];
  name.append(dot, ROUTES[key].label);
  return name;
}

const peakOf = (rows, key) => rows.reduce((a, b) => (b[key] > a[key] ? b : a));

function renderAverage() {
  drawChart(byId('average-chart'), curves.map(({ key, rows }) => ({
    name: ROUTES[key].label, color: COLORS[key], rows,
    mark: (m) => peakOf(rows, m).age,
    label: (peak) => `${ROUTES[key].label} ${peak.age}歳`,
  })), metric);

  const table = element('table', '');
  table.append(row(['ルート', '入団時', 'ピーク', '33歳', '37歳'], 'th'));
  for (const { key, rows } of curves) {
    const peak = peakOf(rows, metric.key);
    const at = (age) => {
      const found = rows.find((r) => r.age === age);
      if (!found) return '—';
      const cell = element('span', '', metric.format(found[metric.key]));
      cell.append(element('small', '', `ピーク比${Math.round((found[metric.key] / peak[metric.key]) * 100)}%`));
      return cell;
    };
    const best = element('span', '', metric.format(peak[metric.key]));
    best.append(element('small', '', `${peak.age}歳`));
    table.append(row([routeName(key), metric.format(rows[0][metric.key]), best, at(33), at(37)]));
  }
  byId('average-table').replaceChildren(table);

  const trend = element('table', '');
  trend.append(row(['ルート', '入団年齢', '在籍', '5年以内に退団', '主力級'], 'th'));
  const percent = (value) => `${Math.round(value * 100)}%`;
  for (const { key, summary } of curves) {
    trend.append(row([routeName(key), `${summary.entryAge.toFixed(1)}歳`, `${summary.years.toFixed(1)}年`,
      percent(summary.short), percent(summary.ace)]));
  }
  byId('trend-table').replaceChildren(trend);
}

const starText = (stars) => '★'.repeat(stars) + '☆'.repeat(5 - stars);

function playerElement(life) {
  const best = bestSeason(life);
  const details = element('details', 'player');
  const summary = element('summary', '');
  const dot = element('i', '');
  dot.style.background = COLORS[life.route];
  summary.append(dot, element('span', '', life.name),
    element('span', 'meta', `${ROUTES[life.route].label}・${life.position}・${life.birthYear}年生まれ`),
    element('div', 'scout', `将来性 ${starText(life.stars)}`),
    element('div', 'comment', life.comment),
    element('div', 'meta', `${life.growth.entryAge}歳で入団 → ${life.retireAge}歳で退団（${activeSeasons(life).length}年）`));
  const answer = element('p', 'note', `答え合わせ：本当のピークは${life.growth.peakAge}歳（スカウトの読みは${life.scoutPeakAge}歳）。一番打てたのは${best.age}歳です。`);
  const table = element('table', '');
  table.append(row(['年度', '年齢', '打率', '本塁打', '盗塁'], 'th'));
  for (const season of activeSeasons(life)) {
    table.append(row([
      life.entryYear + season.age - life.growth.entryAge,
      `${season.age}歳${season === best ? ' ★' : ''}`,
      METRICS[0].format(season.average), season.homeRuns, season.steals,
    ], 'td', season === best ? 'best' : ''));
  }
  details.append(summary, answer, table);
  return details;
}

function renderPlayers() {
  const chart = byId('player-chart');
  if (!players.length) {
    chart.replaceChildren(element('p', 'note', '上のボタンで選手を追加してください'));
  } else {
    drawChart(chart, players.map((life) => ({
      name: life.name.split(' ')[0], color: COLORS[life.route], rows: activeSeasons(life),
      mark: () => bestSeason(life).age,
      label: (peak) => `${life.name.split(' ')[0]} ${peak.age}歳`,
    })), metric);
  }
}

function renderList() {
  byId('players').replaceChildren(...players.map(playerElement));
}

function renderCharts() {
  byId('metrics').replaceChildren(...METRICS.map((m) => {
    const button = element('button', m === metric ? 'on' : '', m.label);
    button.type = 'button';
    button.setAttribute('aria-pressed', m === metric);
    button.addEventListener('click', () => {
      metric = m;
      renderCharts();
    });
    return button;
  }));
  renderAverage();
  renderPlayers();
}

function setPlayers(next) {
  players = next.slice(-MAX_PLAYERS);
  renderPlayers();
  renderList();
}

const oneOfEach = () => Object.keys(ROUTES).map((key) => createLife(key, ENTRY_YEAR));
for (const key of Object.keys(ROUTES)) {
  byId(`add-${key}`).addEventListener('click', () => setPlayers([...players, createLife(key, ENTRY_YEAR)]));
}
byId('reroll').addEventListener('click', () => setPlayers(oneOfEach()));
byId('clear').addEventListener('click', () => setPlayers([]));
addEventListener('resize', renderCharts);

players = oneOfEach();
renderCharts();
renderList();
