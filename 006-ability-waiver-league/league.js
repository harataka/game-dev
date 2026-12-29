// リーグの進行。画面には触れず、キャリア（保存するデータ）を作って進めるだけ
// config.js、players.js、game.js、cpu.js を先に読み込む

const rosterSize = () => Object.values(LEAGUE.roster).reduce((a, b) => a + b, 0);

const fits = (player, field) => !FIELD_GROUP[field] || player.position === FIELD_GROUP[field];
const meets = (player, field) => player.skills.field >= (FIELD_NEED[field] || 0);

// 選ぶ順（条件の厳しい場所から）。一塁とDHは、残った中の力のある選手
const PICK_ORDER = ['捕', '遊', '中', '二', '三', '左', '右', '一', '指'];
// players から9人を選び、守る場所を決める。keep の選手は優先して残す。
// level 0：守備の条件を守る、1：守備の力は問わない（分類は守る）、2：誰でもよい。組めなければ null
function pickNine(players, keep, level) {
  const value = (p) => ratingOf(p) + (keep.has(p.id) ? 1000 : 0);
  const used = new Set();
  const found = {};
  for (const field of PICK_ORDER) {
    const best = maxBy(players.filter((p) => !used.has(p.id)
      && (level >= 2 || fits(p, field)) && (level >= 1 || meets(p, field))), value);
    if (!best) return null;
    found[field] = best;
    used.add(best.id);
  }
  // 外野は守備のよい順に中堅・右翼・左翼。内野は遊撃・二塁・三塁
  for (const fields of [['中', '右', '左'], ['遊', '二', '三']]) {
    const sorted = fields.map((f) => found[f]).sort((a, b) => b.skills.field - a.skills.field);
    fields.forEach((f, i) => { found[f] = sorted[i]; });
  }
  return found;
}

// 組めるうちで、いちばん条件を守れる9人
function chooseNine(team, keep) {
  const healthy = team.players.filter((p) => !p.injured);
  return pickNine(healthy, keep, 0) || pickNine(healthy, keep, 1) || pickNine(healthy, keep, 2)
    || pickNine(team.players, keep, 2); // 9人そろわないほどのケガ（まず起きない）
}

// ケガがなければ、守備の条件を守って組めるか（補強で条件を満たせなくならないかの確認）
const canField = (players) => pickNine(players, new Set(), 0) !== null;

// 打順どおりの { position: 守る場所, player }。team.lineup は打順（選手の id）
function effectiveStarters(team) {
  const found = chooseNine(team, new Set(team.lineup));
  const entries = Object.entries(found).map(([position, player]) => ({ position, player }));
  const slots = team.lineup.map((id) => entries.find((e) => e.player.id === id));
  const rest = entries.filter((e) => !slots.includes(e));
  // 出られない選手の打順には、代わりの選手が入る
  return Array.from({ length: 9 }, (_, i) => slots[i] || rest.shift());
}

// 打順の out を in に代える。守備の条件が崩れる交代はできない（null）
function swappedLineup(team, outId, inId) {
  const current = effectiveStarters(team).map((s) => s.player.id);
  const next = current.map((id) => (id === outId ? inId : id));
  const nine = next.map((id) => team.players.find((p) => p.id === id));
  // 今の9人で守れているレベルより悪くしない
  const level = (players) => [0, 1, 2].find((l) => pickNine(players, new Set(), l));
  const now = current.map((id) => team.players.find((p) => p.id === id));
  const after = level(nine);
  return after !== undefined && after <= level(now) ? next : null;
}

// 「先発と、その日に代わる控え」。控えは1人ずつ、守れる場所を受け持つ
const COVER_ORDER = ['捕', '遊', '中', '二', '三', '左', '右', '一', '指'];
function depthChart(team) {
  const starters = effectiveStarters(team);
  const starting = new Set(starters.map((s) => s.player.id));
  const reserves = team.players.filter((p) => !p.injured && !starting.has(p.id)).sort((a, b) => ratingOf(b) - ratingOf(a));
  const slots = starters.map(({ position, player }) => ({ position, player }));
  for (const field of COVER_ORDER) {
    const index = reserves.findIndex((p) => fits(p, field) && meets(p, field));
    if (index >= 0) slots.find((s) => s.position === field).sub = reserves.splice(index, 1)[0];
  }
  const { base, perPoint, min, max, catcherRest } = PLAYING_TIME;
  for (const slot of slots) {
    if (!slot.sub) { slot.share = 1; continue; }
    const share = clamp(base + (ratingOf(slot.player) - ratingOf(slot.sub)) * perPoint, { min, max });
    slot.share = slot.position === '捕' ? share - catcherRest : share;
  }
  return slots;
}

