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
const abilityCard = (base, skills, before, title = '能力') => [
  grades('素質', BASE_KEYS, BASE_LABELS, base),
  grades(title, SKILL_KEYS, SKILL_LABELS, skills, before),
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

// カードに出す能力。引退した選手は、衰えた最後の年ではなく、最高の年の能力を出す
function cardFor(player, before) {
  const years = yearsSeen(player);
  if (!years.length) return abilityCard(player.base, player.entrySkills);
  if (!isRetired(player)) return abilityCard(player.base, years[years.length - 1].skills, before);
  const best = bestYear(player.years);
  return abilityCard(player.base, best.skills, null, `能力（最高の年：${best.age}歳）`);
}

// 年度別成績。classmates を渡すと、同期内順位の列を付ける
function yearTable(player, years, ranked) {
  const best = years.length ? bestYear(years) : null;
  const rankText = (i, key) => {
    const r = classRank(game.players, player, i + 1, key);
    return r ? `${r.rank}/${r.of}` : '−';
  };
  return table(
    ['年', '齢', '役', '試', '打率', '本', '点', '盗', '出塁', ...(ranked ? ['率順', '本順'] : [])],
    years.map((s, i) => ({
      className: s === best ? 'best' : '',
      cells: [i + 1, s.age, ROLES[s.role]?.short || '−', s.games, rate(s.average), s.homeRuns, s.rbi, s.steals, rate(s.onBase),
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
  box.append(summary, ...cardFor(player));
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
  const record = makeRecord(hero());
  const kept = keepBest([record, ...read(RECORD_KEY, [])], RECORD_MAX);
  write(RECORD_KEY, kept);
  game.saved = true;
  game.recordRank = kept.indexOf(record) + 1; // 10位に入らなければ 0
}

function advance(years) {
  game.shown = years;
  saveRecord();
  finishTurn();
}

// 同期7人の通算成績を並べて、主役が何位だったかを見せる。全員の野球人生を見終わってから出す
function answerElements(player) {
  const totals = game.players.map((p) => ({
    p, years: p.years.length,
    hits: sumOf(p.years, 'hits'), homeRuns: sumOf(p.years, 'homeRuns'), rbi: sumOf(p.years, 'rbi'), steals: sumOf(p.years, 'steals'),
  })).sort((a, b) => b.hits - a.hits);
  const own = totals.find((t) => t.p === player);
  const rank = (key) => 1 + totals.filter((t) => t[key] > own[key]).length;
  return [
    element('h2', '', '同期の答え合わせ'),
    element('p', 'summary', `あなたが選んだ ${player.name} は、7人中　安打 ${rank('hits')}位・本塁打 ${rank('homeRuns')}位`),
    table(['選手', '年数', '安打', '本', '点', '盗'], totals.map((t) => ({
      className: t.p === player ? 'best' : '',
      cells: [t.p.name, t.years, t.hits, t.homeRuns, t.rbi, t.steals],
    }))),
  ];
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
    element('p', 'note', `${entryText(player)}　${!now ? '開幕前' : retired ? `${totalYears(player)}年目、${now.age}歳で引退` : `${game.shown}年目（${now.age}歳）まで終了`}`),
    ...cardFor(player, years.length > 1 ? years[years.length - 2].skills : null),
  );
  if (now?.role) head.append(element('p', 'note', `${now.age}歳の役割：${ROLES[now.role].label}`));
  const events = milestones(player).slice(0, game.shown);
  if (now && events[events.length - 1].length) {
    head.append(element('p', 'event', `今年の出来事：${events[events.length - 1].join('／')}`));
  }
  box.append(head);

  if (retired) {
    const best = bestYear(player.years);
    box.append(
      element('p', 'summary', totalsText(player.years)),
      element('p', 'note center', `最高の年：${best.age}歳　打率${rate(best.average)}　${best.homeRuns}本塁打　${best.rbi}打点`),
      game.recordRank === undefined ? '' : element('p', 'note center', game.recordRank === 0
        ? `歴代${RECORD_MAX}位以内に届かず、記録には残りませんでした` : `歴代記録に残りました（${game.recordRank}位）`),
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

  const longest = Math.max(...game.players.map(totalYears));
  if (retired && game.shown >= longest) box.append(...answerElements(player));
  else if (retired) box.append(button('同期のその後を見届けて、答え合わせをする', 'wide', () => advance(longest)));

  if (events.some((list) => list.length)) {
    const log = element('ul', 'events');
    events.forEach((list, i) => {
      if (list.length) log.append(element('li', '', `${i + 1}年目（${player.years[i].age}歳）　${list.join('／')}`));
    });
    box.append(element('h2', '', '野球人生の出来事'), log);
  }

  if (now) {
    box.append(element('h2', '', '年度別成績'), element('p', 'note', '役は、主＝レギュラー、打＝代打、守＝守備固め、走＝代走、控＝控え。率順・本順は、その年の現役の同期の中の順位。黄色は最高の年'), yearTable(player, years, true));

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

  box.append(element('h2', '', 'ほかの同期'), ...game.players.filter((p) => p !== player).map((p) => classmate(p, false)));
}

function renderRecords() {
  const records = keepBest(read(RECORD_KEY, []), RECORD_MAX);
  byId('clear-records').hidden = !records.length;
  byId('records').replaceChildren(...(records.length ? records.map((record, i) => {
    const box = element('details', 'player');
    const summary = element('summary');
    summary.append(element('span', '', `${i + 1}. ${record.name}`), element('span', 'meta', `${record.hits}安打 ${record.homeRuns}本 ${record.rbi}打点`));
    const { best } = record;
    box.append(
      summary,
      element('p', 'note', `${record.route}・${record.entryAge}歳入団 → ${record.retireAge}歳引退（${record.seasons}年）　通算${record.steals}盗塁`),
      element('p', 'note', `最高の年（${best.age}歳）：打率${rate(best.average)}　${best.homeRuns}本塁打　${best.rbi}打点　${best.steals}盗塁　出塁率${rate(best.onBase)}`),
      element('p', 'note', record.roles ? `役割：${record.roles}` : ''),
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

byId('clear-records').addEventListener('click', () => {
  if (!confirm('歴代記録をすべて消しますか？元には戻せません。')) return;
  write(RECORD_KEY, []);
  delete game.recordRank; // 見届けた選手の「記録に残りました」も消す
  finishTurn();
});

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
