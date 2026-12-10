const analyticsChoices = {left:'', right:'', question:0, pollEpisode:''};
let analyticsUnlockTimer;

function analyticsSources() {
  const rounds = publishedRounds().slice().reverse();
  const sources = new Map([
    ['live', 'Overall', 'combined'],
    ['live-draft', 'Draft', 'draftWeekly'],
    ['live-predictions', 'Predictions', 'weekly']
  ].map(([id, name, field]) => [id, {name:'Live league · ' + name, episodes:rounds.map(round => ({
    number:round.episode, title:round.title, polls:round.polls, deadline:round.deadline,
    scores:Object.fromEntries(round[field].map(row => [row.name, row.points])),
    links:Object.fromEntries(round[field].map(row => [row.name, '#standings/team/' + encodeURIComponent(row.name)]))
  }))}]));
  for (const [id, track] of Object.entries(seasonArchive?.tracks ?? {})) {
    const numbers = Object.keys(seasonArchive.episodes).map(Number).filter(number =>
      id !== 'original' || track.teams.some(team => Object.hasOwn(team.scores, number)));
    sources.set(id, {name:'Season 51 · ' + track.label, episodes:numbers.map(number => ({
      number, polls:seasonArchive.polls?.[number],
      scores:Object.fromEntries(track.teams.filter(team => Object.hasOwn(team.scores, number)).map(team =>
        [team.id, team.scores[number]])),
      names:Object.fromEntries(track.teams.map(team => [team.id, team.name])),
      links:Object.fromEntries(track.teams.map(team => [team.id, '#standings/archive/' + id + '/' + team.id]))
    }))});
  }
  return sources;
}

function rankedScores(scores) {
  const rows = [...scores].sort((a, b) => b[1] - a[1]);
  const ranks = new Map();
  let rank = 0;
  rows.forEach(([id, points], index) => {
    if (index === 0 || rows[index - 1][1] !== points) rank = index + 1;
    ranks.set(id, rank);
  });
  return ranks;
}

function ranksThrough(episodes, selected) {
  const totals = new Map();
  let before = new Map();
  for (const episode of episodes) {
    if (episode.number > selected) break;
    if (episode.number === selected) before = rankedScores(totals);
    for (const [id, points] of Object.entries(episode.scores)) totals.set(id, (totals.get(id) ?? 0) + points);
  }
  return {before, after:rankedScores(totals)};
}

function direction(before, after) {
  if (before == null) return 'New';
  const change = before - after;
  if (change > 0) return 'Up ' + change;
  if (change < 0) return 'Down ' + Math.abs(change);
  return 'No change';
}

function episodeMovement(episodes, episode) {
  const entries = Object.entries(episode.scores);
  const {before, after} = ranksThrough(episodes, episode.number);
  const byName = episode.names ?? {};
  const name = id => byName[id] ?? id;
  const leaders = rankedScores(entries);
  const winner = [...leaders].find(([, rank]) => rank === 1)[0];
  const winners = [...leaders].filter(([, rank]) => rank === 1).length;
  const changes = [...after].filter(([id]) => before.has(id))
    .map(([id, rank]) => [id, before.get(id) - rank]);
  const rising = changes.filter(([, change]) => change > 0).sort((a, b) => b[1] - a[1]);
  const falling = changes.filter(([, change]) => change < 0).sort((a, b) => a[1] - b[1]);
  function highlight(title, moves, tone) {
    if (!moves.length) return '';
    const [id, move] = moves[0];
    const tied = moves.filter(([, change]) => change === move).length;
    return '<div class="analytics-highlight ' + tone + '"><p>' + title + '</p><strong>' +
      (move > 0 ? '↑ ' : '↓ ') + Math.abs(move) + '</strong><span>' + escapeHTML(name(id)) +
      (tied > 1 ? ' +' + (tied - 1) + ' tied' : '') + '</span></div>';
  }
  const everyone = [...after].sort((a, b) => a[1] - b[1] ||
    (byName[a[0]] ?? a[0]).localeCompare(byName[b[0]] ?? b[0]));
  return '<section class="analytics-highlights" aria-label="Episode highlights"><div class="analytics-highlight gold"><p>Episode high score</p><strong>' +
    entries.find(([id]) => id === winner)[1] + ' <small>pts</small></strong><span>' +
    escapeHTML(name(winner)) + (winners > 1 ? ' +' + (winners - 1) + ' tied' : '') +
    '</span></div>' + highlight('Biggest climb', rising, 'seafoam') +
    highlight('Biggest drop', falling, 'coral') + '</section>' +
    '<section class="analytics-body"><h2>Standings after Episode ' + episode.number +
    '</h2><div class="table-wrap"><table class="movement-table"><thead><tr>' +
    '<th scope="col">Rank</th><th scope="col">Player or team</th><th scope="col">Episode pts</th>' +
    '<th scope="col">Change</th></tr></thead><tbody>' +
    everyone.map(([id, rank]) => '<tr><td>' + rank + '</td><td>' +
      (Object.hasOwn(episode.links, id) ? '<a href="' + escapeHTML(episode.links[id]) + '">' + escapeHTML(byName[id] ?? id) + '</a>' :
        escapeHTML(byName[id] ?? id)) + '</td><td>' + (Object.hasOwn(episode.scores, id) ?
        signedPoints(episode.scores[id]) : '—') + '</td><td><span class="rank-change' +
        (before.get(id) > rank ? ' up' : before.get(id) < rank ? ' down' : '') + '">' +
      direction(before.get(id), rank) + '</span></td></tr>').join('') + '</tbody></table></div></section>';
}

