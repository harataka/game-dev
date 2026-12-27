// 能力値（正本）：素質の生成、成長と衰退。画面には触れない
// 002 の names-data.js、generator.js（normalRandom、pickWeighted、clamp、generateName）を先に読み込む

// 第1層：素質。生まれつきで、年齢では変わらない
const BASE_KEYS = ['speed', 'power', 'sense', 'physical', 'mental'];
const BASE_LABELS = { speed: 'スピード', power: 'パワー', sense: 'センス', physical: 'フィジカル', mental: 'メンタル' };
// 素質どうしの相関（書いていない組は 0）。表の能力では個人差が足される分だけ弱まる
const BASE_CORRELATION = {
  'power,speed': -0.55, 'power,sense': -0.4, 'sense,speed': 0.12,
  'power,physical': 0.25, 'physical,speed': 0.1, 'mental,sense': 0.1,
};
const BASE_SPREAD = { mean: 50, sd: 18 };

// 第2層：表の能力。from の素質から生える
const SKILLS = {
  meet: { label: 'ミート', from: 'sense', decline: 1.0 },
  power: { label: 'パワー', from: 'power', decline: 0.8 },
  eye: { label: '選球眼', from: 'sense', decline: 0.4 },   // 選球眼は衰えにくい
  run: { label: '走力', from: 'speed', decline: 1.5 },     // 足は早く衰える
  field: { label: '守備', from: 'speed', decline: 1.2 },
  arm: { label: '肩', from: 'power', decline: 0.8 },       // 守備とは独立
};
const SKILL_KEYS = Object.keys(SKILLS);

// 成長タイプ（画面には出さない）。peakShift はピーク年齢のずれ、early は若いうちの伸びの倍率
const GROWTH_TYPES = [
  { id: 'early', weight: 25, peakShift: -2, young: 1.3 },
  { id: 'normal', weight: 50, peakShift: 0, young: 1.0 },
  { id: 'late', weight: 25, peakShift: 3, young: 0.75 },
];
const GROWTH = {
  start: { floor: 14, perBase: 0.45, noise: 6 },  // 18歳の時点の能力
  rate: { min: 0.3, max: 5.8, curve: 1.6 },       // 1年の伸び。素質が高いほど大きい（上限は設けない）
  peak: { mean: 27, sd: 1.8, min: 23, max: 33 },
};
const AGING = {
  gentle: 1.0,       // 35歳までの、1年の衰え
  dropAge: 38, drop: 7,  // 38歳で一段落ちる
  late: 2.8, veryLate: 4.0, veryLateAge: 41,
};

// 能力の目盛り（1〜99）。上限値を選手ごとに持たせることはしない
const toScale = (value) => clamp(value, { min: 1, max: 99 });

const RANKS = [[93, 'S'], [81, 'A'], [68, 'B'], [55, 'C'], [42, 'D'], [29, 'E'], [16, 'F'], [1, 'G']];
const rankOf = (value) => RANKS.find(([min]) => Math.round(value) >= min)?.[1] || 'G';

// 相関を持つ標準正規乱数を、素質の数だけ作る（コレスキー分解）
function correlated() {
  const n = BASE_KEYS.length;
  const corr = (a, b) => (a === b ? 1 : BASE_CORRELATION[[BASE_KEYS[a], BASE_KEYS[b]].sort().join()] || 0);
  const L = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = corr(i, j);
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(sum) : sum / L[j][j];
    }
  }
  const z = BASE_KEYS.map(() => normalRandom(0, 1));
  return L.map((row) => row.reduce((sum, v, k) => sum + v * z[k], 0));
}

function createBase() {
  const values = correlated();
  return Object.fromEntries(BASE_KEYS.map((key, i) => [key, Math.round(toScale(BASE_SPREAD.mean + BASE_SPREAD.sd * values[i]))]));
}

// その年齢から次の年齢までの、能力の変化を足す。rested（ケガで全休の年）は、伸びず、衰えだけが進む
function nextSkills(player, skills, age, rested = false) {
  const { base, peakAge, growthType } = player;
  const type = GROWTH_TYPES.find((t) => t.id === growthType);
  const frail = 1.5 - base.physical / 99; // フィジカルが高いほど、衰えは緩やか
  return Object.fromEntries(SKILL_KEYS.map((key) => {
    const { from, decline } = SKILLS[key];
    let change = 0;
    if (age < peakAge && !rested) {
      const { min, max, curve } = GROWTH.rate;
      const rate = min + (max - min) * (base[from] / 99) ** curve;
      // ピークに近づくほど伸びは小さくなる。若いうちの伸びは成長タイプで変わる
      change = rate * clamp((peakAge + 1 - age) / 8, { min: 0, max: 1 }) * (age < 23 ? type.young : 1)
        * Math.exp(normalRandom(0, 0.3));
    } else if (age > peakAge) {
      const next = age + 1;
      if (next <= 35) change = -AGING.gentle * decline * frail;
      else if (next === AGING.dropAge) change = -AGING.drop * decline * frail;
      else change = -(next >= AGING.veryLateAge ? AGING.veryLate : next > AGING.dropAge ? AGING.late : AGING.gentle * 1.3) * decline * frail;
    }
    return [key, toScale(skills[key] + change + (rested ? 0 : normalRandom(0, 1.2)))];
  }));
}

// 1人を作る。entryAge までの伸び（アマチュア時代）も同じ計算なので、ルートは入団年齢と完成度だけを変える
function createPlayer(entryAge) {
  const base = createBase();
  const type = pickWeighted(GROWTH_TYPES, (t) => t.weight);
  const player = {
    name: generateName(),
    base,
    growthType: type.id,
    peakAge: Math.round(clamp(normalRandom(GROWTH.peak.mean + type.peakShift, GROWTH.peak.sd), GROWTH.peak)),
    entryAge,
  };
  const { floor, perBase, noise } = GROWTH.start;
  let skills = Object.fromEntries(SKILL_KEYS.map((key) => [key, toScale(floor + perBase * base[SKILLS[key].from] + normalRandom(0, noise))]));
  for (let age = 18; age < entryAge; age++) skills = nextSkills(player, skills, age);
  player.entrySkills = skills;
  return player;
}
