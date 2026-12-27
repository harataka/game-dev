// 同期7人の野球人生と、歴代記録に残す内容。画面には触れない（abilities.js、positions.js、season.js を先に読み込む）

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
// 打席。割合は実際のプロ野球のおよその目安で、成績には影響しない
const BAT_HANDS = [['右', 60], ['左', 36], ['両', 4]];
const RETIRE_LINE = [[20, 22], [24, 42], [28, 50], [32, 54], [36, 55], [40, 59], [43, 66]];
const RETIRE_NOISE = 2;
// 好成績の年は、引退しない。規定打席に届いて打率か本塁打がこの値以上か、
// 規定打席に届かなくても、打数が partAtBats 以上で打率が partAverage 以上なら好成績。ただし veteranAge 以上は、veteranQuit の確率で、余力を残して引退することがある
const GOOD_YEAR = { average: 0.27, homeRuns: 15, veteranAge: 38, veteranQuit: 0.15, partAtBats: 150, partAverage: 0.29 };
const DRAFT_LINE = 27; // 指名される最低限の力（若いほど、将来を見込んで下がる）

function lineAt(age) {
  const next = RETIRE_LINE.findIndex(([a]) => a >= age);
  if (next === 0) return RETIRE_LINE[0][1];
  if (next < 0) return RETIRE_LINE[RETIRE_LINE.length - 1][1];
  const [a, v] = RETIRE_LINE[next - 1];
  const [b, w] = RETIRE_LINE[next];
  return v + (w - v) * ((age - a) / (b - a));
}

const isGoodYear = (s) => (s.plateAppearances >= QUALIFIED_PA && (s.average >= GOOD_YEAR.average || s.homeRuns >= GOOD_YEAR.homeRuns))
  || (s.atBats >= GOOD_YEAR.partAtBats && s.average >= GOOD_YEAR.partAverage);

// その年の成績がよければ残りやすく、悪ければ引退しやすい
function retires(skills, season, age, year) {
  if (age >= LAST_AGE) return true;
  if (year < MIN_YEARS) return false;
  if (isGoodYear(season) && !(age >= GOOD_YEAR.veteranAge && Math.random() < GOOD_YEAR.veteranQuit)) return false;
  // 打撃の線に届かなくても、一芸があれば、起用される年齢のうちは残る。
  // 一芸が複数あれば、いちばん長く起用される役割の年齢を使う（守備固めが不要でも、代走で残るなど）
  const until = Math.max(0, ...specialtiesOf(skills).map((id) => ROLES[id].until));
  if (until && age + normalRandom(0, 1.5) <= until) return false;
  const form = season.atBats >= 100 ? (season.average - expected(skills).average) * 100 : 0;
  return battingValue(skills) - offsetOf(season.position) + form + normalRandom(0, RETIRE_NOISE) < lineAt(age);
}

// 1人の生涯を最後まで作る。画面では、これを1年ずつ見せていく
function liveCareer(player) {
  let skills = player.entrySkills;
  const years = [];
  let position;
  for (let age = player.entryAge; ; age++) {
    // シーズン前の抽選。全休明けの年は、パワーアップするかもしれない
    const injured = rollsInjury(player);
    const comeback = !injured && years[years.length - 1]?.role === 'injured' && rollsComeback(player);
    if (comeback) skills = powerUp(skills);
    // 全休の年は、守る場所を変えない
    if (!injured || !position) position = positionOf(player.group, skills, age, position);
    const season = injured ? { ...blankSeason(age, position, 'injured'), part: injuredPart() }
      : playSeason(player, skills, age, position);
    if (comeback) season.comeback = true;
    years.push({ ...season, skills });
    if (retires(skills, season, age, years.length)) break;
    skills = nextSkills(player, skills, age, injured);
  }
  return years;
}

function createRookie() {
  const route = pickWeighted(ROUTES, (r) => r.weight);
  const entryAge = pickWeighted(route.ages, ([, weight]) => weight)[0];
  let player;
  do {
    player = createPlayer(entryAge);
  } while (battingValue(player.entrySkills) < DRAFT_LINE - Math.max(0, 24 - entryAge) * 1.5 && !specialtyOf(player.entrySkills));
  player.route = route.label;
  player.bats = pickWeighted(BAT_HANDS, ([, weight]) => weight)[0];
  player.group = pickWeighted(Object.keys(GROUPS), (name) => GROUPS[name].weight);
  player.years = liveCareer(player);
  return player;
}

// 同期7人。苗字どうし、名前どうしも重ならない（見間違えないように）
function createGroup() {
  const players = [];
  while (players.length < GROUP_SIZE) {
    const player = createRookie();
    const [family, given] = player.name.split(' ');
    const clash = players.some((p) => p.name.split(' ')[0] === family || p.name.split(' ')[1] === given);
    if (!clash) players.push(player);
  }
  return players;
}

