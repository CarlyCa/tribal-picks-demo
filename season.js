function castawayEvents(events) {
  if (!events.length) return '<p>No castaway scoring events recorded.</p>';
  return '<dl class="ledger">' + events.map(event => '<div><dt>' +
    (event.episode ? 'Episode ' + event.episode + ' · ' : '') +
    escapeHTML(event.category) + '</dt><dd>' + signedPoints(event.points) + '</dd></div>').join('') + '</dl>';
}

function rosterContributions(episodes, roster) {
  if (!roster.length) return '';
  const players = new Map(roster.map(id => [id, {id, total:0, events:[]}]));
  for (const episode of episodes) {
    for (const event of episode.events) {
      const player = players.get(event.castaway);
      player.total += event.points;
      player.events.push({...event, episode:episode.number});
    }
  }
  const ranked = [...players.values()].sort((a, b) => b.total - a.total || label(a.id).localeCompare(label(b.id)));
  return '<section class="panel season-roster"><h2>Castaway contributions</h2>' +
    ranked.map(player => '<details class="season-row"><summary><img src="./portraits/' +
      encodeURIComponent(player.id) + '.jpg" alt="" width="32" height="44" loading="lazy"><strong>' +
      escapeHTML(label(player.id)) + '</strong><span>' + signedPoints(player.total) + '</span></summary>' +
      castawayEvents(player.events) + '</details>').join('') + '</section>';
}

function episodeBreakdown(episodes, archived = false) {
  return '<section class="panel season-episodes"><h2>Episode by episode</h2>' +
    episodes.map(episode => {
      const hasScore = episode.draft != null || episode.prediction != null;
      const eventTotal = episode.events.reduce((total, event) => total + event.points, 0);
      const difference = (episode.draft ?? eventTotal) - eventTotal;
      const castawayRows = episode.events.map(event => ({
        ...event, category:label(event.castaway) + ' · ' + event.category
      }));
      const scores = [
        episode.draft == null ? '' : signedPoints(episode.draft) + ' draft',
        episode.prediction == null ? '' : signedPoints(episode.prediction) + ' predictions'
      ].filter(Boolean);
      return '<details class="season-row"><summary><strong>Episode ' + episode.number + '</strong>' +
        '<span>' + (hasScore ? scores.join(' · ') : 'No score recorded') + '</span></summary>' +
        (episode.draft == null ? '' : castawayEvents(castawayRows)) +
        (archived && difference ? '<p class="reconciliation">Recorded draft score: ' +
          signedPoints(episode.draft) + ' · Castaway events: ' + signedPoints(eventTotal) +
          ' · Difference in workbook: ' + signedPoints(difference) + '</p>' : '') +
        (episode.href || episode.analyticsHref ? '<p class="row">' +
          (episode.href ? '<a href="' + episode.href + '">View episode results</a>' : '') +
          (episode.analyticsHref ? '<a href="' + episode.analyticsHref + '">Compare this episode</a>' : '') +
          '</p>' : '') +
        (archived && episode.prediction != null ?
          '<p>The workbook records a prediction total for this episode.</p>' : '') +
        (!hasScore ? '<p>No points have been recorded for this team in this episode.</p>' : '') +
        '</details>';
    }).join('') + '</section>';
}

function decodeRoute(value) {
  try { return decodeURIComponent(value); }
  catch { return ''; }
}

function publicFormPage(number) {
  const form = publicForms[number];
  if (!form) return hero('Season forms', 'Season 51') +
    '<section class="panel"><p>No public ballots are available for this episode.</p>' +
    '<a href="#standings/archive/redraft">Season standings</a></section>';
  return hero('Season forms', 'Season 51 · Workbook responses') +
    '<section class="panel"><p>Recorded picks and scores from the workbook. Episode 12 is available as aggregate results.</p>' +
    '<a href="#analytics/redraft/12/picks">Episode 12 pick charts</a></section>' +
    responseReview(form, true, true);
}

