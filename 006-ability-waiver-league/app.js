// 画面の組み立てと操作、保存（league.js、comments.js、view.js、lineup-view.js を先に読み込む）
const STORAGE_KEY = '006-career-v1';
let career;
let positionFilter = '全';
let sortKey = '若い順';
let chosen = null; // 開いている候補の id

// 並びは、1項目ずつ。合計の点数は作らない
const SORTS = {
  若い順: (a, b) => a.age - b.age,
  ...Object.fromEntries(SKILL_KEYS.map((key) => [SKILL_LABELS[key], (a, b) => b.skills[key] - a.skills[key]])),
  ...Object.fromEntries(BASE_KEYS.map((key) => [`素質:${BASE_LABELS[key]}`, (a, b) => b.base[key] - a.base[key]])),
};

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, serialize(career));
  } catch (error) {
    byId('notice').textContent = 'このブラウザでは保存できないため、再読み込みすると消えます';
  }
}

function load() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return null;
    const saved = deserialize(text);
    return saved.version === 1 && saved.teams.length === LEAGUE.teams ? saved : null;
  } catch (error) {
    return null; // 読めないときは新しく始める
  }
}

function finishTurn() {
  chosen = null;
  save();
  render();
}

// 直近のシーズンの結果と順位表
function renderResult() {
  const box = byId('result');
  box.replaceChildren();
  const last = career.history[career.history.length - 1];
  if (!last) return;
  const champion = last.rank === 1;
  box.append(element('p', champion ? 'champion' : 'summary',
    champion ? `${last.year}年目 優勝！（${last.wins}勝${last.losses}敗）`
      : `${last.year}年目の結果：${last.rank}位　${last.wins}勝${last.losses}敗　優勝は${last.champion}`),
  standingsTable(career, last.standings));
  const all = element('details');
  all.append(element('summary', '', `${last.year}年目の全順位`), standingsTable(career, last.standings, { full: true, tags: true }));
  box.append(all);
  if (career.history.length > 1) box.append(pastStandings());
}

function pastStandings() {
  const box = element('details');
  box.append(element('summary', '', '過去の年の順位表'));
  for (const record of career.history.slice(0, -1).reverse()) {
    const year = element('details', 'past-year');
    year.append(element('summary', '', `${record.year}年目（あなたは${record.rank}位・優勝 ${record.champion}）`));
    year.addEventListener('toggle', () => {
      if (year.open && year.children.length === 1) year.append(standingsTable(career, record.standings, { full: true }));
    });
    box.append(year);
  }
  return box;
}

// ===== シーズン前：打順と控え =====

// 開幕前の知らせ（自チームのケガと復帰だけ）
function injuryNews(starters) {
  const box = element('div', 'news');
  for (const p of career.teams[OWN].players) {
    if (p.injured) {
      box.append(element('p', 'bad', `${p.name}（${posLabel(p.position)}）が${p.part}のケガで、今年は全休です`));
    } else if (p.comeback) {
      box.append(element('p', 'good', `${p.name}がケガから復帰。一回り大きくなりました（能力アップ）`));
    }
  }
  if (box.children.length && starters.some(({ position, player }) => player.position !== position)) {
    box.append(element('p', 'note', '同じ守備位置の控えがいない所は、ほかの控えが守ります'));
  }
  return box;
}

function playerCard(player, heading) {
  const box = element('div', 'info');
  const title = titleRow(player, heading);
  if (player.injured) title.append(badge('全休', 'out'));
  if (player.joined === career.year - 1) title.append(badge('新加入', 'new'));
  if (player.comeback) title.append(badge('復帰', 'new'));
  box.append(title, statsLine(player), skillRow(player, player.previous), historyElement(player));
  return box;
}