// その年の調子が出る前の、能力どおりの成績（打順を組むためだけに使う）
function projected(starter) {
  const center = expected(starter.player.skills);
  return { starter, average: center.average, homeRuns: center.homeRuns, steals: center.steals };
}

// おすすめの先発と打順（打順の理論は 002 の lineup.js）
function setAutoLineup(team) {
  team.lineup = [];
  const starters = effectiveStarters(team);
  team.lineup = autoLineup(starters.map(projected)).map((p) => p.starter.player.id);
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
  const career = { version: 2, year: 1, nextId: 1, usedNameSet: new Set(), history: [], market: null, released: [] };
  const teams = [OWN_TEAM_NAME, ...CPU_TEAM_NAMES].slice(0, LEAGUE.teams)
    .map((name) => ({ name, players: [], lineup: [] }));
  for (const group of GROUP_NAMES) {
    const count = LEAGUE.roster[group];
    const all = [];
    while (all.length < LEAGUE.teams * count) {
      const player = createNewcomer(career, group);
      if (ageIntoLeague(player)) all.push(player);
    }
    all.sort((a, b) => ratingOf(a) - ratingOf(b));
    // 守備の条件がある場所を守れる選手は、全チームに1人ずつ行き渡らせる
    const qualified = [];
    for (const field of Object.keys(FIELD_NEED).filter((f) => FIELD_GROUP[f] === group)) {
      for (const team of teams) {
        const index = all.findIndex((p) => meets(p, field));
        if (index >= 0) qualified.push({ team, player: all.splice(index, 1)[0] });
      }
    }
    // 弱い順に並んでいるので、自チームには守れる選手も含めて最も弱い選手が入る（最弱スタート）
    for (const { team, player } of qualified) team.players.push(player);
    const need = (team) => count - team.players.filter((p) => p.position === group).length;
    teams[OWN].players.push(...all.splice(0, need(teams[OWN])));
    const rest = dealOut(all, all.length);
    for (const team of teams.slice(1)) team.players.push(...rest.splice(0, need(team)));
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
  const squads = teams.map((team) => {
    const batters = new Map();
    const batterOf = (player) => {
      if (!batters.has(player)) batters.set(player, toSeasonBatter(player));
      return batters.get(player);
    };
    const slots = depthChart(team).map(({ position, player, sub, share }) => ({
      position, share, main: batterOf(player), sub: sub && batterOf(sub),
    }));
    return { slots, batters };
  });
  // 1試合ぶんの出場メンバーを決めて、出場数を数える
  const lineupFor = ({ slots }) => {
    const batters = slots.map((slot) => (random() < slot.share ? slot.main : slot.sub));
    for (const batter of batters) batter.line.games++;
    const fielders = batters.filter((_, i) => slots[i].position !== '指');
    return { batters, prevented: fielders.reduce((sum, b) => sum + b.saved, 0) };
  };
  const table = teams.map((_, id) => ({ id, wins: 0, losses: 0, runsFor: 0, runsAgainst: 0, tiebreak: random() }));
  for (let a = 0; a < teams.length; a++) {
    for (let b = a + 1; b < teams.length; b++) {
      for (let g = 0; g < LEAGUE.gamesPerOpponent; g++) {
        const [runsA, runsB] = playLeagueGame(lineupFor(squads[a]), lineupFor(squads[b]), random);
        table[a].runsFor += runsA; table[a].runsAgainst += runsB;
        table[b].runsFor += runsB; table[b].runsAgainst += runsA;
        table[runsA > runsB ? a : b].wins++;
        table[runsA > runsB ? b : a].losses++;
      }
    }
  }
  teams.forEach((team, id) => {
    for (const player of team.players) player.stats = { ...(squads[id].batters.get(player)?.line || blankLine()) };
  });
  const difference = (row) => row.runsFor - row.runsAgainst;
  table.sort((x, y) => y.wins - x.wins || difference(y) - difference(x) || y.runsFor - x.runsFor || x.tiebreak - y.tiebreak);
  return table.map(({ tiebreak, ...row }) => row);
}

const averageOf = (stats) => (stats.atBats ? stats.hits / stats.atBats : 0);

// 保存が大きくならないように、能力は SKILL_KEYS の順の整数の配列にする
function logEntry(year, age, stats, injured, skills) {
  const { games, atBats, hits, homeRuns, rbi, steals } = stats;
  return { year, age, games, atBats, hits, homeRuns, rbi, steals,
    injured: injured || undefined, skills: skills && SKILL_KEYS.map((key) => Math.round(skills[key])) };
}

// 記録を残す前の保存データは、自チームの個人成績から分かる年の分だけ引き継ぐ（能力は残っていない）
function backfillLogs(career) {
  for (const player of career.teams[OWN].players) {
    if (player.log) continue;
    // 補強の途中は、年度はそのままで年齢だけ1つ進んでいる
    const aged = career.market && !player.retiring ? 1 : 0;
    player.log = career.history.flatMap((record) => {
      const row = (record.own || []).find((r) => r.name === player.name);
      return row ? [logEntry(record.year, player.age - aged - (career.year - record.year), row, row.injured)] : [];
    });
  }
}

// シーズン後の1人分。引退するか、1歳年を取って能力が変わる
function closeYear(player, year) {
  const stats = player.stats;
  // 年ごとの記録（成績と、その年の能力）。歴代の表に使う
  (player.log = player.log || []).push(logEntry(year, player.age, stats, player.injured, player.skills));
  player.years++;
  for (const key of ['games', 'hits', 'homeRuns']) player.totals[key] += stats[key];
  const season = { ...stats, average: averageOf(stats), position: POSITION_IDS[player.field || DEFAULT_FIELD[player.position]] };
  player.retiring = retires(player.skills, season, player.age, player.years);
  if (player.retiring) return;
  player.previous = player.skills;
  player.skills = nextSkills(player, player.skills, player.age, player.injured);
  player.age++;
}

// シーズンを戦い、記録を残して、ウェーバーを始める
function runSeason(career) {
  const standings = playLeague(career.teams);
  // 先発した場所を覚えておく（成績表と引退の判断に使う）
  for (const team of career.teams) {
    for (const player of team.players) delete player.field;
    for (const { position, player } of effectiveStarters(team)) player.field = position;
  }
  const rank = standings.findIndex((row) => row.id === OWN) + 1;
  const { wins, losses } = standings[rank - 1];
  // 自チームの個人成績は、補強で入れ替わる前に残す
  const own = career.teams[OWN].players.map(({ name, position, field, injured, stats }) => ({ name, position: field || position, injured, ...stats }));
  career.history.push({ year: career.year, wins, losses, rank, champion: career.teams[standings[0].id].name, standings, own });
  dullScouts(career.teams, standings);
  career.teams.forEach((team) => team.players.forEach((p) => closeYear(p, career.year)));
  career.released = [];
  career.lastMoves = [];
  openMarket(career, 'waiver', createRookiePool(career), standings);
  advanceMarket(career);
}

function createRookiePool(career) {
  return GROUP_NAMES.flatMap((group) => Array.from({ length: LEAGUE.rookies[group] }, () => createNewcomer(career, group)));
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

// 自チームを離れた選手は、後から成績表で開けるように、その時点の記録を残す
function keepAlumnus(career, player) {
  const { name, position, age, route, base, skills, log, moves, retiring } = player;
  const end = retiring ? '引退' : '自チームを退団';
  (career.alumni = career.alumni || {})[name] = { name, position, age, route, base: { ...base }, skills: { ...skills },
    log: [...(log || [])], moves: [...moves, `${career.year}年目オフ：${end}`] };
}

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
  delete incoming.field;
  team.lineup = team.lineup.map((id) => (id === outgoing.id ? incoming.id : id));
  if (teamId === OWN) keepAlumnus(career, outgoing);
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
      const same = () => career.market.pool.filter((p) => p.position === player.position);
      if (!same().length) career.market.pool.push(createNewcomer(career, player.position));
      // 守備の条件を満たせる新人がいれば、その中から選ぶ
      const keeps = same().filter((r) => canField(team.players.map((p) => (p === player ? r : p))));
      const rookie = maxBy(keeps.length ? keeps : same(), value);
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
// 守備位置が9つだった保存データを、3分類に直す（DHは外野手に入れると、編成の人数が合う）
const OLD_GROUPS = { 捕: '捕手', 一: '内野手', 二: '内野手', 三: '内野手', 遊: '内野手', 左: '外野手', 中: '外野手', 右: '外野手', 指: '外野手' };
function upgrade(career) {
  const everyone = [...career.teams.flatMap((t) => t.players), ...(career.market?.pool || []),
    ...(career.released || []), ...(career.rookiesLeft || [])];
  for (const p of everyone) p.position = OLD_GROUPS[p.position] || p.position;
  for (const m of career.market?.moves || []) m.position = OLD_GROUPS[m.position] || m.position;
  for (const team of career.teams) {
    team.lineup = (team.order || []).map((position) => team.starters[position]).filter((id) => id !== undefined);
    delete team.order;
    delete team.starters;
  }
  career.version = 2;
}

function deserialize(text) {
  const { usedNames, ...career } = JSON.parse(text);
  if (career.version === 1) upgrade(career);
  backfillLogs(career);
  // 別々に保存された同じ選手は、1つにまとめる（トライアウトの候補と放出の一覧）
  if (career.market?.kind === 'tryout') {
    const byId = new Map(career.market.pool.map((p) => [p.id, p]));
    career.released = career.released.map((p) => byId.get(p.id) || p);
  }
  return Object.assign(career, { usedNameSet: new Set(usedNames) });
}
