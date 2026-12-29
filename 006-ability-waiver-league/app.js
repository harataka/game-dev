// 画面の組み立てと操作、保存（league.js、comments.js、view.js、lineup-view.js を先に読み込む）
const STORAGE_KEY = '006-career-v1';
let career;
let positionFilter = '全';
let sortKey = '星が多い順→若い順';
let chosen = null; // 開いている候補の id
let highSchoolOnly = false; // ウェーバーの「高卒だけ」

// 並びの第一キー。能力と素質は画面のランクで比べ（内部の数値は使わない）、同じならスカウト評価の高い順
const byStars = (a, b) => scoutStars(b) - scoutStars(a);
const thenStars = (first) => (a, b) => first(a, b) || byStars(a, b) || a.age - b.age;
const skillRank = (value) => 'GFEDCBAS'.indexOf(rankOf(value));
const talentRank = (value) => 'EDCBA'.indexOf(baseRankOf(value));
const SORTS = {
  '星が多い順→若い順': (a, b) => byStars(a, b) || a.age - b.age,
  若い順: thenStars((a, b) => a.age - b.age),
  ...Object.fromEntries(SKILL_KEYS.map((key) => [SKILL_LABELS[key], thenStars((a, b) => skillRank(b.skills[key]) - skillRank(a.skills[key]))])),
  ...Object.fromEntries(BASE_KEYS.map((key) => [`素質:${BASE_LABELS[key]}`, thenStars((a, b) => talentRank(b.base[key]) - talentRank(a.base[key]))])),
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
    return saved.version === 2 && saved.teams.length === LEAGUE.teams ? saved : null;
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
  if (last.own) box.append(element('h2', '', `${last.year}年目の個人成績`), ownStatsTable(career, last.own));
  if (career.history.length > 1) box.append(pastStandings());
}

function pastStandings() {
  const box = element('details');
  box.append(element('summary', '', '過去の年の順位表'));
  for (const record of career.history.slice(0, -1).reverse()) {
    const year = element('details', 'past-year');
    year.append(element('summary', '', `${record.year}年目（あなたは${record.rank}位・優勝 ${record.champion}）`));
    year.addEventListener('toggle', () => {
      if (!year.open || year.children.length > 1) return;
      year.append(standingsTable(career, record.standings, { full: true }));
      if (record.own) year.append(element('p', 'note', '個人成績'), ownStatsTable(career, record.own));
    });
    box.append(year);
  }
  return box;
}

// ===== シーズン前：打順と控え =====

// 「名前＋続きの文」の1行
function playerLine(className, player, text) {
  const line = element('p', className);
  line.append(nameLink(career, player.name), text);
  return line;
}
const injuredLine = (p) => playerLine('bad', p, `（${p.position}）が${p.part}のケガで、今年は全休です`);
const comebackLine = (p, text) => playerLine('good', p, text);

// 開幕前の知らせ（自チームのケガと復帰だけ）
function injuryNews(starters) {
  const box = element('div', 'news');
  for (const p of career.teams[OWN].players) {
    if (p.injured) {
      box.append(injuredLine(p));
    } else if (p.comeback) {
      box.append(comebackLine(p, 'がケガから復帰。一回り大きくなりました（能力アップ）'));
    }
  }
  // 守備の条件に届かない選手が守っているときは知らせる
  const short = starters.filter(({ position, player }) => !fits(player, position) || !meets(player, position));
  if (short.length) {
    const line = element('p', 'bad', '守備の条件に届かない選手が守っています：');
    short.forEach((s, i) => line.append(`${i ? '、' : ''}${posLabel(s.position)} `, nameLink(career, s.player.name)));
    box.append(line);
  }
  return box;
}

