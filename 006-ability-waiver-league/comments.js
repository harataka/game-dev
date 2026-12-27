// スカウトのひと言。画面に出ているランク（能力・素質）と年齢・ルートだけから作る。文は選手ごとに固定

// 能力ごとの「高いとき」の言い方。{r} はランク
const STRENGTH_LINES = {
  meet: ['ミート{r}。バットの芯で捉える確率が高い', 'ミート{r}の打撃は、打率を計算しやすい', '当てる技術（ミート{r}）で勝負できる'],
  power: ['パワー{r}。甘い球は一振りで運べる', 'パワー{r}の打球は、柵越えが期待できる', '長打力（パワー{r}）は打線の芯になる'],
  eye: ['選球眼{r}。四球で塁に出られる', '選球眼{r}で、ボール球を振らない', '球の見極め（選球眼{r}）が出塁を支える'],
  run: ['走力{r}。塁に出れば次を狙える', '走力{r}の足は、盗塁と内野安打を生む', '脚力（走力{r}）で相手を揺さぶれる'],
  field: ['守備{r}。守るだけで失点を減らせる', '守備{r}のグラブさばきは頼れる', '守り（守備{r}）から計算が立つ'],
  arm: ['肩{r}。送球で走者を止められる', '肩{r}の強い送球が目を引く', '地肩（肩{r}）は大きな財産'],
};
const WEAK_LINES = {
  meet: 'ミート{r}で、打率は苦労しそう', power: 'パワー{r}で、長打は望みにくい', eye: '選球眼{r}で、ボール球に手が出る',
  run: '走力{r}で、足では稼げない', field: '守備{r}で、守りには目をつぶる必要がある', arm: '肩{r}で、送球に不安が残る',
};
// 素質の高さが効く能力
const TALENT_LINES = {
  sense: ['センス{r}の素質があるので、ミートと選球眼はまだ上がりうる', '素質のセンス{r}が、打撃の伸びを後押しする'],
  power: ['素質のパワー{r}が高く、長打と肩は化ける余地がある', 'パワーの素質{r}。体ができれば飛距離が伸びる'],
  speed: ['素質のスピード{r}があり、走力と守備は伸びそう', 'スピードの素質{r}が、守りと走りの土台になる'],
};
const LABEL_OF = (key) => SKILLS[key].label;
const SOLID_LINES = ['{a}{r}が一番の持ち味だが、まだ武器と呼ぶには足りない', '目につくのは{a}{r}くらいで、今は力を蓄える段階', '{a}{r}を足がかりに、どこまで伸ばせるか'];

function scoutComment(player, baseRankOf) {
  const pick = (lines, part) => lines[textHash(`${player.id}|${part}`) % lines.length];
  const bySkill = [...SKILL_KEYS].sort((a, b) => player.skills[b] - player.skills[a]);
  const [top, second] = bySkill;
  const low = bySkill[bySkill.length - 1];
  const fill = (text, rank, label = '') => text.replace('{r}', rank).replace('{a}', label);
  const lines = [];
  const topRank = rankOf(player.skills[top]);
  if (player.skills[top] >= 55) {
    let line = fill(pick(STRENGTH_LINES[top], 'top'), topRank);
    if (player.skills[second] >= 55) line += `。${LABEL_OF(second)}${rankOf(player.skills[second])}もある`;
    lines.push(line);
  } else lines.push(fill(pick(SOLID_LINES, 'solid'), topRank, LABEL_OF(top)));

  if (player.skills[low] < 42) lines.push(`ただし${fill(WEAK_LINES[low], rankOf(player.skills[low]))}`);

  const talent = Object.keys(TALENT_LINES).sort((a, b) => player.base[b] - player.base[a])[0];
  const { base, age } = player;
  if (age <= 23 && base[talent] >= 58) lines.push(fill(pick(TALENT_LINES[talent], 'talent'), baseRankOf(base[talent])));
  else if (age >= 33) lines.push(`${age}歳なので、今の力がいつ落ち始めるかは覚悟したい`);
  else if (age <= 23) lines.push(`${player.route}の${age}歳だが、素質は高くなく、大きな伸びは読みにくい`);
  else lines.push(`${player.route}の${age}歳。今の能力がそのまま戦力になる`);

  if (base.physical < 41) lines.push(`フィジカル${baseRankOf(base.physical)}は、ケガの心配がある`);
  else if (base.mental >= 73) lines.push(`メンタル${baseRankOf(base.mental)}で、ケガからの復帰にも期待できる`);
  else if (base.physical >= 73) lines.push(`フィジカル${baseRankOf(base.physical)}で、長く働けそう`);
  return `${lines.join('。')}。`;
}
