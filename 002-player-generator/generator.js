// 選手の生成。画面には触れず、選手データを返すだけ（names-data.js を先に読み込む）
// 調整はここ。weight は出現割合（%）、ほかは各タイプの平均値
const PLAYER_TYPES = [
  { type: '平均', weight: 50, average: 0.250, homeRuns: 10, steals: 7 },
  { type: '巧打', weight: 20, average: 0.265, homeRuns: 8, steals: 7 },
  { type: '俊足', weight: 15, average: 0.255, homeRuns: 5, steals: 20 },
  { type: '長打', weight: 15, average: 0.245, homeRuns: 22, steals: 3 },
];
// 散らばり（標準偏差）は全タイプ共通。min と max で打ち止めにする
const STATS = {
  average: { sd: 0.030, min: 0.150, max: 0.400 },
  homeRuns: { sd: 8, min: 0, max: 60 },
  steals: { sd: 7, min: 0, max: 70 },
};

// 正規分布（平均 mean、標準偏差 sd）の乱数を返す共通部品（ボックス＝ミュラー法）
function normalRandom(mean, sd) {
  const u = 1 - Math.random(); // 0 を避ける（log(0) にならないように）
  const v = Math.random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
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

function rollStat(key, mean) {
  const { sd, min, max } = STATS[key];
  return Math.min(max, Math.max(min, normalRandom(mean, sd)));
}

// type は画面には出さない裏側のデータ
function generatePlayer() {
  const type = pickType();
  return {
    name: generateName(),
    type: type.type,
    average: Math.round(rollStat('average', type.average) * 1000) / 1000,
    homeRuns: Math.round(rollStat('homeRuns', type.homeRuns)),
    steals: Math.round(rollStat('steals', type.steals)),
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
