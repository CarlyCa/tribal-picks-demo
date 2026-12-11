const app = document.querySelector('#app');
let state;
let directory;
let seasonArchive;
let publicForms = {};
let importedForms = {};
let draft;
let hostRound;
let hostSection = 'episodes';
let hostMode = 'library';
let hostResponses;
let responseQuestion = '0';
let pickRound;
let picksWake;
let notice = '';
let notifications = [];
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const localTime = timestamp => new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium', timeStyle: 'short'
}).format(timestamp * 1000);
const hero = (title, detail) => '<section class="hero"><p class="eyebrow">Survivor fantasy · Season 51</p><h1>' +
  escapeHTML(title) + '</h1><p>' + escapeHTML(detail) + '</p></section>';
const label = value => state.cast.find(person => person.id === value)?.name ??
  (value === 'jeff' ? 'Jeff Probst' : value);
const field = (caption, control) => '<label class="field">' + caption + control + '</label>';
const select = (name, items, current) => '<select name="' + name + '">' + items.map(([id, text]) =>
  '<option value="' + escapeHTML(id) + '"' + (id === current ? ' selected' : '') + '>' + escapeHTML(text) + '</option>'
).join('') + '</select>';
const roundsMenu = (rounds, current) => select('round', rounds.map(r =>
  [r.id, 'Episode ' + r.episode + ' · ' + r.title + ' · ' + r.status]), current?.id);
const heading = q => escapeHTML(q.prompt) + ' <small>· ' + q.points +
  (q.count > 1 ? ' pts each' : ' pts') + '</small>';
const controls = (q, i, chosen, scoring = false) => '<div class="row">' + q.options.map(value =>
  '<label class="option"><input type="' + (scoring || q.count > 1 ? 'checkbox' : 'radio') +
  '" name="q' + i + '" value="' + escapeHTML(value) + '"' + (chosen?.includes(value) ? ' checked' : '') +
  (!scoring && q.count === 1 ? ' required' : '') + '>' + escapeHTML(label(value)) + '</label>'
).join('') + '</div>';
const publishedRounds = () => state.rounds.filter(round => round.status !== 'Draft');

function accountForm(register, returnTo) {
  const joinRoute = returnTo === 'leagues' ? '/leagues' : '';
  return '<section class="panel account-panel"><h2>' + (register ? 'Create your account' : 'Welcome back') +
    '</h2><form id="account" data-action="' + (register ? 'register' : 'signin') +
    '" data-return="' + returnTo + '">' +
    (register ? field('Display name', '<input name="name" autocomplete="nickname" maxlength="40" required>') : '') +
    field('Email', '<input type="email" name="email" autocomplete="email" maxlength="254" required>') +
    field('Password', '<input type="password" name="password" autocomplete="' +
      (register ? 'new-password' : 'current-password') + '" minlength="8" maxlength="128" required>') +
    '<button>' + (register ? 'Create account' : 'Sign in') + '</button></form><p>' +
    (register ? 'Already playing? <a href="#signin' + joinRoute + '">Sign in</a>' :
      'New to Tribal Picks? <a href="#register' + joinRoute + '">Create an account</a>') + '</p></section>';
}

function landing(register = false, signin = false, returnTo = 'league') {
  return '<section class="hero landing"><div class="landing-content">' +
    '<h1>SURVIVOR FANTASY</h1>' +
    (register || signin ? accountForm(register, returnTo) :
    '<p>Outwit. Outplay. Outlast.</p>') +
    (register || signin ? '' : '<div class="row"><a class="button" href="#leagues">Find a league</a>' +
      '<a class="button secondary" href="#signin">Sign in</a></div>') + '</div></section>';
}

function league() {
  if (!state.name) return landing();
  if (state.league.membership !== 'approved') {
    return hero(state.room.title, 'Survivor 51 · ' + state.name) + membershipPanel();
  }
  const rounds = publishedRounds();
  const round = rounds.find(item => item.status === 'Open') ?? rounds[0];
  const me = state.combined.find(item => item.name === state.name);
  return '<section class="hero league-hero"><p class="eyebrow">My league · Survivor 51</p><h1>' +
    escapeHTML(state.room.title) + '</h1>' +
    '<p>Welcome back, ' + escapeHTML(state.name) + '.</p>' +
    '<div class="row"><a class="button" href="#draft">Draft</a>' +
    '<a class="button secondary" href="#picks">' + (round?.mine ? 'View my picks' : 'Weekly picks') + '</a>' +
    (me ? '<a class="button secondary" href="#standings/team/' +
      encodeURIComponent(state.name) + '">My season</a>' : '') + '</div></section>' +
    '<section class="grid league-stats"><div class="card"><p>Season points</p><strong>' +
    (me?.points ?? 0) + '</strong></div><div class="card"><p>Draft points</p><strong>' +
    (me?.draft ?? 0) + '</strong></div><div class="card"><p>Prediction points</p><strong>' +
    (me?.prediction ?? 0) + '</strong></div><div class="card"><p>League rank</p><strong>' +
    (me ? '#' + me.rank : 'Pending') + '</strong></div><div class="card"><p>Episodes entered</p><strong>' +
    rounds.filter(item => item.mine).length + '</strong></div></section>' +
    '<div class="league-columns"><section class="panel"><p class="eyebrow">Weekly picks</p><h2>' +
    escapeHTML(round?.title ?? 'Next episode') + '</h2><p>' +
    (round ? 'Episode ' + round.episode + ' · ' + round.status +
      (round.status === 'Open' ? ' · Locks ' + localTime(round.deadline) : '') : 'Your host will publish the next round here.') +
    '</p><a href="#picks">Open the episode</a></section>' + board(state.combined.slice(0, 5), 'League leaders', true) + '</div>';
}

