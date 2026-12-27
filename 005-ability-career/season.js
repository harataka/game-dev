// 能力値から1年の成績を作る。画面には触れない（abilities.js と positions.js を先に読み込む）

const SEASON_GAMES = 143;
// 出番の競争。レギュラー級でも、打撃の総合力が center を大きく超えないと、出場が floor 割まで減る
const COMPETITION = { center: 56, width: 5, floor: 0.45 };
const STARTER_GAMES = 80; // これより少ない年は、レギュラーと呼ばず控えにする
// 一芸のない選手は、打撃の総合力が line に届くまで1軍に出られない。noise は首脳陣の見立ての揺れ
// 上がりたての控えは出番が少なく、line から full 上回ると本来の出番になる
const FIRST_TEAM = { line: 40, noise: 2, full: 12 };
// 不振のレギュラーは途中で外される。打率が line を下回った分だけ出場が減る（1分につき1割、最大で floor 割まで）
const SLUMP = { line: 0.22, perPoint: 10, floor: 0.45 };
// 隠しの内部パラメーター。素質から決まる
const stabilityOf = (player) => player.base.mental / 99;   // 安定感：成績のブレを小さくする
const staminaOf = (player) => player.base.physical / 99;   // スタミナ：試合数と、後半の失速

// 打者としての総合力（出場機会と引退の判断に使う）
const battingValue = (s) => 0.4 * s.meet + 0.3 * s.power + 0.15 * s.eye + 0.1 * s.run + 0.05 * s.field;

// 役割。打撃でレギュラーになれなくても、一芸があれば専門家として残れる
// score がその線（need）以上なら務まる。games は出場試合の目安、pa は1試合あたりの打席、until は起用される年齢の目安
// 打撃の総合力がこの線以上ならレギュラー。一芸がある選手は specialist の線を超えないと、専門の役割に回る
const REGULAR_LINE = { plain: 39, specialist: 46 };
const ROLES = {
  regular: { label: 'レギュラー', short: '主' },
  pinch: { label: '代打', short: '打', need: 62, games: 80, pa: 1.1, until: 37, score: (s) => (battingValue(s) >= 36 ? Math.max(s.meet, s.eye) : 0) },
  defense: { label: '守備固め', short: '守', need: 62, games: 100, pa: 1.2, until: 35, score: (s) => 0.7 * s.field + 0.3 * s.arm },
  runner: { label: '代走', short: '走', need: 70, games: 85, pa: 0.4, until: 33, score: (s) => s.run },
  bench: { label: '控え', short: '控' },
  farm: { label: '2軍', short: '2軍' },
  injured: { label: 'ケガで全休', short: '傷' },
};

// その能力で務まる専門の役割（線を大きく超える順）
const specialtiesOf = (skills) => ['pinch', 'defense', 'runner']
  .filter((id) => ROLES[id].score(skills) >= ROLES[id].need)
  .sort((a, b) => (ROLES[b].score(skills) - ROLES[b].need) - (ROLES[a].score(skills) - ROLES[a].need));

// いちばん得意な専門の役割（なければ undefined）
const specialtyOf = (skills) => specialtiesOf(skills)[0];

// value は、守備位置の分を差し引いた打撃の総合力
function roleOf(skills, value) {
  const special = specialtyOf(skills);
  if (value >= REGULAR_LINE[special ? 'specialist' : 'plain']) return 'regular';
  return special || 'bench';
}

// 安打以外の四球の割合、打率、本塁打と盗塁（550打席あたり）の、能力から決まる中心の値
const expected = (skills) => ({
  walk: 0.035 + 0.0012 * skills.eye,
  // 打率は、足が速いほど内野安打のぶん少し上がる（走力50が基準）
  average: 0.135 + 0.0016 * skills.meet + 0.00025 * skills.eye + 0.0002 * (skills.run - 50),
  homeRuns: 42 * (skills.power / 99) ** 2.4,
  steals: 48 * (skills.run / 99) ** 3,
});

// 出場がない年（2軍、ケガで全休）の成績
const blankSeason = (age, position, role) => ({ age, position, role, games: 0, plateAppearances: 0, atBats: 0, hits: 0, homeRuns: 0, rbi: 0, steals: 0, walks: 0, average: 0, onBase: 0 });

