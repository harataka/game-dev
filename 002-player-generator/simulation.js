// 打線シミュレーション。画面には触れず、数値を返すだけ
// 成績を打席結果の確率に直すための定数。得点が現実とずれる場合はここを調整する
const MODEL = {
  walk: 0.094,         // 標準的な選手の四球の確率
  walkPerEye: 0.025,   // 選球眼1あたりの四球の確率の増減
  walkMin: 0.03,       // 四球の確率の下限と上限
  walkMax: 0.17,
  clutchBoost: 0.08,   // チャンス1あたりの、得点圏での安打の増減（割合）
  seasonPA: 550,       // 本塁打数・盗塁数は、この打席数での成績とみなす
  seasonOnFirst: 150,  // 1シーズンに一塁へ出る回数の目安
  doubleShare: 0.21,   // 本塁打以外の安打のうち二塁打
  tripleShare: 0.02,   // 同じく三塁打
  doublePlay: 0.12,    // 走者一塁・2死未満の凡打が併殺になる確率
  sacrificeFly: 0.25,  // 走者三塁・2死未満の凡打で生還する確率
  advanceOnOut: 0.30,  // 走者二塁・2死未満の凡打で三塁へ進む確率
  secondScores: 0.65,  // 単打で二塁走者が生還する確率
  firstToThird: 0.25,  // 単打で一塁走者が三塁へ進む確率
  firstScores: 0.40,   // 二塁打で一塁走者が生還する確率
};

// 選手の成績 → 打席結果の確率と走力
// eye（選球眼）と clutch（チャンス）がない選手は、標準の 0 として扱う
function toBatter(player) {
  const walk = Math.min(MODEL.walkMax, Math.max(MODEL.walkMin, MODEL.walk + MODEL.walkPerEye * (player.eye || 0)));
  const homeRun = player.homeRuns / MODEL.seasonPA;
  const hit = Math.max(homeRun, player.average * (1 - walk));
  const other = hit - homeRun;
  const success = Math.min(0.85, 0.60 + player.steals * 0.004);
  const batter = {
    walk,
    homeRun,
    triple: other * MODEL.tripleShare,
    double: other * MODEL.doubleShare,
    single: other * (1 - MODEL.tripleShare - MODEL.doubleShare),
    stealTry: Math.min(0.8, player.steals / success / MODEL.seasonOnFirst),
    stealSuccess: success,
    speed: Math.min(1, player.steals / 40), // 走塁で次の塁を狙う力（0〜1）
  };
  // 得点圏（二塁か三塁に走者）の打席では、四球以外の安打の確率を増減する
  const boost = 1 + MODEL.clutchBoost * (player.clutch || 0);
  batter.scoring = { ...batter };
  for (const key of ['homeRun', 'triple', 'double', 'single']) batter.scoring[key] *= boost;
  return batter;
}

function rollOutcome(batter, random) {
  let r = random();
  for (const key of ['walk', 'homeRun', 'triple', 'double', 'single']) {
    if ((r -= batter[key]) < 0) return key;
  }
  return 'out';
}

// 1つの打線の攻撃。呼ぶたびに1イニング進めて、その回の得点を返す（打順は回をまたいで続く）
// 塁には走者（打者データ）か null が入る
function createOffense(batters, random) {
  let next = 0;
  const chance = (p) => random() < p;
  return () => {
    let runs = 0;
    let outs = 0;
    let first = null, second = null, third = null;
    // 一塁に出た走者の盗塁
    const trySteal = () => {
      if (!first || second || !chance(first.stealTry)) return;
      if (chance(first.stealSuccess)) second = first; else outs++;
      first = null;
    };
    while (outs < 3) {
      const batter = batters[next];
      next = (next + 1) % batters.length;
      const outcome = rollOutcome(second || third ? batter.scoring : batter, random);
      if (outcome === 'walk') {
        if (first) {
          if (second) { if (third) runs++; third = second; }
          second = first;
        }
        first = batter;
        trySteal();
      } else if (outcome === 'single') {
        if (third) { runs++; third = null; }
        if (second) {
          if (chance(MODEL.secondScores + 0.2 * second.speed)) runs++; else third = second;
          second = null;
        }
        if (first) {
          if (!third && chance(MODEL.firstToThird + 0.2 * first.speed)) third = first; else second = first;
        }
        first = batter;
        trySteal();
      } else if (outcome === 'double') {
        if (third) { runs++; third = null; }
        if (second) runs++;
        if (first) {
          if (chance(MODEL.firstScores + 0.2 * first.speed)) runs++; else third = first;
        }
        first = null;
        second = batter;
      } else if (outcome === 'triple') {
        runs += (first ? 1 : 0) + (second ? 1 : 0) + (third ? 1 : 0);
        first = second = null;
        third = batter;
      } else if (outcome === 'homeRun') {
        runs += 1 + (first ? 1 : 0) + (second ? 1 : 0) + (third ? 1 : 0);
        first = second = third = null;
      } else {
        outs++;
        if (outs >= 3) break;
        if (first && chance(MODEL.doublePlay * (1 - 0.5 * first.speed))) {
          outs++;
          first = null;
          continue;
        }
        if (third && chance(MODEL.sacrificeFly)) { runs++; third = null; }
        if (second && !third && chance(MODEL.advanceOnOut)) { third = second; second = null; }
      }
    }
    return runs;
  };
}

// 9イニングを1試合ぶん進めて、得点を返す
function playGame(batters, random) {
  const inning = createOffense(batters, random);
  let runs = 0;
  for (let i = 0; i < 9; i++) runs += inning();
  return runs;
}

// 種（seed）つきの乱数。同じ打線・同じ打順なら、いつ計算しても同じ結果になる
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 打順どおりの選手配列を受け取り、平均得点・完封される確率・5点以上の確率を返す
function simulateLineup(players, games = 1000, random = seededRandom(1)) {
  const batters = players.map(toBatter);
  let total = 0, shutouts = 0, fivePlus = 0;
  for (let i = 0; i < games; i++) {
    const runs = playGame(batters, random);
    total += runs;
    if (runs === 0) shutouts++;
    if (runs >= 5) fivePlus++;
  }
  return { average: total / games, shutoutRate: shutouts / games, fivePlusRate: fivePlus / games };
}
