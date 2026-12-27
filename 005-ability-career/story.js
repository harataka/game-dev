// 引退した選手の「野球人生の一文」。画面には触れない（abilities.js、positions.js、season.js、career.js を先に読み込む）
// 1文目は歩み（ルート、守備位置、役割の移り変わり）、2文目は締め。どちらも成績の事実だけから作る

// 線引きはここ
const STORY = {
  slugger: 250,                      // 大砲：通算本塁打
  legend: { years: 18, hits: 2000 }, // レジェンド
  early: 22, late: 28,               // 初めて規定打席に届いた年齢。late は3年目以降に限る
  gapLow: { base: 43, years: 14 },   // 素質5項目の平均がこれ以下なのに、長く活躍
  gapHigh: { base: 57, years: 5 },   // 素質の平均がこれ以上なのに、短命
  craftsman: { years: 8, regular: 3 }, // 1軍に出た年が years 以上で、レギュラーは regular 年未満
};

const ROUTE_FROM = { 高卒: '高校', 大卒: '大学', 社会人: '社会人' };
const FRONTS = [
  (f, path) => `${f.from}から${f.group}として入団し、${path}。`,
  (f, path) => `${f.entryAge}歳で${f.from}からプロ入りした${f.group}は、${path}。`,
  (f, path) => `${f.from}からプロの門をたたいた${f.group}は、${path}。`,
];