// 1年の成績。skills はその年の能力
function playSeason(player, skills, age, position) {
  const value = battingValue(skills) - offsetOf(position);
  const stability = stabilityOf(player);
  const stamina = staminaOf(player);
  const tired = 1 - stamina; // 後半の失速
  const center = expected(skills);
  // 力がある選手ほど多く出る。体が弱いと欠場が増える
  const regular = 1 / (1 + Math.exp(-(value - 39) / 5));
  const health = clamp(0.7 + 0.32 * stamina - Math.max(0, age - 33) * 0.015 + normalRandom(0, 0.09), { min: 0.25, max: 1 });
  let role = roleOf(skills, value);
  const power = value + normalRandom(0, FIRST_TEAM.noise);
  if (role === 'bench' && power < FIRST_TEAM.line) {
    return blankSeason(age, position, 'farm');
  }
  const ramp = role === 'bench' ? clamp(0.2 + (power - FIRST_TEAM.line) / FIRST_TEAM.full, { min: 0.2, max: 1 }) : 1;
  const { center: rival, width, floor } = COMPETITION;
  const playShare = floor + (1 - floor) / (1 + Math.exp(-(value - rival) / width));
  const special = ROLES[role].need ? ROLES[role] : null;
  const rest = POSITIONS_005[position]?.games || 1; // 捕手は休みが多い
  const games = special ? Math.round(clamp(special.games * health * Math.exp(normalRandom(0, 0.15)), { min: 10, max: SEASON_GAMES }))
    : Math.round(SEASON_GAMES * clamp((0.12 + 0.88 * regular) * health * (role === 'regular' ? playShare : ramp) * rest, { min: 0.01, max: 1 }));
  if (role === 'regular' && games < STARTER_GAMES) role = 'bench';
  const plateAppearances = Math.round(games * (special ? special.pa : 1.6 + 2.6 * regular));
  const walks = Math.round(plateAppearances * clamp(center.walk + normalRandom(0, 0.008), { min: 0.02, max: 0.2 }));
  const atBats = plateAppearances - walks;
  // 打率は大きくブレる。打数が少ないほど、安定感が低いほどブレる
  const luck = Math.sqrt(0.1875 / Math.max(30, atBats)) * (1.2 - 0.6 * stability) + 0.008 * (1.3 - stability);
  const clutch = role === 'pinch' ? 0.008 : 0; // 代打の切り札は勝負強い
  const trueAverage = clamp(center.average + clutch - 0.012 * tired + normalRandom(0, luck), { min: 0.1, max: 0.38 });
  const hits = Math.round(atBats * trueAverage);
  const wave = (sd) => Math.exp(normalRandom(0, sd * (1.4 - 0.8 * stability)));
  const share = plateAppearances / 550;
  const homeRuns = Math.min(hits, 60, Math.round(center.homeRuns * share * (1 - 0.1 * tired) * wave(0.15)));
  // 代走は打席がなくても走る
  const steals = Math.round(center.steals * (role === 'runner' ? games / SEASON_GAMES : share) * wave(0.2));
  const rbi = Math.round((homeRuns * 1.6 + (hits - homeRuns) * 0.27) * wave(0.1));
  const season = {
    age, position, role, games, plateAppearances, atBats, hits, homeRuns, rbi, steals, walks,
    average: atBats ? hits / atBats : 0,
    onBase: plateAppearances ? (hits + walks) / plateAppearances : 0,
  };
  const result = role === 'regular' ? benchForSlump(season) : season;
  // レギュラー級でも出番が足りない年は、一芸があれば、控えではなく専門の役割として数える（成績は変えない）
  if (result.role === 'bench') result.role = specialtyOf(skills) || 'bench';
  return result;
}

// 不振の年は、出場も成績の数も減らす（打率と出塁率は変えない）
function benchForSlump(season) {
  const keep = clamp(1 - (SLUMP.line - season.average) * SLUMP.perPoint, { min: SLUMP.floor, max: 1 });
  if (keep === 1) return season;
  for (const key of ['games', 'plateAppearances', 'atBats', 'hits', 'homeRuns', 'rbi', 'steals', 'walks']) {
    season[key] = Math.round(season[key] * keep);
  }
  season.average = season.atBats ? season.hits / season.atBats : 0;
  season.onBase = season.plateAppearances ? (season.hits + season.walks) / season.plateAppearances : 0;
  if (season.games < STARTER_GAMES) season.role = 'bench';
  return season;
}

// 守備と肩で防ぐ失点（1年、平均的な守備との差）。将来、リーグに組み込むときに使う。今の画面では使わない
const fieldingRunsSaved = (skills, games) => ((skills.field - 50) * 0.2 + (skills.arm - 50) * 0.08) * (games / SEASON_GAMES);

// シーズンの価値。最高シーズンを選ぶのに使う。打てなかった打数は引くので、出場が多いだけでは選ばれない
const seasonValue = (s) => s.hits - 0.2 * s.atBats + 3 * s.homeRuns + 0.5 * (s.rbi + s.walks + s.steals);
