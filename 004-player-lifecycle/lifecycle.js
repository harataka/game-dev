// 新人の生成と、成長・衰退。画面には触れず、選手データを返すだけ
// 002 の names-data.js、generator.js、lineup.js を先に読み込む。後で 003 から読み込める形にしてある

// 調整はここ。[平均, ばらつき]。「力」は全盛期の素質を 1.0 とした倍率
// ピークや衰え方は「本人」で決まり、ルートには関係しない
const PERSON = {
  peakAge: [27, 2.3],   // ピークを迎える年齢
  peakLevel: [1.0, 0.12], // ピークで届く力
  rise: [0.5, 0.12],    // ピークの10年前は、どれだけ力が足りないか
  hold: 2,              // ピークを保つ年数
  decline: 0.03, accel: 0.004, // 衰えの速さと、その加速
};
// ルートは、入団する年齢だけを決める（[年齢, 出やすさ]）
const ROUTES = {
  highschool: { label: '高卒', entryAges: [[18, 1]] },
  college: { label: '大卒', entryAges: [[22, 1]] },
  society: { label: '社会人', entryAges: [[22, 3], [23, 3], [24, 2.5], [25, 2], [26, 1.5], [27, 1], [28, 0.7], [29, 0.5]] },
};
// スカウトの採点。評価 = 今の力 + 伸びの見込み × 待つ度合い。[年齢, 値] の間はなだらかにつなぐ
const SCOUT = {
  patience: [[18, 0.8], [22, 0.5], [25, 0.2], [27, 0]], // 若いほど、伸びしろを待ってもらえる
  error: [[18, 1.0], [22, 0.6], [25, 0.35], [29, 0.2]], // 見込み（力）の外れ幅。若いほど大きい
  ageError: [[18, 2.5], [22, 1.5], [25, 1.0]],          // ピーク年齢の読みの外れ幅
  learn: 5,  // 入団してこの年数がたつと、球団は本当の力を見抜く
};
// 衰えの速さの、タイプごとの倍率（小さいほど長持ち。書いていないタイプは 1）
const TYPE_FADE = { 長打: 0.7, 荒削り: 0.8, 出塁: 0.8, 万能: 0.8 };
// from 歳からは、それまでで一番よかった年の力に応じて、戦力外の線が下がる（実績のある選手は待ってもらえる）
const VETERAN = { from: 30, rate: 0.5, max: 1.5 };
const PASS_LINE = -1.2;   // 指名される評価の下限（力は、lineup.js の総合力）
const KEEP_LINE = -0.4;   // 在籍を続けられる評価の下限（仮の戦力外ルール）
const GRACE_YEARS = 3;    // 入団からこの年数は切られない
const ACE_SCORE = 1.0;    // 本当のピークがこれ以上なら「主力級」
const STAR_LINES = [-0.4, 0.3, 1.4, 3.0]; // 見立てのピークがこれ以上なら ★2〜★5
const LAST_AGE = 42;      // ここで必ず引退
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
  const { peakAge, peakLevel, rise } = growth;
  const { hold, decline, accel } = PERSON;
  if (age < peakAge) return peakLevel * Math.max(0.3, 1 - rise * ((peakAge - age) / 10) ** 1.4);
  const past = Math.max(0, age - (peakAge + hold));
  return Math.max(0.2, peakLevel - growth.fade * (decline * past + accel * past * past));
}

// 素質に力をかけて、その年の成績にする。noise が 0 なら、好不調を除いた実力
function seasonStats(talent, level, age, noise = 1) {
  const legs = Math.max(STEAL_AGING.min, 1 - STEAL_AGING.perYear * Math.max(0, age - STEAL_AGING.from));
  const average = talent.average * (0.5 + 0.5 * level) + noise * normalRandom(0, 0.010);
  const wave = (sd) => Math.exp(noise * normalRandom(0, sd));
  return {
    age,
    average: Math.round(clamp(average, LIMITS.average) * 1000) / 1000,
    homeRuns: Math.round(clamp(talent.homeRuns * level ** 2.5 * wave(0.14), LIMITS.homeRuns)),
    steals: Math.round(clamp(talent.steals * level ** 1.5 * legs * wave(0.12), LIMITS.steals)),
  };
}

const strengthAt = (talent, growth, age) => overallScore(seasonStats(talent, levelAt(growth, age), age, 0));

// [年齢, 値] の表から、その年齢の値を読む
function byAge(table, age) {
  const next = table.findIndex(([a]) => a >= age);
  if (next === 0) return table[0][1];
  if (next < 0) return table[table.length - 1][1];
  const [a, v] = table[next - 1];
  const [b, w] = table[next];
  return v + (w - v) * ((age - a) / (b - a));
}

// 評価 = 今の力 + 伸びの見込み × 待つ度合い。見込みのピーク年齢を過ぎていれば、伸びは数えない
function evaluate(now, expected, expectedAge, age) {
  const room = age < expectedAge ? Math.max(0, expected - now) : 0;
  return now + room * byAge(SCOUT.patience, age);
}

