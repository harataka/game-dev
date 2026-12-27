// 能力 → その年の打席の確率 → 打順どおりの試合。画面には触れない
// 002 の simulation.js（MODEL、rollOutcome）と 005 の season.js（expected、fieldingRunsSaved）を先に読み込む

const blankLine = () => ({ games: 0, plateAppearances: 0, atBats: 0, hits: 0, homeRuns: 0, rbi: 0, steals: 0, walks: 0 });

// その年の調子込みの確率。安定感（メンタル）とスタミナ（フィジカル）は 005 と同じ使い方
function toSeasonBatter(player) {
  const center = expected(player.skills);
  const stability = stabilityOf(player);
  const tired = 1 - staminaOf(player);
  const wave = (sd) => Math.exp(normalRandom(0, sd * (1.4 - 0.8 * stability)));
  const average = clamp(center.average - 0.012 * tired + normalRandom(0, 0.012 * (1.3 - stability)), { min: 0.1, max: 0.38 });
  const walk = clamp(center.walk + normalRandom(0, 0.008), { min: 0.02, max: 0.2 });
  const homeRun = center.homeRuns * (1 - 0.1 * tired) * wave(0.15) / MODEL.seasonPA;
  const steals = center.steals * wave(0.2);
  const other = Math.max(0, average * (1 - walk) - homeRun);
  const success = Math.min(0.85, 0.6 + steals * 0.004);
  return {
    walk, homeRun,
    triple: other * MODEL.tripleShare,
    double: other * MODEL.doubleShare,
    single: other * (1 - MODEL.tripleShare - MODEL.doubleShare),
    stealTry: Math.min(0.8, steals / success / MODEL.seasonOnFirst),
    stealSuccess: success,
    speed: Math.min(1, steals / 40),
    line: blankLine(),
  };
}

// 002 の createOffense と同じ走塁の扱いに、打者ごとの成績の記録を足したもの
function createRecordingOffense(batters, random) {
  let next = 0;
  const chance = (p) => random() < p;
  return () => {
    let runs = 0;
    let outs = 0;
    let first = null, second = null, third = null;
    let batter;
    const score = (count = 1) => { runs += count; batter.line.rbi += count; };
    const trySteal = () => {
      if (!first || second || !chance(first.stealTry)) return;
      if (chance(first.stealSuccess)) { second = first; first.line.steals++; } else outs++;
      first = null;
    };
    while (outs < 3) {
      batter = batters[next];
      next = (next + 1) % batters.length;
      const { line } = batter;
      const outcome = rollOutcome(batter, random);
      line.plateAppearances++;
      if (outcome === 'walk') {
        line.walks++;
        if (first) {
          if (second) { if (third) score(); third = second; }
          second = first;
        }
        first = batter;
        trySteal();
        continue;
      }
      line.atBats++;
      if (outcome !== 'out') line.hits++;
      if (outcome === 'single') {
        if (third) { score(); third = null; }
        if (second) {
          if (chance(MODEL.secondScores + 0.2 * second.speed)) score(); else third = second;
          second = null;
        }
        if (first) {
          if (!third && chance(MODEL.firstToThird + 0.2 * first.speed)) third = first; else second = first;
        }
        first = batter;
        trySteal();
      } else if (outcome === 'double') {
        if (third) { score(); third = null; }
        if (second) score();
        if (first) {
          if (chance(MODEL.firstScores + 0.2 * first.speed)) score(); else third = first;
        }
        first = null;
        second = batter;
      } else if (outcome === 'triple') {
        score((first ? 1 : 0) + (second ? 1 : 0) + (third ? 1 : 0));
        first = second = null;
        third = batter;
      } else if (outcome === 'homeRun') {
        line.homeRuns++;
        score(1 + (first ? 1 : 0) + (second ? 1 : 0) + (third ? 1 : 0));
        first = second = third = null;
      } else {
        outs++;
        if (outs >= 3) break;
        if (first && chance(MODEL.doublePlay * (1 - 0.5 * first.speed))) {
          outs++;
          first = null;
          continue;
        }
        if (third && chance(MODEL.sacrificeFly)) { score(); third = null; }
        if (second && !third && chance(MODEL.advanceOnOut)) { third = second; second = null; }
      }
    }
    return runs;
  };
}

// スタメンの守備と肩で、1試合に防ぐ失点（指名打者は守らない）
const preventedPerGame = (starters) => starters
  .filter(({ position }) => position !== '指')
  .reduce((sum, { player }) => sum + fieldingRunsSaved(player.skills, SEASON_GAMES), 0) / SEASON_GAMES;

const MAX_INNINGS = 30;
// 1試合。side は { batters, prevented }。端数の失点抑制は、確率で1点に丸める
function playLeagueGame(a, b, random) {
  const offense = [createRecordingOffense(a.batters, random), createRecordingOffense(b.batters, random)];
  const held = [Math.floor(b.prevented - PITCHING_RUNS + random()), Math.floor(a.prevented - PITCHING_RUNS + random())];
  const runs = [0, 0];
  const score = (i) => Math.max(0, runs[i] - held[i]);
  for (let inning = 1; inning <= MAX_INNINGS; inning++) {
    runs[0] += offense[0]();
    runs[1] += offense[1]();
    if (inning >= 9 && score(0) !== score(1)) return [score(0), score(1)];
  }
  return random() < 0.5 ? [score(0) + 1, score(1)] : [score(0), score(1) + 1];
}
