// 他チームの補強の考え方。方針・評価軸の好み・スカウト精度の3つを、チームごとに固定で持つ
// players.js を先に読み込む。画面には触れない

// 調整はここ
const POLICIES = {
  youth: '若手重視',
  ready: '即戦力重視',
  weakness: '弱点補強',
  best: '最高選手指名',
};
// 好み：総合力を測るときの [打率, 本塁打, 盗塁] の重み（標準は [1, 1, 0.3]）
const TASTES = {
  power: { label: '長打重視', weights: [1, 1.6, 0.3] },
  contact: { label: '打率重視', weights: [1.6, 1, 0.3] },
  speed: { label: '走力重視', weights: [1, 1, 1.0] },
};
const YOUTH = { age: 27, perYear: 0.25 };          // 若手重視：この年齢より若いほど、1歳ごとに加点
const MISREAD = { now: 2.8, peak: 4.0, insight: 0.7 }; // 精度が低いときのノイズ幅と、高いチームが本当のピークに近づける割合

// 上位に入ると、目利きが鈍る。一度下がった精度は戻らない。floor より下には下げない
const DULLING = { top: 4, step: 0.05, floor: 0.2 };

// standings は順位順の成績。自チーム（0番）は対象外
function dullScouts(teams, standings) {
  for (const { id } of standings.slice(0, DULLING.top)) {
    if (id === 0) continue;
    const team = teams[id];
    team.skill = Math.max(Math.min(team.skill, DULLING.floor), team.skill - DULLING.step);
  }
}

// values を count 個になるまで繰り返して、混ぜる
function dealOut(values, count) {
  const cards = Array.from({ length: count }, (_, i) => values[i % values.length]);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// 自チーム以外に、3つの軸をそれぞれ独立に配る。skill はスカウト精度（0〜1、画面には出さない）
function assignCharacters(teams) {
  const others = teams.slice(1);
  const policies = dealOut(Object.keys(POLICIES), others.length);
  const tastes = dealOut(Object.keys(TASTES), others.length);
  const skills = dealOut(others.map((_, i) => i / (others.length - 1)), others.length);
  others.forEach((team, i) => Object.assign(team, { policy: policies[i], taste: tastes[i], skill: skills[i] }));
}

// 同じチームが同じ選手を同じ年に見れば、いつも同じ見間違いになる（正規分布に近い値）
function misread(text) {
  let hash = 2166136261;
  const next = () => {
    for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0), 16777619) >>> 0;
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
    return hash / 4294967296;
  };
  return Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

// そのチームから見た、今の力と全盛期の見込み
function appraise(team, player, year) {
  const { talent, growth, peakScore } = player.life;
  const blur = 1 - team.skill;
  const noise = (kind) => misread(`${team.name}|${player.name}|${year}|${kind}`);
  // 精度が高いほど、見た目の成績（その年の好不調を含む）でなく実力を見る
  const surface = overallScore(player);
  const truth = strengthAt(talent, growth, player.age);
  const [c, p, s] = TASTES[team.taste].weights;
  const favor = (c - 1) * contactScore(player) + (p - 1) * powerScore(player) + (s - 0.3) * speedScore(player);
  const view = outlook(player);
  return {
    now: surface + (truth - surface) * team.skill + noise('now') * MISREAD.now * blur + favor,
    peak: view.peakScore + (peakScore - view.peakScore) * team.skill * MISREAD.insight + noise('peak') * MISREAD.peak * blur + favor,
    peakAge: view.peakAge,
  };
}

// 方針ごとの値打ち。引退する選手は、いないのと同じ
function policyValue(team, player, year) {
  if (player.retiring) return -Infinity;
  const { now, peak, peakAge } = appraise(team, player, year);
  if (team.policy === 'youth') {
    const room = player.age < peakAge ? Math.max(0, peak - now) : 0;
    return now + room + YOUTH.perYear * (YOUTH.age - player.age);
  }
  if (team.policy === 'weakness') return evaluate(now, peak, peakAge, player.age);
  return now; // 即戦力重視と最高選手指名は、今の力だけを見る
}

const maxBy = (items, value) => items.reduce((best, item) => (!best || value(item) > value(best) ? item : best), undefined);

// 指名する新人（見送るなら null）。taken は、そのチームが今年すでに補強した守備位置
function chooseForCpu(team, rookies, year, taken) {
  const open = team.players.filter((p) => !taken.includes(p.position));
  const value = (p) => policyValue(team, p, year);
  // 30歳からの実績は、今いる選手を残す理由になる
  const keepValue = (p) => value(p) + (p.retiring || p.age < VETERAN.from ? 0 : Math.min(VETERAN.max, VETERAN.rate * Math.max(0, p.best)));
  const candidates = rookies.filter((r) => open.some((p) => p.position === r.position));

  // 最高選手指名：今いる選手と比べずに、一番の新人を取る
  if (team.policy === 'best') return maxBy(candidates, value) || null;

  if (team.policy === 'weakness') {
    const weakest = maxBy(open, (p) => -keepValue(p));
    const rookie = maxBy(candidates.filter((r) => r.position === weakest.position), value);
    return rookie && value(rookie) > keepValue(weakest) ? rookie : null;
  }

  // 若手重視と即戦力重視：今いる選手を上回る新人の中で、一番の値打ちのもの
  const better = candidates.filter((r) => value(r) > keepValue(open.find((p) => p.position === r.position)));
  return maxBy(better, value) || null;
}
