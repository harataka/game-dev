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

// type・eye（選球眼）・clutch（チャンス）は画面には出さない裏側のデータ
function generatePlayer() {
  const type = pickType();
  const factors = rollFactors(type.independent);
  const average = clamp(type.average + type.averageSd * factors.contact, LIMITS.average);
  return {
    name: generateName(),
    type: type.type,
    average: Math.round(average * 1000) / 1000,
    homeRuns: skewedCount(type.homeRuns, factors.power, LIMITS.homeRuns),
    steals: skewedCount(type.steals, factors.speed, LIMITS.steals),
    eye: rollAbility(EYE_BONUS[type.type] || 0),
    clutch: rollAbility(0),
  };
}

function generateLineup(size = 9) {
  const players = [];
  while (players.length < size) {
    const player = generatePlayer();
    if (!players.some((p) => p.name === player.name)) players.push(player);
  }
  return players;
}
