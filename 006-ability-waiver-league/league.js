// リーグの進行。画面には触れず、キャリア（保存するデータ）を作って進めるだけ
// config.js、players.js、game.js、cpu.js を先に読み込む

const slotPositions = () => [...POSITIONS, ...LEAGUE.benchPositions];
const rosterSize = () => slotPositions().length;
const slotCount = (position) => slotPositions().filter((p) => p === position).length;

// 守備位置ごとの先発。指定の選手が出られればその選手、だめなら同じ守備位置の控え、それもいなければほかの控え
function effectiveStarters(team) {
  const healthy = team.players.filter((p) => !p.injured);
  const used = new Set();
  const found = {};
  const take = (position, player) => { if (player) { found[position] = player; used.add(player.id); } };
  const bestOf = (list) => maxBy(list.filter((p) => !used.has(p.id)), ratingOf);
  for (const position of team.order) {
    const chosen = healthy.find((p) => p.id === team.starters[position] && p.position === position);
    take(position, chosen || bestOf(healthy.filter((p) => p.position === position)));
  }
  for (const position of team.order) if (!found[position]) take(position, bestOf(healthy));
  // 9人そろわないほどケガが重なった場合は、ケガの選手に出てもらう（まず起きない）
  for (const position of team.order) if (!found[position]) take(position, bestOf(team.players));
  return team.order.map((position) => ({ position, player: found[position] }));
}

// その年の調子が出る前の、能力どおりの成績（打順を組むためだけに使う）
function projected(starter) {
  const center = expected(starter.player.skills);
  return { starter, average: center.average, homeRuns: center.homeRuns, steals: center.steals };
}

// おすすめの先発と打順（打順の理論は 002 の lineup.js）
function setAutoLineup(team) {
  team.starters = {};
  const starters = effectiveStarters(team);
  team.order = autoLineup(starters.map(projected)).map((p) => p.starter.position);
  for (const { position, player } of starters) team.starters[position] = player.id;
}

// シーズン前。全員のケガを抽選し、前の年が全休なら復帰のパワーアップを判定する
function preseason(career) {
  career.teams.forEach((team, id) => {
    for (const player of team.players) {
      const was = player.injured;
      player.injured = rollsInjury(player);
      player.part = player.injured ? injuredPart() : undefined;
      player.comeback = was && !player.injured && rollsComeback(player);
      if (player.comeback) player.skills = powerUp(player.skills);
    }
    if (id !== OWN) setAutoLineup(team);
  });
  career.phase = 'ready';
}

function createCareer() {
  const career = { version: 1, year: 1, nextId: 1, usedNameSet: new Set(), history: [], market: null, released: [] };
  const teams = [OWN_TEAM_NAME, ...CPU_TEAM_NAMES].slice(0, LEAGUE.teams)
    .map((name) => ({ name, players: [], order: [...POSITIONS], starters: {} }));
  // 守備位置ごとに、全チーム分の現役選手を作る
  const byPosition = Object.fromEntries(POSITIONS.map((p) => [p, []]));
  const short = (p) => byPosition[p].length < LEAGUE.teams * slotCount(p);
  while (POSITIONS.some(short)) {
    for (const player of createNine(career)) {
      if (short(player.position) && ageIntoLeague(player)) byPosition[player.position].push(player);
    }
  }
  // 自チームは、守備位置ごとに最も弱い選手を集める（最弱スタート）。残りは、ほかのチームへ順不同で配る
  for (const position of POSITIONS) {
    const sorted = byPosition[position].sort((a, b) => ratingOf(a) - ratingOf(b));
    teams[OWN].players.push(...sorted.splice(0, slotCount(position)));
    const rest = dealOut(sorted, sorted.length);
    teams.slice(1).forEach((team, i) => {
      for (let k = 0; k < slotCount(position); k++) team.players.push(rest[i * slotCount(position) + k]);
    });
  }
  for (const team of teams) {
    for (const p of team.players) p.moves.push(`1年目：${team.name}に在籍`);
  }
  assignCharacters(teams);
  career.teams = teams;
  preseason(career);
  setAutoLineup(teams[OWN]);
  return career;
}

