// Reusable Gemini API helper and input validation utilities for StudyBuddy

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-2.5-flash';
const REQUEST_TIMEOUT_MS = 15000;
const MAX_TOPIC_LENGTH = 100;

const ALLOWED_LEVELS = ['School', 'A/L', 'University'];
const ALLOWED_LANGUAGES = ['English', 'Tamil', 'Tamil + English'];

/**
 * Trim whitespace from string input; returns empty string for non-strings.
 */
function trimText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Validate that a value matches one of the allowed options.
 */
function validateAllowedOption(value, allowedValues, fieldName) {
  const cleaned = trimText(value);
  if (!allowedValues.includes(cleaned)) {
    throw new Error(
      `Invalid ${fieldName}. Allowed values: ${allowedValues.join(', ')}.`
    );
  }
  return cleaned;
}

/**
 * Validate and trim topic (required, max 100 characters).
 */
function validateTopic(topic) {
  const cleaned = trimText(topic);
  if (!cleaned) {
    throw new Error('Topic is required.');
  }
  if (cleaned.length > MAX_TOPIC_LENGTH) {
    throw new Error(`Topic must be at most ${MAX_TOPIC_LENGTH} characters.`);
  }
  return cleaned;
}

/**
 * Validate study level against allowed options.
 */
function validateLevel(level) {
  return validateAllowedOption(level, ALLOWED_LEVELS, 'level');
}

/**
 * Validate output language against allowed options.
 */
function validateLanguage(language) {
  return validateAllowedOption(language, ALLOWED_LANGUAGES, 'language');
}

/**
 * Remove leading/trailing markdown code fences (e.g. ```json ... ```).
 */
function stripCodeFences(text) {
  return text
    .trim()
    .replace(/^```(?:json)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/, '')
    .trim();
}

/**
 * Strip code fences and parse JSON safely with a clear error on failure.
 */
function parseGeminiJSON(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Gemini returned an empty response.');
  }

  const cleaned = stripCodeFences(rawText);
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Invalid JSON returned by Gemini: ${err.message}`);
  }
}

/**
 * Execute a single generateContent request with a 15-second timeout.
 */
async function callGeminiOnce(prompt, apiKey, model) {
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Send API key via header; never log or expose it
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorDetail = response.statusText;
      try {
        const errBody = await response.json();
        errorDetail = errBody?.error?.message || errorDetail;
      } catch {
        // Ignore JSON parse failure on error body
      }
      throw new Error(`Gemini API request failed (${response.status}): ${errorDetail}`);
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      throw new Error('Gemini response did not contain any text content.');
    }

    return parseGeminiJSON(text);
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Gemini API request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Call Gemini generateContent expecting JSON, with 15s timeout and 1 retry on failure.
 */
async function askGeminiJSON(prompt) {
  const cleanedPrompt = trimText(prompt);
  if (!cleanedPrompt) {
    throw new Error('Prompt must be a non-empty string.');
  }

  const apiKey = trimText(process.env.GEMINI_API_KEY);
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing. Please set it in your .env file.');
  }

  const model = trimText(process.env.GEMINI_MODEL) || DEFAULT_MODEL;

  // Attempt up to 2 times (initial request + 1 retry on failure)
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await callGeminiOnce(cleanedPrompt, apiKey, model);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError;
}

module.exports = {
  askGeminiJSON,
  trimText,
  validateTopic,
  validateLevel,
  validateLanguage,
  stripCodeFences,
  parseGeminiJSON,
  ALLOWED_LEVELS,
  ALLOWED_LANGUAGES,
  MAX_TOPIC_LENGTH,
};
