// スカウトのひと言。現場で見た印象として書き、能力の名前やランクは出さない。文は選手ごとに固定

// 目立つ長所（能力ごと）
const STRENGTH_LINES = {
  meet: ['どんな球にもバットが素直に出る', '追い込まれてからも簡単に空振りしない', '打球を左右に打ち分けていた', '速い球に差し込まれないスイングだ'],
  power: ['打球音がほかの選手と違う', '詰まった当たりでも外野の奥まで運んだ', 'フリー打撃で柵越えを連発していた', '甘い球を見逃さず、一振りで仕留める'],
  eye: ['際どい球を平然と見送る', '自分の打てる球が来るまで待てる', '打席で慌てず、投手に球数を投げさせる', '誘い球にまるで反応しない'],
  run: ['一塁を駆け抜ける速さに目を奪われた', '単打で迷わず次の塁を狙う', '塁に出るとバッテリーが落ち着かない', '一歩目が速く、盗塁の勘もいい'],
  field: ['打球への一歩目が抜群だ', '難しいゴロを何でもない顔でさばく', 'グラブさばきが柔らかく、失策の気配がない', '守っているだけで投手が安心できる'],
  arm: ['送球がうなりを上げて届く', '深い位置からでも走者を刺せる', 'キャッチボールの段階から球の質が違う', '走者が次の塁をためらう送球を持つ'],
};
// 気になる点
const WEAK_LINES = {
  meet: ['変化球に体が泳ぐ場面が目立つ', 'バットが空を切ることが多い'],
  power: ['打球が外野の頭をなかなか越えない', '体の線が細く、当たりに力がない'],
  eye: ['ボール球に手を出す癖がある', '早いカウントから振り回してしまう'],
  run: ['走り出すと重たさを感じる', '足で稼ぐ姿は想像しにくい'],
  field: ['打球を追う足の運びがぎこちない', '守りはまだ見ていて怖い'],
  arm: ['送球が山なりになることがある', '肩の強さは物足りない'],
};
// 若い選手の先の見込み（素質ごと）
const TALENT_LINES = {
  sense: ['教えたことをすぐ自分のものにする器用さがある', '打撃の勘がよく、数年で形になりそうだ'],
  power: ['骨格が大きく、体ができれば化けるかもしれない', '振りの鋭さに、まだ先があると感じた'],
  speed: ['身のこなしが軽く、守りも走りもまだ伸びそうだ', 'バネがあり、鍛えがいのある体だ'],
};
const PLAIN_LINES = ['目を引く場面は少なかったが、練習は熱心だった', 'これといった武器はまだ見えない', '全体にまとまっているが、決め手に欠ける印象だ'];

function scoutComment(player) {
  const pick = (lines, part) => lines[textHash(`${player.id}|${part}`) % lines.length];
  const bySkill = [...SKILL_KEYS].sort((a, b) => player.skills[b] - player.skills[a]);
  const [top, second] = bySkill;
  const low = bySkill[bySkill.length - 1];
  const lines = [];
  if (player.skills[top] >= 55) {
    lines.push(pick(STRENGTH_LINES[top], 'top'));
    if (player.skills[second] >= 55) lines.push(pick(STRENGTH_LINES[second], 'second'));
  } else if (player.skills[top] >= 42) lines.push(`${pick(STRENGTH_LINES[top], 'top')}。ただし、いつも見せられるわけではない`);
  else lines.push(pick(PLAIN_LINES, 'plain'));
  if (player.skills[low] < 29) lines.push(`一方で、${pick(WEAK_LINES[low], 'low')}`);

  const talent = Object.keys(TALENT_LINES).sort((a, b) => player.base[b] - player.base[a])[0];
  const { base, age } = player;
  if (age <= 23 && base[talent] >= 58) lines.push(pick(TALENT_LINES[talent], 'talent'));
  else if (age >= 33) lines.push('年齢を考えると、動きがいつ落ちてもおかしくない');
  else if (age <= 23) lines.push('大きく化ける姿は、今のところ想像しにくい');
  else lines.push('すでに形はできていて、今の姿がそのまま戦力になる');

  if (base.physical < 41) lines.push('体の張りを訴える場面があり、ケガは心配だ');
  else if (base.mental >= 73) lines.push('気持ちが強く、つまずいても立ち直れる性格と聞く');
  else if (base.physical >= 73) lines.push('体が丈夫で、長く働けそうだ');
  return `${lines.join('。')}。`;
}

// スカウトの☆評価（0.5刻み）。今の力に若さと素質の見込みを足した「見立て」で、外れることもある。選手ごとに固定
const STARS = { base: 25, perStar: 8, misread: 4, upside: 1.2, youngUntil: 26, oldFrom: 32, oldCost: 1.5 };
function scoutStars(player) {
  const { base, age } = player;
  const talent = (base.sense + base.power + base.speed) / 150;
  const value = ratingOf(player)
    + Math.max(0, STARS.youngUntil - age) * STARS.upside * talent
    - Math.max(0, age - STARS.oldFrom) * STARS.oldCost
    + misread(`scout|${player.id}|${player.name}`) * STARS.misread;
  return clamp(Math.round(((value - STARS.base) / STARS.perStar) * 2) / 2, { min: 0.5, max: 5 });
}
