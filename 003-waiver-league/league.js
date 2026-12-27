// リーグの進行。画面には触れず、キャリア（保存するデータ）を作って進めるだけ
// 002 の names-data.js、generator.js、simulation.js、lineup.js と、data.js を先に読み込む
const LEAGUE = {
  teams: 32,
  rookies: 128,
  rounds: 2,                                        // 1年に1チームが補強できる人数
  gamesPerWin: 2,                                   // 1勝を何試合ぶんの合計点で決めるか。多いほど運が減り、実力差が出る
  rememberNames: 3000,                              // 同じ名前を使わない人数（直近の新人20年分あまり）。全部覚えると名前が尽きる
};
const OWN = 0; // teams の中の自チームの番号

const playerAt = (team, position) => team.players.find((p) => p.position === position);

function replacePlayer(team, incoming) {
  const index = team.players.findIndex((p) => p.position === incoming.position);
  const outgoing = team.players[index];
  team.players[index] = incoming;
  return outgoing;
}

// 開幕時の9人に守備位置を重複なく割り当てる
function assignActivePositions(players) {
  assignPositions(players);
  players.forEach((p) => { p.life.talent.position = p.position; });
  return players;
}

// 最近登場した名前と、今いる選手の名前。放出した選手と同じ名前の別人が、後から出ないようにする
function usedNames(career) {
  const onTeams = career.teams.flatMap((team) => team.players.map((p) => p.name));
  const inPool = career.draft ? career.draft.rookies.map((p) => p.name) : [];
  return new Set([...(career.usedNames || []), ...onTeams, ...inPool]);
}

// 新人を作り、名前を記録する
function newRookies(career, count) {
  const used = usedNames(career);
  const rookies = createRookies(career.year + 1, used, count);
  career.usedNames = [...used].slice(-LEAGUE.rememberNames);
  return rookies;
}

function createCareer() {
  const used = new Set();
  const teams = [OWN_TEAM_NAME, ...CPU_TEAM_NAMES].map((name) => ({
    name,
    players: assignActivePositions(POSITIONS.map(() => createActivePlayer(1, used))),
  }));
  // 自チームは、守備位置ごとに全288人で最も弱い選手を集める。
  // 抜けたチームには、自チーム枠にいた同じ守備位置の選手が入る
  for (const position of POSITIONS) {
    const weakest = teams.reduce((a, b) => (overallScore(playerAt(b, position)) < overallScore(playerAt(a, position)) ? b : a));
    if (weakest === teams[OWN]) continue;
    const spare = playerAt(teams[OWN], position);
    replacePlayer(teams[OWN], replacePlayer(weakest, spare));
  }
  assignCharacters(teams);
  // 自チームの players の並びが打順。最初はおすすめの順にしておく
  teams[OWN].players = autoLineup(teams[OWN].players);
  return { version: 2, year: 1, phase: 'ready', usedNames: [...used], teams, history: [], standings: null, draft: null, lastMoves: [] };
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

// 1勝ぶんの勝負。LEAGUE.gamesPerWin 試合の合計点で決め、同点なら決着まで試合を足す。
// 戻り値は、戦った全試合の [first の合計点, second の合計点]
function playMatch(first, second, random) {
  const total = [0, 0];
  let games = 0;
  while (games < LEAGUE.gamesPerWin || total[0] === total[1]) {
    const [a, b] = playLeagueGame(first, second, random);
    total[0] += a; total[1] += b;
    games++;
  }
  return total;
}

// 全チームが2試合ずつ（先攻と後攻を1回ずつ）戦い、順位順の成績を返す
function playSeason(teams, random = Math.random) {
  // 自チームは決めた打順のまま、他チームは自動の打順で戦う
  const batters = teams.map((team, id) => (id === OWN ? team.players : autoLineup(team.players)).map(toBatter));
  const table = teams.map((_, id) => ({ id, wins: 0, losses: 0, runsFor: 0, runsAgainst: 0, tiebreak: random() }));
  for (let a = 0; a < teams.length; a++) {
    for (let b = 0; b < teams.length; b++) {
      if (a === b) continue;
      const [runsA, runsB] = playMatch(batters[a], batters[b], random);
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
  career.history.push({ year: career.year, wins, losses, rank, champion: career.teams[standings[0].id].name, standings });
  career.standings = standings;
  dullScouts(career.teams, standings);
  // オフ。42歳で戦った選手は引退し、ほかは1歳年を取る
  for (const player of career.teams.flatMap((team) => team.players)) {
    if (player.age >= LAST_AGE) player.retiring = true;
    else ageOneYear(player);
  }
  career.draft = {
    order: standings.map((row) => row.id).reverse(), // 下位から
    next: 0,
    rookies: newRookies(career, LEAGUE.rookies),
    moves: [],
  };
  career.phase = 'draft';
  advanceDraft(career);
}

// その守備位置で一番値打ちのある新人（いなければ undefined）
const bestRookie = (rookies, position, value) => maxBy(rookies.filter((p) => p.position === position), value);

const draftTeam = (draft) => draft.order[draft.next % draft.order.length];
const draftRound = (draft) => Math.floor(draft.next / draft.order.length) + 1;

// fill は、引退した選手の穴埋め（指名の回数に数えない）
function signRookie(career, teamId, rookie, fill = false) {
  const { draft } = career;
  draft.rookies.splice(draft.rookies.indexOf(rookie), 1);
  const outgoing = replacePlayer(career.teams[teamId], rookie);
  draft.moves.push({ team: teamId, round: draftRound(draft), in: rookie, out: outgoing, fill });
}

// 自チームの番が来るか、指名がすべて終わるまで進める。終わったら次の年度にする
function advanceDraft(career) {
  const { draft } = career;
  const total = draft.order.length * LEAGUE.rounds;
  while (draft.next < total && draftTeam(draft) !== OWN) {
    const id = draftTeam(draft);
    const taken = draft.moves.filter((move) => move.team === id).map((move) => move.in.position);
    const rookie = chooseForCpu(career.teams[id], draft.rookies, career.year, taken);
    if (rookie) signRookie(career, id, rookie);
    draft.next++;
  }
  if (draft.next < total) return;
  fillRetired(career);
  career.lastMoves = draft.moves.filter((move) => move.team === OWN);
  career.lastPasses = draft.passes || []; // 見送った巡
  career.lastDraft = draft.moves.map(summarizeMove);
  career.draft = null;
  career.year++;
  career.phase = 'ready';
}

// 画面に出すための、指名1件の要約
const summarizeMove = (move) => ({ team: move.team, position: move.in.position, in: move.in.name, age: move.in.age, out: move.out.name, fill: move.fill });

// 指名で埋まらなかった引退選手の穴は、指名の回数を使わずに新人で埋める
function fillRetired(career) {
  const { draft } = career;
  career.teams.forEach((team, id) => {
    for (const player of team.players.filter((p) => p.retiring)) {
      const value = id === OWN ? teamValue : (p) => policyValue(team, p, career.year);
      let rookie = bestRookie(draft.rookies, player.position, value);
      if (!rookie) {
        [rookie] = newRookies(career, 1);
        rookie.position = player.position;
        draft.rookies.push(rookie);
      }
      signRookie(career, id, rookie, true);
    }
  });
}

// 自チームの指名。rookie が null なら見送る
function pickForOwn(career, rookie) {
  if (rookie) signRookie(career, OWN, rookie);
  else career.draft.passes = [...(career.draft.passes || []), draftRound(career.draft)];
  career.draft.next++;
  advanceDraft(career);
}
