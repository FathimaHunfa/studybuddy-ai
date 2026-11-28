// Frontend logic for StudyBuddy Quiz page (uses textContent only, never innerHTML)

const { postJSON, showError, clearError, setLoadingBanner } = window.StudyBuddyUI;

const ALLOWED_LEVELS    = ['School', 'A/L', 'University'];
const ALLOWED_LANGUAGES = ['English', 'Tamil', 'Tamil + English'];
const PROGRESS_STORAGE_KEY = 'studybuddy_progress';

const quizMeta           = document.getElementById('quiz-meta');
const quizPlaceholder    = document.getElementById('quiz-placeholder');
const setupSection       = document.getElementById('setup-section');
const setupForm          = document.getElementById('setup-form');
const setupTopic         = document.getElementById('setup-topic');
const setupLevel         = document.getElementById('setup-level');
const setupLanguage      = document.getElementById('setup-language');
const setupSubmitBtn     = document.getElementById('setup-submit-btn');

const loadingState       = document.getElementById('loading-state');
const errorBox           = document.getElementById('error-box');
const scoreSection       = document.getElementById('score-section');
const scoreText          = document.getElementById('score-text');
const tryAgainBtn        = document.getElementById('try-again-btn');
const progressBtn        = document.getElementById('progress-btn');

const quizForm           = document.getElementById('quiz-form');
const questionsContainer = document.getElementById('questions-container');
const submitQuizBtn      = document.getElementById('submit-quiz-btn');

let activeParams     = null;
let currentQuestions = [];

// ── Helpers ──────────────────────────────────────────────────

function setLoading(isLoading) {
  setLoadingBanner(loadingState, isLoading);
  if (setupSubmitBtn) setupSubmitBtn.disabled = isLoading;
}

function readParamsFromURL() {
  const params   = new URLSearchParams(window.location.search);
  const topic    = (params.get('topic')    || '').trim();
  const level    = (params.get('level')    || '').trim();
  const language = (params.get('language') || '').trim();

  const valid =
    topic.length > 0 &&
    topic.length <= 100 &&
    ALLOWED_LEVELS.includes(level) &&
    ALLOWED_LANGUAGES.includes(language);

  return valid ? { topic, level, language } : null;
}

function updateSubmitState() {
  if (!currentQuestions.length) {
    submitQuizBtn.disabled = true;
    return;
  }
  const allAnswered = currentQuestions.every((_, idx) =>
    quizForm.querySelector(`input[name="question-${idx}"]:checked`) !== null
  );
  submitQuizBtn.disabled = !allAnswered;
}

// ── Render questions ──────────────────────────────────────────

function renderQuestions(questions) {
  currentQuestions = questions;
  questionsContainer.replaceChildren();
  scoreSection.classList.add('hidden');
  submitQuizBtn.disabled = true;
  submitQuizBtn.classList.remove('hidden');

  questions.forEach((q, qIdx) => {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'question-card';
    fieldset.dataset.index = String(qIdx);

    const legend = document.createElement('legend');
    legend.className = 'question-legend';
    legend.textContent = `Q${qIdx + 1}. ${q.question}`;
    fieldset.appendChild(legend);

    const optionsList = document.createElement('div');
    optionsList.className = 'options-list';

    q.options.forEach((optionText, optIdx) => {
      const label = document.createElement('label');
      label.className = 'option-label';

      const radio = document.createElement('input');
      radio.type  = 'radio';
      radio.name  = `question-${qIdx}`;
      radio.value = String(optIdx);
      radio.addEventListener('change', updateSubmitState);

      const span = document.createElement('span');
      span.textContent = optionText;

      label.appendChild(radio);
      label.appendChild(span);
      optionsList.appendChild(label);
    });

    fieldset.appendChild(optionsList);

    const feedback = document.createElement('div');
    feedback.className = 'feedback-row hidden';
    feedback.setAttribute('aria-live', 'polite');
    fieldset.appendChild(feedback);

    questionsContainer.appendChild(fieldset);
  });

  if (quizPlaceholder) quizPlaceholder.classList.add('hidden');
  quizForm.classList.remove('hidden');
}

// ── Load quiz from API ────────────────────────────────────────

