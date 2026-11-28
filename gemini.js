// Reusable Gemini API helper and input validation utilities for StudyBuddy

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-3-flash-preview';
const FALLBACK_MODELS = ['gemini-3-flash-preview', 'gemini-3.8-flash'];
const REQUEST_TIMEOUT_MS = 15000;
const MAX_TOPIC_LENGTH = 100;

const ALLOWED_LEVELS = ['School', 'A/L', 'University'];
const ALLOWED_LANGUAGES = ['English', 'Tamil', 'Tamil + English'];

/**
 * Create an Error with a machine-readable error code for safe error mapping.
 */
function createGeminiError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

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
    throw createGeminiError('BAD_AI_RESPONSE', 'Gemini returned an empty response.');
  }

  const cleaned = stripCodeFences(rawText);
  try {
    return JSON.parse(cleaned);
  } catch {
    throw createGeminiError('BAD_AI_RESPONSE', 'Gemini returned invalid JSON.');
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
      if (response.status === 429) {
        throw createGeminiError(
          'RATE_LIMIT',
          'AI service rate limit reached. Please wait a moment and try again.'
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw createGeminiError(
          'INVALID_API_KEY',
          'Gemini API key was rejected by the AI service.'
        );
      }
      if (response.status === 400) {
        let errorMessage = '';
        try {
          const errBody = await response.json();
          errorMessage = String(errBody?.error?.message || '').toLowerCase();
        } catch {
          // Ignore parse failure on error body
        }
        if (errorMessage.includes('api key')) {
          throw createGeminiError(
            'INVALID_API_KEY',
            'Gemini API key is invalid.'
          );
        }
      }
      if (response.status === 404 || response.status === 503) {
        throw createGeminiError(
          'MODEL_UNAVAILABLE',
          `AI model returned status ${response.status}.`
        );
      }
      throw createGeminiError(
        'BAD_AI_RESPONSE',
        `AI service returned status ${response.status}.`
      );
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw createGeminiError('BAD_AI_RESPONSE', 'AI service returned unreadable JSON.');
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw createGeminiError('BAD_AI_RESPONSE', 'Gemini response did not contain any text content.');
    }

    return parseGeminiJSON(text);
  } catch (err) {
    if (err.code) {
      throw err;
    }
    if (err.name === 'AbortError') {
      throw createGeminiError(
        'TIMEOUT',
        `AI request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds.`
      );
    }
    throw createGeminiError('NETWORK_ERROR', 'Unable to reach the AI service.');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Call Gemini generateContent expecting JSON, with 15s timeout and automatic model fallback.
 */
async function askGeminiJSON(prompt) {
  const cleanedPrompt = trimText(prompt);
  if (!cleanedPrompt) {
    throw createGeminiError('BAD_REQUEST', 'Prompt must be a non-empty string.');
  }

  const apiKey = trimText(process.env.GEMINI_API_KEY);
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw createGeminiError(
      'MISSING_API_KEY',
      'GEMINI_API_KEY is missing. Please set it in your .env file.'
    );
  }

  const preferredModel = trimText(process.env.GEMINI_MODEL) || DEFAULT_MODEL;
  // Models to attempt in order: configured model first, followed by known available fallbacks
  const modelsToTry = [preferredModel, ...FALLBACK_MODELS.filter((m) => m !== preferredModel)];
  const nonRetryableCodes = new Set(['MISSING_API_KEY', 'INVALID_API_KEY', 'RATE_LIMIT']);

  let lastError;
  for (const model of modelsToTry) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await callGeminiOnce(cleanedPrompt, apiKey, model);
      } catch (err) {
        lastError = err;
        if (nonRetryableCodes.has(err.code)) {
          throw err;
        }
        // If this model is deprecated or overloaded, jump straight to the next fallback model
        if (err.code === 'MODEL_UNAVAILABLE') {
          break;
        }
      }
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
};
