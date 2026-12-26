// ウェーバーリーグの選手。成長と衰退、スカウトの見立ては 004 の lifecycle.js をそのまま使う
// 002 の names-data.js、generator.js、lineup.js と、004 の lifecycle.js を先に読み込む

const BASE_YEAR = 2026; // 1年目の西暦。名前の世代を決めるのに使う
const ROUTE_KEYS = Object.keys(ROUTES);

// その年の成績を、本人の素質と年齢から作り直す
function updateSeason(player) {
  const { talent, growth } = player.life;
  const { average, homeRuns, steals } = seasonStats(talent, levelAt(growth, player.age), player.age);
  Object.assign(player, { average, homeRuns, steals });
  player.best = Math.max(player.best, strengthAt(talent, growth, player.age));
}

// 指名できる水準の新人の素質（ルートで入団年齢が決まる）
function drawCandidate(routeKey) {
  let candidate;
  do {
    candidate = createCandidate(pickWeighted(ROUTES[routeKey].entryAges, ([, weight]) => weight)[0]);
  } while (candidate.score < PASS_LINE);
  return candidate;
}

// candidate が入団して years 年目の選手にする。year は今の年度
function buildPlayer(routeKey, candidate, years, year, usedNames) {
  const { talent, growth, peakScore, scout } = candidate;
  const age = growth.entryAge + years - 1;
  let name;
  do {
    name = generationName(BASE_YEAR + year - 1 - age);
  } while (usedNames.has(name));
  usedNames.add(name);
  const player = {
    name, age, years, route: routeKey, position: talent.position, type: talent.type,
    eye: talent.eye, clutch: talent.clutch,
    life: { talent, growth, peakScore, scout },
    best: -Infinity,
    comment: scoutComment(candidate, growth.entryAge),
  };
  // それまでの年の実績を数えてから、今年の成績を作る
  for (let a = growth.entryAge; a < age; a++) player.best = Math.max(player.best, strengthAt(talent, growth, a));
  updateSeason(player);
  return player;
}

// 開幕時の現役選手。何年も新人が入り続けたリーグから、1人を抜き出したものにする
function createActivePlayer(year, usedNames) {
  for (;;) {
    const routeKey = ROUTE_KEYS[Math.floor(Math.random() * ROUTE_KEYS.length)];
    const candidate = drawCandidate(routeKey);
    const { entryAge } = candidate.growth;
    let length = 1;
    let best = strengthAt(candidate.talent, candidate.growth, entryAge);
    while (entryAge + length <= LAST_AGE
      && (length < GRACE_YEARS || keeps(candidate, entryAge + length - 1, length, best))) {
      best = Math.max(best, strengthAt(candidate.talent, candidate.growth, entryAge + length));
      length++;
    }
    // 長く続けた選手ほど、ある年の現役にいる可能性が高い
    if (Math.random() * (LAST_AGE - 17) >= length) continue;
    return buildPlayer(routeKey, candidate, 1 + Math.floor(Math.random() * length), year, usedNames);
  }
}

// 新人を count 人。3つのルートは同じ割合で、守備位置は9人ごとに重ならないように配る
function createRookies(year, usedNames, count) {
  const rookies = [];
  while (rookies.length < count) {
    const group = POSITIONS.map((_, i) => {
      const routeKey = ROUTE_KEYS[(rookies.length + i) % ROUTE_KEYS.length];
      return { routeKey, candidate: drawCandidate(routeKey) };
    });
    // 守備位置は、素質（タイプと全盛期の成績）から決める
    assignPositions(group.map((g) => Object.assign(g.candidate.talent, { age: g.candidate.growth.entryAge })));
    rookies.push(...group.map((g) => buildPlayer(g.routeKey, g.candidate, 1, year, usedNames)));
  }
  return rookies.slice(0, count);
}

// オフを越えて1歳年を取る
function ageOneYear(player) {
  const before = { average: player.average, homeRuns: player.homeRuns, steals: player.steals };
  player.age++;
  player.years++;
  player.previous = before;
  updateSeason(player);
}

// 球団の見立て。在籍が長いほど、本当の力に近づく
function outlook(player) {
  const { growth, peakScore, scout } = player.life;
  const known = Math.min(1, (player.years - 1) / SCOUT.learn);
  return {
    peakScore: scout.peakScore + (peakScore - scout.peakScore) * known,
    peakAge: scout.peakAge + (growth.peakAge - scout.peakAge) * known,
  };
}

const playerStars = (player) => starsOf(outlook(player).peakScore);

// 他チームが選手を比べるときの値打ち。今の力＋伸びの見込みに、30歳からは実績を足す
function teamValue(player) {
  if (player.retiring) return -Infinity;
  const { peakScore, peakAge } = outlook(player);
  const proven = player.age >= VETERAN.from ? Math.min(VETERAN.max, VETERAN.rate * Math.max(0, player.best)) : 0;
  return evaluate(overallScore(player), peakScore, peakAge, player.age) + proven;
}