const sumOf = (years, key) => years.reduce((sum, s) => sum + s[key], 0);
// 1軍に出た年の中から選ぶ。一度も出ていなければ、力がいちばんあった年。ケガで全休の年は選ばない
const bestYear = (all) => {
  const healthy = all.filter((s) => s.role !== 'injured');
  const years = healthy.length ? healthy : all;
  const played = years.filter((s) => s.games > 0);
  const value = played.length ? seasonValue : (s) => battingValue(s.skills);
  return (played.length ? played : years).reduce((best, s) => (value(s) > value(best) ? s : best));
};

// 「レギュラー8年・代打3年」のような、役割ごとの年数
const roleSummary = (years) => Object.entries(ROLES)
  .map(([id, role]) => [role.label, years.filter((s) => s.role === id).length])
  .filter(([, n]) => n)
  .sort((a, b) => b[1] - a[1])
  .map(([label, n]) => `${label}${n}年`)
  .join('・');

// 「遊撃8年・三塁4年」のような、1軍で守った場所ごとの年数（守った順）
const positionSummary = (years) => {
  const count = new Map();
  for (const s of years) if (s.games > 0 && s.position) count.set(s.position, (count.get(s.position) || 0) + 1);
  return [...count].map(([id, n]) => `${POSITIONS_005[id].label}${n}年`).join('・');
};

// 専門の役割を初めてつかんだ年の出来事
const ROLE_EVENTS = { pinch: '代打の切り札に', defense: '守備固めに活路', runner: '代走のスペシャリストに' };

// 歴代記録に残す内容（引退した主役のカード）
function makeRecord(player) {
  const best = bestYear(player.years);
  const { skills, ...stats } = best;
  return {
    name: player.name, group: player.group, bats: player.bats, route: player.route, entryAge: player.entryAge,
    retireAge: player.years[player.years.length - 1].age, seasons: player.years.length,
    base: player.base, skills, // 能力は最高シーズンの時点
    hits: sumOf(player.years, 'hits'), homeRuns: sumOf(player.years, 'homeRuns'),
    rbi: sumOf(player.years, 'rbi'), steals: sumOf(player.years, 'steals'),
    best: stats,
    roles: roleSummary(player.years),
    positions: positionSummary(player.years),
  };
}

const QUALIFIED_PA = 443; // 規定打席
const HIT_MARKS = [500, 1000, 1500, 2000, 2500];
const HOMER_MARKS = [50, 100, 200, 300, 400, 500];

// 年ごとの節目の出来事。i 番目が i+1 年目の一覧。その年までの成績だけで決まる
function milestones(player) {
  const done = new Set();
  const first = (list, key, ok, text) => {
    if (ok && !done.has(key)) { done.add(key); list.push(text); }
  };
  let hits = 0, homeRuns = 0, mostHomers = 0, place;
  return player.years.map((s, i) => {
    const list = [];
    if (s.role === 'injured') list.push(`${s.part}の故障で、1年を棒に振る`);
    if (s.comeback) list.push('ケガを乗り越え、一皮むけた');
    first(list, s.role, ROLE_EVENTS[s.role], ROLE_EVENTS[s.role]);
    first(list, 'debut', s.games > 0, '1軍デビュー');
    // 1軍で守る場所が変わった年
    if (s.games > 0 && s.position) {
      if (place && place !== s.position) list.push(s.position === 'DH' ? '指名打者に専念' : `${POSITIONS_005[place].label}から${POSITIONS_005[s.position].label}へ`);
      place = s.position;
    }
    first(list, 'hit', s.hits > 0, 'プロ初安打');
    first(list, 'homer', s.homeRuns > 0, 'プロ初本塁打');
    first(list, 'regular', s.games >= 100, 'レギュラー定着（100試合出場）');
    first(list, 'qualified', s.plateAppearances >= QUALIFIED_PA, '初の規定打席到達');
    if (s.plateAppearances >= QUALIFIED_PA && s.average >= 0.3) list.push(`打率${s.average.toFixed(3).replace(/^0/, '')}の3割打者`);
    if (s.homeRuns >= 30) list.push(`${s.homeRuns}本塁打の大暴れ`);
    else if (s.homeRuns >= 10 && s.homeRuns > mostHomers) list.push(`自己最多の${s.homeRuns}本塁打`);
    if (s.steals >= 30) list.push(`${s.steals}盗塁で足を見せつける`);
    mostHomers = Math.max(mostHomers, s.homeRuns);
    for (const mark of HIT_MARKS) if (hits < mark && hits + s.hits >= mark) list.push(`通算${mark}安打`);
    for (const mark of HOMER_MARKS) if (homeRuns < mark && homeRuns + s.homeRuns >= mark) list.push(`通算${mark}本塁打`);
    hits += s.hits;
    homeRuns += s.homeRuns;
    if (i === player.years.length - 1) list.push(`${s.age}歳でユニフォームを脱ぐ`);
    return list;
  });
}

// 歴代記録の並び順に使う、通算の成績の大きさ
const recordValue = (r) => r.hits + 3 * r.homeRuns + 0.5 * (r.rbi + r.steals);
// 成績のよい順に max 件を残す
const keepBest = (records, max) => [...records].sort((a, b) => recordValue(b) - recordValue(a)).slice(0, max);