// 締め。上ほど珍しく、当てはまる中で一番上のものを使う
const CLOSINGS = [
  { id: 'legendSlugger', when: (f) => f.legend && f.slugger, lines: [
    (f) => `通算${f.hits}安打${f.homeRuns}本塁打、${f.n}年を走り抜けた大砲にしてレジェンドである。`,
    (f) => `${f.homeRuns}本の本塁打と${f.hits}本の安打を残し、大砲は${f.n}年でレジェンドになった。`,
    (f) => `${f.n}年で${f.hits}安打${f.homeRuns}本塁打、大砲の名もレジェンドの名もふさわしい。`] },
  { id: 'legend', when: (f) => f.legend, lines: [
    (f) => `通算${f.hits}安打を積み上げ、${f.n}年を走り抜けたレジェンドである。`,
    (f) => `${f.n}年をかけて${f.hits}本の安打を重ねた、球界のレジェンドだ。`,
    (f) => `積み上げた安打は${f.hits}本、${f.n}年の歩みはレジェンドと呼ぶにふさわしい。`] },
  { id: 'slugger', when: (f) => f.slugger, lines: [
    (f) => `通算${f.homeRuns}本塁打を架けた大砲として、${f.n}年を戦い抜いた。`,
    (f) => `${f.n}年で${f.homeRuns}本のアーチを描いた、堂々たる大砲だった。`,
    (f) => `大砲のひと振りは${f.n}年で${f.homeRuns}度、スタンドに届いた。`] },
  { id: 'comeback', when: (f) => f.powered, lines: [
    (f) => `全休の試練を乗り越え、一皮むけて戻ってきた不屈の${f.n}年だった。`,
    (f) => `ケガに時間を奪われても一皮むけて帰ってきた、不屈の${f.n}年である。`,
    (f) => `離脱を糧に一皮むけた姿が、${f.n}年の野球人生を物語る。`] },
  { id: 'early', when: (f) => f.firstQualified && f.firstQualified.age <= STORY.early, lines: [
    (f) => `${f.firstQualified.age}歳で早くも規定打席に届いた、早咲きの${f.n}年だった。`,
    (f) => `${f.firstQualified.age}歳で規定打席に立った早熟の才が、${f.n}年を駆けた。`,
    (f) => `早咲きの花は${f.firstQualified.age}歳で開き、野球人生は${f.n}年を数えた。`] },
  { id: 'gapLow', when: (f) => f.base <= STORY.gapLow.base && f.n >= STORY.gapLow.years && f.played.length >= 8, lines: [
    (f) => `素質に恵まれたとは言えないながら、${f.n}年を生き抜いた。`,
    (f) => `飛び抜けた素質はなくとも、${f.n}年もの間ユニフォームを着続けた。`,
    (f) => `雑草のようにしぶとく、素質の評価を覆して${f.n}年を戦った。`] },
  { id: 'gapHigh', when: (f) => f.base >= STORY.gapHigh.base && f.n <= STORY.gapHigh.years, lines: [
    (f) => `大きな素質を期待されながら、${f.n}年で静かに球界を去った。`,
    (f) => `恵まれた素質を開ききれないまま、${f.n}年で幕を下ろした。`,
    (f) => `未完の大器という言葉を残し、${f.n}年でグラウンドを後にした。`] },
  { id: 'late', when: (f) => f.firstQualified && f.firstQualified.age >= STORY.late && f.firstQualified.year >= 3, lines: [
    (f) => `${f.firstQualified.age}歳で初めて規定打席に届いた、遅咲きの${f.n}年だった。`,
    (f) => `${f.firstQualified.age}歳でようやく規定打席をつかんだ、遅咲きの苦労人である。`,
    (f) => `遅咲きの花は${f.firstQualified.age}歳で開き、${f.n}年の歩みを彩った。`] },
  { id: 'never', when: (f) => !f.played.length, lines: [
    (f) => `夢の舞台には届かず、${f.n}年でユニフォームを脱いだ。`,
    (f) => `1軍の打席は遠く、${f.n}年の挑戦はここで終わった。`,
    (f) => `1軍に名を刻むことはできなかったが、${f.n}年を野球にかけた。`] },
  { id: 'injuredEnd', when: (f) => f.endedInjured, lines: [
    (f) => `最後はケガとの闘いになり、${f.n}年で幕を下ろした。`,
    (f) => `全休の年を最後に、${f.n}年の野球人生を終えた。`,
    (f) => `復帰の日を迎えることなく、${f.n}年でユニフォームを脱いだ。`] },
  { id: 'returned', when: (f) => f.returned, lines: [
    (f) => `全休の年を越えてグラウンドに戻った、${f.n}年の野球人生だった。`,
    (f) => `長い離脱からも帰ってきた、粘りの${f.n}年である。`,
    (f) => `ケガに泣いた年もあったが、再び試合に立ち、${f.n}年を全うした。`] },
  { id: 'craftsman', when: (f) => f.played.length >= STORY.craftsman.years && f.regular < STORY.craftsman.regular, lines: [
    (f) => `表舞台の脇でチームを支え続けた、${f.n}年の職人である。`,
    (f) => `派手さはなくとも、与えられた役目で${f.n}年を生きた職人だった。`,
    (f) => `主役を陰で支える仕事に徹し、職人は${f.n}年を勤め上げた。`] },
  // 最高の年の看板（本塁打、打率、盗塁、守備）
  { id: 'power', when: (f) => f.best.homeRuns >= 20, lines: [
    (f) => `${f.best.age}歳の年に放った${f.best.homeRuns}本塁打が光る、${f.n}年だった。`,
    (f) => `${f.best.age}歳で${f.best.homeRuns}本塁打を放った長打力を、${f.n}年の記憶に残した。`,
    (f) => `${f.n}年の頂は、${f.best.homeRuns}本塁打を架けた${f.best.age}歳の年だった。`] },
  { id: 'contact', when: (f) => f.best.plateAppearances >= QUALIFIED_PA && Math.round(f.best.average * 1000) >= 300, lines: [
    (f) => `${f.best.age}歳で打率${storyRate(f.best.average)}を記録した巧打が、${f.n}年の誇りだ。`,
    (f) => `${f.n}年の頂は、打率${storyRate(f.best.average)}を残した${f.best.age}歳の年だった。`,
    (f) => `${f.best.age}歳の打率${storyRate(f.best.average)}が、${f.n}年の野球人生を照らす。`] },
  { id: 'speed', when: (f) => f.best.steals >= 25, lines: [
    (f) => `${f.best.age}歳で${f.best.steals}盗塁を決めた俊足が、${f.n}年の代名詞だった。`,
    (f) => `${f.n}年の記憶には、${f.best.steals}盗塁を刻んだ${f.best.age}歳の脚がある。`,
    (f) => `塁を駆けた${f.best.age}歳の${f.best.steals}盗塁が、${f.n}年を象徴する。`] },
  { id: 'glove', when: (f) => f.played.length && f.best.skills.field >= 75, lines: [
    (f) => `名手と呼べる守備を武器に、${f.n}年を戦った。`,
    (f) => `磨き上げた守備が、${f.n}年の野球人生を支えた。`,
    (f) => `打球を追う姿を印象に残し、${f.n}年で区切りをつけた。`] },
  { id: 'main', when: (f) => f.regular >= 5, lines: [
    (f) => `${f.best.age}歳を頂点に、主力として${f.n}年を刻んだ。`,
    (f) => `レギュラーを${f.regular}年務めた、頼れる${f.n}年だった。`,
    (f) => `${f.n}年のうち${f.regular}年をレギュラーで過ごし、チームの土台になった。`] },
  { id: 'short', when: (f) => f.n <= 4, lines: [
    (f) => `${f.n}年という短い挑戦だったが、確かに爪痕を残した。`,
    (f) => `${f.n}年で区切りをつけ、次の道へ歩き出した。`,
    (f) => `プロでの日々は${f.n}年、短くも濃い時間だった。`] },
  { id: 'plain', when: () => true, lines: [
    (f) => `自分の持ち場で戦い抜き、${f.n}年で区切りをつけた。`,
    (f) => `${f.n}年の野球人生は、静かに幕を下ろした。`,
    (f) => `一年一年を積み重ね、${f.n}年を歩ききった。`] },
];

