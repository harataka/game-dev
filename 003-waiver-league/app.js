// 画面の描画と操作、保存（league.js を先に読み込む）
const STORAGE_KEY = '003-career-v2'; // 成長・衰退を入れる前の保存データは、別の名前のまま残る
const OLD_STORAGE_KEY = '003-career';
const byId = (id) => document.getElementById(id);
let career;
let positionFilter = '全';
const FILL_NOTE = '（引退の穴埋め）';
let chosen = null; // 指名の確認中の新人
let swapping = null; // 打順の入れ替えで、1人目に選んだ番号

function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(label, className, onClick) {
  const el = element('button', className, label);
  el.type = 'button';
  el.addEventListener('click', onClick);
  return el;
}

// 数値の色分けは 002 と同じ段階（金、オレンジ、水色）
const TIERS = { average: [0.3, 0.28, 0.26], homeRuns: [30, 20, 10], steals: [30, 20, 10] };
const TIER_CLASSES = ['gold', 'orange', 'blue'];

function playerElement(player, heading) {
  const box = element('div', 'player');
  const title = element('div', '');
  title.append(
    element('span', '', heading),
    element('span', 'meta', `${player.position}・${player.age}歳・${ROUTES[player.route].label}`),
  );
  if (player.retiring) title.append(element('span', 'retire', '引退'));
  const stats = element('div', 'stats');
  // 引退しない選手は、去年からの増減を添える
  const change = (key) => {
    if (!player.previous || player.retiring) return null;
    const value = Math.round(player[key] * (key === 'average' ? 1000 : 1)) - Math.round(player.previous[key] * (key === 'average' ? 1000 : 1));
    return value ? element('small', value > 0 ? 'up' : 'down', `${value > 0 ? '▲' : '▼'}${Math.abs(value)}`) : null;
  };
  const stat = (label, key, text) => {
    const tier = TIERS[key].findIndex((min) => player[key] >= min);
    const el = element('span', '', label);
    el.append(element('span', TIER_CLASSES[tier] || '', text), change(key) || '');
    return el;
  };
  stats.append(
    stat('', 'average', player.average.toFixed(3).replace(/^0/, '')),
    stat('本塁打 ', 'homeRuns', player.homeRuns),
    stat('盗塁 ', 'steals', player.steals),
  );
  box.append(title, stats);
  return box;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(career));
  } catch (error) {
    byId('notice').textContent = 'このブラウザでは保存できないため、再読み込みすると消えます';
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.version === 2 && saved.teams.length === LEAGUE.teams) {
      // JSON には -Infinity が残らないので、実績なしに戻す
      const players = [...saved.teams.flatMap((t) => t.players), ...(saved.draft ? saved.draft.rookies : [])];
      players.forEach((p) => { if (p.best === null) p.best = -Infinity; });
      // 補強の考え方を入れる前の保存データには、ここで配る
      // 配ったらすぐ保存する（再読み込みのたびに方針が変わらないように）
      if (!saved.teams[1].policy) {
        assignCharacters(saved.teams);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      }
      return saved;
    }
  } catch (error) { /* 読めないときは新しく始める */ }
  return null;
}

