// 8チームのトーナメント。画面には触れず、結果のデータを返すだけ
// （generator.js、simulation.js、lineup.js を先に読み込む）

// 架空のチーム名
const TEAM_NAMES = [
  '青葉ウィンドミルズ', '白波セーラーズ', '朝霧フォックス', '月見ヶ丘ラビッツ',
  '雷山ボルツ', '桜川ブロッサムズ', '北星グリズリーズ', '赤土モグラーズ',
];

// 8チームを作り、打順はオート並び替えで決める。チームをまたいだ同姓同名は作り直す
function createTeams() {
  const used = new Set();
  return TEAM_NAMES.map((teamName) => {
    let players;
    do {
      players = generateLineup();
    } while (players.some((p) => used.has(p.name)));
    players.forEach((p) => used.add(p.name));
    return { name: teamName, players: autoLineup(players) };
  }).sort(() => Math.random() - 0.5); // 組み合わせは毎回変える
}

// 1試合。9回で同点なら、決着がつくまで延長する
// 戻り値の innings は [先攻の各回の得点, 後攻の各回の得点]。後攻が攻撃しなかった回は null
function playMatch(first, second, random = Math.random) {
  const teams = [first, second];
  const offense = teams.map((team) => createOffense(team.players.map(toBatter), random));
  const innings = [[], []];
  const score = [0, 0];
  const bat = (side) => {
    const runs = offense[side]();
    innings[side].push(runs);
    score[side] += runs;
  };
  for (let inning = 1; ; inning++) {
    bat(0);
    if (inning >= 9 && score[1] > score[0]) {
      innings[1].push(null); // 後攻がリードしているので、裏は行わない
      break;
    }
    bat(1);
    if (inning >= 9 && score[0] !== score[1]) break;
  }
  return { teams, score, innings, winner: score[0] > score[1] ? first : second };
}

// 勝ち上がり戦。rounds は [準々決勝の4試合, 準決勝の2試合, 決勝の1試合]
function playTournament(teams = createTeams(), random = Math.random) {
  const rounds = [];
  let remaining = teams;
  while (remaining.length > 1) {
    const matches = [];
    for (let i = 0; i < remaining.length; i += 2) matches.push(playMatch(remaining[i], remaining[i + 1], random));
    rounds.push(matches);
    remaining = matches.map((match) => match.winner);
  }
  return { teams, rounds, champion: remaining[0] };
}