const storyRate = (value) => value.toFixed(3).replace(/^0/, '');

// 文の材料になる事実
function storyFacts(player) {
  const { years } = player;
  const last = years[years.length - 1];
  const played = years.filter((s) => s.games > 0);
  const homeRuns = sumOf(years, 'homeRuns');
  const hits = sumOf(years, 'hits');
  const first = years.findIndex((s) => s.plateAppearances >= QUALIFIED_PA);
  // 全休の後に、また1軍の試合に出たか。powered は、その中でパワーアップした場合
  const hurtAt = years.findIndex((s) => s.role === 'injured');
  const returned = hurtAt >= 0 && years.slice(hurtAt).some((s) => s.games > 0);
  const powerAt = years.findIndex((s) => s.comeback);
  return {
    from: ROUTE_FROM[player.route], group: player.group, entryAge: player.entryAge,
    n: years.length, played, hits, homeRuns,
    regular: years.filter((s) => s.role === 'regular').length,
    legend: years.length >= STORY.legend.years && hits >= STORY.legend.hits,
    slugger: homeRuns >= STORY.slugger,
    base: BASE_KEYS.reduce((sum, key) => sum + player.base[key], 0) / BASE_KEYS.length,
    firstQualified: first < 0 ? null : { age: years[first].age, year: first + 1 },
    returned,
    powered: powerAt >= 0 && years.slice(powerAt).some((s) => s.games > 0),
    endedInjured: last.role === 'injured',
    best: bestYear(years),
  };
}

const oneOf = (list) => list[Math.floor(Math.random() * list.length)];

// 守備位置の歩み。1軍で2年以上守った場所だけを、初めて守った順に数える
function positionPath(f) {
  const count = new Map();
  for (const s of f.played) if (s.position) count.set(s.position, (count.get(s.position) || 0) + 1);
  const list = [...count].filter(([, n]) => n >= 2).map(([id]) => id);
  if (!list.length) return '';
  const label = (id) => POSITIONS_005[id].label;
  const [from, to] = [list[0], list[list.length - 1]];
  if (from === to) {
    if (from === 'C') return '';
    return from === 'DH' ? '指名打者として打撃に専念し、' : `${label(from)}を主な持ち場に、`;
  }
  // 行き来した場合は、順番を言わない
  if (to !== f.played[f.played.length - 1].position) return `${label(from)}や${label(to)}を守り、`;
  return from === 'C' ? `のちに${label(to)}へ回り、` : `${label(from)}から${label(to)}へと持ち場を移し、`;
}

// 役割の移り変わり
function rolePath(f) {
  if (!f.played.length) return oneOf(['1軍の舞台を目指した', '1軍昇格を目標に汗を流した']);
  const lastRole = f.played[f.played.length - 1].role;
  const special = ['pinch', 'defense', 'runner']
    .map((id) => [id, f.played.filter((s) => s.role === id).length])
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  if (f.regular >= 3) {
    if (ROLES[lastRole].need) {
      const role = ROLES[lastRole].label;
      return oneOf([`レギュラーを経て、晩年は${role}に活路を見出した`, `主力を務めたのち、晩年は${role}として働いた`]);
    }
    if (lastRole === 'bench') return oneOf(['レギュラーを務めた後、晩年は控えに回った', '主力の時期を経て、晩年は控えからチームを支えた', '一度はつかんだ定位置を、晩年は後進に譲った']);
    return f.regular >= 8 ? oneOf(['長くレギュラーを張った', '長年にわたり定位置を守った'])
      : oneOf(['レギュラーの座をつかんだ', '定位置を勝ち取った']);
  }
  if (f.regular) return special ? `一時はレギュラーもつかみ、${ROLES[special].label}でも働いた` : oneOf(['一時はレギュラーもつかんだ', '定位置に手をかけた時期もあった']);
  if (special) return oneOf([`${ROLES[special].label}で出番をつかんだ`, `${ROLES[special].label}という仕事場を得た`]);
  return oneOf(['控えとして出番を待った', '控えの立場から出番をうかがった']);
}

// previous は直前に作った文の型。同じ言い出し、同じ締めを続けない
function writeStory(player, previous = {}) {
  const f = storyFacts(player);
  const pick = (count, avoid) => {
    const choices = [...Array(count).keys()].filter((i) => i !== avoid);
    return choices[Math.floor(Math.random() * choices.length)];
  };
  const front = pick(FRONTS.length, previous.front);
  const closing = CLOSINGS.find((c) => c.when(f));
  const line = pick(closing.lines.length, previous.closing === closing.id ? previous.line : undefined);
  const path = f.played.length ? positionPath(f) + rolePath(f) : rolePath(f);
  return { text: FRONTS[front](f, path) + closing.lines[line](f), front, closing: closing.id, line };
}