function liveSeason(name) {
  const team = state.combined.find(row => row.name === name);
  const back = '<p class="season-back"><a href="#standings">Back to standings</a></p>';
  if (!team) return hero('Season scorecard', state.room.title) + back +
    '<p>Season scores are available after the first scored episode.</p>';
  const roster = Object.hasOwn(state.scoreRosters, name) ? state.scoreRosters[name] : [];
  const episodes = publishedRounds().slice().reverse().map(round => {
    const values = new Map(round.draftResults?.categories.map(category => [category.name, category.points]));
    const events = (round.draftResults?.events ?? []).filter(event => roster.includes(event.castaway))
      .map(event => ({...event, points:values.get(event.category) * event.count}));
    return {
      number:round.episode, events, href:'#picks/' + round.id,
      analyticsHref:'#analytics/live/' + round.episode,
      draft:round.draftWeekly.find(row => row.name === name)?.points,
      prediction:round.weekly.find(row => row.name === name)?.points
    };
  });
  return hero(team.name, state.room.title + ' · Season scorecard') + back +
    '<div class="grid league-stats"><div><p>Total points</p><strong>' + team.points + '</strong></div>' +
    '<div><p>Draft points</p><strong>' + team.draft + '</strong></div>' +
    '<div><p>Prediction points</p><strong>' + team.prediction + '</strong></div></div>' +
    episodeBreakdown(episodes) + rosterContributions(episodes, roster);
}

function archivePage(trackId, teamId) {
  const track = seasonArchive?.tracks[trackId];
  const back = '<p class="season-back"><a href="#standings/overall">Live standings</a></p>';
  if (!track) return hero('Season archive', state.room.title) + back + '<p>No archive is loaded for this room.</p>';
  const base = '#standings/archive/';
  if (!teamId) {
    const tabs = Object.entries(seasonArchive.tracks).map(([id, item]) =>
      '<a href="' + base + id + '"' + (trackId === id ? ' aria-current="page"' : '') + '>' +
      escapeHTML(item.label) + '</a>').join('');
    let rank = 0;
    const rows = track.teams.map((team, i) => {
      if (!i || track.teams[i - 1].points !== team.points) rank = i + 1;
      return '<tr><td>' + rank + '</td><td><a href="' + base + trackId + '/' +
        encodeURIComponent(team.id) + '">' + escapeHTML(team.name) + '</a></td><td>' +
        team.points + '</td></tr>';
    }).join('');
    const ballotLinks = Object.values(publicForms).map(form =>
      '<a href="#standings/archive/forms/' + form.episode + '">Episode ' + form.episode + ' ballots</a>').join('');
    return hero('Season 51 archive', (seasonArchive.title ?? state.room.title) + ' · Workbook standings') +
      '<div class="row season-back"><a href="#standings/overall">Live standings</a>' + ballotLinks + '</div>' +
      '<nav class="section-nav" aria-label="Archived standings">' + tabs + '</nav>' +
      '<section class="panel"><h2>' + escapeHTML(track.label) + '</h2>' +
      '<p>Select a team to see its season scorecard.</p><div class="table-wrap"><table>' +
      '<thead><tr><th scope="col">Rank</th><th scope="col">Team</th><th scope="col">Points</th></tr></thead><tbody>' +
      rows + '</tbody></table></div></section>';
  }

  const team = track.teams.find(item => item.id === teamId);
  if (!team) return hero('Season archive', state.room.title) + back + '<p>This team was not found.</p>';
  const drafted = trackId !== 'predictions';
  const roster = [...new Set([...team.roster, ...(team.originalRoster ?? [])])];
  const numbers = trackId === 'original' ? Object.keys(team.scores) : Object.keys(seasonArchive.episodes);
  const episodes = numbers.map(number => {
    const points = team.scores[number];
    const activeRoster = team.originalEpisodes?.includes(number) ? team.originalRoster : team.roster;
    const events = drafted && points != null ?
      (seasonArchive.episodes[number] ?? []).filter(event => activeRoster.includes(event.castaway)) : [];
    return {number, events, analyticsHref:'#analytics/' + trackId + '/' + number,
      [drafted ? 'draft' : 'prediction']:points};
  });
  const eventsTotal = episodes.flatMap(episode => episode.events).reduce((sum, event) => sum + event.points, 0);
  return hero(team.name, track.label + ' · Season 51 archive') +
    '<p class="season-back"><a href="' + base + trackId + '">Back to ' + escapeHTML(track.label.toLowerCase()) + '</a></p>' +
    '<div class="grid league-stats"><div><p>Recorded season total</p><strong>' + team.points + '</strong></div>' +
    (drafted ? '<div><p>Points itemized in castaway events</p><strong>' + eventsTotal + '</strong></div>' : '') +
    '</div>' + episodeBreakdown(episodes, true) + rosterContributions(episodes, roster);
}
