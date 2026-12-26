// 能力値から1年の成績を作る。画面には触れない（abilities.js を先に読み込む）

const SEASON_GAMES = 143;
// 隠しの内部パラメーター。素質から決まる
const stabilityOf = (player) => player.base.mental / 99;   // 安定感：成績のブレを小さくする
const staminaOf = (player) => player.base.physical / 99;   // スタミナ：試合数と、後半の失速

// 打者としての総合力（出場機会と引退の判断に使う）
const battingValue = (s) => 0.4 * s.meet + 0.3 * s.power + 0.15 * s.eye + 0.1 * s.run + 0.05 * s.field;

// 安打以外の四球の割合、打率、本塁打と盗塁（550打席あたり）の、能力から決まる中心の値
const expected = (skills) => ({
  walk: 0.035 + 0.0012 * skills.eye,
  average: 0.157 + 0.0016 * skills.meet + 0.00025 * skills.eye,
  homeRuns: 42 * (skills.power / 99) ** 2.4,
  steals: 48 * (skills.run / 99) ** 3,
});

// 1年の成績。skills はその年の能力
function playSeason(player, skills, age) {
  const stability = stabilityOf(player);
  const stamina = staminaOf(player);
  const tired = 1 - stamina; // 後半の失速
  const center = expected(skills);
  // 力がある選手ほど多く出る。体が弱いと欠場が増える
  const regular = 1 / (1 + Math.exp(-(battingValue(skills) - 39) / 5));
  const health = clamp(0.7 + 0.32 * stamina - Math.max(0, age - 33) * 0.015 + normalRandom(0, 0.09), { min: 0.25, max: 1 });
  const games = Math.round(SEASON_GAMES * clamp((0.12 + 0.88 * regular) * health, { min: 0.03, max: 1 }));
  const plateAppearances = Math.round(games * (1.6 + 2.6 * regular));
  const walks = Math.round(plateAppearances * clamp(center.walk + normalRandom(0, 0.008), { min: 0.02, max: 0.2 }));
  const atBats = plateAppearances - walks;
  // 打率は大きくブレる。打数が少ないほど、安定感が低いほどブレる
  const luck = Math.sqrt(0.1875 / Math.max(30, atBats)) * (1.2 - 0.6 * stability) + 0.008 * (1.3 - stability);
  const trueAverage = clamp(center.average - 0.012 * tired + normalRandom(0, luck), { min: 0.1, max: 0.38 });
  const hits = Math.round(atBats * trueAverage);
  const wave = (sd) => Math.exp(normalRandom(0, sd * (1.4 - 0.8 * stability)));
  const share = plateAppearances / 550;
  const homeRuns = Math.min(hits, 60, Math.round(center.homeRuns * share * (1 - 0.1 * tired) * wave(0.15)));
  const steals = Math.round(center.steals * share * wave(0.2));
  const rbi = Math.round((homeRuns * 1.6 + (hits - homeRuns) * 0.27) * wave(0.1));
  return {
    age, games, plateAppearances, atBats, hits, homeRuns, rbi, steals, walks,
    average: atBats ? hits / atBats : 0,
    onBase: plateAppearances ? (hits + walks) / plateAppearances : 0,
  };
}

// 守備と肩で防ぐ失点（1年、平均的な守備との差）。将来、リーグに組み込むときに使う。今の画面では使わない
const fieldingRunsSaved = (skills, games) => ((skills.field - 50) * 0.2 + (skills.arm - 50) * 0.08) * (games / SEASON_GAMES);

// シーズンの価値。最高シーズンを選ぶのに使う。打てなかった打数は引くので、出場が多いだけでは選ばれない
const seasonValue = (s) => s.hits - 0.2 * s.atBats + 3 * s.homeRuns + 0.5 * (s.rbi + s.walks + s.steals);
