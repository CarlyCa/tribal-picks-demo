const ballots = new Map();
let previewRound;

function ballotRound(id) {
  return id === 0 ? previewRound : state.rounds.find(round => round.id === id);
}

function ballotKey(round) {
  return 'tribal-ballot/' + state.room.slug + '/' + state.name + '/' + round.id;
}

function rememberBallot(round, ballot) {
  if (round.preview) return;
  try {
    if (ballot.saved) sessionStorage.removeItem(ballotKey(round));
    else sessionStorage.setItem(ballotKey(round), JSON.stringify(ballot));
  } catch { /* Storage may be disabled. The current ballot still works. */ }
}

function ballotState(round) {
  const key = ballotKey(round);
  const signature = JSON.stringify(round.questions);
  let ballot = ballots.get(key);
  if (!ballot && !round.preview) {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key));
      if (stored?.signature === signature && Array.isArray(stored.picks) &&
          stored.picks.every(Array.isArray) && Number.isInteger(stored.step) &&
          stored.step >= 0 && stored.step <= round.questions.length &&
          stored.picks.length === round.questions.length) ballot = stored;
    } catch { /* Storage may be disabled. */ }
  }
  if (!ballot || ballot.signature !== signature) {
    const previous = ballot?.picks ?? round.mine ?? [];
    ballot = {
      signature, step:0, saved:Boolean(round.mine), note:ballot?.note ?? round.note,
      picks:round.questions.map((q, i) => (previous[i] ?? [])
        .filter(option => q.options.includes(option)).slice(0, q.count))
    };
  }
  ballots.set(key, ballot);
  return ballot;
}

function ballotForm(round) {
  const ballot = ballotState(round);
  const size = round.questions.length;
  if (ballot.saved) return '<section class="ballot-sheet"><h2>Picks submitted</h2>' +
    '<p>Your ballot is saved. You can change your picks until ' + localTime(round.deadline) + '.</p>' +
    '<button type="button" class="secondary" data-command="ballot-edit" data-id="' +
    round.id + '">Review or edit picks</button></section>';
  const step = ballot.step;
  const completed = round.questions.filter((q, index) => ballot.picks[index].length === q.count).length;
  const progress = '<div class="ballot-progress"><p><strong>' + (step === size ? 'Review your picks' :
    'Question ' + (step + 1) + ' of ' + size) + '</strong><span>' + completed + ' answered</span></p>' +
    '<progress value="' + completed + '" max="' + size + '" aria-label="Questions answered"></progress></div>';
  const action = (command, text, extra = '') => '<button type="button" data-command="' + command +
    '" data-id="' + round.id + '"' + extra + '>' + text + '</button>';
  let body;
  if (step === size) {
    body = '<h2 tabindex="-1">Review your picks</h2><ol class="ballot-review">' +
      round.questions.map((q, i) => '<li><div><strong>' + escapeHTML(q.prompt) + '</strong><p>' +
        escapeHTML(ballot.picks[i].map(label).join(', ') || (q.count ? 'Unanswered' : 'No eligible options')) +
        '</p></div>' + action('ballot-jump', 'Edit', ' class="secondary" data-step="' + i +
          '" aria-label="Edit question ' + (i + 1) + '"') + '</li>').join('') + '</ol>' +
      field('Note to the host (optional)', '<textarea name="note" maxlength="1000">' +
        escapeHTML(ballot.note) + '</textarea>') +
      '<div class="ballot-actions">' + action('ballot-back', 'Back', ' class="secondary"') +
      (round.preview ? action('ballot-preview-exit', round.readOnly ? 'Back to form' : 'Back to builder') :
        '<button>' + (round.mine ? 'Save changes' : 'Submit picks') + '</button>') + '</div>';
  } else {
    const question = round.questions[step];
    body = '<fieldset><legend tabindex="-1">' + escapeHTML(question.prompt) + '</legend>' +
      '<p id="ballot-instruction" aria-live="polite">' + ballotInstruction(question, ballot.picks[step]) + '</p>' +
      (question.options.length > 10 ? field('Find an option', '<input type="search" name="option-search" autocomplete="off">') : '') +
      '<div class="ballot-options">' + question.options.map(option => {
        const person = state.cast.find(person => person.id === option);
        return '<label class="ballot-option" data-option-label="' + escapeHTML(label(option)) + '">' +
          (person ? '<img src="./portraits/' + encodeURIComponent(option) + '.jpg" width="38" height="50" alt="" loading="lazy">' : '') +
          '<span>' + escapeHTML(label(option)) + '</span><input type="' + (question.count === 1 ? 'radio' : 'checkbox') +
          '" name="answer" value="' + escapeHTML(option) + '"' +
          (ballot.picks[step].includes(option) ? ' checked' : '') + '></label>';
      }).join('') + '</div></fieldset>' +
      '<div class="ballot-actions">' + (step ? action('ballot-back', 'Back', ' class="secondary"') : '<span></span>') +
      action('ballot-next', step === size - 1 ? 'Review picks' : 'Continue',
        ballot.picks[step].length === question.count ? '' : ' disabled') + '</div>';
  }
  return '<form id="entry" class="ballot-sheet" data-id="' + round.id + '">' + progress + body + '</form>';
}

