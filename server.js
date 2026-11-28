// Load environment variables from .env file
require('dotenv').config();

const express = require('express');
const path = require('path');
const {
  askGeminiJSON,
  askGeminiWithImage,
  trimText,
  validateTopic,
  validateQuestion,
  validateImageInput,
  validateLevel,
  validateLanguage,
} = require('./gemini');

const app = express();

const PORT = process.env.PORT || 3000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const NON_RETRYABLE_CODES = new Set(['MISSING_API_KEY', 'INVALID_API_KEY', 'RATE_LIMIT']);

// Warn at startup if API key is missing (keys are never logged or hardcoded)
const configuredKey = trimText(process.env.GEMINI_API_KEY);
if (!configuredKey || configuredKey === 'your_gemini_api_key_here') {
  console.warn('Warning: GEMINI_API_KEY is not set. Please add it to your .env file.');
}

// Raise the express.json limit just for /api/ask-photo (accepts up to 4 MB photo in base64)
app.use('/api/ask-photo', express.json({ limit: '8mb' }));

// Parse JSON request bodies for all other routes with a safe 16kb size limit
app.use(express.json({ limit: '16kb' }));

/**
 * Simple in-memory sliding-window rate limiter (max 20 requests/minute per IP).
 */
function createRateLimiter(windowMs, maxRequests) {
  const requestLog = new Map();

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, timestamps] of requestLog.entries()) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        requestLog.delete(ip);
      } else {
        requestLog.set(ip, recent);
      }
    }
  }, windowMs);
  cleanup.unref();

  return (req, res, next) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (requestLog.get(clientIp) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'You have made too many requests. Please wait a minute and try again.',
      });
    }

    recent.push(now);
    requestLog.set(clientIp, recent);
    return next();
  };
}

app.use('/api', createRateLimiter(RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS));

// Serve static assets from the /public folder
app.use(express.static(path.join(__dirname, 'public')));

// Handle malformed JSON bodies — must come after express.json() middleware
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request format. Please try again.' });
  }
  return next(err);
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

/**
 * Map internal Gemini/validation errors to friendly HTTP responses without logging sensitive data.
 */
function handleApiError(res, err, routeLabel, badAiMessage) {
  const code = err?.code || 'BAD_AI_RESPONSE';
  console.error(`${routeLabel} error [${code}]:`, err?.message || err);

  if (code === 'MISSING_API_KEY' || code === 'INVALID_API_KEY') {
    return res.status(500).json({
      error: 'The AI service is missing or has an invalid API key. Please check the server configuration.',
    });
  }

  if (code === 'RATE_LIMIT') {
    return res.status(429).json({
      error: 'The AI service is busy right now. Please wait a moment and try again.',
    });
  }

  if (code === 'NETWORK_ERROR' || code === 'TIMEOUT') {
    return res.status(503).json({
      error: 'Could not reach the AI service right now. Please check your connection and try again.',
    });
  }

  return res.status(502).json({ error: badAiMessage });
}

/**
 * Return language-specific writing instructions for Gemini prompts.
 */
function getLanguageInstruction(language) {
  if (language === 'Tamil') {
    return 'Write completely in simple Tamil using Tamil script (தமிழ் எழுத்து).';
  }
  if (language === 'Tamil + English') {
    return 'Write in a friendly bilingual mix of simple English and Tamil script (தமிழ் எழுத்து) so students can understand easily.';
  }
  return 'Write in simple, clear English.';
}

/**
 * Build a clear prompt instructing Gemini to return simple JSON explanations.
 */
function buildExplainPrompt(topic, level, language) {
  return [
    'You are StudyBuddy, a friendly AI study helper for students.',
    `Explain the topic "${topic}" for a ${level} level student.`,
    getLanguageInstruction(language),
    'Return ONLY a valid JSON object with this exact shape:',
    '{',
    '  "summary": "A clear, simple 2-3 sentence overview of the topic",',
    '  "keyPoints": ["Point 1", "Point 2", "Point 3", "Point 4"],',
    '  "example": "A relatable real-world or study example"',
    '}',
    'Rules:',
    '- "keyPoints" must contain 4 to 5 short, easy-to-remember strings.',
    '- Do not include markdown or any text outside the JSON object.',
  ].join('\n');
}

/**
 * Validate and normalize the JSON structure returned by Gemini for /api/explain.
 */
function validateExplainResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid explanation format.');
  }

  // Handle case where data is wrapped in an array or container object
  const obj = Array.isArray(data)
    ? (data[0] || {})
    : (data.explanation || data.result || data.response || data);

  // Flexible extraction of summary
  let rawSummary = obj.summary || obj.overview || obj.explanation || obj.description || '';
  if (typeof rawSummary !== 'string') {
    rawSummary = rawSummary ? JSON.stringify(rawSummary) : '';
  }
  const summary = trimText(rawSummary);

  // Flexible extraction of example
  let example = '';
  const rawExample = obj.example || obj.realWorldExample || obj.real_world_example || obj.studyExample || '';
  if (typeof rawExample === 'string') {
    example = trimText(rawExample);
  } else if (rawExample && typeof rawExample === 'object') {
    example = trimText(rawExample.description || rawExample.text || Object.values(rawExample).join(' '));
  }

  // Flexible extraction of keyPoints (handle keyPoints, key_points, points, keypoints)
  const rawPoints = Array.isArray(obj.keyPoints)
    ? obj.keyPoints
    : Array.isArray(obj.key_points)
    ? obj.key_points
    : Array.isArray(obj.points)
    ? obj.points
    : Array.isArray(obj.keypoints)
    ? obj.keypoints
    : [];

  const extractedPoints = rawPoints
    .map((item) => {
      if (typeof item === 'string') return trimText(item);
      if (item && typeof item === 'object') {
        return trimText(item.point || item.text || item.title || Object.values(item).join(' '));
      }
      return '';
    })
    .filter(Boolean);

  if (!summary) {
    throw new Error('Explanation response is missing a summary.');
  }

  // Normalize keyPoints list to between 2 and 5 items
  let keyPoints = extractedPoints;
  if (keyPoints.length > 5) {
    keyPoints = keyPoints.slice(0, 5);
  } else if (keyPoints.length === 0) {
    keyPoints = summary
      .split(/(?<=[.?!])\s+/)
      .map(trimText)
      .filter((s) => s.length > 15)
      .slice(0, 4);
    if (keyPoints.length < 2) {
      keyPoints = [
        'Core concept: ' + summary.slice(0, 100),
        'Important fundamental principle to remember.'
      ];
    }
  }

  const finalExample = example || 'Notice how this concept applies in everyday computing and science problems.';

  return { summary, keyPoints, example: finalExample };
}

// Feature 1: Simple explanation endpoint
app.post('/api/explain', async (req, res) => {
  let topic;
  let level;
  let language;

  try {
    topic = validateTopic(req.body?.topic);
    level = validateLevel(req.body?.level);
    language = validateLanguage(req.body?.language);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const prompt = buildExplainPrompt(topic, level, language);

  // Try up to 2 times if Gemini returns an invalid explanation shape
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const rawResult = await askGeminiJSON(prompt);
      const validated = validateExplainResponse(rawResult);
      return res.json(validated);
    } catch (err) {
      lastError = err;
      if (NON_RETRYABLE_CODES.has(err.code)) break;
    }
  }

  return handleApiError(
    res,
    lastError,
    'POST /api/explain',
    'The AI returned an unexpected explanation format. Please try again.'
  );
});

/**
 * Build a prompt instructing Gemini to generate a 5-question multiple-choice quiz.
 */
function buildQuizPrompt(topic, level, language) {
  return [
    'You are StudyBuddy, a friendly AI study helper for students.',
    `Create a multiple-choice quiz on the topic "${topic}" for a ${level} level student.`,
    getLanguageInstruction(language),
    'Return ONLY a valid JSON object with this exact shape:',
    '{',
    '  "questions": [',
    '    {',
    '      "question": "Question text",',
    '      "options": ["Option A", "Option B", "Option C", "Option D"],',
    '      "correctIndex": 0,',
    '      "explanation": "Short explanation of why the correct option is right"',
    '    }',
    '  ]',
    '}',
    'Rules:',
    '- "questions" must contain EXACTLY 5 questions.',
    '- Each question must have EXACTLY 4 distinct options and only one correct answer.',
    '- "correctIndex" must be an integer from 0 to 3 matching the correct option.',
    '- Do not include markdown or any text outside the JSON object.',
  ].join('\n');
}

/**
 * Validate and normalize the quiz JSON returned by Gemini:
 * 5 questions, 4 non-empty options each, integer correctIndex 0..3, non-empty explanation.
 */
function validateQuizResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Quiz response must contain a questions array.');
  }

  const obj = Array.isArray(data) ? { questions: data } : (data.quiz || data.result || data);
  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : (Array.isArray(obj) ? obj : []);

  if (rawQuestions.length < 5) {
    throw new Error(`Expected at least 5 questions, received ${rawQuestions.length}.`);
  }

  const questions = rawQuestions.slice(0, 5).map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Question ${idx + 1} is invalid.`);
    }

    const question = trimText(item.question || item.text || item.title);
    const explanation = trimText(item.explanation || item.reason || item.feedback) || 'Correct answer based on key principles.';
    const rawOptions = Array.isArray(item.options) ? item.options : [];
    const options = rawOptions
      .map((opt) => (typeof opt === 'string' ? trimText(opt) : trimText(opt?.text || opt?.option || '')))
      .filter(Boolean);

    let correctIndex = Number(item.correctIndex ?? item.correct_index ?? item.answerIndex ?? 0);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= 4) {
      correctIndex = 0;
    }

    if (!question) {
      throw new Error(`Question ${idx + 1} is missing text.`);
    }
    if (options.length < 4) {
      throw new Error(`Question ${idx + 1} must have at least 4 options.`);
    }

    return { question, options: options.slice(0, 4), correctIndex, explanation };
  });

  return { questions };
}

// Feature 2: Quiz generation endpoint
app.post('/api/quiz', async (req, res) => {
  let topic;
  let level;
  let language;

  try {
    topic = validateTopic(req.body?.topic);
    level = validateLevel(req.body?.level);
    language = validateLanguage(req.body?.language);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const prompt = buildQuizPrompt(topic, level, language);

  // Try up to 2 times if Gemini returns an invalid quiz shape
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const rawResult = await askGeminiJSON(prompt);
      const validated = validateQuizResponse(rawResult);
      return res.json(validated);
    } catch (err) {
      lastError = err;
      if (NON_RETRYABLE_CODES.has(err.code)) {
        break;
      }
    }
  }

  return handleApiError(
    res,
    lastError,
    'POST /api/quiz',
    'The AI returned an unexpected quiz format. Please try again.'
  );
});

/**
 * Build a prompt asking Gemini to produce a 3-day revision plan for weak topics.
 */
function buildRevisionPrompt(weakTopics, language) {
  const topicList = weakTopics
    .map((t) => `  - ${t.topic} (score: ${t.score}/5)`)
    .join('\n');

  return [
    'You are StudyBuddy, a friendly AI study helper for students.',
    'A student is struggling with these topics:',
    topicList,
    getLanguageInstruction(language),
    'Create a simple 3-day revision plan to help them improve.',
    'Return ONLY a valid JSON object with this exact shape:',
    '{',
    '  "days": [',
    '    {',
    '      "day": 1,',
    '      "focus": "One clear sentence about what this day covers",',
    '      "tasks": ["Task 1", "Task 2", "Task 3"],',
    '      "tips": ["Tip 1", "Tip 2"]',
    '    }',
    '  ]',
    '}',
    'Rules:',
    '- "days" must contain EXACTLY 3 objects (day 1, 2, 3).',
    '- "tasks" must have EXACTLY 3 non-empty strings per day.',
    '- "tips" must have EXACTLY 2 non-empty strings per day.',
    '- Do not include markdown or any text outside the JSON object.',
  ].join('\n');
}

/**
 * Strictly validate the 3-day revision plan returned by Gemini.
 */
function validateRevisionResponse(data) {
  if (!data || !Array.isArray(data.days)) {
    throw new Error('Revision plan must contain a days array.');
  }
  if (data.days.length !== 3) {
    throw new Error(`Expected 3 days in the plan, received ${data.days.length}.`);
  }

  const days = data.days.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Day ${idx + 1} is invalid.`);
    }
    const day = Number(item.day);
    const focus = trimText(item.focus);
    const tasks = Array.isArray(item.tasks) ? item.tasks.map(trimText).filter(Boolean) : [];
    const tips = Array.isArray(item.tips) ? item.tips.map(trimText).filter(Boolean) : [];

    if (!Number.isInteger(day) || day < 1 || day > 3) {
      throw new Error(`Day entry ${idx + 1} has an invalid day number.`);
    }
    if (!focus) throw new Error(`Day ${day} is missing a focus sentence.`);
    if (tasks.length !== 3) throw new Error(`Day ${day} must have exactly 3 tasks.`);
    if (tips.length !== 2) throw new Error(`Day ${day} must have exactly 2 tips.`);

    return { day, focus, tasks, tips };
  });

  return { days };
}