// 指名で使う「総合差」。表の成績から計算した、今の選手との差
const gain = (rookie) => overallScore(rookie) - overallScore(playerAt(career.teams[OWN], rookie.position));
const signed = (value, digits = 0) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value).toFixed(digits)}`;

function finishTurn() {
  chosen = null;
  swapping = null;
  save();
  render();
}

function renderAction() {
  const last = career.history[career.history.length - 1];
  const box = byId('action');
  box.replaceChildren();
  if (last) {
    const champion = last.rank === 1;
    box.append(element('p', champion ? 'champion' : 'summary',
      champion ? `${last.year}年目 優勝！（${last.wins}勝${last.losses}敗）`
        : `${last.year}年目の結果：${last.rank}位　${last.wins}勝${last.losses}敗　優勝は${last.champion}`));
  }
  if (career.phase !== 'ready') return;
  if (career.lastMoves.length) {
    box.append(element('p', 'note', `今年の補強：${career.lastMoves.map((m) => `${m.in.position} ${m.out.name} → ${m.in.name}${m.fill ? FILL_NOTE : ''}`).join('、')}`));
  }
}

function swapPlayers(i, j) {
  const { players } = career.teams[OWN];
  [players[i], players[j]] = [players[j], players[i]];
  finishTurn();
}

// 打順の一覧。シーズン前は、2人を順にタップするか ↑↓ で並び替えられる
function renderRoster() {
  const editable = career.phase === 'ready';
  const { players } = career.teams[OWN];
  byId('roster-title').textContent = editable ? `${career.year}年目の打順を決める` : 'あなたのチーム';
  byId('roster-note').textContent = editable ? '2人を順にタップで入れ替え／↑↓で1つずつ移動' : '打順は、次のシーズンの前に変えられます';
  byId('roster').replaceChildren(...players.map((player, i) => {
    const card = playerElement(player, `${i + 1}. ${player.name}`);
    if (!editable) return card;
    card.classList.add('rookie');
    if (i === swapping) card.classList.add('selected');
    card.addEventListener('click', () => {
      if (swapping === null || swapping === i) {
        swapping = swapping === i ? null : i;
        renderRoster();
      } else swapPlayers(swapping, i);
    });
    const moves = element('div', 'moves');
    for (const [label, step, name] of [['↑', -1, '上へ'], ['↓', 1, '下へ']]) {
      const move = button(label, '', (event) => {
        event.stopPropagation();
        swapPlayers(i, i + step);
      });
      move.disabled = i + step < 0 || i + step >= players.length;
      move.setAttribute('aria-label', `${player.name}を${name}`);
      moves.append(move);
    }
    const row = element('div', 'row');
    const info = element('div', '');
    info.append(...card.childNodes);
    row.append(info, moves);
    card.append(row);
    return card;
  }));
  const start = byId('start');
  start.replaceChildren();
  if (!editable) return;
  start.append(
    button('おすすめの打順にする', 'sub', () => {
      career.teams[OWN].players = autoLineup(players);
      finishTurn();
    }),
    button(`${career.year}年目のシーズンを戦う`, 'primary', () => {
      runSeason(career);
      positionFilter = '全';
      finishTurn();
      scrollTo(0, 0);
    }),
  );
}

function rookieElement(rookie) {
  const current = playerAt(career.teams[OWN], rookie.position);
  const difference = gain(rookie);
  const box = playerElement(rookie, rookie.name);
  box.classList.add('rookie');
  box.append(element('div', 'comment', rookie.comment));
  box.append(element('div', difference > 0 ? 'gain up' : 'gain', `総合差 ${signed(difference, 1)}（今の${rookie.position}：${current.name}）`));
  if (rookie === chosen) {
    box.classList.add('selected');
    const confirmBox = element('div', 'confirm');
    confirmBox.append(
      element('p', 'note', 'この選手と入れ替わりで、次の選手がチームを離れます'),
      playerElement(current, current.name),
      button('指名する', 'primary', (event) => {
        event.stopPropagation();
        pickForOwn(career, rookie);
        finishTurn();
      }),
    );
    box.append(confirmBox);
  }
  box.addEventListener('click', () => {
    chosen = chosen === rookie ? null : rookie;
    renderDraft();
  });
  return box;
}

function renderDraft() {
  const box = byId('draft');
  box.replaceChildren();
  if (career.phase !== 'draft') return;
  const { draft } = career;
  const round = draftRound(draft);
  const before = draft.moves.filter((m) => m.team !== OWN).length;
  box.append(
    element('h2', '', `補強：${round}巡目（全${LEAGUE.rounds}巡）あなたの番です`),
    element('p', 'note', `順位が下のチームから順に指名します。ここまでに他チームが${before}人を指名しました。新人をタップして選んでください`),
    button('今回は見送る', 'sub', () => {
      pickForOwn(career, null);
      finishTurn();
    }),
  );
  const filters = element('div', 'filters');
  for (const position of ['全', ...POSITIONS]) {
    filters.append(button(position, position === positionFilter ? 'on' : '', () => {
      positionFilter = position;
      chosen = null;
      renderDraft();
    }));
  }
  const rookies = draft.rookies
    .filter((p) => positionFilter === '全' || p.position === positionFilter)
    .sort((a, b) => gain(b) - gain(a));
  box.append(teamsElement('他チームの方針と今年の指名', draft.moves.map(summarizeMove)), filters, ...rookies.map(rookieElement));
}

// チームの色：方針と評価軸の好み
function characterElement(team) {
  const box = element('span', 'character');
  box.append(element('span', 'tag', POLICIES[team.policy]), element('span', `tag ${team.taste}`, TASTES[team.taste].label));
  return box;
}

// 他チームの一覧。順位の下のチーム（指名が早い順）から並べる
function teamsElement(title, moves) {
  const details = element('details', 'teams');
  details.append(element('summary', '', title));
  const ids = career.standings ? career.standings.map((r) => r.id).reverse() : career.teams.map((_, id) => id);
  for (const id of ids.filter((i) => i !== OWN)) {
    const team = career.teams[id];
    const row = element('div', 'team');
    row.append(element('div', '', team.name), characterElement(team));
    for (const m of moves.filter((move) => move.team === id)) {
      row.append(element('div', 'meta-line', `${m.position} ${m.in}（${m.age}歳）← ${m.out}${m.fill ? FILL_NOTE : ''}`));
    }
    details.append(row);
  }
  return details;
}

function renderGrowth() {
  const games = (LEAGUE.teams - 1) * 2;
  const rows = career.history.map((record, i) => {
    const previous = career.history[i - 1];
    const row = element('div', 'year');
    const bar = element('div', 'bar');
    const fill = element('div', record.rank === 1 ? 'fill first' : 'fill');
    fill.style.width = `${(record.wins / games) * 100}%`;
    bar.append(fill);
    const text = element('div', 'year-text');
    text.append(
      element('span', '', `${record.year}年目　${record.wins}勝${record.losses}敗　${record.rank}位`),
      element('span', 'delta', previous ? `${signed(record.wins - previous.wins)}勝` : ''),
    );
    row.append(text, bar);
    return row;
  });
  byId('growth').replaceChildren(...(rows.length ? rows.reverse() : [element('p', 'note', 'まだ記録はありません')]));
}

function renderStandings() {
  const box = byId('standings');
  box.replaceChildren();
  if (!career.standings) return;
  const table = element('table', '');
  const row = (cells, className, tag = 'td') => {
    const tr = element('tr', className);
    tr.append(...cells.map((text) => element(tag, '', text)));
    return tr;
  };
  table.append(row(['順位', 'チーム', '勝', '敗', '得失点'], '', 'th'));
  career.standings.forEach((r, i) => {
    const team = career.teams[r.id];
    const line = row([i + 1, team.name, r.wins, r.losses, signed(r.runsFor - r.runsAgainst)], r.id === OWN ? 'own' : '');
    if (r.id !== OWN) line.children[1].append(characterElement(team));
    table.append(line);
  });
  const details = element('details', '');
  details.append(element('summary', '', `${career.history.length}年目の順位表を見る`), table);
  box.append(details);
  if (career.phase === 'ready') box.append(teamsElement('他チームの方針と直前の指名', career.lastDraft || []));
}

function render() {
  byId('year').textContent = `${career.year}年目`;
  renderAction();
  renderDraft();
  renderGrowth();
  renderRoster();
  renderStandings();
}

byId('restart').addEventListener('click', () => {
  if (!confirm('今のキャリアを消して、最初からやり直しますか？')) return;
  career = createCareer();
  finishTurn();
  scrollTo(0, 0);
});

career = load();
if (career) render();
else {
  if (localStorage.getItem(OLD_STORAGE_KEY)) {
    byId('notice').textContent = '成長と衰退が入ったため、新しいキャリアで始めます';
  }
  career = createCareer();
  finishTurn();
}
