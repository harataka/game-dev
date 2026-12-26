// 画面の描画と操作、保存（abilities.js、season.js、career.js を先に読み込む）
const CURRENT_KEY = '005-current';
const RECORD_KEY = '005-records';
const RECORD_MAX = 10;
const byId = (id) => document.getElementById(id);
let game; // { players, hero, shown, saved }  hero は主役の番号（未定なら null）、shown は見終わった年数
let picked = null; // 主役を選ぶ画面で、開いている選手

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(label, className, onClick) {
  const el = element('button', className, label);
  el.type = 'button';
  el.addEventListener('click', onClick);
  return el;
}

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch (error) {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    byId('notice').textContent = 'このブラウザでは保存できないため、再読み込みすると消えます';
  }
}

const rate = (value) => value.toFixed(3).replace(/^0/, '');
const entryText = (p) => `${p.route}・${p.entryAge}歳で入団`;

// 能力をランクで並べる。before があれば、ランクが上がった・下がった印を付ける
function grades(title, keys, labels, values, before) {
  const box = element('div', 'grades');
  box.append(element('div', 'grades-title', title));
  for (const key of keys) {
    const rank = rankOf(values[key]);
    const cell = element('div', 'grade');
    cell.append(element('span', 'label', labels[key]), element('b', `rank rank-${rank}`, rank));
    if (before && rankOf(before[key]) !== rank) {
      const up = values[key] > before[key];
      cell.append(element('small', up ? 'up' : 'down', up ? '▲' : '▼'));
    }
    box.append(cell);
  }
  return box;
}

const SKILL_LABELS = Object.fromEntries(SKILL_KEYS.map((key) => [key, SKILLS[key].label]));
const abilityCard = (base, skills, before) => [
  grades('素質', BASE_KEYS, BASE_LABELS, base),
  grades('能力', SKILL_KEYS, SKILL_LABELS, skills, before),
];

function table(headers, rows) {
  const el = element('table');
  const line = (cells, tag, className) => {
    const tr = element('tr', className);
    tr.append(...cells.map((cell) => element(tag, '', String(cell))));
    return tr;
  };
  el.append(line(headers, 'th'), ...rows.map((row) => line(row.cells, 'td', row.className)));
  const scroll = element('div', 'scroll');
  scroll.append(el);
  return scroll;
}

const totalYears = (player) => player.years.length;
// shown 年目まで見たときの、その選手の状態
const yearsSeen = (player) => player.years.slice(0, game.shown);
const isRetired = (player) => game.shown >= totalYears(player);
const hero = () => game.players[game.hero];

// 年度別成績。classmates を渡すと、同期内順位の列を付ける
function yearTable(player, years, ranked) {
  const best = years.length ? bestYear(years) : null;
  const rankText = (i, key) => {
    const r = classRank(game.players, player, i + 1, key);
    return r ? `${r.rank}/${r.of}` : '−';
  };
  return table(
    ['年', '齢', '試', '打率', '本', '点', '盗', '出塁', ...(ranked ? ['率順', '本順'] : [])],
    years.map((s, i) => ({
      className: s === best ? 'best' : '',
      cells: [i + 1, s.age, s.games, rate(s.average), s.homeRuns, s.rbi, s.steals, rate(s.onBase),
        ...(ranked ? [rankText(i, 'average'), rankText(i, 'homeRuns')] : [])],
    })),
  );
}

const totalsText = (years) => `通算 ${sumOf(years, 'hits')}安打　${sumOf(years, 'homeRuns')}本塁打　${sumOf(years, 'rbi')}打点　${sumOf(years, 'steals')}盗塁`;

// 同期1人分。開くと能力と成績が出る
function classmate(player, open) {
  const years = yearsSeen(player);
  const now = years.length ? years[years.length - 1] : null;
  const box = element('details', 'player');
  box.open = open;
  const summary = element('summary');
  const state = game.hero === null || !now ? '' : isRetired(player) ? `${now.age}歳で引退` : `${now.age}歳`;
  summary.append(element('span', '', player.name), element('span', 'meta', `${entryText(player)}${state ? `　${state}` : ''}`));
  box.append(summary, ...abilityCard(player.base, now ? now.skills : player.entrySkills));
  if (now) box.append(element('p', 'note', totalsText(years)), yearTable(player, years, false));
  return box;
}

function renderPick() {
  const box = byId('main');
  box.append(element('h2', '', '同期の7人から、主役を1人選んでください'));
  game.players.forEach((player, i) => {
    const card = classmate(player, i === picked);
    card.querySelector('summary').addEventListener('click', (event) => {
      event.preventDefault();
      picked = picked === i ? null : i;
      render();
    });
    card.append(button('この選手を主役にする', 'primary', () => {
      game.hero = i;
      finishTurn();
      scrollTo(0, 0);
    }));
    box.append(card);
  });
}