// 本人の素質と成長の形を作り、スカウトの見立てをつける
function createCandidate(entryAge) {
  const talent = createTalent();
  const growth = {
    entryAge,
    peakAge: Math.round(clamp(normalRandom(...PERSON.peakAge), { min: 22, max: 34 })),
    peakLevel: clamp(normalRandom(...PERSON.peakLevel), { min: 0.7, max: 1.35 }),
    rise: clamp(normalRandom(...PERSON.rise), { min: 0.2, max: 0.8 }),
    fade: (TYPE_FADE[talent.type] || 1) * Math.exp(normalRandom(0, 0.3)), // 衰え方の、タイプと個人の差
  };
  const peakScore = strengthAt(talent, growth, growth.peakAge);
  const scout = {
    peakScore: peakScore + normalRandom(0, byAge(SCOUT.error, entryAge)),
    peakAge: Math.round(growth.peakAge + normalRandom(0, byAge(SCOUT.ageError, entryAge))),
  };
  const now = strengthAt(talent, growth, entryAge);
  return { talent, growth, peakScore, scout, now, score: evaluate(now, scout.peakScore, scout.peakAge, entryAge) };
}

// 球団が在籍を続けさせるか。年数がたつほど、見立てが本当の力に近づく
function keeps(candidate, age, years, best) {
  const { talent, growth, peakScore, scout } = candidate;
  const known = Math.min(1, years / SCOUT.learn);
  const expected = scout.peakScore + (peakScore - scout.peakScore) * known;
  const expectedAge = scout.peakAge + (growth.peakAge - scout.peakAge) * known;
  return evaluate(strengthAt(talent, growth, age), expected, expectedAge, age) >= KEEP_LINE - (age >= VETERAN.from ? Math.min(VETERAN.max, VETERAN.rate * Math.max(0, best)) : 0);
}

const starsOf = (score) => 1 + STAR_LINES.filter((line) => score >= line).length;

// スカウトのひと言。本当の値ではなく、見立てから作る
function scoutComment({ talent, scout, now }, entryAge) {
  const room = scout.peakScore - now;
  const state = entryAge >= scout.peakAge ? '完成品に近い'
    : room > 2 ? '今は力不足だが、体ができれば化ける' : room > 0.8 ? 'まだ伸びしろがある' : '今すぐ使える';
  const timing = entryAge >= scout.peakAge ? '大きな上積みは望みにくい'
    : scout.peakAge <= 24 ? '早熟タイプに見える' : scout.peakAge <= 28 ? '順当に伸びそうだ' : '晩成の気配がある';
  const tool = talent.homeRuns >= 15 ? (entryAge <= 20 ? '化ければ長距離砲' : '長打力は魅力')
    : talent.steals >= 15 ? '足は一級品'
      : talent.average >= 0.27 ? 'ミートがうまい'
        : talent.eye >= 1 ? '選球眼がいい' : '目立つ武器はまだない';
  return `${tool}。${state}。${timing}。`;
}

// 指名された新人1人の生涯を作る。seasons は入団から LAST_AGE まで、retireAge が在籍最後の年齢
function createLife(routeKey, entryYear) {
  const route = ROUTES[routeKey];
  let candidate;
  do {
    candidate = createCandidate(pickWeighted(route.entryAges, ([, weight]) => weight)[0]);
  } while (candidate.score < PASS_LINE);
  const { talent, growth, scout } = candidate;
  const { entryAge } = growth;
  const seasons = [];
  let retireAge = null;
  let best = -Infinity; // それまでで一番よかった年の力
  for (let age = entryAge; age <= LAST_AGE; age++) {
    seasons.push(seasonStats(talent, levelAt(growth, age), age));
    const years = age - entryAge + 1;
    best = Math.max(best, strengthAt(talent, growth, age));
    if (retireAge === null && years >= GRACE_YEARS && !keeps(candidate, age, years, best)) retireAge = age;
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
    peakScore: candidate.peakScore,
    stars: starsOf(scout.peakScore),
    comment: scoutComment(candidate, entryAge),
    scoutPeakAge: scout.peakAge,
    seasons,
    retireAge: retireAge === null ? LAST_AGE : retireAge,
  };
}

// 現役の年だけ
const activeSeasons = (life) => life.seasons.filter((s) => s.age <= life.retireAge);
// 総合力が最も高かった年
const bestSeason = (life) => activeSeasons(life).reduce((a, b) => (overallScore(b) > overallScore(a) ? b : a));

// ルートごとの、年齢ごとの平均成績（退団を考えず、全員が続けた場合）と在籍の割合、指名された選手の傾向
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
  const share = (test) => lives.filter(test).length / count;
  const mean = (value) => lives.reduce((sum, life) => sum + value(life), 0) / count;
  const summary = {
    entryAge: mean((l) => l.growth.entryAge),
    years: mean((l) => activeSeasons(l).length),
    short: share((l) => activeSeasons(l).length <= 5),
    ace: share((l) => l.peakScore >= ACE_SCORE),
  };
  return { rows, summary };
}
