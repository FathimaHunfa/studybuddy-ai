// Frontend logic for StudyBuddy Quiz page (uses textContent only, never innerHTML)

const ALLOWED_LEVELS = ['School', 'A/L', 'University'];
const ALLOWED_LANGUAGES = ['English', 'Tamil', 'Tamil + English'];
const PROGRESS_STORAGE_KEY = 'studybuddy_progress';

const quizMeta = document.getElementById('quiz-meta');
const quizPlaceholder = document.getElementById('quiz-placeholder');
const setupSection = document.getElementById('setup-section');
const setupForm = document.getElementById('setup-form');
const setupTopic = document.getElementById('setup-topic');
const setupLevel = document.getElementById('setup-level');
const setupLanguage = document.getElementById('setup-language');

const loadingState = document.getElementById('loading-state');
const errorBox = document.getElementById('error-box');
const scoreSection = document.getElementById('score-section');
const scoreText = document.getElementById('score-text');
const tryAgainBtn = document.getElementById('try-again-btn');
const progressBtn = document.getElementById('progress-btn');

const quizForm = document.getElementById('quiz-form');
const questionsContainer = document.getElementById('questions-container');
const submitQuizBtn = document.getElementById('submit-quiz-btn');

let activeParams = null;
let currentQuestions = [];

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

function clearError() {
  errorBox.textContent = '';
  errorBox.classList.add('hidden');
}

function setLoading(isLoading) {
  loadingState.classList.toggle('hidden', !isLoading);
}

function readParamsFromURL() {
  const params = new URLSearchParams(window.location.search);
  const topic = (params.get('topic') || '').trim();
  const level = (params.get('level') || '').trim();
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

  const allAnswered = currentQuestions.every((_, idx) => {
    return quizForm.querySelector(`input[name="question-${idx}"]:checked`) !== null;
  });

  submitQuizBtn.disabled = !allAnswered;
}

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
      radio.type = 'radio';
      radio.name = `question-${qIdx}`;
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
    fieldset.appendChild(feedback);

    questionsContainer.appendChild(fieldset);
  });

  if (quizPlaceholder) quizPlaceholder.classList.add('hidden');
  quizForm.classList.remove('hidden');
}

async function loadQuiz(params) {
  activeParams = params;
  clearError();
  setupSection.classList.add('hidden');
  if (quizPlaceholder) quizPlaceholder.classList.add('hidden');
  quizForm.classList.add('hidden');
  scoreSection.classList.add('hidden');

  quizMeta.textContent = `Topic: ${params.topic} | Level: ${params.level} | Language: ${params.language}`;
  quizMeta.classList.remove('hidden');

  setLoading(true);

  try {
    const response = await fetch('/api/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const data = await response.json();

    if (!response.ok) {
      showError(data.error || 'Could not load quiz questions. Please try again.');
      setupSection.classList.remove('hidden');
      return;
    }

    renderQuestions(data.questions);
  } catch {
    showError('Network error while loading the quiz. Please try again.');
    setupSection.classList.remove('hidden');
  } finally {
    setLoading(false);
  }
}

quizForm.addEventListener('submit', (event) => {
  event.preventDefault();

  let score = 0;
  const fieldsets = questionsContainer.querySelectorAll('fieldset.question-card');

  currentQuestions.forEach((q, qIdx) => {
    const selected = quizForm.querySelector(`input[name="question-${qIdx}"]:checked`);
    const chosenIndex = selected ? Number(selected.value) : -1;
    const isCorrect = chosenIndex === q.correctIndex;

    if (isCorrect) {
      score++;
    }

    const fieldset = fieldsets[qIdx];
    fieldset.classList.add(isCorrect ? 'question-card--correct' : 'question-card--wrong');

    // Lock all radio options after grading
    const radios = fieldset.querySelectorAll('input[type="radio"]');
    radios.forEach((r) => {
      r.disabled = true;
    });

    // Show explicit text marker (Correct / Wrong) + explanation
    const feedback = fieldset.querySelector('.feedback-row');
    feedback.replaceChildren();

    const badge = document.createElement('span');
    badge.className = `status-badge ${isCorrect ? 'correct' : 'wrong'}`;
    badge.textContent = isCorrect ? 'Correct' : 'Wrong';

    const explanation = document.createElement('span');
    const correctOption = q.options[q.correctIndex];
    explanation.textContent = isCorrect
      ? q.explanation
      : `Correct answer: ${correctOption}. ${q.explanation}`;

    feedback.appendChild(badge);
    feedback.appendChild(explanation);
    feedback.classList.remove('hidden');
  });

  submitQuizBtn.disabled = true;
  submitQuizBtn.classList.add('hidden');
  scoreText.textContent = `Your Score: ${score} / ${currentQuestions.length}`;
  scoreSection.classList.remove('hidden');
  scoreSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  // Save finished quiz result to localStorage (newest first)
  if (activeParams) {
    saveQuizProgress({
      topic: activeParams.topic,
      level: activeParams.level,
      language: activeParams.language,
      score,
      total: 5,
      date: new Date().toISOString(),
    });
  }
});

/**
 * Safely prepend a finished quiz result to localStorage.
 */
function saveQuizProgress(entry) {
  let history = [];
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    history = Array.isArray(parsed) ? parsed : [];
  } catch {
    history = [];
  }

  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify([entry, ...history]));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

setupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  clearError();

  const topic = setupTopic.value.trim();
  const level = setupLevel.value;
  const language = setupLanguage.value;

  if (!topic || topic.length > 100) {
    showError('Please enter a topic (1 to 100 characters).');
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
  if (activeParams) {
    loadQuiz(activeParams);
  }
});

progressBtn.addEventListener('click', () => {
  window.location.href = 'progress.html';
});

// Initialize on page load
const urlParams = readParamsFromURL();
if (urlParams) {
  loadQuiz(urlParams);
} else {
  setupSection.classList.remove('hidden');
}
