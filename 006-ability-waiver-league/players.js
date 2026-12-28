// リーグの選手。生成・成長・引退は 005 の部品をそのまま使う。画面には触れない
// 002 の names-data.js、generator.js と、005 の abilities.js、positions.js、season.js、career.js、injury.js を先に読み込む

const GROUP_NAMES = Object.keys(LEAGUE.roster);
// 引退の判断で使う 005 の守備位置。出番がなかった選手は、分類ごとの標準の場所で数える
const POSITION_IDS = { 捕: 'C', 一: '1B', 二: '2B', 三: '3B', 遊: 'SS', 左: 'LF', 中: 'CF', 右: 'RF', 指: 'DH' };
const DEFAULT_FIELD = { 捕手: '捕', 内野手: '三', 外野手: '右' };

// 名簿の中の力の目安。打撃の総合力に守備を少し足す。画面には出さない
const ratingOf = (p) => battingValue(p.skills) + 0.15 * (defenseOf(p.skills) - 50);

// 入団時の新人（005 の createRookie と同じ条件。生涯は先に作らない）
function createAmateur() {
  const route = pickWeighted(ROUTES, (r) => r.weight);
  const entryAge = pickWeighted(route.ages, ([, weight]) => weight)[0];
  let player;
  do {
    player = createPlayer(entryAge);
  } while (battingValue(player.entrySkills) < DRAFT_LINE - Math.max(0, 24 - entryAge) * 1.5 && !specialtyOf(player.entrySkills));
  return {
    name: player.name, base: player.base, growthType: player.growthType, peakAge: player.peakAge,
    route: route.label, age: entryAge, years: 0, skills: player.entrySkills,
    injured: false, retiring: false, totals: { games: 0, hits: 0, homeRuns: 0 }, moves: [],
  };
}

// id と、ほかと重ならない名前を付ける
function register(career, player) {
  const used = career.usedNameSet;
  while (used.has(player.name)) player.name = generateName();
  used.add(player.name);
  player.id = career.nextId++;
  return player;
}

// 分類（捕手・内野手・外野手）を決めて1人作る
const createNewcomer = (career, group) => register(career, Object.assign(createAmateur(), { position: group }));

// 開幕時の現役選手は、新人を何年か進めて作る。戦力にならない年齢まで残った選手は作り直す
const VETERAN_SLACK = 4;
function ageIntoLeague(player) {
  const years = Math.floor(14 * Math.random() ** 1.5);
  let { skills, age } = player;
  for (let i = 0; i < years; i++) {
    skills = nextSkills(player, skills, age);
    age++;
    if (i >= MIN_YEARS && battingValue(skills) < lineAt(age) - VETERAN_SLACK && !specialtyOf(skills)) return false;
  }
  Object.assign(player, { skills, age, years });
  return true;
}
