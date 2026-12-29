// 画面の共通部品（描くだけ。進行は league.js）
const byId = (id) => document.getElementById(id);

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

const rate = (value) => value.toFixed(3).replace(/^0/, '');
const signed = (value) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value)}`;
// 素質は5段階（005 と同じ）
const BASE_RANKS = [[73, 'A'], [58, 'B'], [43, 'C'], [28, 'D'], [0, 'E']];
const baseRankOf = (value) => BASE_RANKS.find(([min]) => Math.round(value) >= min)?.[1] || 'E';
const SKILL_LABELS = Object.fromEntries(SKILL_KEYS.map((key) => [key, SKILLS[key].label]));
const SKILL_SHORT = { meet: 'ミ', power: 'パ', eye: '眼', run: '走', field: '守', arm: '肩' };
const BASE_SHORT = { speed: 'スピ', power: 'パワ', sense: 'セン', physical: 'フィジ', mental: 'メン' };

// ☆5つのうち stars 分を塗る（半分の星も出す）
function starsElement(stars) {
  const box = element('span', 'stars');
  box.setAttribute('aria-label', `スカウト評価 5点中${stars}点`);
  const fill = element('span', 'stars-fill', '★★★★★');
  fill.style.width = `${(stars / 5) * 100}%`;
  const bar = element('span', 'stars-bar', '☆☆☆☆☆');
  bar.append(fill);
  box.append(element('span', 'grades-title', 'スカウト評価'), bar, element('span', 'stars-value', stars.toFixed(1)));
  return box;
}

const rankElement = (rank, tag = 'b') => element(tag, `rank rank-${rank}`, rank);

// ランクが上がった・下がった印。変わらなければ null
function changeMark(value, before, toRank) {
  if (before === undefined || toRank(before) === toRank(value)) return null;
  const up = value > before;
  return element('small', up ? 'up' : 'down', up ? '▲' : '▼');
}

// 能力をランクで並べる。before があれば、ランクが変わった項目に ▲▼ を付ける
function grades(title, keys, labels, values, before, toRank) {
  const box = element('div', 'grades');
  box.append(element('span', 'grades-title', title));
  for (const key of keys) {
    const rank = toRank(values[key]);
    const cell = element('span', 'grade');
    cell.append(element('span', 'label', labels[key]), rankElement(rank));
    const mark = changeMark(values[key], before?.[key], toRank);
    if (mark) cell.append(mark);
    box.append(cell);
  }
  return box;
}

// 打順の画面は能力だけ。候補を比べる画面は、素質も出す
const skillRow = (player, before) => grades('能力', SKILL_KEYS, SKILL_SHORT, player.skills, before, rankOf);
const abilityRows = (player) => [
  grades('素質', BASE_KEYS, BASE_SHORT, player.base, null, baseRankOf),
  skillRow(player, player.previous),
];

const badge = (text, className) => element('span', `badge ${className}`, text);
const posLabel = (position) => (position === '指' ? 'DH' : position);
const GROUP_SHORT = { 捕手: '捕', 内野手: '内', 外野手: '外' };
const profileText = (p) => `${p.position}・${p.age}歳・${p.route}`;

function titleRow(player, heading) {
  const row = element('div', 'title');
  row.append(element('span', 'name', heading), element('span', 'meta', profileText(player)));
  return row;
}

// 去年の成績。出ていない年は、その理由を出す
function statsLine(player) {
  const s = player.stats;
  if (!s) return element('div', 'stats muted', player.years ? '去年の成績はありません' : '新人');
  if (!s.games) return element('div', 'stats muted', '去年は出場なし');
  return element('div', 'stats', `去年 ${s.games}試 ${rate(averageOf(s))} ${s.homeRuns}本 ${s.rbi}点 ${s.steals}盗`);
}

// 1人の歴代成績の表。ケガで全休の年は、その旨だけ出す
function careerStatsTable(log) {
  const table = element('table', 'career-table');
  const line = (cells, className, tag = 'td') => {
    const tr = element('tr', className);
    tr.append(...cells.map((text) => element(tag, '', text)));
    return tr;
  };
  table.append(line(['年', '齢', '試', '打率', '本', '点', '盗'], '', 'th'));
  for (const s of log) {
    if (s.injured) {
      const tr = line([s.year, s.age], 'out');
      const cell = element('td', '', 'ケガで全休');
      cell.colSpan = 5;
      tr.append(cell);
      table.append(tr);
    } else table.append(line([s.year, s.age, s.games, s.atBats ? rate(averageOf(s)) : '−', s.homeRuns, s.rbi, s.steals]));
  }
  const sum = (key) => log.reduce((total, s) => total + s[key], 0);
  const totals = { atBats: sum('atBats'), hits: sum('hits') };
  table.append(line(['計', '', sum('games'), totals.atBats ? rate(averageOf(totals)) : '−', sum('homeRuns'), sum('rbi'), sum('steals')], 'total'));
  return table;
}

// 歴代能力の表。最後の行は、今の能力
function careerSkillsTable(player, current = true) {
  const table = element('table', 'career-table skills');
  const head = element('tr');
  head.append(...['年', '齢', ...SKILL_KEYS.map((key) => SKILL_SHORT[key])].map((text) => element('th', '', text)));
  table.append(head);
  const rows = (player.log || []).filter((s) => s.skills)
    .map((s) => ({ year: s.year, age: s.age, values: s.skills }));
  if (current) rows.push({ year: '今', age: player.age, values: SKILL_KEYS.map((key) => player.skills[key]) });
  for (const [i, { year, age, values }] of rows.entries()) {
    const tr = element('tr', year === '今' ? 'total' : '');
    tr.append(element('td', '', year), element('td', '', age), ...values.map((value, k) => {
      const td = element('td');
      td.append(rankElement(rankOf(value)));
      const mark = changeMark(value, rows[i - 1]?.values[k], rankOf);
      if (mark) td.append(mark);
      return td;
    }));
    table.append(tr);
  }
  return table;
}

// 選手の行をタップすると開く画面
// gone は、もうリーグにいない選手（離れた時点の記録を出し、「今」の能力は出さない）
function showPlayer(player, gone = false) {
  document.querySelector('.player-overlay')?.remove();
  const overlay = element('div', 'overlay player-overlay');
  const dialog = element('div', 'dialog player-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', `${player.name}の成績と能力`);
  const close = () => overlay.remove();
  const log = player.log || [];
  dialog.append(titleRow(player, player.name),
    ...(gone ? [element('p', 'note', 'もうリーグにいない選手です（離れた時点の記録）')] : []),
    grades('素質', BASE_KEYS, BASE_SHORT, player.base, null, baseRankOf),
    element('h3', '', '歴代成績'),
    log.length ? careerStatsTable(log) : element('p', 'note', 'まだ記録はありません'),
    element('h3', '', '歴代能力'),
    careerSkillsTable(player, !gone),
    element('h3', '', '経歴'),
    ...player.moves.map((text) => element('p', 'note', text)),
    button('閉じる', 'primary', close));
  overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
  overlay.append(dialog);
  document.body.append(overlay);
}

// 記録を残す前に離れた選手は、自チームの個人成績に残る分だけを出す
function showFormer(career, name) {
  const log = career.history.flatMap((record) => (record.own || []).filter((r) => r.name === name)
    .map((r) => ({ ...r, year: record.year, age: '−' })));
  document.querySelector('.player-overlay')?.remove();
  const overlay = element('div', 'overlay player-overlay');
  const dialog = element('div', 'dialog player-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', `${name}の成績`);
  dialog.append(element('h3', '', name),
    ...(log.length
      ? [element('p', 'note', 'もうリーグにいない選手です。残っているのは自チームでの成績だけです'), careerStatsTable(log)]
      : [element('p', 'note', 'もうリーグにいない選手で、記録は残っていません')]),
    button('閉じる', 'primary', () => overlay.remove()));
  overlay.addEventListener('click', (event) => { if (event.target === overlay) overlay.remove(); });
  overlay.append(dialog);
  document.body.append(overlay);
}

// 文章の中の選手名。タップすると選手の画面が開く
function nameLink(career, name) {
  const link = element('span', 'name-link', name);
  link.setAttribute('role', 'button');
  link.addEventListener('click', (event) => {
    event.stopPropagation();
    showByName(career, name);
  });
  return link;
}

// 個人成績の行の名前から選手を探して開く。今リーグにいる選手は、最新の記録を出す
function showByName(career, name) {
  const now = [...career.teams.flatMap((t) => t.players), ...(career.market?.pool || []), ...(career.released || [])]
    .find((p) => p.name === name);
  const left = career.alumni?.[name] || (career.lastReleased || []).find((p) => p.name === name);
  if (now) showPlayer(now);
  else if (left) showPlayer(left, true);
  else showFormer(career, name);
}

// 自チームの1年分の個人成績。打席の多い順で、ケガで全休の選手は一番下。行をタップすると選手の画面が開く
function ownStatsTable(career, rows) {
  const table = element('table', 'own-stats');
  const line = (cells, className, tag = 'td') => {
    const tr = element('tr', className);
    tr.append(...cells.map((text) => element(tag, '', text)));
    return tr;
  };
  table.append(line(['守', '選手', '試', '打率', '本', '点', '盗'], '', 'th'));
  const sorted = [...rows].sort((a, b) => Boolean(a.injured) - Boolean(b.injured) || b.plateAppearances - a.plateAppearances);
  const open = (tr, name) => {
    tr.classList.add('tappable');
    tr.addEventListener('click', () => showByName(career, name));
    table.append(tr);
  };
  for (const s of sorted) {
    if (s.injured) {
      const tr = line([GROUP_SHORT[s.position] || posLabel(s.position), s.name], 'out');
      const cell = element('td', '', 'ケガで全休');
      cell.colSpan = 5;
      tr.append(cell);
      open(tr, s.name);
    } else {
      open(line([GROUP_SHORT[s.position] || posLabel(s.position), s.name, s.games, s.atBats ? rate(averageOf(s)) : '−', s.homeRuns, s.rbi, s.steals]), s.name);
    }
  }
  return table;
}

// rows は順位順の成績。全36チーム、または上位5・下位5・自チームの要約
function standingsTable(career, standings, { full = false, tags = false } = {}) {
  const table = element('table', 'standings');
  const line = (cells, className, tag = 'td') => {
    const tr = element('tr', className);
    tr.append(...cells.map((text) => element(tag, '', text)));
    return tr;
  };
  table.append(line(['順位', 'チーム', '勝', '敗', '得失点'], '', 'th'));
  let skipped = false;
  standings.forEach((row, i) => {
    if (!full && i >= 5 && i < standings.length - 5 && row.id !== OWN) {
      if (!skipped) table.append(line(['', '⋮', '', '', ''], 'gap'));
      skipped = true;
      return;
    }
    skipped = false;
    const team = career.teams[row.id];
    const tr = line([i + 1, team.name, row.wins, row.losses, signed(row.runsFor - row.runsAgainst)], row.id === OWN ? 'own' : '');
    if (tags && row.id !== OWN) tr.children[1].append(characterElement(team));
    table.append(tr);
  });
  return table;
}

// 他チームの色：方針と評価軸の好み
function characterElement(team) {
  const box = element('span', 'character');
  box.append(element('span', 'tag', POLICIES[team.policy]), element('span', `tag ${team.taste}`, TASTES[team.taste].label));
  return box;
}

// 他チームの一覧（指名順）。moves はその年の補強
function teamsElement(career, title, moves, order) {
  const details = element('details');
  details.append(element('summary', '', title));
  details.addEventListener('toggle', () => {
    if (!details.open || details.children.length > 1) return;
    for (const id of order.filter((i) => i !== OWN)) {
      const team = career.teams[id];
      const row = element('div', 'team');
      row.append(element('div', '', team.name), characterElement(team));
      for (const m of moves.filter((move) => move.team === id)) {
        const line = element('div', 'note', `${m.kind} ${m.position} `);
        line.append(nameLink(career, m.in), `（${m.age}歳）← `, nameLink(career, m.out));
        row.append(line);
      }
      details.append(row);
    }
  });
  return details;
}

// 自チーム15人の早見表（能力は項目ごとのランクだけ。合計の点数は出さない）
function rosterTable(career) {
  const table = element('table', 'roster-table');
  const head = element('tr');
  head.append(...['守', '選手', '齢', ...SKILL_KEYS.map((k) => SKILL_SHORT[k])].map((t) => element('th', '', t)));
  table.append(head);
  const { players } = career.teams[OWN];
  const inOrder = GROUP_NAMES.flatMap((group) => players.filter((p) => p.position === group));
  // ケガで全休の選手は、下にまとめる
  for (const player of inOrder.sort((a, b) => Boolean(a.injured) - Boolean(b.injured))) {
    const tr = element('tr', player.injured ? 'out' : '');
    const name = element('td', '', player.name);
    if (player.injured) name.append(badge('全休', 'out'));
    if (player.joined === career.year) name.append(badge('新', 'new'));
    tr.append(element('td', '', GROUP_SHORT[player.position]), name, element('td', '', player.age),
      ...SKILL_KEYS.map((key) => {
        const td = element('td');
        td.append(rankElement(rankOf(player.skills[key])));
        const mark = changeMark(player.skills[key], player.previous?.[key], rankOf);
        if (mark) td.append(mark);
        return td;
      }));
    tr.addEventListener('click', () => showPlayer(player));
    table.append(tr);
  }
  return table;
}