function ballotInstruction(question, picks) {
  if (!question.count) return 'No eligible castaways for this question.';
  const value = question.points + (question.count > 1 ? ' points per correct pick' : ' points');
  return (question.count > 1 ? 'Choose ' + question.count + ' · ' + picks.length + ' selected' :
    'Choose one') + ' · ' + value;
}

function readBallot(target) {
  const form = target.form;
  if (form?.id !== 'entry' || target.name !== 'answer') return false;
  const round = ballotRound(Number(form.dataset.id));
  const ballot = ballotState(round);
  const question = round.questions[ballot.step];
  const choices = new FormData(form).getAll('answer');
  if (choices.length > question.count) target.checked = false;
  else ballot.picks[ballot.step] = choices;
  rememberBallot(round, ballot);
  const next = form.querySelector('[data-command="ballot-next"]');
  next.disabled = ballot.picks[ballot.step].length !== question.count;
  form.querySelector('#ballot-instruction').textContent = ballotInstruction(question, ballot.picks[ballot.step]);
  form.querySelector('progress').value = round.questions.filter((q, i) => ballot.picks[i].length === q.count).length;
  form.querySelector('.ballot-progress p span').textContent = form.querySelector('progress').value + ' answered';
  return true;
}

function navigateBallot(button) {
  const round = ballotRound(Number(button.dataset.id));
  const ballot = ballotState(round);
  const command = button.dataset.command;
  if (command === 'ballot-edit') {
    ballot.saved = false;
    ballot.step = round.questions.length;
  } else if (command === 'ballot-jump') ballot.step = Number(button.dataset.step);
  else if (command === 'ballot-back') ballot.step = Math.max(0, ballot.step - 1);
  else if (ballot.picks[ballot.step]?.length === round.questions[ballot.step]?.count) ballot.step += 1;
  rememberBallot(round, ballot);
  render();
  const heading = app.querySelector('#entry legend, #entry h2');
  heading?.focus({preventScroll:true});
  app.querySelector('#entry')?.scrollIntoView({block:'start'});
}

function preparePreview(draft) {
  const castIds = state.cast.map(person => person.id);
  const eliminated = new Set(state.rounds.filter(round => round.episode < draft.episode)
    .flatMap(round => round.eliminated ?? []));
  const active = castIds.filter(id => !eliminated.has(id));
  const questions = draft.questions.map(q => ({...q,
    options:q.pool === 'active' ? [...new Set([...active, ...q.options.filter(option => !castIds.includes(option))])] : q.options
  }));
  if (!questions.length || questions.some(q => !q.prompt.trim() || q.count < 1 || q.points < 1 ||
      q.options.length < q.count || new Set(q.options).size !== q.options.length)) {
    throw Error('Complete each question, its point value, and its answer choices before previewing.');
  }
  previewRound = {id:0, preview:true, title:draft.title, episode:draft.episode, questions, note:''};
  ballots.delete(ballotKey(previewRound));
}

function prepareSavedPreview(round) {
  previewRound = {...round, id:0, mine:null, preview:true, readOnly:true, note:''};
  ballots.delete(ballotKey(previewRound));
}

function previewBallot() {
  return '<section class="ballot-mast"><div><p class="eyebrow">Preview · Episode ' +
    previewRound.episode + '</p><h1>' + escapeHTML(previewRound.title) +
    '</h1><p>Only you can see this preview.</p></div>' +
    '<button class="secondary" data-command="ballot-preview-exit">' +
    (previewRound.readOnly ? 'Back to form' : 'Back to builder') + '</button></section>' +
    ballotForm(previewRound);
}