async function request(action, data, targetRoom) {
  const room = targetRoom ?? new URLSearchParams(location.search).get('room');
  const response = await fetch('/api/' + action + (room ? '?room=' + encodeURIComponent(room) : ''), data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

async function update(action, data, message) {
  await request(action, data);
  directory = await request('rooms');
  state = await request('state');
  importedForms = state.archiveFormsAvailable ? await request('season-form-archive') : {};
  notice = message;
  render();
  refreshNotifications();
}

function membershipPanel() {
  if (!state.name) return '<section class="panel"><h2>Join ' + escapeHTML(state.room.title) + '</h2>' +
    '<p>Sign in or create an account to request a spot.</p><div class="row">' +
    '<a class="button" href="#signin">Sign in</a><a href="#register">Create an account</a></div></section>';
  if (state.league.membership === 'pending') return '<section class="panel"><h2>Request sent</h2>' +
    '<p>Your request is waiting for the host’s approval. Once approved, you can play in this league all season.</p>' +
    '<button class="secondary" data-command="check-membership">Check status</button></section>';
  if (state.league.membership === 'declined') return '<section class="panel"><h2>Request declined</h2>' +
    '<p>The host declined your request to join this league.</p></section>';
  return '<section class="panel"><h2>Request a spot</h2><p>Join once to draft a roster and submit weekly picks throughout the season.</p>' +
    '<a class="button" href="#leagues">My leagues</a></section>';
}

function weeklyAccess() {
  if (!state.name) return '<section class="panel"><h2>Sign in to make picks</h2>' +
    '<p>If you’ve already joined this league, sign in with the same account.</p>' +
    '<div class="row"><a class="button" href="#signin">Sign in</a>' +
    '<a href="#leagues">My leagues</a></div></section>';
  const pending = state.league.membership === 'pending';
  const declined = state.league.membership === 'declined';
  const title = pending ? 'League approval pending' : declined ? 'League access unavailable' : 'Join this league to play';
  const detail = pending ? 'Your one-time request is waiting for the host. Once approved, you can make picks every week.' :
    declined ? 'The host declined your league request.' :
    'Request a spot from My leagues. Once approved, you can make picks every week.';
  return '<section class="panel"><h2>' + title + '</h2><p>' + detail +
    '</p><a class="button" href="#leagues">' + (pending ? 'View league status' : 'My leagues') + '</a></section>';
}

function roomURL(slug, route = 'league') {
  return '?room=' + encodeURIComponent(slug) + '#' + route;
}

function renderNotifications() {
  const area = document.querySelector('#notifications');
  if (!area) return;
  if (!directory?.signedIn) {
    area.replaceChildren();
    return;
  }
  const opened = area.querySelector('details')?.open ?? false;
  const unread = notifications.filter(item => !item.seen).length;
  area.innerHTML = '<details class="league-alerts"' + (opened ? ' open' : '') +
    '><summary>Notifications' + (unread ? ' <span class="alert-count">' + unread + '</span>' : '') +
    '</summary><div class="alert-menu"><h2>League notifications</h2>' +
    (notifications.length ? '<ul>' + notifications.map(item =>
      '<li><a href="' + roomURL(item.room, 'picks/' + item.id) + '" data-alert="' + item.id +
      '" data-room="' + escapeHTML(item.room) + '"' + (item.seen ? '' : ' class="unread"') +
      '><strong>' + escapeHTML(item.league) + '</strong><span>Episode ' + item.episode + ' · ' +
      escapeHTML(item.title) + '</span><small>' + (item.open ? 'Picks are live' : 'View episode') +
      '</small></a></li>').join('') + '</ul>' : '<p>No notifications yet.</p>') + '</div></details>';
}

async function refreshNotifications() {
  if (!directory?.signedIn) return;
  try {
    const result = await request('notifications');
    if (JSON.stringify(result.items) === JSON.stringify(notifications)) return;
    notifications = result.items;
    renderNotifications();
  } catch { /* Refresh again on the next check. */ }
}

document.querySelector('#notifications')?.addEventListener('click', async event => {
  const link = event.target.closest('[data-alert]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  try {
    await request('read-notification', {id:Number(link.dataset.alert)}, link.dataset.room);
  } catch {
    // The ballot link still works if its read status could not be saved.
  } finally {
    location.assign(link.href);
  }
});

function leagueDirectory() {
  const joined = room => room.owner || room.membership === 'approved' || room.membership === 'pending';
  const card = room => {
    const status = room.owner ? 'You host' : room.membership === 'approved' ? 'Member' :
      room.membership === 'pending' ? 'Approval pending' : room.membership === 'declined' ? 'Request declined' : '';
    const open = '<a class="button secondary" href="' + roomURL(room.slug) + '">' +
      (room.membership === 'pending' ? 'View status' : 'Open league') + '</a>';
    let action = joined(room) ? open : room.membership === 'declined' ? '' :
      '<button type="button" data-command="directory-join" data-room="' + escapeHTML(room.slug) + '">Request to join</button>';
    if (!directory.signedIn && !joined(room)) {
      action = '<a class="button secondary" href="#signin/leagues">Sign in to join</a>';
    }
    return '<article class="room-card" data-room-title="' + escapeHTML(room.title) + '"><div><h3>' +
      escapeHTML(room.title) + '</h3><p>' + (room.visibility === 'public' ? 'Public' : 'Private') +
      (status ? ' · ' + status : '') + '</p></div><div class="row">' + action +
      (room.owner ? '<a href="' + roomURL(room.slug, 'host') + '">Manage</a>' : '') + '</div></article>';
  };
  if (directory.readOnly) return hero('My leagues', '') + '<section class="panel">' +
    (seasonArchive ? '<article class="room-card"><div><h2>' + escapeHTML(seasonArchive.title ?? 'Season 51') +
      '</h2><p>Season 51 results</p></div><a class="button" href="#standings/archive/redraft">View results</a></article>' : '') +
    (directory.signedIn ? directory.rooms.filter(joined).map(card).join('') :
      '<p>Choose Try as a player or Try as a host above to open the practice league.</p>') + '</section>';
  const yours = directory.rooms.filter(joined);
  const available = directory.rooms.filter(room => !joined(room));
  return hero('My leagues', '') +
    '<div class="room-layout"><div>' +
    (yours.length ? '<section class="panel"><h2>Your leagues</h2>' + yours.map(card).join('') + '</section>' : '') +
    '<section class="panel"><h2>Find a league</h2>' +
    field('Search leagues', '<input type="search" id="room-search" autocomplete="off">') +
    '<p id="room-count" role="status"></p>' +
    '<div class="room-list">' + (available.length ? available.map(card).join('') :
      '<p>No other leagues are available right now.</p>') + '</div></section></div><div>' +
    (directory.signedIn ? '<details class="panel room-action"><summary>Join with an invite code</summary><form id="room-invite">' +
      field('Invite code', '<input name="code" maxlength="16" autocomplete="off" required>') +
      '<button>Request to join</button></form></details><details class="panel room-action"><summary>Create a league</summary>' +
      '<form id="room-create">' + field('League name', '<input name="title" maxlength="70" required>') +
      field('Visibility', select('visibility', [['public','Public · listed in search'],['private','Private · invite code']], 'public')) +
      '<button>Create league</button></form></details>' :
      '<section class="panel"><h2>Have an invite code?</h2><p>Sign in to join a private league or create your own.</p>' +
      '<a class="button" href="#signin/leagues">Sign in</a> <a href="#register/leagues">Create an account</a></section>') +
    '</div></div>';
}

function draftRoom() {
  const draft = state.league.draft;
  const size = draft.roster_size;
  const open = draft.status === 'open';
  let content = hero('Draft', state.room.title + ' · Season 51') +
    '<p><a href="#league">Back to league</a></p>';
  if (state.league.membership !== 'approved') return content +
    '<section class="panel"><p>Join the league to take part in its draft.</p>' +
    '<a class="button" href="#leagues">My leagues</a></section>' + draftRules();
  if (draft.status === 'setup') return content + '<section class="panel"><h2>Draft opens soon</h2>' +
    '<p>The host will open the draft once the league is ready.</p></section>' + draftRules();
  if (!open && !draft.mine.length) return content + '<section class="panel"><h2>Draft closed</h2>' +
    '<p>You have no saved roster for this season.</p></section>' + draftRules();
  const candidates = open ? state.cast : state.cast.filter(person => draft.mine.includes(person.id));
  content += '<form id="draft-roster"><section class="panel draft-summary"><div><h2>' +
    (open ? 'Build your roster' : 'Your roster') + '</h2><p>' +
    (open ? 'Choose ' + size + ' different castaways. You can edit your roster until the draft locks.' :
      'The draft is locked.') + '</p></div>' + (open ?
    '<div><p id="draft-count" role="status">' + draft.mine.length + ' of ' + size + ' selected</p>' +
    '<button>Save roster</button></div>' : '') + '</section>' +
    '<div class="grid draft-grid">' + candidates.map(person => {
      const id = escapeHTML(person.id);
      const picture = '<img src="./portraits/' + id + '.jpg" width="285" height="399" loading="lazy" alt="">' +
        '<span>' + escapeHTML(person.name) + '</span>';
      return open ? '<label class="draft-card"><input type="checkbox" name="castaway" value="' + id + '"' +
        (draft.mine.includes(person.id) ? ' checked' : '') + '>' + picture + '</label>' :
        '<a class="draft-card" href="#cast/' + id + '">' + picture + '</a>';
    }).join('') + '</div></form>';
  return content + draftRules();
}

function picks() {
  const available = publishedRounds();
  const round = available.find(r => r.id === pickRound) ??
    available.find(r => r.status === 'Open') ?? available[0];
  if (!round) return hero('Weekly picks', 'Your host will publish the next round here.') +
    '<section class="panel"><h2>No published episodes</h2><p>Check back when picks open.</p></section>';
  let content = '<section class="ballot-mast"><div><p class="eyebrow">Weekly picks · Episode ' +
    round.episode + '</p><h1>' + escapeHTML(round.title) + '</h1><p>' +
    (round.status === 'Scheduled' ? 'Opens ' + localTime(round.opens) : 'Picks deadline ' + localTime(round.deadline)) +
    '</p></div><div class="ballot-meta">' +
    (available.length > 1 ? '<form id="round-picker">' + field('Episode', roundsMenu(available, round)) + '</form>' : '') +
    '<a href="#analytics/live/' + round.episode + '">Episode analytics</a></div></section>';
  if (round.status === 'Scheduled') {
    const delay = Math.max(1000, Math.min(round.opens * 1000 - Date.now() + 250, 2_147_483_647));
    picksWake = setTimeout(async () => {
      try {
        state = await request('state');
        if (/^#picks(?:\/|$)/.test(location.hash)) render();
      } catch { /* Reloading will retry the request. */ }
    }, delay);
    return content + '<section class="panel"><h2>Round scheduled</h2><p>Picks open here at the scheduled time.</p></section>';
  }
  if (round.status !== 'Open') {
    return content + '<section class="panel"><h2>' + (round.answers ? 'Results' : 'Picks are locked') +
      '</h2>' + (round.answers ? round.questions.map((q, i) => {
        const accepted = round.answers[i];
        const mine = round.mine?.[i];
        const answer = accepted ? accepted.map(label).join(', ') : 'Voided';
        const points = mine ? (accepted ?? []).filter(value => mine.includes(value)).length * q.points : 0;
        return '<h3>' + heading(q) + '</h3><p>Correct: ' + escapeHTML(answer) +
          (mine ? ' · Your picks: ' + escapeHTML(mine.map(label).join(', ')) + ' · ' + points + ' pts' : '') + '</p>';
      }).join('') : '<p>Results will appear after the host scores this episode.</p>') + '</section>' +
      (round.answers ? board(round.weekly, 'Episode prediction points') : '') +
      (round.draftResults ? draftBreakdown(round) + board(round.draftWeekly, 'Episode draft points') : '');
  }
  if (state.league.membership !== 'approved') return content + weeklyAccess();
  return content + ballotForm(round);
}

function board(rows, title, combined = false) {
  return '<section class="panel"><h2>' + title + '</h2>' + (rows.length ?
    '<div class="table-wrap"><table><thead><tr><th scope="col">Rank</th><th scope="col">Player</th>' +
    (combined ? '<th scope="col">Draft</th><th scope="col">Predictions</th>' : '') +
    '<th scope="col">' + (combined ? 'Total' : 'Points') + '</th></tr></thead><tbody>' +
    rows.map(row => '<tr><td>' + row.rank + '</td><td><a href="#standings/team/' +
      encodeURIComponent(row.name) + '">' + escapeHTML(row.name) + '</a></td>' +
      (combined ? '<td>' + row.draft + '</td><td>' + row.prediction + '</td>' : '') +
      '<td>' + row.points + '</td></tr>').join('') + '</tbody></table></div>' :
    '<p>Standings appear after an episode is scored.</p>') + '</section>';
}

function draftBreakdown(round) {
  const roster = state.league.draft.mine;
  if (!roster.length) return '';
  const values = new Map(round.draftResults.categories.map(category => [category.name, category.points]));
  const events = round.draftResults.events.filter(event => roster.includes(event.castaway));
  const total = events.reduce((sum, event) => sum + values.get(event.category) * event.count, 0);
  return '<section class="panel"><h2>Your roster · ' + signedPoints(total) + '</h2>' +
    (events.length ? '<dl class="ledger">' + events.map(event => '<div><dt>' +
      escapeHTML(label(event.castaway)) + ' · ' + escapeHTML(event.category) +
      (event.count > 1 ? ' × ' + event.count : '') + '</dt><dd>' +
      signedPoints(values.get(event.category) * event.count) + '</dd></div>').join('') + '</dl>' :
    '<p>No scoring events for your roster this episode.</p>') + '</section>';
}

function standingsPage(view) {
  const tabs = [['overall', 'Overall'], ['draft', 'Draft'], ['predictions', 'Predictions']];
  const links = tabs.map(([id, name]) => '<a href="#standings/' + id + '"' +
    (view === id ? ' aria-current="page"' : '') + '>' + name + '</a>').join('');
  const scores = view === 'draft' ? board(state.draftStandings, 'Draft standings') :
    view === 'predictions' ? board(state.standings, 'Prediction standings') :
    board(state.combined, 'Overall standings', true);
  return hero('Standings', state.room.title + ' · Season 51') +
    '<nav class="section-nav" aria-label="Score views">' + links +
    (seasonArchive ? '<a href="#standings/archive/redraft">Season 51 archive</a>' : '') + '</nav>' + scores;
}

function signedPoints(points) {
  return (points > 0 ? '+' : '') + points + ' pts';
}

function categoryGroups(categories) {
  const groups = new Map();
  for (const category of categories) {
    const group = category.group || '';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(category);
  }
  return [...groups];
}

function draftRules() {
  const categories = state.league.categories;
  if (!categories.length) return '';
  return '<section class="panel draft-rules"><h2>Draft scoring</h2>' +
    categoryGroups(categories).map(([group, rules]) =>
      (group ? '<h3>' + escapeHTML(group) + '</h3>' : '') + '<dl>' +
      rules.map(category => '<div><dt>' + escapeHTML(category.name) + '</dt><dd>' +
        signedPoints(category.points) + '</dd></div>').join('') + '</dl>').join('') + '</section>';
}

function categoryRow(category = {name:'', points:''}) {
  return '<div class="score-row"><input type="hidden" name="group" value="' +
    escapeHTML(category.group ?? '') + '">' +
    field('Category', '<input name="category" placeholder="e.g. Individual immunity" maxlength="80" required value="' +
      escapeHTML(category.name) + '">') +
    field('Points per event', '<input name="points" type="number" min="-100" max="100" required value="' +
      escapeHTML(category.points) + '">') +
    '<button type="button" class="secondary" data-command="remove-score-row">Remove</button></div>';
}

function eventRow(categories, event = {category:categories[0]?.name, castaway:state.cast[0]?.id, count:1}) {
  const options = categoryGroups(categories).map(([group, rules]) => {
    const items = rules.map(rule => '<option value="' + escapeHTML(rule.name) + '"' +
      (rule.name === event.category ? ' selected' : '') + '>' +
      escapeHTML(rule.name + ' (' + signedPoints(rule.points) + ')') + '</option>').join('');
    return group ? '<optgroup label="' + escapeHTML(group) + '">' + items + '</optgroup>' : items;
  }).join('');
  return '<div class="score-row event-row">' +
    field('Category', '<select name="category">' + options + '</select>') +
    field('Castaway', select('castaway', state.cast.map(person => [person.id, person.name]), event.castaway)) +
    field('Count', '<input name="count" type="number" min="1" max="100" required value="' + event.count + '">') +
    '<button type="button" class="secondary" data-command="remove-score-row">Remove</button></div>';
}

function draftScoring(round) {
  const categories = round.draftResults?.categories ?? state.league.categories;
  if (!categories.length || state.league.draft.status !== 'locked') {
    return '<section class="episode-score-segment"><h3>Draft events</h3><p>' +
      (categories.length ? 'Lock the season draft to include roster points.' :
        'Set up season roster rules to include roster points.') + '</p></section>';
  }
  return '<section class="episode-score-segment"><h3>Draft events</h3>' +
    '<p>Record what each castaway did. Every roster with that castaway gets the points automatically.</p>' +
    '<div id="event-rows">' + (round.draftResults?.events ?? []).map(event =>
      eventRow(categories, event)).join('') + '</div><div class="row">' +
    '<button type="button" class="secondary" data-command="add-event" data-id="' + round.id + '">Add event</button>' +
    '<small>Leave blank if there were no scoring events.</small></div></section>';
}

function workbookScoringPanel(round) {
  if (!state.league.platformScoring || !state.league.platformAvailable) return '';
  return '<section class="episode-score-segment"><div class="host-episode-heading">' +
    '<div><h3>Season 51 workbook results</h3><p>Load recorded castaway events and any matching answer suggestions.</p></div>' +
    '<button type="button" class="secondary" data-command="load-platform-results" data-id="' +
    round.id + '">Load workbook results</button></div><div id="platform-score-review" aria-live="polite"></div></section>';
}

async function loadWorkbookResults(button) {
  button.disabled = true;
  try {
    const id = Number(button.dataset.id);
    const result = await request('platform-episode-results', {id});
    const round = state.rounds.find(item => item.id === id);
    const form = button.form;
    const rows = form.querySelector('#event-rows');
    const categories = round.draftResults?.categories ?? state.league.categories;
    const seen = new Set([...form.querySelectorAll('.event-row')].map(row =>
      JSON.stringify([row.querySelector('[name="category"]').value, row.querySelector('[name="castaway"]').value])));
    const added = rows ? result.events.filter(event => !seen.has(JSON.stringify([event.category, event.castaway]))) : [];
    if (rows) rows.insertAdjacentHTML('beforeend', added.map(event => eventRow(categories, event)).join(''));
    const suggested = [];
    const values = new FormData(form);
    for (const [index, options] of Object.entries(result.answers)) {
      if (values.has('void' + index) || values.has('q' + index)) continue;
      for (const input of form.querySelectorAll('[name="q' + Number(index) + '"]')) {
        if (options.includes(input.value)) input.checked = true;
      }
      suggested.push({question:round.questions[index].prompt, options});
    }
    const skipped = rows ? result.events.length - added.length : 0;
    form.querySelector('#platform-score-review').innerHTML = '<p>Loaded ' + added.length +
      ' draft ' + (added.length === 1 ? 'event' : 'events') + ' and ' + suggested.length +
      ' suggested ' + (suggested.length === 1 ? 'answer' : 'answers') + '. Review before publishing.</p>' +
      (skipped ? '<p>' + skipped + ' existing draft entries kept.</p>' : '') +
      (!rows && result.events.length ? '<p>Lock the draft and set roster categories to add workbook events.</p>' : '') +
      (suggested.length ? '<ul>' + suggested.map(item => '<li>' + escapeHTML(item.question) + ' <strong>' +
        escapeHTML(item.options.map(label).join(', ')) + '</strong></li>').join('') + '</ul>' : '') +
      (result.review.length ? '<details open><summary>' + result.review.length + ' workbook entries need review</summary><ul>' +
        result.review.map(event => '<li>' + escapeHTML(label(event.castaway)) + ' · ' +
          escapeHTML(event.category) + ' · ' + signedPoints(event.points) + ' in the workbook. ' +
          escapeHTML(event.reason) + '</li>').join('') + '</ul></details>' : '');
  } finally {
    button.disabled = false;
  }
}

function cast() {
  return '<section class="cast-hero"><div><p class="eyebrow">Survivor · Season 51</p>' +
    '<h1>CASTAWAYS</h1></div></section>' +
    '<section class="cast-directory" aria-label="Season 51 roster">' +
    '<div class="cast-toolbar"><p>' + state.cast.length + ' castaways</p>' +
    '<a href="' + escapeHTML(state.source) + '">CBS cast announcement</a></div>' +
    '<div class="cast-grid">' + state.cast.map((person, index) =>
      '<article class="cast-card"><a class="cast-link" href="#cast/' + encodeURIComponent(person.id) +
      '"><div class="cast-portrait"><img src="./portraits/' +
      encodeURIComponent(person.id) + '.jpg" alt="" width="285" height="399"' +
      (index > 4 ? ' loading="lazy"' : '') + ' decoding="async"></div>' +
      '<div class="cast-caption"><h2>' + escapeHTML(person.name) + '</h2><p>' +
      escapeHTML(person.job) + ' <span aria-hidden="true">·</span> ' + person.age + '</p>' +
      '<p class="cast-town">' + escapeHTML(person.hometown) + '</p></div></a></article>'
    ).join('') + '</div></section>';
}

function castProfile(id) {
  const index = state.cast.findIndex(person => person.id === id);
  const person = state.cast[index];
  const back = '<a class="profile-back" href="#cast">All castaways</a>';
  if (!person) return '<section class="cast-profile">' + back + '<h1>Castaway not found</h1></section>';
  const neighbors = [state.cast[index - 1], state.cast[index + 1]];
  const details = [['Age at casting', person.age], ['Occupation', person.job], ['Hometown', person.hometown]];
  return '<section class="cast-profile">' + back + '<div class="profile-layout">' +
    '<div class="profile-photo"><img src="./portraits/' + encodeURIComponent(person.id) +
    '.jpg" alt="' + escapeHTML(person.name) + '" width="285" height="399"></div>' +
    '<div class="profile-details"><p class="eyebrow">Survivor · Season 51</p><h1>' +
    escapeHTML(person.name) + '</h1><dl>' + details.map(([term, value]) =>
      '<div><dt>' + term + '</dt><dd>' + escapeHTML(value) + '</dd></div>').join('') +
    '</dl><a href="' + escapeHTML(state.source) + '">CBS cast announcement</a></div></div>' +
    '<nav class="profile-neighbors" aria-label="Adjacent castaways">' + neighbors.map((neighbor, i) =>
      neighbor ? '<a href="#cast/' + encodeURIComponent(neighbor.id) + '"><span>' +
        (i === 0 ? 'Previous castaway' : 'Next castaway') + '</span>' + escapeHTML(neighbor.name) + '</a>' :
        '<span></span>').join('') + '</nav></section>';
}

function blankQuestion() {
  return {prompt:'', points:3, count:1, options:[], pool:'active', elimination:false};
}

const starterQuestions = [
  {...blankQuestion(), prompt:'Who wins individual immunity?'},
  {...blankQuestion(), prompt:'Which castaway goes home?', elimination:true},
  {...blankQuestion(), prompt:'Who says the episode title?', options:['jeff']},
  {...blankQuestion(), prompt:'Who receives votes at Tribal Council?', count:2},
  {...blankQuestion(), prompt:'Will anyone find an immunity idol?', pool:'custom', options:['Yes','No']},
  {...blankQuestion(), prompt:'Who has the most confessionals?'}
];

function questionLibrary() {
  const prior = state.rounds.filter(round => round.id !== draft.id && round.templateQuestions?.length);
  return [
    ...starterQuestions.map((question, i) => ({id:'starter/' + i, question, source:'Suggested'})),
    ...prior.flatMap(round => round.templateQuestions.map((question, i) =>
      ({id:round.id + '/' + i, question, source:'Episode ' + round.episode})))
  ].filter(item => item.question.prompt.trim());
}

function localInputTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp * 1000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function reusableQuestion(question) {
  const ids = new Set(state.cast.map(person => person.id));
  const castChoices = question.options.filter(option => ids.has(option));
  const active = question.pool === 'active' || (castChoices.length > 1 &&
    castChoices.length + Number(question.options.includes('jeff')) === question.options.length);
  return {...question, pool:active ? 'active' : 'custom',
    elimination:question.elimination || question.prompt === 'Which castaway will have their torch snuffed?',
    options:active ? question.options.filter(option => !ids.has(option)) : [...question.options]};
}

function scoringEliminations(round) {
  const auto = round.questions.flatMap((q, i) =>
    q.elimination || q.prompt === 'Which castaway will have their torch snuffed?' ? (round.answers?.[i] ?? []) : []);
  const roster = new Set(state.cast.map(person => person.id));
  const inferred = new Set(auto.filter(id => roster.has(id)));
  const saved = round.eliminated ?? [...inferred];
  const manual = saved.length !== inferred.size || saved.some(id => !inferred.has(id));
  const earlier = new Set(state.rounds.filter(item => item.episode < round.episode)
    .flatMap(item => item.eliminated ?? []));
  return '<div class="elimination-review"><h3>Who left the game?</h3>' +
    '<p>Accepted answers from marked vote-out questions update the remaining cast for later ballots.</p>' +
    '<label class="elimination-toggle"><input type="checkbox" name="elimination-override"' +
    (manual ? ' checked' : '') + '> Choose eliminations manually</label><div class="row manual-eliminations">' +
    state.cast.filter(p => !earlier.has(p.id) || saved.includes(p.id)).map(p =>
      '<label class="option"><input type="checkbox" name="eliminated" value="' + escapeHTML(p.id) +
      '"' + (saved.includes(p.id) ? ' checked' : '') + '>' + escapeHTML(p.name) + '</label>').join('') +
    '<p>Leave every name unchecked if nobody left.</p></div></div>';
}

function editForm() {
  const earlier = new Set(state.rounds.filter(item => item.episode < draft.episode).flatMap(item => item.eliminated ?? []));
  const reusable = questionLibrary();
  return '<form id="editor"><div class="host-episode-heading"><div><p class="eyebrow">Episode ' +
    draft.episode + '</p><h2>' + (draft.id ? 'Edit form' : 'Create form') +
    '</h2></div><button class="secondary" type="button" data-command="host-forms">All forms</button></div>' +
    '<div class="panel editor-details"><div class="editor-fields">' +
    field('Episode number', '<input type="number" name="episode" min="1" max="99" required value="' +
      escapeHTML(draft.episode) + '">') +
    field('Episode title', '<input name="title" maxlength="120" required value="' + escapeHTML(draft.title) + '">') +
    '</div></div>' +
    '<details class="panel reuse-questions"><summary>Use saved or suggested questions</summary>' +
    '<div class="question-library">' + reusable.map(item =>
      '<label><input type="checkbox" name="library-question" value="' + escapeHTML(item.id) +
      '"><span>' + escapeHTML(item.question.prompt) + '</span><small>' +
      escapeHTML(item.source) + ' · ' + item.question.points + ' pts</small></label>').join('') +
    '</div><button type="button" class="secondary" data-command="reuse-question">Add selected questions</button></details>' +
    '<h3>Questions and points</h3><p>Remaining castaways: ' + (state.cast.length - earlier.size) + '.</p>' +
    draft.questions.map((q, i) => '<fieldset data-question="' + i + '" data-pool="' +
      escapeHTML(q.pool ?? 'custom') + '"><legend>Question ' + (i + 1) + '</legend>' +
      '<div class="question-prompt">' +
      field('Question', '<input name="prompt" maxlength="300" required placeholder="e.g. Who wins immunity?" value="' + escapeHTML(q.prompt) + '">') +
      field('Points per correct answer', '<input name="points" type="number" min="1" max="100" value="' + escapeHTML(q.points) + '" required>') +
      '</div><div class="editor-fields question-settings">' +
      field('Answer options', select('pool', [['custom','Custom list'],['active','Remaining castaways']], q.pool ?? 'custom')) +
      field('Number of picks', '<input name="count" type="number" min="1" max="50" value="' + escapeHTML(q.count) + '" required>') + '</div>' +
      '<details class="question-extras"' + (q.pool !== 'active' || q.options.length ? ' open' : '') +
      '><summary>Answer list</summary>' +
      field('Custom answers or extra choices, one per line', '<textarea name="options">' +
        escapeHTML(q.options.map(label).join('\n')) + '</textarea>') + '</details>' +
      '<div class="row"><label><input type="checkbox" name="elimination"' +
      (q.elimination || q.prompt === 'Which castaway will have their torch snuffed?' ? ' checked' : '') +
      '> Use the correct answer to record who went home</label>' +
      '<button class="secondary" type="button" data-command="duplicate-question">Duplicate question</button>' +
      '<button class="secondary" type="button" data-command="remove">Remove question</button></div></fieldset>'
    ).join('') + '<button class="secondary" type="button" data-command="add">Write a question</button>' +
    '<section class="panel editor-publish"><h3>Publish your ballot</h3><div class="editor-fields">' +
    field('Pick deadline', '<input type="datetime-local" name="deadline" value="' + escapeHTML(draft.deadline) + '">') +
    field('Schedule opening (optional)', '<input type="datetime-local" name="opens" value="' + escapeHTML(draft.opens) + '">') +
    '</div><p>Leave the opening time blank to go live immediately. Approved members get a notification when picks open.</p>' +
    '<div class="row editor-actions">' +
    '<button name="save" value="draft" class="secondary" formnovalidate>Save draft</button>' +
    '<button type="button" class="secondary" data-command="preview-ballot">Preview form</button>' +
    '<button name="save" value="publish">' + (draft.opens ? 'Schedule form' : 'Publish form') + '</button></div></section></form>';
}

function hostLeaguePicker() {
  const owned = directory.rooms.filter(room => room.owner);
  if (!owned.length) return '';
  const selected = owned.some(room => room.slug === state.room.slug) ? state.room.slug : '';
  const options = owned.map(room => [room.slug, room.title]);
  if (!selected) options.unshift(['', 'Select a league']);
  return '<form id="host-league-picker" class="panel host-league-picker">' +
    field('Manage league', select('host-league', options, selected)) + '</form>';
}

function hostForms() {
  return '<section class="panel host-forms"><div class="host-episode-heading"><h2>Weekly forms</h2>' +
    '<button data-command="new">Create form</button></div>' +
    (state.rounds.length ? '<div class="table-wrap"><table><thead><tr>' +
      '<th scope="col">Episode</th><th scope="col">Form</th><th scope="col">Status</th>' +
      '<th scope="col">Responses</th><th scope="col">Action</th></tr></thead><tbody>' +
      state.rounds.map(round => '<tr><td>' + round.episode + '</td><td>' +
        escapeHTML(round.title) + '</td><td>' + round.status + '</td><td>' + round.count + '</td><td>' +
        '<button class="secondary" data-command="open-form" data-id="' + round.id + '">Open form</button>' +
        '</td></tr>').join('') + '</tbody></table></div>' :
    '<p>Create your first form with saved questions or write your own.</p>') + '</section>' +
    (seasonArchive ? '<section class="panel host-forms"><h2>Season 51 workbook</h2>' +
      '<p>Recorded draft and prediction totals, episode scoring events, and imported form history.</p>' +
      '<div class="row"><a class="button secondary" href="#standings/archive/redraft">Season standings</a>' +
      (seasonArchive.polls?.['12'] ? '<a class="button secondary" href="#analytics/redraft/12/picks">Episode 12 poll</a>' : '') +
      '</div>' + Object.values(importedForms).map(form => '<div class="host-episode-heading"><div><h3>Episode ' +
        form.episode + ' · ' + escapeHTML(form.title) + '</h3><p>' + form.responses.length +
        ' imported responses</p></div><button class="secondary" data-command="imported-responses" data-id="' +
        form.episode + '">View responses</button></div>').join('') + '</section>' : '');
}

function responseAnswer(pick) {
  return escapeHTML(pick?.map(label).join(', ') || '—');
}

function responseReview(round, imported = false, publicView = false) {
  const {questions, answers, responses} = publicView ? round : hostResponses;
  const controls = '<form id="response-filter">' +
    field('Show answers for', select('response-question', [
      ...questions.map((q, i) => [String(i), (i + 1) + '. ' + q.prompt]),
      ['all', 'All questions by player']
    ], responseQuestion)) + '</form>';
  const title = '<div class="host-episode-heading"><div><p class="eyebrow">Episode ' + round.episode +
    '</p><h2>Responses · ' + escapeHTML(round.title) + '</h2><p>' + responses.length +
    (responses.length === 1 ? ' ballot' : ' ballots') + '</p></div>' +
    (publicView ? '<a class="button secondary" href="#standings/archive/redraft">Season standings</a>' :
      '<button class="secondary" data-command="' + (imported ? 'host-forms">All forms' : 'cancel-editor">Back to form') +
      '</button>') + '</div>';
  if (!responses.length) return '<section class="panel">' + title + '<p>No one submitted this form.</p></section>';
  const key = index => answers === null ? imported ? 'Not included in workbook' : 'Not scored yet' :
    answers[index] === null ? 'Voided' : responseAnswer(answers[index]);
  if (responseQuestion === 'all') return '<section class="panel">' + title + controls +
    responses.map(player => '<details class="season-row"><summary><strong>' + escapeHTML(player.name) +
      '</strong><span>' + (player.points == null ? 'Not scored' : player.points + ' pts total') +
      '</span></summary><ol class="individual-responses">' + questions.map((q, i) => '<li><strong>' +
      escapeHTML(q.prompt) + '</strong><p>Pick: ' + responseAnswer(player.picks[i]) + '</p><p>Answer key: ' +
      key(i) + '</p></li>').join('') + '</ol>' +
      (player.feedback ? '<p>Note: ' + escapeHTML(player.feedback) + '</p>' : '') + '</details>').join('') +
    '</section>';
  const index = Number(responseQuestion);
  const scored = answers !== null;
  return '<section class="panel">' + title + controls + '<p class="response-answer-key"><strong>Answer key:</strong> ' +
    key(index) + '</p><div class="table-wrap"><table class="response-table"><thead><tr>' +
    '<th scope="col">Player</th><th scope="col">Pick</th>' + (scored ? '<th scope="col">Points</th>' : '') +
    '</tr></thead><tbody>' + responses.map(player => {
      const picks = player.picks[index] ?? [];
      const accepted = answers?.[index] ?? [];
      const points = picks.filter(option => accepted.includes(option)).length * questions[index].points;
      return '<tr><th scope="row">' + escapeHTML(player.name) + '</th><td>' + responseAnswer(picks) + '</td>' +
        (scored ? '<td>' + (answers[index] === null ? '—' : points) + '</td>' : '') + '</tr>';
    }).join('') + '</tbody></table></div></section>';
}

function host() {
  const picker = hostLeaguePicker();
  if (!state.admin) {
    const intro = hero('Host dashboard', 'Manage episodes and score a league.');
    if (picker) return intro + picker;
    return intro + '<section class="panel"><h2>Manage your leagues</h2>' +
      (directory.signedIn ? '<p>You can manage leagues you create.</p><a href="#leagues">Create a league</a>' :
        '<p>Sign in to choose a league you host.</p><a class="button" href="#signin/host">Sign in as a host</a>') +
      '</section>' + (state.room.slug === 'nicole' ? '<details class="panel"><summary>Use Nicole’s host key</summary>' +
        '<form id="login">' + field('Host key', '<input name="key" type="password" required>') +
        '<button>Unlock Nicole’s League</button></form></details>' : '');
  }
  const round = state.rounds.find(r => r.id === hostRound) ?? state.rounds[0];
  const tabs = [['episodes', 'Weekly forms'], ['draft', 'Season setup'], ['members', 'Members']];
  const header = hero('Host dashboard', state.room.title + ' · Season 51') + picker +
    '<div class="section-nav" aria-label="Host sections">' + tabs.map(([id, name]) =>
      '<button type="button" class="secondary" data-command="host-section" data-id="' + id +
      '" aria-pressed="' + (hostSection === id) + '">' + name + '</button>').join('') + '</div>';
  if (hostSection === 'members') return header +
    (state.room.invite ? '<section class="panel"><h2>Invite to this private room</h2><p><code>' +
      escapeHTML(state.room.invite) + '</code></p><button data-command="copy-invite">Copy invite code</button></section>' : '') + leagueTools(true);
  if (hostSection === 'draft') return header + leagueTools(false) +
    '<div class="panel row"><button class="secondary" data-command="refresh">Refresh CBS roster</button>' +
    (state.room.slug === 'nicole' ? '<button class="secondary" data-command="logout">Exit Nicole’s host session</button>' : '') +
    '</div>';
  if (draft) return header + (hostMode === 'preview' ? previewBallot() : editForm());
  if (hostMode === 'imported-responses' && hostResponses) return header + responseReview(hostResponses, true);
  if (!round || hostMode === 'library') return header + hostForms();
  if (hostMode === 'past-preview' && previewRound) return header + previewBallot();
  if (hostMode === 'responses' && hostResponses) return header + responseReview(round);
  const pickerRow = '<div class="host-episode-picker"><button class="secondary" data-command="host-forms">All forms</button>' +
    '<button data-command="new">Create form</button></div>';
  const action = (command, title, primary = false) => '<button' + (primary ? '' : ' class="secondary"') +
    ' data-command="' + command + '" data-id="' + round.id + '">' + title + '</button>';
  const status = round.status;
  const editable = status === 'Draft' || status === 'Scheduled';
  const when = status === 'Scheduled' ? 'Opens ' + localTime(round.opens) + ' · Closes ' + localTime(round.deadline) :
    status === 'Open' ? 'Closes ' + localTime(round.deadline) : '';
  const overview = '<section class="panel host-episode-overview"><p class="eyebrow">Episode ' + round.episode +
    ' · ' + status + '</p><h2>' + escapeHTML(round.title) + '</h2>' +
    (when ? '<p>' + when + '</p>' : '') + (status !== 'Draft' ? '<p>' + round.count + ' submissions</p>' : '') +
    '<div class="row">' + (editable ? action('edit', 'Edit questions', true) + (status === 'Scheduled' ?
      action('copy-round', 'Copy ballot link') : '') : status === 'Open' ?
      action('copy-round', 'Copy ballot link', true) + action('close', 'Lock picks to score') :
      action('score-episode', status === 'Scored' ? 'Edit episode scores' : 'Score episode', true) +
      action('view-responses', 'View responses')) + '</div></section>';
  if (!editable && status !== 'Open' && hostMode === 'score') return header +
    '<div class="host-episode-heading"><div><p class="eyebrow">Episode ' + round.episode +
    '</p><h2>Score ' + escapeHTML(round.title) + '</h2></div>' +
    action('cancel-editor', 'Back to episode') + '</div>' +
    '<form id="scoring" class="panel" data-id="' + round.id + '">' + workbookScoringPanel(round) +
    draftScoring(round) +
    '<section class="episode-score-segment"><h3>Weekly form answer key</h3>' +
    '<p>Select all accepted answers, including ties. Void questions that did not apply.</p>' +
    round.questions.map((q, i) => '<fieldset><legend>' + heading(q) + '</legend>' +
      controls(q, i, round.answers?.[i], true) +
      '<label><input type="checkbox" name="void' + i + '"' +
      (round.answers?.[i] === null ? ' checked' : '') + '> Void question</label></fieldset>').join('') +
    scoringEliminations(round) + '</section><div class="episode-score-publish"><p>' +
    'Publishing updates each player’s scorecard and the league standings.</p><button>' +
    (round.answers ? 'Update episode scores' : 'Publish episode scores') + '</button></div></form>' +
    (round.feedback.length ? '<section class="panel"><h2>Player feedback</h2>' +
    round.feedback.map(note => '<p>' + escapeHTML(note) + '</p>').join('') + '</section>' : '');
  const questions = round.questions.filter(q => q.prompt);
  const possible = questions.reduce((total, q) => total + q.points * q.count, 0);
  return header + pickerRow + overview + '<section class="panel"><div class="host-episode-heading">' +
    '<div><h3>Weekly questions</h3><p>' + questions.length + ' questions · ' + possible + ' possible points</p></div>' +
    (questions.length ? '<div class="row">' +
      (!editable ? action('view-saved-form', 'Preview form') : '') +
      action('duplicate', 'Reuse in next episode') + '</div>' : '') + '</div>' +
    '<ol class="host-question-list">' + questions.map(q => '<li><span>' + escapeHTML(q.prompt) +
      '</span><strong>' + q.points + (q.count > 1 ? ' pts per correct pick' : ' pts') + '</strong></li>').join('') +
    '</ol></section>';
}

function leagueTools(showMembers) {
  const {members, draft, categories} = state.league;
  const pending = members.filter(member => member.status === 'pending');
  const approved = members.filter(member => member.status === 'approved');
  const rosters = approved.filter(member => member.roster.length);
  if (showMembers) return '<section class="panel"><h2>League members</h2><p>' + approved.length + ' approved · ' +
    pending.length + ' waiting for review</p>' +
    (pending.length ? '<ul class="member-list">' + pending.map(member =>
      '<li><strong>' + escapeHTML(member.name) + '</strong><div class="row">' +
      '<button type="button" data-command="approve-member" data-id="' + member.id + '">Approve</button>' +
      '<button type="button" class="secondary" data-command="decline-member" data-id="' +
      member.id + '">Decline</button></div></li>').join('') + '</ul>' :
    '<p>No pending requests.</p>') +
    (approved.length ? '<details><summary>Approved members</summary><ul>' + approved.map(member =>
      '<li>' + escapeHTML(member.name) + '</li>').join('') + '</ul></details>' : '') +
    '</section>';
  return '<section class="panel"><h2>Season draft</h2><p>Draft ' + draft.status + ' · ' +
    draft.roster_size + ' castaways per roster</p><p>' + rosters.length + ' of ' +
    approved.length + ' approved players have saved a roster.</p>' +
    '<form id="draft-settings">' + field('Castaways per roster',
      '<input name="size" type="number" min="1" max="' + state.cast.length + '" value="' +
      draft.roster_size + '"' + (rosters.length ? ' readonly' : '') + ' required>') +
    field('Draft status', select('status', (draft.status === 'setup' ?
      [['setup','Setup'],['open','Open']] : [['open','Open'],['locked','Locked']]), draft.status)) +
    '<button>Save draft settings</button></form>' +
    (rosters.length ? rosterMatrix(rosters) : '') +
    '</section><section class="panel"><form id="draft-categories"><h2>Season roster scoring</h2>' +
    '<p>Set the point values for castaway achievements before play. Weekly questions have their own point values.</p>' +
    '<div id="category-rows">' + categoryGroups(categories).map(([group, rules]) =>
      (group ? '<h3>' + escapeHTML(group) + '</h3>' : '') + rules.map(categoryRow).join('')).join('') +
    '</div><div class="row">' +
    '<button type="button" class="secondary" data-command="add-category">Add category</button>' +
    '<button>Save draft categories</button></div></form></section>' +
    (state.league.platformAvailable ? '<section class="panel"><form id="platform-scoring">' +
      '<h2>Platform scoring</h2><p>Use Season 51 workbook results to fill draft events and supported answers for review. ' +
      'Your league’s point values still apply.</p><label><input type="checkbox" name="enabled"' +
      (state.league.platformScoring ? ' checked' : '') +
      '> Use workbook results</label><div class="row"><button>Save scoring mode</button></div></form></section>' : '');
}

function rosterMatrix(rosters) {
  const teams = rosters.map(member => ({name:member.name, picks:new Set(member.roster)}));
  const castaways = [...new Set(teams.flatMap(team => [...team.picks]))].map(id =>
    ({id, name:label(id), count:teams.filter(team => team.picks.has(id)).length}));
  castaways.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const shared = castaways.filter(person => person.count > 1).length;
  return '<section class="host-rosters"><div class="roster-heading"><div><h3>Submitted rosters</h3><p>' +
    teams.length + (teams.length === 1 ? ' roster' : ' rosters') + ' · ' + shared + ' shared ' +
    (shared === 1 ? 'castaway' : 'castaways') + '</p></div>' +
    (shared ? '<label><input type="checkbox" id="roster-shared"> Shared picks only</label>' : '') +
    '</div><div class="roster-key"><span class="pick-shared">Shared pick</span><span class="pick-unique">One roster</span></div>' +
    '<div class="table-wrap roster-matrix" aria-label="Roster overlap" tabindex="0"><table>' +
    '<thead><tr><th scope="col">Castaway</th><th scope="col">Picked by</th>' +
    teams.map(team => '<th scope="col">' + escapeHTML(team.name) + '</th>').join('') +
    '</tr></thead><tbody>' + castaways.map(person =>
      '<tr data-roster-count="' + person.count + '"><th scope="row"><a href="#cast/' +
      encodeURIComponent(person.id) + '">' + escapeHTML(person.name) + '</a></th><td>' +
      person.count + ' / ' + teams.length + '</td>' + teams.map(team => team.picks.has(person.id) ?
        '<td class="' + (person.count > 1 ? 'pick-shared' : 'pick-unique') + '">Picked</td>' :
        '<td class="pick-empty"><span aria-label="Not picked">—</span></td>').join('') + '</tr>'
    ).join('') + '</tbody></table></div></section>';
}

function render() {
  clearTimeout(picksWake);
  const route = location.hash.slice(1) || 'league';
  const signIn = /^signin(?:\/(host|leagues))?$/.exec(route);
  const signUp = /^register(?:\/(leagues))?$/.exec(route);
  const leagues = route === 'leagues' || route === 'rooms';
  const profile = route.startsWith('cast/');
  const scoreView = /^standings(?:\/(overall|draft|predictions))?$/.exec(route);
  const teamView = /^standings\/team\/([^/]+)$/.exec(route);
  const archiveView = /^standings\/archive\/(original|redraft|predictions)(?:\/(\d+))?$/.exec(route);
  const publicForm = /^standings\/archive\/forms\/(\d+)$/.exec(route);
  const analyticsView = /^analytics(?:\/(live(?:-draft|-predictions)?|original|redraft|predictions)(?:\/(\d+)(?:\/(recap|compare|picks))?)?)?$/.exec(route);
  const episodeLink = /^picks\/(\d+)$/.exec(route);
  if (episodeLink) pickRound = Number(episodeLink[1]);
  document.body.classList.toggle('full-island', Boolean(signIn || signUp) ||
    (route === 'league' && !state.name));
  document.body.classList.toggle('cast-page', route === 'cast' || profile);
  document.querySelector('#account-nav').innerHTML = state.name ?
    '<button type="button" id="signout" class="secondary">Sign out</button>' :
    '<a class="button secondary" href="#signin">Sign in</a>';
  document.querySelector('#signout')?.addEventListener('click', async () => {
    try {
      await request('signout', {});
      location.assign(location.pathname + '#leagues');
    } catch (error) { showError(error); }
  });
  document.querySelectorAll('header nav a').forEach(a => {
    if (a.hash === '#' + (profile ? 'cast' : episodeLink ? 'picks' :
      scoreView || teamView || archiveView || publicForm ? 'standings' : analyticsView ? 'analytics' :
      route === 'draft' || route === 'league' || leagues ? 'leagues' : route)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  app.innerHTML = '<div id="error" role="alert" hidden></div>' +
    (notice ? '<p class="notice" role="status">' + escapeHTML(notice) + '</p>' : '') +
    (route === 'league' ? league() : signIn ? landing(false, true, signIn[1] ?? 'league') :
      signUp ? landing(true, false, signUp[1] ?? 'league') : leagues ? leagueDirectory() :
      route === 'draft' ? draftRoom() : route === 'cast' ? cast() :
      profile ? castProfile(route.slice(5)) : route === 'host' ? host() :
      analyticsView ? analyticsPage(analyticsView[1], analyticsView[2], analyticsView[3]) :
      publicForm ? publicFormPage(publicForm[1]) :
      archiveView ? archivePage(archiveView[1], archiveView[2]) :
      teamView ? liveSeason(decodeRoute(teamView[1])) :
      scoreView ? (!scoreView[1] && seasonArchive && !state.combined.length ?
        archivePage('redraft') : standingsPage(scoreView[1] ?? 'overall')) : picks());
  app.setAttribute('aria-busy','false');
  renderNotifications();
}

function showError(error) {
  const box = document.querySelector('#error');
  box.hidden = false;
  box.textContent = error.message;
  box.scrollIntoView({block:'nearest'});
}

function readDraft() {
  const form = document.querySelector('#editor');
  const top = new FormData(form);
  const ids = new Map(state.cast.concat([{id:'jeff',name:'Jeff Probst'}]).map(p => [p.name, p.id]));
  return {id:draft.id, episode:Number(top.get('episode')), title:top.get('title'),
    deadline:top.get('deadline'), opens:top.get('opens'),
    questions:[...form.querySelectorAll('[data-question]')].map(fields => {
      const input = name => fields.querySelector('[name="' + name + '"]').value;
      return {prompt:input('prompt'), points:Number(input('points')), count:Number(input('count')),
        pool:input('pool'), elimination:fields.querySelector('[name="elimination"]').checked,
        options:input('options').split('\n').map(value => value.trim()).filter(Boolean).map(value => ids.get(value) ?? value)};
    })};
}

app.addEventListener('change', event => {
  if (event.target.form?.id === 'response-filter') {
    responseQuestion = event.target.value;
    render();
    app.querySelector('#response-filter select')?.focus();
    return;
  }
  if (event.target.id === 'roster-shared') {
    app.querySelectorAll('tr[data-roster-count="1"]').forEach(row => { row.hidden = event.target.checked; });
    return;
  }
  if (event.target.form?.id === 'host-league-picker') {
    if (event.target.value) location.assign(roomURL(event.target.value, 'host'));
    return;
  }
  if (changeAnalytics(event.target)) return;
  if (readBallot(event.target)) return;
  if (event.target.form?.id === 'editor' && event.target.name === 'opens') {
    event.target.form.querySelector('[value="publish"]').textContent =
      event.target.value ? 'Schedule form' : 'Publish form';
    return;
  }
  if (event.target.form?.id === 'editor' && event.target.name === 'pool') {
    const question = event.target.closest('[data-question]');
    question.dataset.pool = event.target.value;
    question.querySelector('.question-extras').open = event.target.value === 'custom' ||
      Boolean(question.querySelector('textarea').value.trim());
    return;
  }
  if (event.target.name === 'castaway') {
    const form = event.target.form;
    const size = state.league.draft.roster_size;
    const count = new FormData(form).getAll('castaway').length;
    if (count > size) event.target.checked = false;
    form.querySelector('#draft-count').textContent = count > size ?
      'Roster full · ' + size + ' of ' + size + ' selected' : count + ' of ' + size + ' selected';
    return;
  }
  if (event.target.name !== 'round') return;
  const id = Number(event.target.value);
  notice = '';
  pickRound = id;
  if (location.hash !== '#picks/' + id) {
    location.hash = 'picks/' + id;
    return;
  }
  render();
});

app.addEventListener('input', event => {
  if (event.target.form?.id === 'entry') {
    if (event.target.name === 'option-search') {
      const query = event.target.value.trim().toLocaleLowerCase();
      event.target.form.querySelectorAll('[data-option-label]').forEach(option => {
        option.hidden = !option.dataset.optionLabel.toLocaleLowerCase().includes(query);
      });
    }
    if (event.target.name === 'note') {
      const id = Number(event.target.form.dataset.id);
      const round = ballotRound(id);
      const ballot = ballotState(round);
      ballot.note = event.target.value;
      rememberBallot(round, ballot);
    }
    return;
  }
  if (event.target.id !== 'room-search') return;
  const query = event.target.value.trim().toLocaleLowerCase();
  const cards = [...app.querySelectorAll('.room-list [data-room-title]')];
  cards.forEach(card => { card.hidden = !card.dataset.roomTitle.toLocaleLowerCase().includes(query); });
  const count = cards.filter(card => !card.hidden).length;
  app.querySelector('#room-count').textContent = count ? count + (count === 1 ? ' league' : ' leagues') : 'No matching leagues';
});

app.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const values = new FormData(form);
  const id = Number(form.dataset.id);
  const round = state.rounds.find(r => r.id === id);
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    if (form.id === 'room-create' || form.id === 'room-invite') {
      const creating = form.id === 'room-create';
      const result = await request(creating ? 'create-room' : 'redeem-invite', Object.fromEntries(values));
      location.assign(roomURL(result.slug, creating ? 'host' : 'league'));
      return;
    }
    if (form.id === 'account') {
      await update(form.dataset.action, Object.fromEntries(values), '');
      location.hash = form.dataset.return || 'league';
    }
    if (form.id === 'login') await update('host', {key:values.get('key')}, 'Signed in as host.');
    if (form.id === 'draft-settings') await update('draft-settings',
      {status:values.get('status'), size:Number(values.get('size'))}, 'Draft settings saved.');
    if (form.id === 'draft-categories') {
      const points = values.getAll('points');
      const groups = values.getAll('group');
      const categories = values.getAll('category').map((name, i) =>
        ({name:name.trim(), points:Number(points[i]), group:groups[i]}));
      await update('categories', {categories}, 'Draft categories saved.');
    }
    if (form.id === 'platform-scoring') await update('platform-scoring', {enabled:values.has('enabled')},
      values.has('enabled') ? 'Workbook scoring enabled.' : 'Workbook scoring disabled.');
    if (form.id === 'draft-roster') await update('draft-picks',
      {choices:values.getAll('castaway')}, 'Your roster is saved.');
    if (form.id === 'entry') {
      if (id === 0) return;
      const ballot = ballotState(round);
      if (ballot.step !== round.questions.length) return;
      const missing = round.questions.findIndex((question, index) => ballot.picks[index].length !== question.count);
      if (missing >= 0) {
        ballot.step = missing;
        render();
        throw Error('Finish this question before submitting.');
      }
      await request('picks', {id, picks:ballot.picks, note:ballot.note});
      ballot.saved = true;
      rememberBallot(round, ballot);
      state = await request('state');
      notice = '';
      render();
      app.querySelector('.ballot-sheet')?.scrollIntoView({block:'start'});
    }
    if (form.id === 'scoring') {
      const answers = round.questions.map((q, i) => values.has('void' + i) ? null : values.getAll('q' + i));
      const eliminated = values.has('elimination-override') ? values.getAll('eliminated') : undefined;
      const castaways = values.getAll('castaway');
      const counts = values.getAll('count');
      const events = form.querySelector('#event-rows') ? values.getAll('category').map((category, i) =>
        ({category, castaway:castaways[i], count:Number(counts[i])})) : undefined;
      await update('score-episode', {id, answers, events, eliminated}, 'Episode scores and standings are updated for everyone.');
    }
    if (form.id === 'editor') {
      const current = readDraft();
      const publish = button?.value === 'publish';
      if (publish && !current.deadline) throw Error('Choose a pick deadline before publishing.');
      await request('round', {...current, publish,
        deadline:current.deadline ? new Date(current.deadline).toISOString() : null,
        opens:current.opens ? new Date(current.opens).toISOString() : null});
      state = await request('state');
      hostRound = state.rounds.find(r => r.episode === current.episode)?.id;
      draft = undefined;
      hostMode = 'overview';
      const saved = state.rounds.find(r => r.id === hostRound);
      notice = !publish ? 'Draft saved.' : saved?.status === 'Scheduled' ? 'Picks scheduled.' : 'Picks are open.';
      render();
      refreshNotifications();
    }
  } catch (error) { showError(error); }
  finally { if (button) button.disabled = false; }
});

app.addEventListener('click', async event => {
  const button = event.target.closest('[data-command]');
  if (!button) return;
  const command = button.dataset.command;
  const id = Number(button.dataset.id);
  notice = '';
  try {
    if (command === 'ballot-preview-exit') {
      hostMode = 'overview';
      render();
      app.querySelector('[data-command="preview-ballot"]')?.focus();
      return;
    }
    if (command.startsWith('ballot-')) {
      navigateBallot(button);
      return;
    }
    if (command === 'directory-join') {
      button.disabled = true;
      try {
        await request('join', {}, button.dataset.room);
        directory = await request('rooms');
        notice = 'Request sent. Check My leagues for your approval status.';
        render();
      } finally {
        button.disabled = false;
      }
      return;
    } else if (command === 'host-section') {
      hostSection = button.dataset.id;
      render();
      app.querySelector('[data-command="host-section"][aria-pressed="true"]')?.focus();
      return;
    } else if (command === 'cancel-editor') {
      draft = undefined;
      hostMode = 'overview';
    } else if (command === 'host-forms') {
      draft = undefined;
      hostMode = 'library';
    } else if (command === 'open-form') {
      hostRound = id;
      hostMode = 'overview';
    } else if (command === 'view-responses') {
      button.disabled = true;
      try {
        hostResponses = await request('form-responses', {id});
        hostRound = id;
        responseQuestion = '0';
        hostMode = 'responses';
      } finally {
        button.disabled = false;
      }
    } else if (command === 'imported-responses') {
      hostResponses = importedForms[String(id)];
      responseQuestion = 'all';
      hostMode = 'imported-responses';
    } else if (command === 'view-saved-form') {
      const saved = state.rounds.find(round => round.id === id);
      hostRound = id;
      prepareSavedPreview(saved);
      hostMode = 'past-preview';
    } else if (command === 'score-episode') {
      hostRound = id;
      hostMode = 'score';
    } else if (command === 'load-platform-results') {
      await loadWorkbookResults(button);
      return;
    } else if (command === 'preview-ballot') {
      draft = readDraft();
      preparePreview(draft);
      hostMode = 'preview';
      render();
      app.querySelector('.ballot-mast')?.scrollIntoView({block:'start'});
      return;
    } else if (command === 'add-category' || command === 'add-event') {
      const addingCategory = command === 'add-category';
      const round = state.rounds.find(r => r.id === id);
      const rows = document.querySelector(addingCategory ? '#category-rows' : '#event-rows');
      rows.insertAdjacentHTML('beforeend', addingCategory ? categoryRow() :
        eventRow(round.draftResults?.categories ?? state.league.categories));
      rows.lastElementChild.querySelector('input:not([type="hidden"]),select').focus();
      return;
    } else if (command === 'remove-score-row') {
      const form = button.form;
      button.closest('.score-row').remove();
      form.querySelector('[data-command^="add-"]').focus();
      return;
    } else if (command === 'copy-round') {
      const url = new URL('#picks/' + id, window.location.href);
      await navigator.clipboard.writeText(url.href);
      notice = 'Episode link copied.';
      render();
      return;
    } else if (command === 'copy-invite') {
      await navigator.clipboard.writeText(state.room.invite);
      notice = 'Invite code copied.';
      render();
      return;
    } else if (command === 'check-membership') {
      state = await request('state');
    } else if (command === 'approve-member' || command === 'decline-member') {
      const approved = command === 'approve-member';
      await update('membership', {id, status:approved ? 'approved' : 'declined'},
        approved ? 'Player approved.' : 'Request declined.');
      return;
    } else if (command === 'edit') {
      const round = state.rounds.find(r => r.id === id);
      draft = {id, episode:round.episode, title:round.title, opens:localInputTime(round.opens),
        deadline:localInputTime(round.plannedDeadline ?? round.deadline), questions:round.templateQuestions};
    } else if (command === 'new' || command === 'duplicate') {
      const prior = command === 'duplicate' ? state.rounds.find(r => r.id === id) : null;
      const episode = (state.rounds[0]?.episode ?? 0) + 1;
      draft = {episode, title:'Episode ' + episode, deadline:'', opens:'',
        questions:prior ? prior.templateQuestions.map(reusableQuestion) : [blankQuestion()]};
    } else if (command === 'reuse-question') {
      const selected = new Set(new FormData(button.form).getAll('library-question'));
      if (!selected.size) throw Error('Choose at least one question to add.');
      const questions = questionLibrary().filter(item => selected.has(item.id)).map(item => reusableQuestion(item.question));
      draft = readDraft();
      draft.questions = draft.questions.filter(q => q.prompt.trim() || q.options.length || q.elimination);
      draft.questions.push(...questions);
    } else if (command === 'duplicate-question') {
      const index = Number(button.closest('[data-question]').dataset.question);
      draft = readDraft();
      const source = draft.questions[index];
      draft.questions.splice(index + 1, 0, {...source, options:[...source.options]});
      render();
      const copy = app.querySelector('[data-question="' + (index + 1) + '"] [name="prompt"]');
      copy?.focus();
      copy?.select();
      return;
    } else if (command === 'add' || command === 'remove') {
      draft = readDraft();
      if (command === 'add') draft.questions.push(blankQuestion());
      else draft.questions.splice(Number(button.closest('[data-question]').dataset.question), 1);
    } else if (command === 'close') {
      if (confirm('Lock picks for this episode now?')) {
        hostRound = id;
        hostMode = 'score';
        await update('close', {id}, 'Picks are locked. Enter the correct answers below.');
      }
      return;
    } else if (command === 'refresh') {
      button.disabled = true;
      try { await update('refresh', {}, 'CBS roster refreshed.'); }
      finally { button.disabled = false; }
      return;
    } else if (command === 'logout') {
      draft = undefined;
      await update('logout', {}, 'Signed out of host tools.');
      return;
    }
    render();
  } catch (error) { showError(error); }
});

window.addEventListener('hashchange', () => {
  notice = '';
  if (state) render();
  if (location.hash.startsWith('#cast') || location.hash.startsWith('#standings/') ||
      location.hash.startsWith('#analytics')) {
    window.scrollTo(0, 0);
    const heading = app.querySelector('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({preventScroll: true});
  }
});
async function load() {
  directory = await request('rooms');
  try {
    state = await request('state');
  } catch (error) {
    if (!location.search) throw error;
    history.replaceState(null, '', location.pathname + '#leagues');
    state = await request('state');
    notice = error.message;
  }
  if (state.archiveAvailable) seasonArchive = await request('season-archive');
  if (state.publicFormsAvailable) publicForms = await request('public-forms');
  if (state.archiveFormsAvailable) importedForms = await request('season-form-archive');
  render();
  refreshNotifications();
}
load().catch(error => {
  app.textContent = error.message;
  app.setAttribute('aria-busy','false');
});

async function refreshLeagueResults() {
  const route = location.hash;
  if (!state || !/^#(?:league|standings|picks|analytics)(?:\/|$)/.test(route) ||
      app.querySelector('#entry')) return;
  const scoreKey = league => JSON.stringify(league.rounds.map(round =>
    [round.id, round.status, round.answers, round.draftResults, round.combined]));
  try {
    const fresh = await request('state');
    if (location.hash === route && !app.querySelector('#entry') && scoreKey(state) !== scoreKey(fresh)) {
      state = fresh;
      render();
    }
  } catch { /* Keep the current scorecard during a connection interruption. */ }
}

function refreshLeagueUpdates() {
  if (document.hidden) return;
  refreshNotifications();
  refreshLeagueResults();
}

setInterval(refreshLeagueUpdates, 20_000);
window.addEventListener('focus', refreshLeagueUpdates);