// Feature 3: Revision plan endpoint
app.post('/api/revision', async (req, res) => {
  const rawTopics = req.body?.weakTopics;
  if (!Array.isArray(rawTopics) || rawTopics.length === 0) {
    return res.status(400).json({ error: 'weakTopics must be a non-empty array.' });
  }
  if (rawTopics.length > 5) {
    return res.status(400).json({ error: 'weakTopics may contain at most 5 topics.' });
  }

  let weakTopics;
  try {
    weakTopics = rawTopics.map((item, idx) => {
      const topic = trimText(item?.topic);
      const score = Number(item?.score);
      if (!topic || topic.length > 100) {
        throw new Error(`Entry ${idx + 1}: topic must be a non-empty string (max 100 chars).`);
      }
      if (!Number.isFinite(score) || score < 0 || score > 5) {
        throw new Error(`Entry ${idx + 1}: score must be a number between 0 and 5.`);
      }
      return { topic, score };
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  let language;
  try {
    language = validateLanguage(req.body?.language);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const prompt = buildRevisionPrompt(weakTopics, language);

  // Try up to 2 times if Gemini returns an invalid plan shape
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const rawResult = await askGeminiJSON(prompt);
      const validated = validateRevisionResponse(rawResult);
      return res.json(validated);
    } catch (err) {
      lastError = err;
      if (NON_RETRYABLE_CODES.has(err.code)) break;
    }
  }

  return handleApiError(
    res,
    lastError,
    'POST /api/revision',
    'The AI returned an unexpected revision plan format. Please try again.'
  );
});

/**
 * Build a prompt instructing Gemini to analyze an attached photo and answer the student's question.
 */
function buildAskPhotoPrompt(question, level, language) {
  return [
    'You are StudyBuddy, a friendly AI study helper for students.',
    'A student has uploaded a photo (such as a textbook page, diagram, handwritten question, or math problem) and asked a question about it.',
    `Student question: "${question}"`,
    `Target student level: ${level}`,
    getLanguageInstruction(language),
    'Examine the attached photo carefully and answer the student\'s question clearly, simply, and accurately.',
    'If the photo is too blurry, unreadable, incomplete, or does not contain enough information to answer the question, set "needsBetterPhoto" to true, explain politely what is missing or unclear, and ask for a clearer photo.',
    'Otherwise, set "needsBetterPhoto" to false and provide a helpful, level-appropriate explanation.',
    'Return ONLY a valid JSON object with this exact shape:',
    '{',
    '  "answer": "Clear, friendly explanation answering the question based on the photo",',
    '  "keyPoints": ["Key takeaway point 1", "Key takeaway point 2"],',
    '  "needsBetterPhoto": false',
    '}',
    'Rules:',
    '- "keyPoints" must contain between 2 and 4 short, easy-to-remember strings.',
    '- "needsBetterPhoto" must be a boolean (true or false).',
    '- Do not include markdown code fences or any text outside the JSON object.',
  ].join('\n');
}

/**
 * Validate the JSON returned by Gemini for /api/ask-photo.
 */
function validateAskPhotoResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid response format from AI.');
  }

  const answer = trimText(data.answer);
  const rawPoints = Array.isArray(data.keyPoints) ? data.keyPoints : [];
  const keyPoints = rawPoints.map(trimText).filter(Boolean);
  const needsBetterPhoto = Boolean(data.needsBetterPhoto);

  if (!answer) {
    throw new Error('AI response is missing an answer.');
  }
  if (keyPoints.length < 2 || keyPoints.length > 4) {
    throw new Error('AI response keyPoints must contain between 2 and 4 points.');
  }

  return { answer, keyPoints, needsBetterPhoto };
}

// Feature 4: Ask about a photo endpoint
app.post('/api/ask-photo', async (req, res) => {
  let validatedImage;
  let question;
  let level;
  let language;

  try {
    validatedImage = validateImageInput(req.body?.image, req.body?.mimeType);
    question = validateQuestion(req.body?.question);
    level = validateLevel(req.body?.level);
    language = validateLanguage(req.body?.language);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const prompt = buildAskPhotoPrompt(question, level, language);

  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const rawResult = await askGeminiWithImage(
        prompt,
        validatedImage.cleanData,
        validatedImage.mimeType
      );
      const validated = validateAskPhotoResponse(rawResult);
      return res.json(validated);
    } catch (err) {
      lastError = err;
      if (NON_RETRYABLE_CODES.has(err.code)) break;
    }
  }

  return handleApiError(
    res,
    lastError,
    'POST /api/ask-photo',
    'The AI could not analyze the photo right now. Please try again with a clear photo.'
  );
});

// Start Express server
app.listen(PORT, () => {
  console.log(`StudyBuddy server is running on http://localhost:${PORT}`);
});
