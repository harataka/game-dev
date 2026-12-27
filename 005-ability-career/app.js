// 画面の描画と操作、保存（abilities.js、positions.js、season.js、career.js を先に読み込む）
const CURRENT_KEY = '005-current';
const RECORD_KEY = '005-records';
const STORY_KEY = '005-story-last'; // 直前の一文の型
const RECORD_MAX = 10;
const byId = (id) => document.getElementById(id);
let game; // { players, hero, shown, saved }  hero は主役の番号（未定なら null）、shown は見終わった年数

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
const profile = (p) => `${p.route}　${p.entryAge}歳${p.group ? `　${p.group}` : ''}${p.bats ? `　${p.bats}打ち` : ''}`;
// 素質は、5段階で表す
const BASE_RANKS = [[73, 'A'], [58, 'B'], [43, 'C'], [28, 'D'], [0, 'E']];
const baseRankOf = (value) => BASE_RANKS.find(([min]) => Math.round(value) >= min)?.[1] || 'E';

// 能力をランクで並べる。before があれば、ランクが上がった・下がった印を付ける
function grades(title, keys, labels, values, before, toRank = rankOf) {
  const box = element('div', 'grades');
  box.append(element('div', 'grades-title', title));
  for (const key of keys) {
    const rank = toRank(values[key]);
    const cell = element('div', 'grade');
    cell.append(element('span', 'label', labels[key]), element('b', `rank rank-${rank}`, rank));
    if (before && toRank(before[key]) !== rank) {
      const up = values[key] > before[key];
      cell.append(element('small', up ? 'up' : 'down', up ? '▲' : '▼'));
    }
    box.append(cell);
  }
  return box;
}

const SKILL_LABELS = Object.fromEntries(SKILL_KEYS.map((key) => [key, SKILLS[key].label]));
const abilityCard = (base, skills, before, title = '能力') => [
  grades('素質', BASE_KEYS, BASE_LABELS, base, null, baseRankOf),
  grades(title, SKILL_KEYS, SKILL_LABELS, skills, before),
];