function scoreCompare(episodes, episode, chooser) {
  const entries = new Map(episodes.flatMap(item => Object.keys(item.scores)
    .map(id => [id, item.names?.[id] ?? id])));
  if (entries.size < 2) return '<section class="panel"><h2>Head-to-head</h2>' +
    '<p>Compare two players once at least two have scored.</p></section>';
  const names = [...entries].sort((a, b) => a[1].localeCompare(b[1]));
  const preferred = chooser.startsWith('live') && entries.has(state.name) ? state.name : '';
  const left = entries.has(analyticsChoices.left) ? analyticsChoices.left : preferred || names[0][0];
  const other = names.filter(([id]) => id !== left);
  const right = entries.has(analyticsChoices.right) && analyticsChoices.right !== left ?
    analyticsChoices.right : other[0][0];
  const available = episodes.filter(item => Object.hasOwn(item.scores, left) || Object.hasOwn(item.scores, right));
  const pointsIn = (item, id) => Object.hasOwn(item.scores, id) ? item.scores[id] : null;
  const max = Math.max(1, ...available.flatMap(item => [Math.abs(pointsIn(item, left)), Math.abs(pointsIn(item, right))]));
  const {before, after} = ranksThrough(episodes, episode.number);
  const summary = [left, right].map((id, index) => {
    const rank = after.get(id);
    const score = Object.hasOwn(episode.scores, id) ? signedPoints(episode.scores[id]) : 'No episode score';
    return '<div class="' + (index === 0 ? 'gold' : 'seafoam') + '"><dt>' +
      escapeHTML(entries.get(id)) + '</dt><dd>' + score +
      (rank ? ' · Rank ' + rank + ' · ' + direction(before.get(id), rank) : '') + '</dd></div>';
  }).join('');
  const bar = (points, accent, name) => '<div class="compare-bar"><span>' + escapeHTML(name) + '</span>' +
    '<span class="bar-track" aria-hidden="true"><i class="' + accent + (points < 0 ? ' negative' : '') +
    '" style="--fill:' + (Math.abs(points ?? 0) / max * 100).toFixed(2) + '%"></i></span>' +
    '<b>' + (points == null ? '—' : signedPoints(points)) + '</b></div>';
  const chart = item => '<div class="compare-episode"><h3>Episode ' + item.number + '</h3>' +
    bar(pointsIn(item, left), 'first', entries.get(left)) +
    bar(pointsIn(item, right), 'second', entries.get(right)) + '</div>';
  const otherEpisodes = available.filter(item => item.number !== episode.number);
  return '<section class="analytics-body"><form id="analytics-compare" class="analytics-fields">' +
    field('Player or team', select('left', names, left)) +
    field('Compare with', select('right', other, right)) + '</form>' +
    '<dl class="compare-summary">' + summary + '</dl>' + chart(episode) +
    (otherEpisodes.length ? '<details class="season-compare"><summary>Compare other episodes</summary>' +
      otherEpisodes.map(chart).join('') + '</details>' : '') + '</section>';
}

function pollChart(polls, key) {
  if (analyticsChoices.pollEpisode !== key) {
    analyticsChoices.pollEpisode = key;
    const immunity = polls.findIndex(poll => /win individual immunity/i.test(poll.prompt));
    analyticsChoices.question = Math.max(0, immunity);
  }
  const poll = polls[analyticsChoices.question] ?? polls[0];
  const percent = count => new Intl.NumberFormat(undefined, {
    style:'percent', maximumFractionDigits:1
  }).format(count / poll.total);
  return '<section class="analytics-body poll-chart"><form id="analytics-question">' +
    field('Question', select('question', polls.map((item, index) => [index,
      item.prompt.replace(/\s*\(\+\d+[^)]*\)\s*$/i, '')]), analyticsChoices.question)) + '</form>' +
    '<p class="poll-meta">' + poll.total + (poll.total === 1 ? ' ballot' : ' ballots') +
    (poll.multi ? ' · More than one pick per ballot' : '') + '</p><ul>' +
    poll.options.slice().sort((a, b) => b.count - a.count).map(({option, count}) =>
      '<li><span>' + escapeHTML(label(option)) + '</span><span class="bar-track" aria-hidden="true">' +
      '<i style="--fill:' + (count / poll.total * 100).toFixed(2) + '%"></i></span><b>' +
      percent(count) + ' <small>· ' + count + '</small></b></li>').join('') + '</ul></section>';
}

