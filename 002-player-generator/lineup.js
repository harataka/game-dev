// 打順の自動編成。画面には触れず、選手配列を受け取って並び替えた新しい配列を返すだけ

// 各成績が平均からどれだけ離れているかを、同じものさし（偏差）にそろえる
const contactScore = (p) => (p.average - 0.250) / 0.030;
const powerScore = (p) => (p.homeRuns - 10) / 8;
const speedScore = (p) => (p.steals - 7) / 7;

// 総合力：打率と本塁打を重視し、盗塁は控えめに数える
const overallScore = (p) => contactScore(p) + powerScore(p) + speedScore(p) * 0.3;

// 王道の打順理論で並べる。players は9人（元の配列は変更しない）
function autoLineup(players) {
  const rest = [...players];
  // 残っている中から、score が最も高い選手を取り出す（同点なら総合力で決める）
  const take = (score) => {
    const best = rest.reduce((a, b) => ((score(b) - score(a) || overallScore(b) - overallScore(a)) > 0 ? b : a));
    rest.splice(rest.indexOf(best), 1);
    return best;
  };

  // 役割がはっきりした打順から先に決める
  const fourth = take((p) => p.homeRuns);
  const third = take(overallScore);
  const first = take((p) => contactScore(p) + speedScore(p));
  const second = take((p) => p.average);
  const fifth = take(powerScore);
  const sixth = take(powerScore);
  const bottom = rest.sort((a, b) => overallScore(b) - overallScore(a)); // 9番が最も弱く、8番、7番の順に強くなる

  return [first, second, third, fourth, fifth, sixth, ...bottom];
}
