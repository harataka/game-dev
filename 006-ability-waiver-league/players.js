// リーグの選手。生成・成長・引退は 005 の部品をそのまま使う。画面には触れない
// 002 の names-data.js、generator.js と、005 の abilities.js、positions.js、season.js、career.js、injury.js を先に読み込む

const POSITION_IDS = { 捕: 'C', 一: '1B', 二: '2B', 三: '3B', 遊: 'SS', 左: 'LF', 中: 'CF', 右: 'RF', 指: 'DH' };
// 新人9人に守備位置を配る順と、その位置に向いている度合い
const POSITION_ORDER = ['遊', '中', '捕', '二', '右', '三', '左', '一'];
const POSITION_APTITUDE = {
  遊: (s) => defenseOf(s), 中: (s) => 0.6 * s.field + 0.4 * s.run, 捕: (s) => 0.5 * s.field + 0.5 * s.arm,
  二: (s) => s.field, 右: (s) => s.arm, 三: (s) => 0.5 * s.field + 0.5 * s.arm, 左: (s) => s.field, 一: (s) => s.field,
};
const APTITUDE_NOISE = 8;

// 名簿の中の力の目安。打撃の総合力に、守る位置なら守備を少し足す。画面には出さない
const ratingOf = (p) => battingValue(p.skills) + (p.position === '指' ? 0 : 0.15 * (defenseOf(p.skills) - 50));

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

// 9人まとめて作り、向いている守備位置を重複なく配る
function createNine(career) {
  const free = Array.from({ length: 9 }, createAmateur);
  const nine = POSITION_ORDER.map((position) => {
    const scored = free.map((p) => ({ p, v: POSITION_APTITUDE[position](p.skills) + normalRandom(0, APTITUDE_NOISE) }));
    const { p } = scored.reduce((a, b) => (b.v > a.v ? b : a));
    free.splice(free.indexOf(p), 1);
    return Object.assign(p, { position });
  });
  nine.push(Object.assign(free[0], { position: '指' }));
  return nine.map((p) => register(career, p));
}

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
