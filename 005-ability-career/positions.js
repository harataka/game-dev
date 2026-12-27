// 守備位置。分類は入団から変わらず、守る場所は守備の力で毎年決まる。画面には触れない

// 分類。[出やすさ, 守る場所（上ほど守備の力がいる）]
const GROUPS = {
  捕手: { weight: 12, ladder: ['C', '1B', 'DH'] },
  内野手: { weight: 48, ladder: ['SS', '2B', '3B', '1B', 'DH'] },
  外野手: { weight: 40, ladder: ['CF', 'RF', 'LF', 'DH'] },
};
// need：守るのに必要な守備の力。offset：打撃の要求の高さ（マイナスは、打てなくても使ってもらえる）
const POSITIONS_005 = {
  C: { short: '捕', label: '捕手', need: 40, offset: -4, games: 0.9 },
  SS: { short: '遊', label: '遊撃', need: 60, offset: -3 },
  '2B': { short: '二', label: '二塁', need: 50, offset: -1 },
  '3B': { short: '三', label: '三塁', need: 40, offset: 0 },
  '1B': { short: '一', label: '一塁', need: 32, offset: 2 },
  CF: { short: '中', label: '中堅', need: 58, offset: -2 },
  RF: { short: '右', label: '右翼', need: 40, offset: 0 },
  LF: { short: '左', label: '左翼', need: 32, offset: 1 },
  DH: { short: 'DH', label: '指名打者', need: 0, offset: 3 },
};
const SETTLED_AGE = 27;  // この年齢からは、一度下がった守備位置には戻らない
const DH_BATTING = 45;   // 守れなくなっても、打撃の総合力がこれ以上ないと指名打者にはなれない
const STRONG_ARM = 55;   // 右翼を守るのに必要な肩

const defenseOf = (skills) => 0.7 * skills.field + 0.3 * skills.arm;
const offsetOf = (position) => POSITIONS_005[position]?.offset || 0;

// その年に守る場所。previous は前の年の場所
function positionOf(group, skills, age, previous) {
  const { ladder } = GROUPS[group];
  const defense = defenseOf(skills);
  const chance = Math.max(0, SETTLED_AGE - age) * 2; // 若いうちは、伸びを見込んで難しい場所も任される
  const before = ladder.indexOf(previous);
  const canPlay = (id, i) => {
    // 今より難しい場所へ移るには、少し余裕がいる
    const need = POSITIONS_005[id].need + (before >= 0 && i < before ? 3 : 0);
    if (defense < need - chance) return false;
    if (id === 'RF') return skills.arm >= STRONG_ARM - chance;
    // 守備より肩が目立つ内野手は、二塁ではなく三塁へ
    if (id === '2B') return skills.arm < skills.field + 8;
    return true;
  };
  let index = ladder.findIndex((id, i) => id !== 'DH' && canPlay(id, i));
  if (index < 0) index = battingValue(skills) >= DH_BATTING ? ladder.length - 1 : ladder.length - 2;
  return ladder[age >= SETTLED_AGE ? Math.max(index, before) : index];
}