function renderPreseason() {
  const team = career.teams[OWN];
  const starters = effectiveStarters(team);
  const box = byId('phase');
  const list = element('ol', 'lineup');
  const setOrder = (order) => {
    team.order = order;
    finishTurn();
  };
  list.append(...starters.map(({ position, player }, i) => {
    const card = element('li', 'player');
    card.key = position;
    const moves = element('div', 'moves');
    for (const [label, step, name] of [['↑', -1, '上へ'], ['↓', 1, '下へ']]) {
      const move = button(label, '', () => {
        const order = [...team.order];
        [order[i], order[i + step]] = [order[i + step], order[i]];
        setOrder(order);
      });
      move.disabled = i + step < 0 || i + step >= starters.length;
      move.setAttribute('aria-label', `${player.name}を${name}`);
      moves.append(move);
    }
    const heading = player.position === position ? `${i + 1}. ${player.name}` : `${i + 1}. ${player.name}（${posLabel(position)}を代役）`;
    card.append(element('span', 'handle', '≡'), playerCard(player, heading), moves);
    return card;
  }));
  enableReorder(list, team.order, setOrder);

  const starting = new Set(starters.map((s) => s.player.id));
  const bench = team.players.filter((p) => !starting.has(p.id)).map((player) => {
    const card = element('div', 'player');
    card.append(playerCard(player, player.name));
    const rival = starters.find((s) => s.position === player.position);
    if (!player.injured && rival) {
      card.append(button(`${rival.player.name}と交代して先発にする`, 'small', () => {
        team.starters[player.position] = player.id;
        finishTurn();
      }));
    }
    return card;
  });

  const start = element('div', 'actions');
  start.append(
    button('おすすめの打順にする', '', () => {
      setAutoLineup(team);
      finishTurn();
    }),
    button(`${career.year}年目のシーズンを戦う`, 'primary', () => playYear()),
  );
  box.append(
    element('h2', '', `${career.year}年目の打順を決める`),
    injuryNews(starters),
    element('p', 'note', '≡ をドラッグ、↑↓、または2人を順にタップで入れ替え。ミ＝ミート、パ＝パワー、眼＝選球眼、走＝走力、守＝守備。▲▼は、去年からランクが変わった項目です。新加入が控えにいるときは、控えの「交代して先発に」か「おすすめの打順」で先発にできます'),
    list,
    start,
    element('h2', '', `控え（${bench.length}人）`),
    ...bench,
  );
}

function playYear() {
  byId('phase').replaceChildren(element('p', 'summary', '試合中…'));
  // 画面に「試合中」を出してから計算する
  requestAnimationFrame(() => setTimeout(() => {
    runSeason(career);
    positionFilter = '全';
    finishTurn();
    scrollTo(0, 0);
  }));
}

// ===== ウェーバーとトライアウト =====

function candidateCard(player) {
  const box = element('div', 'player candidate');
  box.append(titleRow(player, player.name), ...abilityRows(player), element('div', 'comment', scoutComment(player, baseRankOf)));
  if (player.id === chosen) {
    box.classList.add('selected');
    for (const mine of openPlayers(career, OWN).filter((p) => p.position === player.position)) {
      const compare = element('div', 'incumbent');
      const title = titleRow(mine, mine.name);
      if (mine.retiring) title.append(badge('引退', 'out'));
      if (mine.injured) title.append(badge('全休', 'out'));
      compare.append(title, statsLine(mine), ...abilityRows(mine),
        button(`${mine.name}と交換して獲得`, 'primary', (event) => {
          event.stopPropagation();
          const after = mine.retiring ? `${mine.name}は引退します` : `${mine.name}は放出されます`;
          if (confirm(`${player.name}を獲得しますか？\n${after}`)) makePick(player, mine);
        }));
      box.append(compare);
    }
  }
  box.addEventListener('click', (event) => {
    if (event.target.closest('button, details')) return;
    const before = chosen;
    chosen = before === player.id ? null : player.id;
    // 一覧は作り直さず、開くカードと閉じるカードだけ差し替える
    if (before !== null && before !== player.id) {
      const old = career.market.pool.find((p) => p.id === before);
      byId(`candidate-${before}`)?.replaceWith(candidateCard(old));
    }
    box.replaceWith(candidateCard(player));
  });
  box.id = `candidate-${player.id}`;
  return box;
}

