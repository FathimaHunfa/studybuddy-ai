// Frontend logic for StudyBuddy Feature 4: Ask About a Photo (uses textContent only)

const { postJSON, showError, clearError, setLoadingBanner } = window.StudyBuddyUI;

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_DIMENSION_PX = 1600;

const form               = document.getElementById('ask-form');
const photoInput         = document.getElementById('photo-input');
const photoPreviewWrap   = document.getElementById('photo-preview-wrap');
const photoPreviewImg    = document.getElementById('photo-preview-img');
const removePhotoBtn     = document.getElementById('remove-photo-btn');
const questionInput      = document.getElementById('question-input');
const levelSelect        = document.getElementById('level-select');
const languageSelect     = document.getElementById('language-select');
const submitBtn          = document.getElementById('submit-btn');

const loadingState       = document.getElementById('loading-state');
const errorBox           = document.getElementById('error-box');
const resultsSection     = document.getElementById('results-section');
const onboardingCard     = document.getElementById('onboarding-card');

const betterPhotoBox     = document.getElementById('better-photo-box');
const betterPhotoText    = document.getElementById('better-photo-text');
const answerText         = document.getElementById('answer-text');
const keyPointsList      = document.getElementById('keypoints-list');
const askAnotherBtn      = document.getElementById('ask-another-btn');

let currentFile = null;

// ── UI Helpers ───────────────────────────────────────────────

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.textContent = isLoading ? 'Analyzing photo…' : 'Ask StudyBuddy';
  setLoadingBanner(loadingState, isLoading);
}

function clearSelectedPhoto() {
  currentFile = null;
  photoInput.value = '';
  photoPreviewImg.src = '';
  photoPreviewWrap.classList.add('hidden');
}

// ── Photo Processing & Compression ───────────────────────────

/**
 * Load a File into an HTML Image element.
 */
function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => resolve({ img, dataUrl: e.target.result });
      img.onerror = () => reject(new Error('Could not read image file.'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Convert file to base64, compressing via canvas if dimensions exceed 1600px.
 */
async function processImageFile(file) {
  const { img, dataUrl } = await loadImageFromFile(file);

  let finalBase64 = '';
  let finalMime = file.type;

  const needsResize = img.width > MAX_DIMENSION_PX || img.height > MAX_DIMENSION_PX;

  if (needsResize) {
    const scale = Math.min(MAX_DIMENSION_PX / img.width, MAX_DIMENSION_PX / img.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Compress to JPEG if source is JPEG, otherwise keep PNG/WebP
    const targetMime = file.type === 'image/jpeg' ? 'image/jpeg' : file.type;
    const compressedDataUrl = canvas.toDataURL(targetMime, 0.85);
    finalMime = targetMime;
    finalBase64 = compressedDataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim();
  } else {
    finalBase64 = dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim();
  }

  return { base64: finalBase64, mimeType: finalMime };
}

// ── File Selection & Preview ─────────────────────────────────

photoInput.addEventListener('change', () => {
  clearError(errorBox);

  const file = photoInput.files && photoInput.files[0];
  if (!file) {
    clearSelectedPhoto();
    return;
  }

  // Validate file type
  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    showError(errorBox, 'Please upload a JPEG, PNG, or WebP photo.');
    clearSelectedPhoto();
    return;
  }

  // Validate file size
  if (file.size > MAX_FILE_BYTES) {
    showError(errorBox, 'Photo must be 4 MB or smaller. Please choose a smaller image.');
    clearSelectedPhoto();
    return;
  }

  currentFile = file;

  // Show local preview
  const reader = new FileReader();
  reader.onload = (e) => {
    photoPreviewImg.src = e.target.result;
    photoPreviewWrap.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
});

removePhotoBtn.addEventListener('click', () => {
  clearSelectedPhoto();
  clearError(errorBox);
});

// ── Render Response ──────────────────────────────────────────

function renderPhotoAnswer(data) {
  // Show / hide "Clearer Photo Needed" warning banner
  if (data.needsBetterPhoto) {
    betterPhotoText.textContent =
      'The AI noted that the photo might be blurry, partial, or hard to read. Check the answer below or try uploading a clearer, well-lit photo if needed.';
    betterPhotoBox.classList.remove('hidden');
  } else {
    betterPhotoBox.classList.add('hidden');
    betterPhotoText.textContent = '';
  }

  answerText.textContent = data.answer;

  // Render key points safely with textContent
  keyPointsList.replaceChildren();
  data.keyPoints.forEach((point) => {
    const li = document.createElement('li');
    li.textContent = point;
    keyPointsList.appendChild(li);
  });

  if (onboardingCard) onboardingCard.classList.add('hidden');
  resultsSection.classList.remove('hidden');
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── Submission & API Call ────────────────────────────────────

async function submitQuestion() {
  clearError(errorBox);

  if (!currentFile) {
    showError(errorBox, 'Please select or capture a photo first.');
    photoInput.focus();
    return;
  }

  const question = questionInput.value.trim();
  if (!question) {
    showError(errorBox, 'Please enter a question about your photo.');
    questionInput.focus();
    return;
  }

  if (question.length > 300) {
    showError(errorBox, 'Question must be 300 characters or fewer.');
    questionInput.focus();
    return;
  }

  const level = levelSelect.value;
  const language = languageSelect.value;

  resultsSection.classList.add('hidden');
  setLoading(true);

  try {
    const { base64, mimeType } = await processImageFile(currentFile);

    const payload = {
      image: base64,
      mimeType,
      question,
      level,
      language,
    };

    const data = await postJSON('/api/ask-photo', payload);
    renderPhotoAnswer(data);
  } catch (err) {
    showError(errorBox, err.message, submitQuestion);
  } finally {
    setLoading(false);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  submitQuestion();
});

askAnotherBtn.addEventListener('click', () => {
  questionInput.value = '';
  questionInput.focus();
  resultsSection.classList.add('hidden');
  if (onboardingCard) onboardingCard.classList.remove('hidden');
});