function table(headers, rows) {
  const el = element('table');
  const line = (cells, tag, className) => {
    const tr = element('tr', className);
    tr.append(...cells.map((cell) => {
      if (cell?.node) {
        const box = element(tag, cell.className);
        box.append(cell.node);
        return box;
      }
      if (cell?.span) {
        const wide = element(tag, cell.className, cell.text);
        wide.colSpan = cell.span;
        return wide;
      }
      if (!(cell instanceof Node)) return element(tag, '', String(cell));
      const box = element(tag);
      box.append(cell);
      return box;
    }));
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

// カードに出す能力。引退した選手は、引退した年の能力を主に出し（▲▼は最高の年との比較）、最高の年の能力を下に控えめに添える
function cardFor(player, before) {
  const years = yearsSeen(player);
  if (!years.length) return abilityCard(player.base, player.entrySkills);
  if (!isRetired(player)) return abilityCard(player.base, years[years.length - 1].skills, before);
  const best = bestYear(player.years);
  const last = years[years.length - 1];
  if (best === last) return abilityCard(player.base, last.skills, null, `引退した年の能力（${last.age}歳・最高の年）`);
  const peak = grades(`参考：最高の年の能力（${best.age}歳）`, SKILL_KEYS, SKILL_LABELS, best.skills);
  peak.classList.add('past');
  return [...abilityCard(player.base, last.skills, best.skills, `引退した年の能力（${last.age}歳）　▲▼は最高の年との比較`), peak];
}

// 成績の色分け。[金, オレンジ, 水色] の下限。打率と出塁率は、表示する3桁に丸めて比べる
const TIERS = { average: [0.3, 0.28, 0.26], homeRuns: [30, 20, 10], rbi: [100, 80, 60], steals: [30, 20, 10], onBase: [0.4, 0.36, 0.33] };
function tinted(key, value, text) {
  const tier = TIERS[key].findIndex((min) => Math.round(value * 1000) >= Math.round(min * 1000));
  return element('span', tier < 0 ? '' : `tier-${tier + 1}`, String(text));
}

// 広い画面でだけ、成績の右にその年の能力を並べる（見出しは短くする）
const SKILL_SHORT = { meet: 'ミ', power: 'パ', eye: '眼', run: '走', field: '守', arm: '肩' };
const edge = (i) => (i ? 'wide-only' : 'wide-only first');
const skillHeads = SKILL_KEYS.map((key, i) => ({ node: element('abbr', '', SKILL_SHORT[key]), className: edge(i) }));
// ケガで全休の年は、能力を出さず「−」にする
const skillCells = (skills, hidden) => SKILL_KEYS.map((key, i) => {
  if (hidden) return { node: element('span', '', '−'), className: edge(i) };
  const rank = rankOf(skills[key]);
  return { node: element('b', `rank-${rank}`, rank), className: edge(i) };
});

// 年度別成績。最高の年は、行の頭に ☆ を付ける
function yearTable(years) {
  const best = years.length ? bestYear(years) : null;
  // 見出しは表ごとに作り直す（同じ部品は1か所にしか置けないため）
  const heads = skillHeads.map((h) => ({ ...h, node: h.node.cloneNode(true) }));
  return table(
    ['年', '齢', '位', '役', '試', '打率', '本', '点', '盗', '出塁', ...heads],
    years.map((s, i) => ({
      cells: [...(s.role === 'injured' ? [i + 1, s.age, { span: 8, className: 'injured', text: 'ケガで全休' }]
        : [`${s === best ? '☆' : ''}${i + 1}`, s.age, POSITIONS_005[s.position]?.short || '−', ROLES[s.role]?.short || '−',
          ...(s.games ? [s.games, tinted('average', s.average, rate(s.average)), tinted('homeRuns', s.homeRuns, s.homeRuns), tinted('rbi', s.rbi, s.rbi),
            tinted('steals', s.steals, s.steals), tinted('onBase', s.onBase, rate(s.onBase))] : [0, '−', '−', '−', '−', '−'])]),
      ...skillCells(s.skills, s.role === 'injured')],
    })),
  );
}

const totalsText = (years) => `通算 ${sumOf(years, 'hits')}安打　${sumOf(years, 'homeRuns')}本塁打　${sumOf(years, 'rbi')}打点　${sumOf(years, 'steals')}盗塁`;

// 同期1人分のカード。成績は、開くと出る
function classmate(player) {
  const years = yearsSeen(player);
  const now = years.length ? years[years.length - 1] : null;
  const box = element('div', 'player');
  const title = element('div');
  const state = !now ? '' : isRetired(player) ? `　→ ${now.age}歳で引退` : `　→ 現在${now.age}歳`;
  title.append(element('span', 'name', player.name), element('span', 'meta', `${profile(player)}${state}`));
  box.append(title, ...cardFor(player));
  if (now) {
    const more = element('details');
    more.append(element('summary', 'note', '年度別成績を見る'), yearTable(years));
    box.append(element('p', 'note', totalsText(years)), more);
  }
  return box;
}

// 主役選びの一覧表（行が選手、列が項目）。行をタップすると、その選手の詳しいカードへ動く
function overview(title, keys, labels, valuesOf, toRank) {
  const list = table(['選手', ...keys.map((key) => labels[key])], game.players.map((player, i) => {
    const name = button(player.name, 'jump', () => {});
    name.append(element('small', '', `${player.route}${player.entryAge}歳・${player.group.replace('手', '')}・${player.bats}打`));
    return {
      cells: [name, ...keys.map((key) => {
        const rank = toRank(valuesOf(player)[key]);
        return element('b', `rank-${rank}`, rank);
      })],
    };
  }));
  list.className = 'overview';
  list.querySelectorAll('tr').forEach((row, i) => {
    // 0行目は見出し。名前のボタンを押したときも、ここで受ける
    if (i) row.addEventListener('click', () => byId(`card-${i - 1}`).scrollIntoView({ block: 'start' }));
  });
  return [element('h3', '', title), list];
}

function renderPick() {
  const box = byId('main');
  box.append(
    element('h2', '', '同期の7人から、主役を1人選んでください'),
    ...overview('能力一覧（今の力）', SKILL_KEYS, SKILL_LABELS, (p) => p.entrySkills, rankOf),
    ...overview('素質一覧（生まれつき）', BASE_KEYS, BASE_LABELS, (p) => p.base, baseRankOf),
    element('p', 'note', '名前をタップすると、下の詳しいカードへ移動して選べます'),
  );
  game.players.forEach((player, i) => {
    const card = classmate(player);
    card.id = `card-${i}`;
    card.append(button('この選手を主役にする', 'primary', () => {
      game.hero = i;
      finishTurn();
      scrollTo(0, 0);
    }));
    box.append(card);
  });
}

// 最新の年の成績、能力、ボタンが一画面に入る位置まで動かす
const showLatest = () => byId('latest').scrollIntoView({ block: 'end' });

// 主役の引退を見届けたら、歴代記録に残す（1回だけ）
function saveRecord() {
  if (game.saved || game.hero === null || !isRetired(hero())) return;
  const story = writeStory(hero(), read(STORY_KEY, {}));
  write(STORY_KEY, { front: story.front, closing: story.closing, line: story.line });
  game.story = story.text;
  const record = { ...makeRecord(hero()), story: story.text };
  const kept = keepBest([record, ...read(RECORD_KEY, [])], RECORD_MAX);
  write(RECORD_KEY, kept);
  game.saved = true;
  game.recordRank = kept.indexOf(record) + 1; // 10位に入らなければ 0
}

function advance(years) {
  game.shown = years;
  saveRecord();
  finishTurn();
  showLatest();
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

  // 上から、年度別成績 → 今の能力 → ボタン
  const latest = element('div');
  latest.id = 'latest';
  latest.append(
    element('h2', 'name', player.name),
    element('p', 'note', `${profile(player)}　／　${!now ? '開幕前' : retired ? `${totalYears(player)}年目、${now.age}歳で引退` : `${game.shown}年目（${now.age}歳）まで終了`}`),
  );
  if (now) latest.append(yearTable(years), element('p', 'note center', totalsText(years)));

  const card = element('div', 'player hero');
  card.append(...cardFor(player, years.length > 1 ? years[years.length - 2].skills : null));
  if (now?.role) card.append(element('p', 'note', `${now.age}歳の役割：${now.position && now.role !== 'injured' ? `${POSITIONS_005[now.position].label}・` : ''}${ROLES[now.role].label}`));
  const events = milestones(player).slice(0, game.shown);
  if (now && events[events.length - 1].length) {
    card.append(element('p', 'event', `今年の出来事：${events[events.length - 1].join('／')}`));
  }
  latest.append(card);

  if (retired) {
    const best = bestYear(player.years);
    latest.append(
      game.story ? element('p', 'story', game.story) : '',
      element('p', 'note center', best.games ? `最高の年：${best.age}歳　打率${rate(best.average)}　${best.homeRuns}本塁打　${best.rbi}打点` : '1軍の試合には出られませんでした'),
      game.recordRank === undefined ? '' : element('p', 'note center', game.recordRank === 0
        ? `歴代${RECORD_MAX}位以内に届かず、記録には残りませんでした` : `歴代記録に残りました（${game.recordRank}位）`),
    );
  } else {
    const buttons = element('div', 'buttons');
    buttons.append(
      Object.assign(button('1年進める', 'primary', () => advance(game.shown + 1)), { id: 'next-year', title: 'ショートカット：Enterキー' }),
      button('生涯を一気に流す', '', () => advance(totalYears(player))),
    );
    latest.append(buttons);
  }
  box.append(latest);
  if (now) box.append(element('p', 'note', '位は守備位置（DH＝指名打者）。役は、主＝レギュラー、打＝代打、守＝守備固め、走＝代走、控＝控え、2軍＝1軍出場なし。ケガで全休した年は成績がありません。広い画面では、右側にその年の能力（ミ＝ミート、パ＝パワー、眼＝選球眼、走＝走力、守＝守備、肩）が出ます。☆は最高の年。数字の色は、高い順に金・オレンジ・水色'));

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
    // いちばん新しい年の、同期の比較
    const rows = game.players
      .map((p) => ({ p, s: p.years[game.shown - 1] }))
      .sort((a, b) => (b.s ? (b.s.games ? b.s.average : -0.5) : -1) - (a.s ? (a.s.games ? a.s.average : -0.5) : -1))
      .map(({ p, s }) => ({
        className: p === player ? 'best' : '',
        cells: !s ? [p.name, '引退', '−', '−'] : s.games ? [p.name, rate(s.average), s.homeRuns, s.games] : [p.name, s.role === 'injured' ? '全休' : '2軍', '−', 0],
      }));
    box.append(element('h2', '', `${game.shown}年目の同期`), table(['選手', '打率', '本', '試'], rows));
  }

  box.append(element('h2', '', 'ほかの同期'), ...game.players.filter((p) => p !== player).map(classmate));
}

function renderRecords() {
  const records = keepBest(read(RECORD_KEY, []), RECORD_MAX);
  byId('clear-records').hidden = !records.length;
  byId('records').replaceChildren(...(records.length ? records.map((record, i) => {
    const box = element('details', 'player');
    const summary = element('summary');
    summary.append(element('span', '', `${i + 1}. ${record.name}`), element('span', 'meta', `${record.hits}安打 ${record.homeRuns}本 ${record.rbi}打点`));
    if (record.story) summary.append(element('span', 'story', record.story));
    const { best } = record;
    box.append(
      summary,
      element('p', 'note', `${profile(record)} → ${record.retireAge}歳で引退（${record.seasons}年）　通算${record.steals}盗塁`),
      element('p', 'note', `最高の年（${best.age}歳）：打率${rate(best.average)}　${best.homeRuns}本塁打　${best.rbi}打点　${best.steals}盗塁　出塁率${rate(best.onBase)}`),
      element('p', 'note', record.roles ? `役割：${record.roles}` : ''),
      element('p', 'note', record.positions ? `守備：${record.positions}` : ''),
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
  game = { players: createGroup(), hero: null, shown: 0, saved: false };
  finishTurn();
}

// キーボードの Enter で「1年進める」。ほかのボタンや見出しを選んでいるときは、そちらを優先する。押しっぱなしでは進まない
addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (event.target.closest('button, summary, a') && event.target.id !== 'next-year') return;
  const next = byId('next-year');
  if (!next) return;
  event.preventDefault();
  next.click();
});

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