function makePick(incoming, outgoing, all) {
  pickForOwn(career, incoming, outgoing, all);
  positionFilter = '全';
  finishTurn();
  scrollTo(0, byId('phase').offsetTop);
}

function chips(keys, current, onPick) {
  const box = element('div', 'chips');
  for (const key of keys) {
    box.append(button(key === '全' ? key : posLabel(key), key === current ? 'on' : '', () => onPick(key)));
  }
  return box;
}

function renderMarket() {
  const { market } = career;
  const waiver = market.kind === 'waiver';
  const round = marketRound(market);
  const box = byId('phase');
  const taken = market.moves.filter((m) => m.team !== OWN).length;
  const candidates = candidatesFor(career, OWN)
    .filter((p) => positionFilter === '全' || p.position === positionFilter)
    .sort(SORTS[sortKey]);
  const got = career.lastMoves.map((m) => `${posLabel(m.position)} ${m.out} → ${m.in}（${m.kind}）`);
  const pass = element('div', 'actions');
  pass.append(
    button('この回は見送る', '', () => makePick(null, null)),
    button(`${waiver ? 'ウェーバー' : 'トライアウト'}を終える`, '', () => {
      if (confirm('残りの指名をすべて見送りますか？')) makePick(null, null, true);
    }),
  );
  const own = element('details');
  own.open = true;
  own.append(element('summary', '', 'あなたのチーム'), rosterTable(career));
  const order = element('p', 'note', `順位が下のチームから順に指名します。ここまでに他チームが${taken}人を獲得しました`);
  const retiring = career.teams[OWN].players.filter((p) => p.retiring).map((p) => p.name);
  box.append(
    element('h2', '', `${waiver ? '補強1：ウェーバー（新人）' : '補強2：トライアウト（放出された選手）'}　${round}巡目／${market.rounds}巡`),
    order,
    element('p', 'note', waiver ? '同じ守備位置の選手と交換します。指名は最大4人です' : 'この年に各チームが放出した選手です。同じ守備位置の選手と交換します。獲得は最大2人です'),
  );
  if (got.length) box.append(element('p', 'good', `今年の獲得：${got.join('、')}`));
  if (retiring.length) box.append(element('p', 'bad', `引退：${retiring.join('、')}（交換しなければ、補強の後に新人が自動で入ります）`));
  box.append(
    own,
    teamsElement(career, '他チームの方針と今年の補強', [...(career.waiverMoves || []), ...market.moves], market.order),
    pass,
    element('p', 'note', '候補をタップすると、今の選手と比べて獲得できます'),
    chips(['全', ...POSITIONS], positionFilter, (key) => {
      positionFilter = key;
      chosen = null;
      render();
    }),
  );
  const sort = element('label', 'sort', '並び ');
  const select = element('select');
  select.append(...Object.keys(SORTS).map((key) => new Option(key, key, false, key === sortKey)));
  select.addEventListener('change', () => {
    sortKey = select.value;
    render();
  });
  sort.append(select);
  box.append(sort, element('p', 'note', `候補 ${candidates.length}人`), ...candidates.map(candidateCard));
}

// ===== 全体 =====

function renderGrowth() {
  const games = (LEAGUE.teams - 1) * LEAGUE.gamesPerOpponent;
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

function render() {
  byId('year').textContent = `${career.year}年目`;
  renderResult();
  byId('phase').replaceChildren();
  if (career.market) renderMarket();
  else {
    renderPreseason();
    if (career.lastMarket) {
      const last = career.history[career.history.length - 1];
      const order = last.standings.map((row) => row.id).reverse();
      byId('phase').append(teamsElement(career, '他チームの方針と直前の補強', career.lastMarket, order));
    } else {
      byId('phase').append(teamsElement(career, '他チームの方針', [], career.teams.map((_, id) => id)));
    }
  }
  renderGrowth();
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
  career = createCareer();
  finishTurn();
}