// 全チーム総当たり。順位順の成績を返し、選手には今年の成績を残す
function playLeague(teams, random = Math.random) {
  const sides = teams.map((team) => {
    const starters = effectiveStarters(team);
    return { starters, batters: starters.map(({ player }) => toSeasonBatter(player)), prevented: preventedPerGame(starters) };
  });
  const table = teams.map((_, id) => ({ id, wins: 0, losses: 0, runsFor: 0, runsAgainst: 0, tiebreak: random() }));
  for (let a = 0; a < teams.length; a++) {
    for (let b = a + 1; b < teams.length; b++) {
      for (let g = 0; g < LEAGUE.gamesPerOpponent; g++) {
        const [runsA, runsB] = playLeagueGame(sides[a], sides[b], random);
        table[a].runsFor += runsA; table[a].runsAgainst += runsB;
        table[b].runsFor += runsB; table[b].runsAgainst += runsA;
        table[runsA > runsB ? a : b].wins++;
        table[runsA > runsB ? b : a].losses++;
      }
    }
  }
  const games = (teams.length - 1) * LEAGUE.gamesPerOpponent;
  teams.forEach((team, id) => {
    for (const player of team.players) player.stats = blankLine();
    sides[id].starters.forEach(({ player }, i) => {
      player.stats = { ...sides[id].batters[i].line, games };
    });
  });
  const difference = (row) => row.runsFor - row.runsAgainst;
  table.sort((x, y) => y.wins - x.wins || difference(y) - difference(x) || y.runsFor - x.runsFor || x.tiebreak - y.tiebreak);
  return table.map(({ tiebreak, ...row }) => row);
}

const averageOf = (stats) => (stats.atBats ? stats.hits / stats.atBats : 0);

// シーズン後の1人分。引退するか、1歳年を取って能力が変わる
function closeYear(player) {
  const stats = player.stats;
  player.years++;
  for (const key of ['games', 'hits', 'homeRuns']) player.totals[key] += stats[key];
  const season = { ...stats, average: averageOf(stats), position: POSITION_IDS[player.position] };
  player.retiring = retires(player.skills, season, player.age, player.years);
  if (player.retiring) return;
  player.previous = player.skills;
  player.skills = nextSkills(player, player.skills, player.age, player.injured);
  player.age++;
}

// シーズンを戦い、記録を残して、ウェーバーを始める
function runSeason(career) {
  const standings = playLeague(career.teams);
  const rank = standings.findIndex((row) => row.id === OWN) + 1;
  const { wins, losses } = standings[rank - 1];
  career.history.push({ year: career.year, wins, losses, rank, champion: career.teams[standings[0].id].name, standings });
  dullScouts(career.teams, standings);
  career.teams.forEach((team) => team.players.forEach(closeYear));
  career.released = [];
  career.lastMoves = [];
  openMarket(career, 'waiver', createRookiePool(career), standings);
  advanceMarket(career);
}

function createRookiePool(career) {
  const count = Object.fromEntries(POSITIONS.map((p) => [p, 0]));
  const pool = [];
  while (pool.length < 9 * LEAGUE.rookiesPerPosition) pool.push(...createNine(career));
  return pool.filter((p) => ++count[p.position] <= LEAGUE.rookiesPerPosition);
}

// 指名順は、前の年の順位の下から
function openMarket(career, kind, pool, standings) {
  career.market = {
    kind, pool, next: 0, moves: [],
    order: standings.map((row) => row.id).reverse(),
    rounds: kind === 'waiver' ? LEAGUE.waiverRounds : LEAGUE.tryoutRounds,
  };
  career.phase = kind;
}

const marketTeam = (market) => market.order[market.next % market.order.length];
const marketRound = (market) => Math.floor(market.next / market.order.length) + 1;
// この補強期間に入った選手は、同じ期間にもう出せない
const openPlayers = (career, id) => career.teams[id].players.filter((p) => p.joined !== career.year);
// そのチームが今選べる候補。自分が放出した選手は取り直せない
const candidatesFor = (career, id) => career.market.pool.filter((p) => p.releasedBy !== id
  && openPlayers(career, id).some((mine) => mine.position === p.position));

