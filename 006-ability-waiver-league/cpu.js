// 他チームの補強の考え方（003 の方針・好み・スカウト精度を、能力ベースにしたもの）。画面には触れない

const POLICIES = { youth: '若手重視', ready: '即戦力重視', weakness: '弱点補強', best: '最高選手指名' };
// 好み：その能力が高い選手を、高く見る
const TASTES = {
  power: { label: '長打重視', key: 'power' },
  contact: { label: '打率重視', key: 'meet' },
  speed: { label: '走力重視', key: 'run' },
};
const TASTE_WEIGHT = 0.12;
// 見間違いの幅（能力の目盛り）。精度 1 で base、0 で base + blur
const MISREAD = { base: 1, blur: 6 };
const YOUTH = { until: 27, perYear: 1.4 };
// 上位に入ると、目利きが鈍る。一度下がった精度は戻らない
const DULLING = { top: 4, step: 0.05, floor: 0.2 };

function dullScouts(teams, standings) {
  for (const { id } of standings.slice(0, DULLING.top)) {
    if (id === OWN) continue;
    const team = teams[id];
    team.skill = Math.max(Math.min(team.skill, DULLING.floor), team.skill - DULLING.step);
  }
}

function dealOut(values, count) {
  const cards = Array.from({ length: count }, (_, i) => values[i % values.length]);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function assignCharacters(teams) {
  const others = teams.filter((_, id) => id !== OWN);
  const policies = dealOut(Object.keys(POLICIES), others.length);
  const tastes = dealOut(Object.keys(TASTES), others.length);
  const skills = dealOut(others.map((_, i) => i / (others.length - 1)), others.length);
  others.forEach((team, i) => Object.assign(team, { policy: policies[i], taste: tastes[i], skill: skills[i] }));
}

function textHash(text) {
  let hash = 2166136261;
  for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0), 16777619) >>> 0;
  return Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
}

// 同じチームが同じ選手を同じ年に見れば、同じ見間違いになる（正規分布に近い値）
function misread(text) {
  const u = (textHash(`${text}|u`) + 1) / 4294967297;
  const v = textHash(`${text}|v`) / 4294967296;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// そのチームから見た選手の値打ち。引退する選手は、いないのと同じ
function policyValue(team, player, year) {
  if (player.retiring) return -Infinity;
  const noise = misread(`${team.name}|${player.id}|${year}`) * (MISREAD.base + MISREAD.blur * (1 - team.skill));
  const seen = ratingOf(player) + noise + TASTE_WEIGHT * (player.skills[TASTES[team.taste].key] - 50);
  if (team.policy !== 'youth') return seen;
  // 若手重視は、素質の高い若手の伸びを見込む
  const talent = (player.base.sense + player.base.power + player.base.speed) / 150;
  return seen + Math.max(0, YOUTH.until - player.age) * YOUTH.perYear * talent;
}

const maxBy = (items, value) => items.reduce((best, item) => (!best || value(item) > value(best) ? item : best), undefined);

// 指名する組（{ pick, out }）。見送るなら null。open は、放出できる自チームの選手
function chooseForCpu(team, pool, year, open) {
  const value = (p) => policyValue(team, p, year);
  // 守備位置ごとに、放出するならこの選手
  const outAt = new Map();
  for (const p of open) {
    const now = outAt.get(p.position);
    if (!now || value(p) < value(now)) outAt.set(p.position, p);
  }
  // 守備の条件を満たせなくなる交換はしない
  const safe = (p) => {
    const after = team.players.map((mine) => (mine === outAt.get(p.position) ? p : mine));
    return canField(after) || !canField(team.players);
  };
  let candidates = pool.filter((p) => outAt.has(p.position));
  if (team.policy === 'weakness') {
    const weakest = maxBy([...outAt.values()], (p) => -value(p));
    candidates = candidates.filter((p) => weakest && p.position === weakest.position);
  }
  // 最高選手指名は、今の選手と比べずに一番を取る。ほかの方針は、上回るときだけ
  if (team.policy !== 'best') candidates = candidates.filter((p) => value(p) > value(outAt.get(p.position)));
  let pick = maxBy(candidates, value);
  while (pick && !safe(pick)) {
    candidates = candidates.filter((p) => p !== pick);
    pick = maxBy(candidates, value);
  }
  return pick ? { pick, out: outAt.get(pick.position) } : null;
}
