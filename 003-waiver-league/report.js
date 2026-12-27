// 順位表と、守備位置ごとの強さの表示（app.js の部品を使う。呼ばれるのは app.js を読み込んだ後）

// rows は { rank, row } の一覧（row が null なら省略の印）。tags を付けると他チームの方針も出す
function standingsTable(rows, tags = false) {
  const table = element('table', '');
  const line = (cells, className, tag = 'td') => {
    const tr = element('tr', className);
    tr.append(...cells.map((text) => element(tag, '', text)));
    return tr;
  };
  table.append(line(['順位', 'チーム', '勝', '敗', '得失点'], '', 'th'));
  for (const { rank, row } of rows) {
    if (!row) {
      table.append(line(['', '⋮', '', '', ''], 'gap'));
      continue;
    }
    const team = career.teams[row.id];
    const tr = line([rank, team.name, row.wins, row.losses, signed(row.runsFor - row.runsAgainst)], row.id === OWN ? 'own' : '');
    if (tags && row.id !== OWN) tr.children[1].append(characterElement(team));
    table.append(tr);
  }
  return table;
}

const ranked = (standings) => standings.map((row, i) => ({ rank: i + 1, row }));

// 上位5チーム、下位5チーム、自チームだけの要約
function standingsSummary(standings) {
  const all = ranked(standings);
  const shown = all.filter(({ rank, row }) => rank <= 5 || rank > all.length - 5 || row.id === OWN);
  const rows = shown.flatMap((entry, i) => (i && entry.rank > shown[i - 1].rank + 1 ? [{ row: null }, entry] : [entry]));
  return standingsTable(rows);
}

// 過去の年度の順位表。開いたときに表を作る
function pastStandingsElement() {
  const box = element('details', '');
  box.append(element('summary', '', '過去の年度の順位表'));
  let missing = false;
  for (const record of career.history.slice(0, -1).reverse()) {
    if (!record.standings) {
      missing = true;
      continue;
    }
    const year = element('details', 'past-year');
    year.append(element('summary', '', `${record.year}年目（あなたは${record.rank}位・優勝 ${record.champion}）`));
    year.addEventListener('toggle', () => {
      if (year.open && year.children.length === 1) year.append(standingsTable(ranked(record.standings)));
    });
    box.append(year);
  }
  if (missing) box.append(element('p', 'note', 'この表示が入る前の年の順位表は、残っていません'));
  return box;
}

// 守備位置ごとの、自チームの選手のリーグ内順位。弱い順に並べる
const STRONG_RANK = 10;
const WEAK_RANK = 23;

function positionRanks() {
  return POSITIONS.map((position) => {
    const player = playerAt(career.teams[OWN], position);
    // 引退する選手は比べる相手から外す
    const rank = 1 + career.teams.slice(1).map((team) => playerAt(team, position))
      .filter((p) => !p.retiring && overallScore(p) > overallScore(player)).length;
    return { position, player, rank };
  }).sort((a, b) => Boolean(b.player.retiring) - Boolean(a.player.retiring) || b.rank - a.rank);
}

function renderStrength() {
  const box = byId('strength');
  const table = element('table', 'strength');
  const head = element('tr', '');
  head.append(...['守備', '選手', 'リーグ内', '判定'].map((text) => element('th', '', text)));
  table.append(head);
  for (const { position, player, rank } of positionRanks()) {
    const [label, className] = player.retiring ? ['引退・要補強', 'weak']
      : rank >= WEAK_RANK ? ['弱い', 'weak'] : rank <= STRONG_RANK ? ['強い', 'strong'] : ['ふつう', ''];
    const tr = element('tr', '');
    tr.append(
      element('td', '', position),
      element('td', '', `${player.name}（${player.age}歳）`),
      element('td', '', player.retiring ? '—' : `${rank}位/${LEAGUE.teams}`),
      element('td', className, label),
    );
    table.append(tr);
  }
  box.replaceChildren(
    element('h2', '', 'ポジション別の強さ'),
    element('p', 'note', '同じ守備位置の選手を32チームで比べた順位です。弱い順（補強したい順）に並んでいます'),
    table,
  );
}
