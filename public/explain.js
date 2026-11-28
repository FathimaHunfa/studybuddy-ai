// Frontend logic for StudyBuddy Feature 1: Simple Explanation

const { postJSON, showError, clearError, setLoadingBanner } = window.StudyBuddyUI;

const onboardingCard  = document.getElementById('onboarding-card');
const form            = document.getElementById('explain-form');
const topicInput      = document.getElementById('topic-input');
const levelSelect     = document.getElementById('level-select');
const languageSelect  = document.getElementById('language-select');
const submitBtn       = document.getElementById('submit-btn');
const loadingState    = document.getElementById('loading-state');
const errorBox        = document.getElementById('error-box');
const resultsSection  = document.getElementById('results-section');
const summaryText     = document.getElementById('summary-text');
const keyPointsList   = document.getElementById('keypoints-list');
const exampleText     = document.getElementById('example-text');
const quizBtn         = document.getElementById('quiz-btn');

// Track the last successfully explained selection for the quiz button
let currentSelection = { topic: '', level: 'School', language: 'English' };
// Track the last submitted params so the Retry button can re-use them
let lastSubmittedParams = null;

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.textContent = isLoading ? 'Explaining…' : 'Explain Topic';
  setLoadingBanner(loadingState, isLoading);
}

function renderExplanation(data) {
  summaryText.textContent = data.summary;
  exampleText.textContent = data.example;

  // Clear and rebuild list items safely using textContent
  keyPointsList.replaceChildren();
  data.keyPoints.forEach((point) => {
    const li = document.createElement('li');
    li.textContent = point;
    keyPointsList.appendChild(li);
  });

  // Hide onboarding placeholder once real results arrive
  if (onboardingCard) onboardingCard.classList.add('hidden');
  resultsSection.classList.remove('hidden');
}

async function requestExplanation(params) {
  clearError(errorBox);
  resultsSection.classList.add('hidden');
  setLoading(true);

  try {
    const data = await postJSON('/api/explain', params);
    currentSelection = { topic: params.topic, level: params.level, language: params.language };
    renderExplanation(data);
  } catch (err) {
    showError(errorBox, err.message, () => requestExplanation(params));
  } finally {
    setLoading(false);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearError(errorBox);

  const topic    = topicInput.value.trim();
  const level    = levelSelect.value;
  const language = languageSelect.value;

  if (!topic) {
    showError(errorBox, 'Please enter a topic to explain.');
    topicInput.focus();
    return;
  }

  if (topic.length > 100) {
    showError(errorBox, 'Topic must be 100 characters or fewer.');
    topicInput.focus();
    return;
  }

  lastSubmittedParams = { topic, level, language };
  requestExplanation(lastSubmittedParams);
});

// Navigate to quiz page with the current topic, level, and language
quizBtn.addEventListener('click', () => {
  const params = new URLSearchParams({
    topic:    currentSelection.topic    || topicInput.value.trim(),
    level:    currentSelection.level    || levelSelect.value,
    language: currentSelection.language || languageSelect.value,
  });
  window.location.href = `quiz.html?${params.toString()}`;
});