function analyticsURL(source, episode, mode) {
  return '#analytics/' + source + (episode ? '/' + episode + (mode ? '/' + mode : '') : '');
}

function pendingEpisode(episode) {
  const upcoming = episode?.deadline && episode.deadline * 1000 > Date.now();
  const archiveLink = seasonArchive?.tracks.redraft ? analyticsURL('redraft') : '';
  if (upcoming) {
    const timerDelay = Math.max(1000, Math.min(episode.deadline * 1000 - Date.now() + 250, 2_147_483_647));
    analyticsUnlockTimer = setTimeout(async () => {
      if (!location.hash.startsWith('#analytics')) return;
      try {
        state = await request('state');
        if (location.hash.startsWith('#analytics')) render();
      } catch { /* A reload will retry the request. */ }
    }, timerDelay);
  }
  return '<section class="analytics-body analytics-pending"><h2>' +
    (upcoming ? 'Picks are still open' : episode?.deadline ? 'Results are pending' : 'No episode results') +
    '</h2><p>' + (upcoming ? 'Voting trends unlock ' + localTime(episode.deadline) +
      '. Rank changes and matchups follow once scores are posted.' : episode?.deadline ?
      'Rank changes and matchups appear once the host posts scores.' :
      'This episode has no recorded scores or poll results.') + '</p>' +
    (archiveLink ? '<a href="' + archiveLink + '">Browse a scored episode</a>' : '') + '</section>';
}

function analyticsPage(sourceId, number, view) {
  clearTimeout(analyticsUnlockTimer);
  const sources = analyticsSources();
  const liveHasPoints = sources.get('live').episodes.some(episode => Object.keys(episode.scores).length);
  const key = sources.has(sourceId) ? sourceId : seasonArchive && !liveHasPoints ? 'redraft' : 'live';
  const {episodes} = sources.get(key);
  const episode = episodes.find(item => item.number === Number(number)) ??
    episodes.findLast(item => Object.keys(item.scores).length) ?? episodes.at(-1);
  const polls = episode?.polls?.filter(poll => poll.total > 0) ?? [];
  const scored = episode && Object.keys(episode.scores).length > 0;
  const players = new Set(episodes.flatMap(item => Object.keys(item.scores)));
  const modes = [
    ...(scored ? [['recap', 'Recap']] : []),
    ...(scored && players.size >= 2 ? [['compare', 'Matchup']] : []),
    ...(polls.length ? [['picks', 'Pick trends']] : [])
  ];
  const active = modes.some(([id]) => view === id) ? view : modes[0]?.[0];
  const selector = '<form id="analytics-controls"><label class="analytics-source"><span>Leaderboard</span>' +
    select('source', [...sources].map(([id, source]) => [id, source.name]), key) + '</label></form>';
  const archivePoll = seasonArchive?.polls?.['12'] && !(key === 'redraft' && episode?.number === 12);
  return '<section class="analytics-mast"><div><p class="eyebrow">Analytics · ' + escapeHTML(state.room.title) +
    '</p><h1>' + (episode ? 'Episode ' + episode.number : 'League analytics') + '</h1>' +
    (episode?.title ? '<p>' + escapeHTML(episode.title) + '</p>' : '') + '</div>' + selector + '</section>' +
    (episodes.length > 1 ? '<nav class="analytics-episodes" aria-label="Episodes">' + episodes.map(item =>
      '<a href="' + analyticsURL(key, item.number) + '"' +
      (item.number === episode.number ? ' aria-current="page"' : '') +
      ' aria-label="Episode ' + item.number + '">' + item.number + '</a>').join('') + '</nav>' : '') +
    (active ? '<nav class="analytics-tabs section-nav" aria-label="Episode analytics">' + modes.map(([id, title]) =>
      '<a href="' + analyticsURL(key, episode.number, id) + '"' +
      (id === active ? ' aria-current="page"' : '') + '>' + title + '</a>').join('') +
      (archivePoll ? '<a class="analytics-extra" href="#analytics/redraft/12/picks">Episode 12 poll</a>' : '') + '</nav>' : '') +
    (active === 'recap' ? episodeMovement(episodes, episode) :
      active === 'compare' ? scoreCompare(episodes, episode, key) :
      active === 'picks' ? pollChart(polls, key + '/' + episode.number) : pendingEpisode(episode));
}

function changeAnalytics(target) {
  const form = target.form;
  if (form?.id === 'analytics-controls') {
    analyticsChoices.left = analyticsChoices.right = '';
    location.hash = analyticsURL(target.value);
    return true;
  }
  if (form?.id === 'analytics-compare') {
    const values = new FormData(form);
    analyticsChoices.left = values.get('left');
    analyticsChoices.right = values.get('right');
  } else if (form?.id === 'analytics-question') {
    analyticsChoices.question = Number(target.value);
  } else {
    return false;
  }
  render();
  document.querySelector('#' + form.id + ' [name="' + target.name + '"]')?.focus();
  return true;
}