async function loadQuiz(params) {
  activeParams = params;
  clearError(errorBox);
  setupSection.classList.add('hidden');
  if (quizPlaceholder) quizPlaceholder.classList.add('hidden');
  quizForm.classList.add('hidden');
  scoreSection.classList.add('hidden');

  quizMeta.textContent = `Topic: ${params.topic} | Level: ${params.level} | Language: ${params.language}`;
  quizMeta.classList.remove('hidden');

  setLoading(true);

  try {
    const data = await postJSON('/api/quiz', params);
    renderQuestions(data.questions);
  } catch (err) {
    // Reset the subtitle so it doesn't show stale topic info on failure
    quizMeta.textContent = 'Test your knowledge with 5 multiple-choice questions.';
    showError(errorBox, err.message, () => loadQuiz(params));
    // Re-show setup so user can change params if they want
    setupSection.classList.remove('hidden');
  } finally {
    setLoading(false);
  }
}

// ── Grade quiz on submit ──────────────────────────────────────

quizForm.addEventListener('submit', (event) => {
  event.preventDefault();

  let score = 0;
  const fieldsets = questionsContainer.querySelectorAll('fieldset.question-card');

  currentQuestions.forEach((q, qIdx) => {
    const selected    = quizForm.querySelector(`input[name="question-${qIdx}"]:checked`);
    const chosenIndex = selected ? Number(selected.value) : -1;
    const isCorrect   = chosenIndex === q.correctIndex;
    if (isCorrect) score++;

    const fieldset = fieldsets[qIdx];
    fieldset.classList.add(isCorrect ? 'question-card--correct' : 'question-card--wrong');

    // Lock all radio options after grading
    fieldset.querySelectorAll('input[type="radio"]').forEach((r) => { r.disabled = true; });

    // Show feedback (Correct/Wrong badge + explanation)
    const feedback = fieldset.querySelector('.feedback-row');
    feedback.replaceChildren();

    const badge = document.createElement('span');
    badge.className = `badge ${isCorrect ? 'badge--ok' : 'badge--warn'}`;
    badge.textContent = isCorrect ? '✓ Correct' : '✗ Wrong';

    const explanation = document.createElement('span');
    explanation.textContent = isCorrect
      ? q.explanation
      : `Correct answer: ${q.options[q.correctIndex]}. ${q.explanation}`;

    feedback.appendChild(badge);
    feedback.appendChild(explanation);
    feedback.classList.remove('hidden');
  });

  submitQuizBtn.disabled = true;
  submitQuizBtn.classList.add('hidden');
  scoreText.textContent = `Your Score: ${score} / ${currentQuestions.length}`;
  scoreSection.classList.remove('hidden');
  scoreSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  // Save finished quiz result to localStorage
  if (activeParams) {
    saveQuizProgress({
      topic:    activeParams.topic,
      level:    activeParams.level,
      language: activeParams.language,
      score,
      total: 5,
      date: new Date().toISOString(),
    });
  }
});

// ── Persist progress ──────────────────────────────────────────

function saveQuizProgress(entry) {
  let history = [];
  try {
    const raw    = localStorage.getItem(PROGRESS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    history      = Array.isArray(parsed) ? parsed : [];
  } catch {
    history = [];
  }
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify([entry, ...history]));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

// ── Setup form (manual entry) ─────────────────────────────────

setupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  clearError(errorBox);

  const topic    = setupTopic.value.trim();
  const level    = setupLevel.value;
  const language = setupLanguage.value;

  if (!topic || topic.length > 100) {
    showError(errorBox, 'Please enter a topic (1 to 100 characters).');
    setupTopic.focus();
    return;
  }

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('topic', topic);
  nextUrl.searchParams.set('level', level);
  nextUrl.searchParams.set('language', language);
  window.history.replaceState({}, '', nextUrl.toString());

  loadQuiz({ topic, level, language });
});

tryAgainBtn.addEventListener('click', () => {
  if (activeParams) loadQuiz(activeParams);
});

progressBtn.addEventListener('click', () => {
  window.location.href = 'progress.html';
});

// ── Init ──────────────────────────────────────────────────────

const urlParams = readParamsFromURL();
if (urlParams) {
  loadQuiz(urlParams);
} else {
  setupSection.classList.remove('hidden');
}