function exchange(career, teamId, incoming, outgoing, fill = false) {
  const { market } = career;
  const team = career.teams[teamId];
  const index = team.players.indexOf(outgoing);
  if (index < 0 || incoming.position !== outgoing.position) throw new Error('交換できない組み合わせです');
  market.pool.splice(market.pool.indexOf(incoming), 1);
  const kind = fill ? '引退の穴埋め' : market.kind === 'waiver' ? 'ウェーバー' : 'トライアウト';
  delete incoming.releasedBy;
  incoming.joined = career.year;
  incoming.moves.push(`${career.year}年目オフ：${kind}で${team.name}へ`);
  team.players[index] = incoming;
  if (team.starters[outgoing.position] === outgoing.id) team.starters[outgoing.position] = incoming.id;
  if (!outgoing.retiring) {
    outgoing.releasedBy = teamId;
    outgoing.moves.push(`${career.year}年目オフ：${team.name}を退団`);
    career.released.push(outgoing);
    if (market.kind === 'tryout') market.pool.push(outgoing);
  }
  const move = { team: teamId, kind, round: fill ? 0 : marketRound(market), position: incoming.position, in: incoming.name, age: incoming.age, out: outgoing.name };
  market.moves.push(move);
  if (teamId === OWN) career.lastMoves.push(move);
}

// 自チームの番が来るか、指名が終わるまで進める
function advanceMarket(career) {
  while (career.market) {
    const { market } = career;
    const total = market.order.length * market.rounds;
    while (market.next < total) {
      const id = marketTeam(market);
      if (id === OWN) {
        if (!market.done && candidatesFor(career, OWN).length) return;
      } else {
        const choice = chooseForCpu(career.teams[id], candidatesFor(career, id), career.year, openPlayers(career, id));
        if (choice) exchange(career, id, choice.pick, choice.out);
      }
      market.next++;
    }
    closeMarket(career);
  }
}

function closeMarket(career) {
  const { market } = career;
  if (market.kind === 'waiver') {
    career.waiverMoves = market.moves;
    career.rookiesLeft = market.pool;
    openMarket(career, 'tryout', career.released.slice(), career.history[career.history.length - 1].standings);
    return;
  }
  fillRetired(career);
  career.lastMarket = [...career.waiverMoves, ...market.moves];
  delete career.waiverMoves;
  delete career.rookiesLeft;
  career.released = [];
  career.market = null;
  career.year++;
  preseason(career);
}

// 指名で埋まらなかった引退選手の穴は、指名の回数を使わずに、残った新人で埋める
function fillRetired(career) {
  career.market.pool = career.rookiesLeft;
  career.teams.forEach((team, id) => {
    for (const player of team.players.filter((p) => p.retiring)) {
      const value = id === OWN ? ratingOf : (p) => policyValue(team, p, career.year);
      let rookie = maxBy(career.market.pool.filter((p) => p.position === player.position), value);
      while (!rookie) {
        const found = createNine(career).find((p) => p.position === player.position);
        career.market.pool.push(found);
        rookie = found;
      }
      exchange(career, id, rookie, player, true);
    }
  });
}

// 自チームの指名。incoming が null なら、この回は見送る。all なら残りの回も見送る
function pickForOwn(career, incoming, outgoing, all = false) {
  if (incoming) exchange(career, OWN, incoming, outgoing);
  if (all) career.market.done = true;
  career.market.next++;
  advanceMarket(career);
}

// 保存の形にする（Set は JSON にできないので、直近の名前だけを配列にする）
function serialize(career) {
  const { usedNameSet, ...rest } = career;
  return JSON.stringify({ ...rest, usedNames: [...usedNameSet].slice(-LEAGUE.rememberNames) });
}
function deserialize(text) {
  const { usedNames, ...career } = JSON.parse(text);
  // 別々に保存された同じ選手は、1つにまとめる（トライアウトの候補と放出の一覧）
  if (career.market?.kind === 'tryout') {
    const byId = new Map(career.market.pool.map((p) => [p.id, p]));
    career.released = career.released.map((p) => byId.get(p.id) || p);
  }
  return Object.assign(career, { usedNameSet: new Set(usedNames) });
}
