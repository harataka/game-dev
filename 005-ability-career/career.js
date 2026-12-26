// 同期7人の野球人生と、歴代記録に残す内容。画面には触れない（abilities.js と season.js を先に読み込む）

const GROUP_SIZE = 7;
const LAST_AGE = 46;   // ここで必ず引退
const MIN_YEARS = 3;   // 入団からこの年数は続けられる
// 入団ルート。[年齢, 出やすさ]
const ROUTES = [
  { label: '高卒', weight: 40, ages: [[18, 1]] },
  { label: '大卒', weight: 35, ages: [[22, 1]] },
  { label: '社会人', weight: 25, ages: [[22, 2], [23, 3], [24, 2.5], [25, 2], [26, 1.5], [27, 1], [28, 0.7], [29, 0.5]] },
];
// 引退の線：年齢が上がるほど、高い力が必要になる [年齢, 総合力]
const RETIRE_LINE = [[20, 22], [24, 36], [28, 44], [32, 48], [36, 52], [40, 59], [43, 66]];
const RETIRE_NOISE = 5;
const DRAFT_LINE = 27; // 指名される最低限の力（若いほど、将来を見込んで下がる）

function lineAt(age) {
  const next = RETIRE_LINE.findIndex(([a]) => a >= age);
  if (next === 0) return RETIRE_LINE[0][1];
  if (next < 0) return RETIRE_LINE[RETIRE_LINE.length - 1][1];
  const [a, v] = RETIRE_LINE[next - 1];
  const [b, w] = RETIRE_LINE[next];
  return v + (w - v) * ((age - a) / (b - a));
}

// その年の成績がよければ残りやすく、悪ければ引退しやすい
function retires(skills, season, age, year) {
  if (age >= LAST_AGE) return true;
  if (year < MIN_YEARS) return false;
  const form = season.atBats >= 100 ? (season.average - expected(skills).average) * 100 : 0;
  return battingValue(skills) + form + normalRandom(0, RETIRE_NOISE) < lineAt(age);
}

// 1人の生涯を最後まで作る。画面では、これを1年ずつ見せていく
function liveCareer(player) {
  let skills = player.entrySkills;
  const years = [];
  for (let age = player.entryAge; ; age++) {
    const season = playSeason(player, skills, age);
    years.push({ ...season, skills });
    if (retires(skills, season, age, years.length)) break;
    skills = nextSkills(player, skills, age);
  }
  return years;
}

function createRookie() {
  const route = pickWeighted(ROUTES, (r) => r.weight);
  const entryAge = pickWeighted(route.ages, ([, weight]) => weight)[0];
  let player;
  do {
    player = createPlayer(entryAge);
  } while (battingValue(player.entrySkills) < DRAFT_LINE - Math.max(0, 24 - entryAge) * 1.5);
  player.route = route.label;
  player.years = liveCareer(player);
  return player;
}

// 同期7人。名前は重ならない
function createGroup() {
  const players = [];
  while (players.length < GROUP_SIZE) {
    const player = createRookie();
    if (!players.some((p) => p.name === player.name)) players.push(player);
  }
  return players;
}

// year 年目（1始まり）の、同期内の順位。現役で打席のあった選手の中で数える
function classRank(players, player, year, key) {
  const active = players.map((p) => p.years[year - 1]).filter((s) => s && s.atBats > 0);
  const own = player.years[year - 1];
  if (!own || !own.atBats) return null;
  // 打率は、打数が少ない選手を順位の下に置く
  const value = (s) => (key === 'average' && s.atBats < 100 ? s.average - 1 : s[key]);
  return { rank: 1 + active.filter((s) => value(s) > value(own)).length, of: active.length };
}

const sumOf = (years, key) => years.reduce((sum, s) => sum + s[key], 0);
const bestYear = (years) => years.reduce((best, s) => (seasonValue(s) > seasonValue(best) ? s : best));

// 歴代記録に残す内容（引退した主役のカード）
function makeRecord(player) {
  const best = bestYear(player.years);
  const { skills, ...stats } = best;
  return {
    name: player.name, route: player.route, entryAge: player.entryAge,
    retireAge: player.years[player.years.length - 1].age, seasons: player.years.length,
    base: player.base, skills, // 能力は最高シーズンの時点
    hits: sumOf(player.years, 'hits'), homeRuns: sumOf(player.years, 'homeRuns'),
    rbi: sumOf(player.years, 'rbi'), steals: sumOf(player.years, 'steals'),
    best: stats,
  };
}
