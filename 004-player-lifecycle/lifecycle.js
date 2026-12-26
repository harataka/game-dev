// 新人の生成と、成長・衰退。画面には触れず、選手データを返すだけ
// 002 の names-data.js、generator.js、lineup.js を先に読み込む。後で 003 から読み込める形にしてある

// 調整はここ。[平均, ばらつき]。「力」は全盛期の素質を 1.0 とした倍率
//   peak      ピークで届く力（当たり外れ）
//   start     入団時の力（自分のピークに対する割合）
//   peakAge   ピークを迎える年齢
//   hold      ピークを保つ年数
//   decline / accel  衰えの速さと、その加速
const ROUTES = {
  highschool: {
    label: '高卒', entryAges: [[18, 1]],
    peak: [1.00, 0.16], start: [0.55, 0.09], peakAge: () => normalRandom(28.5, 1.6),
    hold: 3, decline: 0.030, accel: 0.004,
  },
  college: {
    label: '大卒', entryAges: [[22, 1]],
    peak: [0.98, 0.08], start: [0.78, 0.06], peakAge: () => normalRandom(26.5, 1.2),
    hold: 2, decline: 0.035, accel: 0.005,
  },
  society: {
    label: '社会人', entryAges: [[22, 3], [23, 3], [24, 2.5], [25, 2], [26, 1.5], [27, 1], [28, 0.7], [29, 0.5]],
    peak: [0.95, 0.05], start: [0.92, 0.03], peakAge: (entryAge) => normalRandom(entryAge + 1.2, 0.6),
    hold: 1, decline: 0.038, accel: 0.005,
  },
};
const LAST_AGE = 42;          // ここで必ず引退
const RETIRE_LEVEL = 0.62;    // ピークを過ぎて力がこれを下回るか、
const RETIRE_RATIO = 0.68;    // 自分のピークのこの割合を下回ったら引退
const STEAL_AGING = { from: 28, perYear: 0.06, min: 0.2 }; // 足は力より先に衰える

// 世代で出やすさが変わる名前。born の年が新しいほど NEW が増え、OLD が減る
const NEW_GIVEN = new Set(['蓮', '大翔', '陽向', '悠斗', '颯太', '蒼太', '湊', '樹', '新', '律', '奏太', '悠人', '瑛太', '悠真', '陽太', '優斗']);
const OLD_GIVEN = new Set(['健一', '誠', '浩二', '和也', '達也', '直樹', '哲也', '雅人']);

function generationName(birthYear) {
  const t = clamp((birthYear - 1990) / 20, { min: 0, max: 1 }); // 1990年生まれ → 0、2010年生まれ → 1
  const weight = (entry) => NAME_DATA.rankWeights[entry.rank]
    * (NEW_GIVEN.has(entry.name) ? 0.2 + 1.8 * t : OLD_GIVEN.has(entry.name) ? 1.8 - 1.5 * t : 1);
  let name;
  do {
    name = `${pickName(FAMILY_ENTRIES)} ${pickWeighted(GIVEN_ENTRIES, weight).name}`;
  } while (EXCLUDED_NAMES.has(name));
  return name;
}

// 全盛期の素質。002 の生成から、年齢の補正がかからない 24〜29 歳の選手を使う
function createTalent() {
  let talent;
  do {
    talent = generatePlayer();
  } while (talent.age < 24 || talent.age > 29);
  return assignPositions([talent])[0];
}

// その年齢での力
function levelAt(growth, age) {
  const { entryAge, peakAge, startLevel, peakLevel, hold, decline, accel } = growth;
  if (age < peakAge) {
    const t = (age - entryAge) / (peakAge - entryAge);
    return startLevel + (peakLevel - startLevel) * (1 - (1 - t) ** 1.6); // 若いうちほど大きく伸びる
  }
  const past = Math.max(0, age - (peakAge + hold));
  return Math.max(0.2, peakLevel - decline * past - accel * past * past);
}

// 素質に力をかけて、その年の成績にする（年ごとの好不調つき）
function seasonStats(talent, level, age) {
  const legs = Math.max(STEAL_AGING.min, 1 - STEAL_AGING.perYear * Math.max(0, age - STEAL_AGING.from));
  const average = talent.average * (0.5 + 0.5 * level) + normalRandom(0, 0.010);
  return {
    age,
    average: Math.round(clamp(average, LIMITS.average) * 1000) / 1000,
    homeRuns: Math.round(clamp(talent.homeRuns * level ** 2.5 * Math.exp(normalRandom(0, 0.14)), LIMITS.homeRuns)),
    steals: Math.round(clamp(talent.steals * level ** 1.5 * legs * Math.exp(normalRandom(0, 0.12)), LIMITS.steals)),
  };
}

// 新人1人の生涯を作る。seasons は入団から LAST_AGE まで、retireAge が現役最後の年齢
function createLife(routeKey, entryYear) {
  const route = ROUTES[routeKey];
  const entryAge = pickWeighted(route.entryAges, ([, weight]) => weight)[0];
  const talent = createTalent();
  const peakLevel = clamp(normalRandom(...route.peak), { min: 0.65, max: 1.35 });
  const growth = {
    entryAge,
    peakAge: Math.max(entryAge + 1, Math.round(route.peakAge(entryAge))),
    peakLevel,
    startLevel: peakLevel * clamp(normalRandom(...route.start), { min: 0.35, max: 0.97 }),
    hold: route.hold,
    decline: route.decline * Math.exp(normalRandom(0, 0.3)), // 衰え方の個人差
    accel: route.accel,
  };
  const seasons = [];
  let retireAge = null;
  for (let age = entryAge; age <= LAST_AGE; age++) {
    const level = levelAt(growth, age);
    seasons.push(seasonStats(talent, level, age));
    const past = age >= growth.peakAge + growth.hold;
    if (retireAge === null && past && (level < RETIRE_LEVEL || level < peakLevel * RETIRE_RATIO)) retireAge = age;
  }
  const birthYear = entryYear - entryAge;
  return {
    route: routeKey,
    name: generationName(birthYear),
    birthYear,
    entryYear,
    position: talent.position,
    type: talent.type,
    growth,
    seasons,
    retireAge: retireAge === null ? LAST_AGE : retireAge,
  };
}

// 現役の年だけ
const career = (life) => life.seasons.filter((s) => s.age <= life.retireAge);
// 総合力が最も高かった年
const bestSeason = (life) => career(life).reduce((a, b) => (overallScore(b) > overallScore(a) ? b : a));

// ルートごとの、年齢ごとの平均成績（引退を考えず、全員が現役を続けた場合）と現役の割合
function routeCurve(routeKey, count) {
  const lives = Array.from({ length: count }, () => createLife(routeKey, 2026));
  const rows = [];
  for (let age = 18; age <= LAST_AGE; age++) {
    const seasons = [];
    let entered = 0, active = 0;
    for (const life of lives) {
      const season = life.seasons[age - life.growth.entryAge];
      if (!season) continue;
      entered++;
      if (age <= life.retireAge) active++;
      seasons.push(season);
    }
    // 人数が少ない年齢は、平均がぶれるので出さない
    if (entered < count * 0.3) continue;
    const mean = (key) => seasons.reduce((sum, s) => sum + s[key], 0) / seasons.length;
    rows.push({ age, average: mean('average'), homeRuns: mean('homeRuns'), steals: mean('steals'), active: active / entered });
  }
  return rows;
}
