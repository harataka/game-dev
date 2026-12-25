// 選手の生成。画面には触れず、選手データを返すだけ（names-data.js を先に読み込む）
// 調整はここ。weight は出現割合（%）
// average は打率の平均、averageSd は打率のばらつき
// homeRuns / steals は [中央値, 広がり]。広がりが大きいほど右（多い側）に長い分布になる
const PLAYER_TYPES = [
  { type: '平均', weight: 38, average: 0.250, averageSd: 0.030, homeRuns: [4, 0.95], steals: [2.5, 1.2] },
  { type: '巧打', weight: 17, average: 0.268, averageSd: 0.028, homeRuns: [3.5, 0.9], steals: [3, 1.1] },
  { type: '俊足', weight: 13, average: 0.256, averageSd: 0.023, homeRuns: [2, 0.8], steals: [15, 0.6] },
  { type: '長打', weight: 13, average: 0.247, averageSd: 0.038, homeRuns: [17, 0.55], steals: [1.2, 1.0] },
  { type: '出塁', weight: 10, average: 0.265, averageSd: 0.025, homeRuns: [3.5, 0.9], steals: [4, 1.0] },
  { type: '荒削り', weight: 7, average: 0.222, averageSd: 0.030, homeRuns: [13, 0.65], steals: [3, 1.1] },
  // 希少枠。independent: true は3因子の相関を使わないので、長打と俊足を両立できる
  { type: '万能', weight: 2, average: 0.295, averageSd: 0.022, homeRuns: [25, 0.3], steals: [25, 0.35], independent: true },
];
// 隠し能力値「選球眼」の、タイプごとの平均の寄せ（0が全体の標準、1で標準偏差1つ分）
const EYE_BONUS = { 出塁: 1.5, 巧打: 0.3, 荒削り: -1, 万能: 0.5 };
// 年齢（18〜42歳）ごとの出やすさ。26歳前後が一番多い
const FIRST_AGE = 18;
const AGE_WEIGHTS = [2.5, 3, 4, 5, 6, 7, 8, 8.5, 9, 8.5, 7.5, 6.5, 5.5, 4.5, 3.8, 3, 2.4, 1.8, 1.3, 1, 0.7, 0.5, 0.6, 0.4, 0.3];
// 年齢による補正。表の年齢の間は、なだらかにつなぐ
// average は打率の増減、homeRuns / steals は中央値の倍率、eye は選球眼の増減
const AGE_CURVE = [
  { age: 19, average: -0.025, homeRuns: 0.5, steals: 0.9, eye: -0.8 },
  { age: 22, average: -0.010, homeRuns: 0.8, steals: 1.1, eye: -0.4 },
  { age: 24, average: 0, homeRuns: 1, steals: 1, eye: 0 },
  { age: 29, average: 0, homeRuns: 1, steals: 1, eye: 0 },
  { age: 31.5, average: 0, homeRuns: 1, steals: 0.7, eye: 0.2 },
  { age: 35.5, average: -0.008, homeRuns: 0.85, steals: 0.45, eye: 0.4 },
  { age: 40, average: -0.018, homeRuns: 0.65, steals: 0.2, eye: 0.5 },
];
// 年齢による成績の上限。例外枠（EXCEPTIONS）だけが超えられる
const AGE_CAPS = [
  { from: 18, to: 19, average: 0.280, homeRuns: 20 },
  { from: 38, to: 39, steals: 15 },
  { from: 40, to: 42, steals: 8 },
];
// 例外枠：EXCEPTION_RATE の確率で、上限を超える選手が出る。成績は [最小, 最大] から選ぶ
const EXCEPTION_RATE = 1 / 500;
const EXCEPTIONS = [
  { label: '怪物ルーキー', age: [18, 19], average: [0.300, 0.340], homeRuns: [21, 35] },
  { label: '鉄人', age: [38, 42], average: [0.280, 0.320], steals: [16, 35] },
];
// min と max で打ち止めにする
const LIMITS = {
  average: { min: 0.150, max: 0.400 },
  homeRuns: { min: 0, max: 60 },
  steals: { min: 0, max: 70 },
  ability: { min: -2.5, max: 2.5 }, // 選球眼・チャンス
};
// パワー・ミート・スピードの3因子の相関（マイナスは「片方が高いと、もう片方は低め」）
const CORRELATION = { powerSpeed: -0.3, powerContact: -0.15, contactSpeed: 0.1 };

