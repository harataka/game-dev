// トーナメントの結果と、各チームの打線の表示（app.js を先に読み込む）
const tournamentResult = document.getElementById('tournament-result');
const ROUND_NAMES = ['準々決勝', '準決勝', '決勝'];

// イニングごとの得点表
function scoreTable(match) {
  const table = element('table', 'score');
  const length = match.innings[0].length;
  const row = (cells, tag) => {
    const tr = element('tr', '');
    tr.append(...cells.map((text) => element(tag, '', text)));
    return tr;
  };
  table.append(row(['', ...Array.from({ length }, (_, i) => i + 1), '計'], 'th'));
  match.teams.forEach((team, side) => {
    table.append(row([team.name, ...match.innings[side].map((runs) => (runs === null ? '×' : runs)), match.score[side]], 'td'));
  });
  const wrap = element('div', 'score-wrap');
  wrap.append(table);
  return wrap;
}

function matchElement(match) {
  const box = element('div', 'match');
  match.teams.forEach((team, side) => {
    const line = element('div', team === match.winner ? 'side winner' : 'side');
    line.append(element('span', '', team.name), element('span', 'runs', match.score[side]));
    box.append(line);
  });
  const details = element('details', '');
  const extra = match.innings[0].length > 9 ? `（延長${match.innings[0].length}回）` : '';
  details.append(element('summary', '', `スコアを見る${extra}`), scoreTable(match));
  box.append(details);
  return box;
}

function teamElement(team, champion) {
  const details = element('details', 'team');
  details.append(element('summary', '', team === champion ? `${team.name}（優勝）` : team.name));
  team.players.forEach((player, i) => {
    const row = element('div', 'member');
    const title = element('div', '');
    title.append(element('span', '', `${i + 1}. ${player.name}`), element('span', 'meta', metaText(player)));
    const stats = element('div', 'stats');
    stats.append(
      statElement('average', '', 'average', player.average, formatAverage(player.average)),
      statElement('home-runs', '本塁打 ', 'homeRuns', player.homeRuns, player.homeRuns),
      statElement('steals', '盗塁 ', 'steals', player.steals, player.steals),
    );
    row.append(title, stats);
    details.append(row);
  });
  return details;
}

function showTournament({ teams, rounds, champion }) {
  tournamentResult.replaceChildren(element('p', 'champion', `優勝：${champion.name}`));
  // 決勝から順に並べる
  rounds.map((matches, i) => ({ matches, name: ROUND_NAMES[i] })).reverse().forEach(({ matches, name }) => {
    tournamentResult.append(element('h3', '', name), ...matches.map(matchElement));
  });
  tournamentResult.append(element('h3', '', '各チームの打線'), ...teams.map((team) => teamElement(team, champion)));
}

document.getElementById('tournament').addEventListener('click', () => {
  if (dragging) return;
  hideUndo();
  showTournament(playTournament());
  tournamentResult.scrollIntoView({ block: 'start' });
});
