// Frontend logic for StudyBuddy Feature 1: Simple Explanation

const onboardingCard = document.getElementById('onboarding-card');
const form = document.getElementById('explain-form');
const topicInput = document.getElementById('topic-input');
const levelSelect = document.getElementById('level-select');
const languageSelect = document.getElementById('language-select');
const submitBtn = document.getElementById('submit-btn');

const loadingState = document.getElementById('loading-state');
const errorBox = document.getElementById('error-box');
const resultsSection = document.getElementById('results-section');

const summaryText = document.getElementById('summary-text');
const keyPointsList = document.getElementById('keypoints-list');
const exampleText = document.getElementById('example-text');
const quizBtn = document.getElementById('quiz-btn');

// Track the last explained selection for the quiz button
let currentSelection = { topic: '', level: 'School', language: 'English' };

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

function clearError() {
  errorBox.textContent = '';
  errorBox.classList.add('hidden');
}

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.textContent = isLoading ? 'Explaining...' : 'Explain Topic';
  loadingState.classList.toggle('hidden', !isLoading);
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

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError();

  const topic = topicInput.value.trim();
  const level = levelSelect.value;
  const language = languageSelect.value;

  if (!topic) {
    showError('Please enter a topic to explain.');
    return;
  }

  if (topic.length > 100) {
    showError('Topic must be 100 characters or fewer.');
    return;
  }

  resultsSection.classList.add('hidden');
  setLoading(true);

  try {
    const response = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, level, language }),
    });

    const data = await response.json();

    if (!response.ok) {
      showError(data.error || 'Something went wrong. Please try again.');
      return;
    }

    currentSelection = { topic, level, language };
    renderExplanation(data);
  } catch {
    showError('Network error. Please check your connection and try again.');
  } finally {
    setLoading(false);
  }
});

// Navigate to quiz page with the current topic, level, and language
quizBtn.addEventListener('click', () => {
  const params = new URLSearchParams({
    topic: currentSelection.topic || topicInput.value.trim(),
    level: currentSelection.level || levelSelect.value,
    language: currentSelection.language || languageSelect.value,
  });
  window.location.href = `quiz.html?${params.toString()}`;
});
