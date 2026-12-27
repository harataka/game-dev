// 003 の新人につけるスカウトのひと言。画面には触れず、文を返すだけ（002 の lineup.js、004 の lifecycle.js を先に読み込む）
// 1文目は素質の武器、2文目は今の成績の特徴（画面の数字から分かること）、3文目はスカウトの見立て
// 文は名前から決めるので、同じ選手はいつ開いても同じ文になる

const TOOL_LINES = {
  power: ['打球の飛び方が違う', 'スイングの速さは目を引く', '芯に当たれば軽々とスタンドへ運ぶ', '中軸を任せたくなる体格だ', '引っ張った打球の角度がいい', '逆方向にも大きいのが打てる', 'フルスイングを貫ける胆力がある'],
  speed: ['一塁到達の速さは抜けている', '塁に出れば投手が落ち着かない', '走り出しの一歩目がいい', '内野安打をもぎ取る脚がある', '次の塁を狙う意識が高い', '足だけで球場が沸く', '盗塁の間合いをつかむのがうまい'],
  contact: ['バットの芯に当てる技術が高い', '左右に打ち分けられる', '追い込まれてもしぶとい', '球に逆らわない打撃ができる', 'ミート力は即戦力の匂いがする', '低めを拾うのがうまい', '速い球に差し込まれない'],
  eye: ['ボール球に手を出さない', '四球を選んで塁に出られる', '打席で粘って球数を投げさせる', '球の見極めが年齢以上に大人びている', '自分の狙い球を待てる', '際どい球をすっと見送る'],
  none: ['飛び抜けた武器はまだ見えない', '全体にこぢんまりとまとまっている', '練習熱心さは関係者の折り紙付き', '派手さはないが動きに癖がない', '何を伸ばすかはこれからの選手', 'これという看板がまだない', '声がよく出て、目立つのはそこから', '打撃フォームは固まりきっていない'],
};
const RANK_LINES = {
  average: (rank, p) => `打率${p.average.toFixed(3).replace(/^0/, '')}は今年の新人で${rank}位`,
  homeRuns: (rank, p) => `${p.homeRuns}本塁打は今年の新人で${rank}位`,
  steals: (rank, p) => `${p.steals}盗塁は今年の新人で${rank}位`,
};
const STAT_LINES = [
  { when: (p) => p.average < 0.21, lines: ['今の打撃は確実性が大きな課題', '変化球への対応はまだこれから', '今は打率が追いつかない'] },
  { when: (p) => p.homeRuns >= 10 && p.average < 0.25, lines: ['当たれば飛ぶが、粗さも残る', '長打と引き換えに空振りも多い'] },
  { when: (p) => p.homeRuns <= 2 && p.steals >= 10, lines: ['長打は捨てて足でかき回す型', '非力だが、転がせば面白い'] },
  { when: (p) => p.homeRuns <= 2, lines: ['長打はあまり期待できない', '打球はまだ外野の頭を越えにくい', 'つなぎ役が似合う打撃'] },
  { when: (p) => p.steals <= 1, lines: ['走塁で稼ぐ選手ではない', '足はあまり速くない'] },
  { when: (p) => p.average >= 0.25, lines: ['打撃の形はできている', 'プロの球にも振り負けなさそうだ', '打席で慌てないのがいい'] },
  { when: () => true, lines: ['数字はまだ平凡', '走攻とも並の水準にある', '一軍の球に慣れる時間は要る', '突出はしないが穴も少ない'] },
];
const ROUTE_WORDS = { highschool: '高校出', college: '大学出', society: '社会人出' };
const VIEW_LINES = {
  finished: ['体はもう出来上がっていて、上積みは小さそう', '今が売り時で、大化けは望みにくい', '完成度で勝負する選手になる', '{route}らしい完成度だが、伸びしろは狭い'],
  big: ['今は力不足でも、体ができれば化ける', '数年預ければ別人になるかもしれない', '素材の大きさは一級で、時間はかかる', '我慢して使う覚悟があれば面白い'],
  some: ['まだ伸びる余地を残す', '鍛えればもう一段上がれる', '経験を積めば数字はついてくる', '{route}だが、伸びる余白はある'],
  ready: ['すぐ一軍で使える', '春から出番を与えてもいい', '今の力をそのまま出せる', '{route}の即戦力という評価'],
};
const TIMING_LINES = {
  early: ['早くに花開くタイプと見る', '数年で一気に来る可能性', '若いうちが勝負になりそうだ'],
  normal: ['順当な成長曲線を描きそうだ', '中堅の頃に主力という青写真', '一歩ずつ上がる型に見える'],
  late: ['花開くのは少し先か', '晩成の気配がある', '30歳前後で本領という読み'],
};

function textHash(text) {
  let hash = 2166136261;
  for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0), 16777619) >>> 0;
  return Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
}
const pickLine = (lines, player, part) => lines[textHash(`${player.name}|${part}`) % lines.length];

// pool はその年の新人全員（指名済みも含める。順位が途中で変わらないように）
function rookieComment(player, pool) {
  const { talent, growth, scout } = player.life;
  const tool = talent.homeRuns >= 15 ? 'power' : talent.steals >= 15 ? 'speed'
    : talent.average >= 0.27 ? 'contact' : talent.eye >= 1 ? 'eye' : 'none';
  // 8位以内の数字があれば一番順位の高いものを、なければ成績の特徴を書く
  const ranks = Object.keys(RANK_LINES)
    .map((key) => ({ key, rank: 1 + pool.filter((p) => p[key] > player[key]).length }))
    .sort((a, b) => a.rank - b.rank);
  const feature = ranks[0].rank <= 8 ? RANK_LINES[ranks[0].key](ranks[0].rank, player)
    : pickLine(STAT_LINES.find((s) => s.when(player)).lines, player, 'stat');
  const room = scout.peakScore - strengthAt(talent, growth, player.age);
  const finished = player.age >= scout.peakAge;
  let view = pickLine(VIEW_LINES[finished ? 'finished' : room > 2 ? 'big' : room > 0.8 ? 'some' : 'ready'], player, 'view')
    .replace('{route}', ROUTE_WORDS[player.route]);
  if (!finished) view += `。${pickLine(TIMING_LINES[scout.peakAge <= 24 ? 'early' : scout.peakAge <= 28 ? 'normal' : 'late'], player, 'timing')}`;
  return `${pickLine(TOOL_LINES[tool], player, 'tool')}。${feature}。${view}。`;
}