// 正規分布（平均 mean、標準偏差 sd）の乱数を返す共通部品（ボックス＝ミュラー法）
function normalRandom(mean, sd) {
  const u = 1 - Math.random(); // 0 を避ける（log(0) にならないように）
  const v = Math.random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// 標準正規分布の乱数を、CORRELATION の相関を持つ3つの因子にする
function rollFactors(independent) {
  if (independent) return { power: normalRandom(0, 1), contact: normalRandom(0, 1), speed: normalRandom(0, 1) };
  const { powerSpeed, powerContact, contactSpeed } = CORRELATION;
  const power = normalRandom(0, 1);
  const contactOwn = Math.sqrt(1 - powerContact ** 2);
  const second = normalRandom(0, 1);
  const contact = powerContact * power + contactOwn * second;
  const shared = (contactSpeed - powerContact * powerSpeed) / contactOwn;
  const speed = powerSpeed * power + shared * second
    + Math.sqrt(1 - powerSpeed ** 2 - shared ** 2) * normalRandom(0, 1);
  return { power, contact, speed };
}

function pickWeighted(items, weightOf) {
  let rest = Math.random() * items.reduce((sum, item) => sum + weightOf(item), 0);
  return items.find((item) => (rest -= weightOf(item)) < 0);
}

// NAME_DATA（names-data.js）を { name, rank } の一覧にする
function toEntries(groups) {
  return Object.entries(groups).flatMap(([rank, names]) => names.map((name) => ({ name, rank })));
}

const FAMILY_ENTRIES = toEntries(NAME_DATA.family);
const GIVEN_ENTRIES = toEntries(NAME_DATA.given);
const EXCLUDED_NAMES = new Set(NAME_DATA.excludedFullNames);

// 頻度ランクに応じた重みで1件選ぶ
function pickName(entries) {
  return pickWeighted(entries, (entry) => NAME_DATA.rankWeights[entry.rank]).name;
}

// 実在の選手と同じ組み合わせになったら選び直す
function generateName() {
  let name;
  do {
    name = `${pickName(FAMILY_ENTRIES)} ${pickName(GIVEN_ENTRIES)}`;
  } while (EXCLUDED_NAMES.has(name));
  return name;
}

function pickType() {
  return pickWeighted(PLAYER_TYPES, (t) => t.weight);
}

function clamp(value, { min, max }) {
  return Math.min(max, Math.max(min, value));
}

// 0や少ない数が多数で、大きい数がまれに出る分布（対数正規分布）
function skewedCount([median, spread], factor, limit) {
  return clamp(Math.floor(median * Math.exp(spread * factor)), limit);
}

function rollAbility(mean) {
  return Math.round(clamp(normalRandom(mean, 1), LIMITS.ability) * 100) / 100;
}

function rollAge() {
  const i = AGE_WEIGHTS.map((weight, index) => ({ weight, index }));
  return FIRST_AGE + pickWeighted(i, (entry) => entry.weight).index;
}

function ageEffect(age) {
  const next = AGE_CURVE.findIndex((point) => point.age >= age);
  if (next === 0) return AGE_CURVE[0];
  if (next < 0) return AGE_CURVE[AGE_CURVE.length - 1];
  const a = AGE_CURVE[next - 1];
  const b = AGE_CURVE[next];
  const t = (age - a.age) / (b.age - a.age);
  return Object.fromEntries(['average', 'homeRuns', 'steals', 'eye'].map((key) => [key, a[key] + (b[key] - a[key]) * t]));
}

function between([min, max]) {
  return min + Math.random() * (max - min);
}

// 上限をかけるか、例外枠なら年齢と成績を上書きする
function applyAgeRules(player) {
  if (Math.random() < EXCEPTION_RATE) {
    const exception = EXCEPTIONS[Math.floor(Math.random() * EXCEPTIONS.length)];
    player.age = Math.floor(between([exception.age[0], exception.age[1] + 1]));
    player.average = Math.round(between(exception.average) * 1000) / 1000;
    for (const key of ['homeRuns', 'steals']) {
      if (exception[key]) player[key] = Math.round(between(exception[key]));
    }
    player.exception = exception.label; // 画面には出さない
    return player;
  }
  const cap = AGE_CAPS.find((c) => player.age >= c.from && player.age <= c.to) || {};
  for (const key of ['average', 'homeRuns', 'steals']) {
    if (key in cap) player[key] = Math.min(player[key], cap[key]);
  }
  return player;
}

// type・eye（選球眼）・clutch（チャンス）は画面には出さない裏側のデータ
function generatePlayer() {
  const type = pickType();
  const factors = rollFactors(type.independent);
  const age = rollAge();
  const effect = ageEffect(age);
  const average = clamp(type.average + effect.average + type.averageSd * factors.contact, LIMITS.average);
  const scaled = ([median, spread], scale) => [median * scale, spread];
  return applyAgeRules({
    name: generateName(),
    age,
    type: type.type,
    average: Math.round(average * 1000) / 1000,
    homeRuns: skewedCount(scaled(type.homeRuns, effect.homeRuns), factors.power, LIMITS.homeRuns),
    steals: skewedCount(scaled(type.steals, effect.steals), factors.speed, LIMITS.steals),
    eye: rollAbility((EYE_BONUS[type.type] || 0) + effect.eye),
    clutch: rollAbility(0),
  });
}

// 守備位置（指＝DH）。投手は対象外
const POSITIONS = ['捕', '一', '二', '三', '遊', '左', '中', '右', '指'];
// タイプごとの「イメージに合う」守備位置。ここにないタイプは、どこでも同じ出やすさ
const TYPE_POSITIONS = {
  長打: ['一', '三', '指', '左', '右'],
  荒削り: ['一', '三', '指', '左', '右', '捕'],
  俊足: ['中', '遊', '二', '左', '右'],
  巧打: ['二', '遊', '三', '左'],
  出塁: ['二', '一', '左', '中', '捕'],
  万能: ['中', '遊', '三', '右'],
};
// イメージに合う位置の、合わない位置に対する出やすさ。小さくすると意外な組み合わせが増える
const POSITION_FIT_WEIGHT = 4.5;

// 成績と年齢による守備位置の出やすさの倍率。条件に当てはまるものを掛け合わせる
const POSITION_RULES = [
  // 本塁打が多い選手は、一塁・DH に寄る
  { when: (p) => p.homeRuns >= 20, factors: { 一: 2.5, 指: 2.5, 三: 1.3 } },
  // 盗塁が多い選手は、中堅・遊撃に寄る
  { when: (p) => p.steals >= 20, factors: { 中: 3, 遊: 3 } },
  // ベテランは遊撃・中堅が減り、一塁・DH が増える
  { when: (p) => p.age >= 35, factors: { 遊: 0.2, 中: 0.2, 二: 0.6, 一: 2.5, 指: 2.5 } },
];

// その選手が、その守備位置になる出やすさ（タイプ × 成績・年齢）
function positionWeight(player, position) {
  const fits = TYPE_POSITIONS[player.type];
  const typeWeight = fits && fits.includes(position) ? POSITION_FIT_WEIGHT : 1;
  return POSITION_RULES.reduce(
    (weight, rule) => (rule.when(player) ? weight * (rule.factors[position] || 1) : weight),
    typeWeight,
  );
}

// 9人に守備位置を重複なく割り当てる
function assignPositions(players) {
  const free = [...POSITIONS];
  // 年齢や成績の条件がある選手、次にタイプのイメージがある選手から先に選ぶ（同じ中ではランダム）
  const priority = (p) => (POSITION_RULES.some((rule) => rule.when(p)) ? 0 : TYPE_POSITIONS[p.type] ? 1 : 2);
  const order = players
    .map((player) => ({ player, key: priority(player) + Math.random() }))
    .sort((a, b) => a.key - b.key);
  for (const { player } of order) {
    player.position = pickWeighted(free, (position) => positionWeight(player, position));
    free.splice(free.indexOf(player.position), 1);
  }
  return players;
}

function generateLineup(size = 9) {
  const players = [];
  while (players.length < size) {
    const player = generatePlayer();
    if (!players.some((p) => p.name === player.name)) players.push(player);
  }
  return assignPositions(players);
}