// 主役の引退を見届けたら、歴代記録に残す（1回だけ）
function saveRecord() {
  if (game.saved || game.hero === null || !isRetired(hero())) return;
  write(RECORD_KEY, [makeRecord(hero()), ...read(RECORD_KEY, [])].slice(0, RECORD_MAX));
  game.saved = true;
}

function advance(years) {
  game.shown = years;
  saveRecord();
  finishTurn();
}

function renderCareer() {
  const box = byId('main');
  const player = hero();
  const years = yearsSeen(player);
  const now = years.length ? years[years.length - 1] : null;
  const retired = isRetired(player);

  const head = element('div', 'player hero');
  head.append(
    element('h2', '', player.name),
    element('p', 'note', `${entryText(player)}　${!now ? '開幕前' : retired ? `${game.shown}年目、${now.age}歳で引退` : `${game.shown}年目（${now.age}歳）まで終了`}`),
    ...abilityCard(player.base, now ? now.skills : player.entrySkills, years.length > 1 ? years[years.length - 2].skills : null),
  );
  box.append(head);

  if (retired) {
    const best = bestYear(player.years);
    box.append(
      element('p', 'summary', totalsText(player.years)),
      element('p', 'note center', `最高の年：${best.age}歳　打率${rate(best.average)}　${best.homeRuns}本塁打　${best.rbi}打点`),
      element('p', 'note center', '歴代記録に残しました'),
    );
  } else {
    const buttons = element('div', 'buttons');
    buttons.append(
      button('1年進める', 'primary', () => advance(game.shown + 1)),
      button('生涯を一気に流す', '', () => advance(totalYears(player))),
    );
    box.append(buttons);
    if (years.length) box.append(element('p', 'note center', totalsText(years)));
  }

  if (now) {
    box.append(element('h2', '', '年度別成績'), element('p', 'note', '率順・本順は、その年の現役の同期の中の順位。黄色は最高の年'), yearTable(player, years, true));

    // いちばん新しい年の、同期の比較
    const rows = game.players
      .map((p) => ({ p, s: p.years[game.shown - 1] }))
      .sort((a, b) => (b.s ? b.s.average : -1) - (a.s ? a.s.average : -1))
      .map(({ p, s }) => ({
        className: p === player ? 'best' : '',
        cells: s ? [p.name, rate(s.average), s.homeRuns, s.games] : [p.name, '引退', '−', '−'],
      }));
    box.append(element('h2', '', `${game.shown}年目の同期`), table(['選手', '打率', '本', '試'], rows));
  }

  // 主役が引退したあとも、同期の野球は続けて見られる
  const longest = Math.max(...game.players.map(totalYears));
  if (retired && game.shown < longest) {
    box.append(button('同期のその後を最後まで見る', 'wide', () => advance(longest)));
  }

  box.append(element('h2', '', 'ほかの同期'), ...game.players.filter((p) => p !== player).map((p) => classmate(p, false)));
}

function renderRecords() {
  const records = read(RECORD_KEY, []);
  byId('records').replaceChildren(...(records.length ? records.map((record) => {
    const box = element('details', 'player');
    const summary = element('summary');
    summary.append(element('span', '', record.name), element('span', 'meta', `${record.hits}安打 ${record.homeRuns}本 ${record.rbi}打点`));
    const { best } = record;
    box.append(
      summary,
      element('p', 'note', `${record.route}・${record.entryAge}歳入団 → ${record.retireAge}歳引退（${record.seasons}年）　通算${record.steals}盗塁`),
      element('p', 'note', `最高の年（${best.age}歳）：打率${rate(best.average)}　${best.homeRuns}本塁打　${best.rbi}打点　${best.steals}盗塁　出塁率${rate(best.onBase)}`),
      element('p', 'note', '能力は最高の年のもの'),
      ...abilityCard(record.base, record.skills),
    );
    return box;
  }) : [element('p', 'note', 'まだ記録はありません。主役が引退すると残ります')]));
}

function render() {
  byId('main').replaceChildren();
  if (game.hero === null) renderPick();
  else renderCareer();
  renderRecords();
}

function finishTurn() {
  write(CURRENT_KEY, game);
  render();
}

function newGame() {
  picked = null;
  game = { players: createGroup(), hero: null, shown: 0, saved: false };
  finishTurn();
}

byId('restart').addEventListener('click', () => {
  const unfinished = game.hero !== null && !game.saved;
  if (unfinished && !confirm('今の選手の野球人生は記録に残りません。新しい7人にしますか？')) return;
  newGame();
  scrollTo(0, 0);
});

const stored = read(CURRENT_KEY, null);
if (stored && Array.isArray(stored.players)) {
  game = stored;
  render();
} else newGame();
