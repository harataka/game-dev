// リーグの進行。画面には触れず、キャリア（保存するデータ）を作って進めるだけ
// 002 の names-data.js、generator.js、simulation.js、lineup.js と、data.js を先に読み込む
const LEAGUE = {
  teams: 32,
  rookies: 128,
  rounds: 2,                                        // 1年に1チームが補強できる人数
  pitching: { mean: 3.6, sd: 0.5, min: 2.4, max: 5.0 }, // 投手力（防御率相当。小さいほど強い）
  pitchingPower: 0.55,                              // 投手力が打者の確率に与える強さ
};
const OWN = 0; // teams の中の自チームの番号

// 名前が重ならない打線（9人、守備位置は重複なし）を作る
function uniqueLineup(usedNames) {
  let players;
  do {
    players = generateLineup();
  } while (players.some((p) => usedNames.has(p.name)));
  players.forEach((p) => usedNames.add(p.name));
  return players;
}

// 新人。9人ずつ作って人数分を取る
function createRookies(usedNames) {
  const rookies = [];
  while (rookies.length < LEAGUE.rookies) rookies.push(...uniqueLineup(usedNames));
  return rookies.slice(0, LEAGUE.rookies);
}

function rollPitching() {
  const { mean, sd, min, max } = LEAGUE.pitching;
  return Math.round(clamp(normalRandom(mean, sd), { min, max }) * 100) / 100;
}

const playerAt = (team, position) => team.players.find((p) => p.position === position);

function replacePlayer(team, incoming) {
  const index = team.players.findIndex((p) => p.position === incoming.position);
  const outgoing = team.players[index];
  team.players[index] = incoming;
  return outgoing;
}

function createCareer() {
  const used = new Set();
  const teams = [OWN_TEAM_NAME, ...CPU_TEAM_NAMES].map((name) => ({
    name, pitching: rollPitching(), players: uniqueLineup(used),
  }));
  // 自チームは、守備位置ごとに全288人で最も弱い選手を集める。
  // 抜けたチームには、自チーム枠にいた同じ守備位置の選手が入る
  for (const position of POSITIONS) {
    const weakest = teams.reduce((a, b) => (overallScore(playerAt(b, position)) < overallScore(playerAt(a, position)) ? b : a));
    if (weakest === teams[OWN]) continue;
    const spare = playerAt(teams[OWN], position);
    replacePlayer(teams[OWN], replacePlayer(weakest, spare));
  }
  return { version: 1, year: 1, phase: 'ready', teams, history: [], standings: null, draft: null, lastMoves: [] };
}

// 相手投手の力で、打者の四球と安打の確率を増減する
function againstPitching(batter, pitching) {
  const factor = (pitching / LEAGUE.pitching.mean) ** LEAGUE.pitchingPower;
  const adjust = (b) => {
    const result = { ...b };
    for (const key of ['walk', 'homeRun', 'triple', 'double', 'single']) result[key] *= factor;
    return result;
  };
  return { ...adjust(batter), scoring: adjust(batter.scoring) };
}

// 1試合。first が先攻。9回で同点なら決着まで延長する。戻り値は [先攻の得点, 後攻の得点]
function playLeagueGame(first, second, random) {
  const offense = [createOffense(first, random), createOffense(second, random)];
  const score = [0, 0];
  for (let inning = 1; ; inning++) {
    score[0] += offense[0]();
    if (inning >= 9 && score[1] > score[0]) return score;
    score[1] += offense[1]();
    if (inning >= 9 && score[0] !== score[1]) return score;
  }
}

// 全チームが2試合ずつ（先攻と後攻を1回ずつ）戦い、順位順の成績を返す
function playSeason(teams, random = Math.random) {
  const batters = teams.map((team) => autoLineup(team.players).map(toBatter));
  // versus[a][b] は、チーム a の打者がチーム b の投手と対戦するときの確率
  const versus = batters.map((lineup) => teams.map((rival) => lineup.map((b) => againstPitching(b, rival.pitching))));
  const table = teams.map((_, id) => ({ id, wins: 0, losses: 0, runsFor: 0, runsAgainst: 0, tiebreak: random() }));
  for (let a = 0; a < teams.length; a++) {
    for (let b = 0; b < teams.length; b++) {
      if (a === b) continue;
      const [runsA, runsB] = playLeagueGame(versus[a][b], versus[b][a], random);
      table[a].runsFor += runsA; table[a].runsAgainst += runsB;
      table[b].runsFor += runsB; table[b].runsAgainst += runsA;
      table[runsA > runsB ? a : b].wins++;
      table[runsA > runsB ? b : a].losses++;
    }
  }
  // 勝ち星が同じなら、得失点差、総得点の順で決める
  const difference = (row) => row.runsFor - row.runsAgainst;
  table.sort((x, y) => y.wins - x.wins || difference(y) - difference(x) || y.runsFor - x.runsFor || x.tiebreak - y.tiebreak);
  return table.map(({ tiebreak, ...row }) => row);
}

// シーズンを戦い、記録を残して、補強（指名）を始める
function runSeason(career) {
  const standings = playSeason(career.teams);
  const rank = standings.findIndex((row) => row.id === OWN) + 1;
  const { wins, losses } = standings[rank - 1];
  career.history.push({ year: career.year, wins, losses, rank, champion: career.teams[standings[0].id].name });
  career.standings = standings;
  const used = new Set(career.teams.flatMap((team) => team.players.map((p) => p.name)));
  career.draft = {
    order: standings.map((row) => row.id).reverse(), // 下位から
    next: 0,
    rookies: createRookies(used),
    moves: [],
  };
  career.phase = 'draft';
  advanceDraft(career);
}

// その守備位置で一番強い新人（いなければ undefined）
function bestRookie(rookies, position) {
  return rookies.filter((p) => p.position === position)
    .reduce((best, p) => (!best || overallScore(p) > overallScore(best) ? p : best), undefined);
}

// 他チームの指名：弱い守備位置から順に見て、今より強い新人がいれば取る
function chooseForCpu(team, rookies) {
  for (const current of [...team.players].sort((a, b) => overallScore(a) - overallScore(b))) {
    const rookie = bestRookie(rookies, current.position);
    if (rookie && overallScore(rookie) > overallScore(current)) return rookie;
  }
  return null;
}

const draftTeam = (draft) => draft.order[draft.next % draft.order.length];
const draftRound = (draft) => Math.floor(draft.next / draft.order.length) + 1;

function signRookie(career, teamId, rookie) {
  const { draft } = career;
  draft.rookies.splice(draft.rookies.indexOf(rookie), 1);
  const outgoing = replacePlayer(career.teams[teamId], rookie);
  draft.moves.push({ team: teamId, round: draftRound(draft), in: rookie, out: outgoing });
}

// 自チームの番が来るか、指名がすべて終わるまで進める。終わったら次の年度にする
function advanceDraft(career) {
  const { draft } = career;
  const total = draft.order.length * LEAGUE.rounds;
  while (draft.next < total && draftTeam(draft) !== OWN) {
    const id = draftTeam(draft);
    const rookie = chooseForCpu(career.teams[id], draft.rookies);
    if (rookie) signRookie(career, id, rookie);
    draft.next++;
  }
  if (draft.next < total) return;
  career.lastMoves = draft.moves.filter((move) => move.team === OWN);
  career.draft = null;
  career.year++;
  career.phase = 'ready';
}

// 自チームの指名。rookie が null なら見送る
function pickForOwn(career, rookie) {
  if (rookie) signRookie(career, OWN, rookie);
  career.draft.next++;
  advanceDraft(career);
}
