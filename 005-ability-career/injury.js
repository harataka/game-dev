// ケガで全休と、復帰のパワーアップ。画面には触れない（abilities.js を先に読み込む）

// [内部値の下限, 確率]。全休はフィジカル、パワーアップはメンタルで決まる。前の年の結果には影響されない
const INJURY_CHANCE = [[81, 0.015], [61, 0.03], [41, 0.05], [21, 0.07], [1, 0.10]];
const COMEBACK_CHANCE = [[81, 0.70], [61, 0.50], [41, 0.30], [21, 0.15], [1, 0.05]];
const COMEBACK_GAIN = { min: 3, max: 8 };            // 能力6項目それぞれに足す
const INJURY_PARTS = ['右肩', '右肘', '腰', '左膝', '右膝', '手首', '足首']; // 表示だけ

const chanceFor = (table, value) => table.find(([min]) => value >= min)[1];
const rollsInjury = (player) => Math.random() < chanceFor(INJURY_CHANCE, player.base.physical);
const rollsComeback = (player) => Math.random() < chanceFor(COMEBACK_CHANCE, player.base.mental);
const injuredPart = () => INJURY_PARTS[Math.floor(Math.random() * INJURY_PARTS.length)];

const powerUp = (skills) => Object.fromEntries(SKILL_KEYS.map((key) => [key,
  toScale(skills[key] + COMEBACK_GAIN.min + Math.floor(Math.random() * (COMEBACK_GAIN.max - COMEBACK_GAIN.min + 1)))]));