// 開幕前に一度だけ、ケガと復帰をまとめて知らせる
function showInjuryNews() {
  const { players } = career.teams[OWN];
  const injured = players.filter((p) => p.injured);
  const back = players.filter((p) => p.comeback);
  if (career.newsSeen === career.year || !(injured.length || back.length)) return;
  const overlay = element('div', 'overlay');
  const dialog = element('div', 'dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'ケガのお知らせ');
  dialog.append(element('h2', '', `${career.year}年目開幕前のお知らせ`),
    ...injured.map(injuredLine),
    ...back.map((p) => comebackLine(p, 'がケガから復帰し、能力が上がりました')),
    button('確認した', 'primary', () => {
      career.newsSeen = career.year;
      save();
      overlay.remove();
    }));
  overlay.append(dialog);
  document.body.append(overlay);
}

function playerCard(player, heading) {
  const box = element('div', 'info');
  const title = titleRow(player, heading);
  if (player.injured) title.append(badge('全休', 'out'));
  if (player.joined === career.year - 1) title.append(badge('新加入', 'new'));
  if (player.comeback) title.append(badge('復帰', 'new'));
  box.append(title, statsLine(player), skillRow(player, player.previous));
  return box;
}

function renderPreseason() {
  const team = career.teams[OWN];
  const starters = effectiveStarters(team);
  const box = byId('phase');
  const list = element('ol', 'lineup');
  const ids = starters.map((s) => s.player.id);
  const setOrder = (lineup) => {
    team.lineup = lineup;
    finishTurn();
  };
  list.append(...starters.map(({ position, player }, i) => {
    const card = element('li', 'player');
    card.key = player.id;
    const moves = element('div', 'moves');
    for (const [label, step, name] of [['↑', -1, '上へ'], ['↓', 1, '下へ']]) {
      const move = button(label, '', () => {
        const next = [...ids];
        [next[i], next[i + step]] = [next[i + step], next[i]];
        setOrder(next);
      });
      move.disabled = i + step < 0 || i + step >= starters.length;
      move.setAttribute('aria-label', `${player.name}を${name}`);
      moves.append(move);
    }
    card.append(element('span', 'handle', '≡'), playerCard(player, `${i + 1}. [${posLabel(position)}] ${player.name}`), moves);
    return card;
  }));
  enableReorder(list, ids, setOrder, (id) => showPlayer(team.players.find((p) => p.id === id)));

  const starting = new Set(ids);
  const reserves = team.players.filter((p) => !starting.has(p.id));
  const benchCard = (player) => {
    const card = element('div', 'player');
    card.append(playerCard(player, player.name));
    card.classList.add('tappable');
    card.addEventListener('click', (event) => {
      if (!event.target.closest('select')) showPlayer(player);
    });
    if (player.injured) return card;
    const choices = starters.map((s, i) => ({ s, i, next: swappedLineup(team, s.player.id, player.id) })).filter((c) => c.next);
    const select = element('select', 'swap');
    select.append(new Option('先発にする（交代する選手を選ぶ）', ''),
      ...choices.map(({ s, i }) => new Option(`${i + 1}番 ${posLabel(s.position)} ${s.player.name}と交代`, s.player.id)));
    select.addEventListener('change', () => {
      const choice = choices.find((c) => String(c.s.player.id) === select.value);
      if (choice) setOrder(choice.next);
    });
    card.append(select);
    return card;
  };
  const bench = reserves.filter((p) => !p.injured).map(benchCard);
  const injured = reserves.filter((p) => p.injured).map(benchCard);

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
    element('p', 'note', '選手の行をタップすると歴代の成績と能力。打順は ≡ のドラッグ、↑↓、または ≡ をタップしてから相手をタップで入れ替え。ミ＝ミート、パ＝パワー、眼＝選球眼、走＝走力、守＝守備。▲▼は、去年からランクが変わった項目です。守る場所は守備の力で決まります（遊撃は守備C以上、二塁と中堅はD以上）。控えも力の差に応じて試合に出ます'),
    list,
    start,
    element('h2', '', `控え（${bench.length}人）`),
    ...bench,
    ...(injured.length ? [element('h2', '', `ケガで全休（${injured.length}人）`), ...injured] : []),
  );
  showInjuryNews();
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

// 同じ分類の今の選手を並べて、交換する相手を選ぶ
function compareTable(player) {
  const box = element('div', 'incumbent');
  const team = career.teams[OWN];
  box.append(element('p', 'note', '選手をタップすると詳細が出ます'));
  // 去年の出場が少ない順（全休や出場なしは一番上）
  const games = (p) => p.stats?.games || 0;
  for (const mine of openPlayers(career, OWN).filter((p) => p.position === player.position).sort((a, b) => games(a) - games(b))) {
    const row = element('div', 'compare-row tappable');
    row.addEventListener('click', (event) => {
      event.stopPropagation(); // 候補のカードは閉じない
      showPlayer(mine);
    });
    const title = titleRow(mine, mine.name);
    if (mine.injured) title.append(badge('全休', 'out'));
    row.append(title, statsLine(mine), ...abilityRows(mine), button('この選手と交換', 'small', (event) => {
      event.stopPropagation();
      // 確認は、守備の条件を満たせなくなるときだけ出す
      const broken = canField(team.players) && !canField(team.players.map((p) => (p === mine ? player : p)));
      if (!broken || confirm('交換すると、遊撃・二塁・中堅の守備の条件を満たせなくなります。交換しますか？')) makePick(player, mine);
    }));
    box.append(row);
  }
  return box;
}

function candidateCard(player) {
  const box = element('div', 'player candidate');
  const title = titleRow(player, player.name);
  // 名前は詳細、それ以外のタップは比較の開け閉め
  const name = title.querySelector('.name');
  name.classList.add('name-link');
  name.addEventListener('click', (event) => {
    event.stopPropagation();
    showPlayer(player);
  });
  box.append(title, starsElement(scoutStars(player)), ...abilityRows(player), element('div', 'comment', scoutComment(player)));
  if (player.id === chosen) {
    box.classList.add('selected');
    box.append(compareTable(player));
  }
  box.addEventListener('click', (event) => {
    if (event.target.closest('button, details')) return;
    const before = chosen;
    const top = box.getBoundingClientRect().top;
    chosen = before === player.id ? null : player.id;
    // 一覧は作り直さず、開くカードと閉じるカードだけ差し替える
    if (before !== null && before !== player.id) {
      const old = career.market.pool.find((p) => p.id === before);
      byId(`candidate-${before}`)?.replaceWith(candidateCard(old));
    }
    const next = candidateCard(player);
    box.replaceWith(next);
    // 上で開いていたカードが閉じても、タップしたカードは画面の同じ位置に置く
    scrollBy(0, next.getBoundingClientRect().top - top);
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
    box.append(button(key, key === current ? 'on' : '', () => onPick(key)));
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
    .filter((p) => !(waiver && highSchoolOnly) || p.route === '高卒')
    .sort(SORTS[sortKey]);
  const pass = element('div', 'actions');
  pass.append(
    button('この回は見送る', '', () => makePick(null, null)),
    button(`${waiver ? 'ウェーバー' : 'トライアウト'}を終える`, '', () => {
      if (confirm('残りの指名をすべて見送りますか？')) makePick(null, null, true);
    }),
  );
  const own = element('details');
  own.open = true;
  own.append(element('summary', '', 'あなたのチーム'), element('p', 'note', '行をタップすると、歴代の成績と能力が出ます。▲▼は去年からランクが上がった・下がった能力です'), rosterTable(career));
  const order = element('p', 'note', `順位が下のチームから順に指名します。ここまでに他チームが${taken}人を獲得しました`);
  box.append(
    element('h2', '', `${waiver ? '補強1：ウェーバー（新人）' : '補強2：トライアウト（放出された選手）'}　${round}巡目／${market.rounds}巡${highSchoolRound(market) ? '（高卒限定）' : ''}`),
    order,
    element('p', 'note', waiver ? `同じ分類（捕手・内野手・外野手）の選手と交換します。指名は最大${market.rounds}人で、${LEAGUE.highSchoolFromRound}巡目からは高卒限定です` : 'この年に各チームが放出した選手です。同じ分類の選手と交換します。獲得は最大2人です'),
  );
  if (career.lastMoves.length) {
    const got = element('p', 'good', '今年の獲得：');
    career.lastMoves.forEach((m, i) => got.append(i ? '、' : '', nameLink(career, m.out), ' → ', nameLink(career, m.in), `（${m.position}・${m.kind}）`));
    box.append(got);
  }
  box.append(
    own,
    teamsElement(career, '他チームの方針と今年の補強', [...(career.waiverMoves || []), ...market.moves], market.order),
    pass,
    element('p', 'note', '候補をタップすると、今の選手と比べて獲得できます。名前をタップすると詳細が出ます'),
    chips(['全', ...GROUP_NAMES], positionFilter, (key) => {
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
  box.append(sort);
  if (waiver && !highSchoolRound(market)) {
    const only = element('label', 'check');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = highSchoolOnly;
    input.addEventListener('change', () => {
      highSchoolOnly = input.checked;
      chosen = null;
      render();
    });
    only.append(input, ' 高卒だけ');
    box.append(only);
  }
  box.append(element('p', 'note', `候補 ${candidates.length}人`), ...candidates.map(candidateCard));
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
  document.querySelector('.overlay')?.remove();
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
