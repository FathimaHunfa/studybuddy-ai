// Load environment variables from .env file
require('dotenv').config();

const express = require('express');
const path = require('path');
const {
  askGeminiJSON,
  trimText,
  validateTopic,
  validateLevel,
  validateLanguage,
} = require('./gemini');

const app = express();

// Parse JSON request bodies
app.use(express.json());

// Configuration from environment variables (with safe fallbacks)
const PORT = process.env.PORT || 3000;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Warn at startup if API key is missing (keys are never hardcoded)
if (!GEMINI_API_KEY) {
  console.warn('Warning: GEMINI_API_KEY is not set. Please add it to your .env file.');
}

// Serve static assets from the /public folder
app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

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
    `You are StudyBuddy, a friendly AI study helper for students.`,
    `Explain the topic "${topic}" for a ${level} level student.`,
    getLanguageInstruction(language),
    `Return ONLY a valid JSON object with this exact shape:`,
    `{`,
    `  "summary": "A clear, simple 2-3 sentence overview of the topic",`,
    `  "keyPoints": ["Point 1", "Point 2", "Point 3", "Point 4"],`,
    `  "example": "A relatable real-world or study example"`,
    `}`,
    `Rules:`,
    `- "keyPoints" must contain 4 to 5 short, easy-to-remember strings.`,
    `- Do not include markdown or any text outside the JSON object.`,
  ].join('\n');
}

/**
 * Validate the JSON structure returned by Gemini for /api/explain.
 */
function validateExplainResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid explanation format.');
  }

  const summary = trimText(data.summary);
  const example = trimText(data.example);
  const rawPoints = Array.isArray(data.keyPoints) ? data.keyPoints : [];
  const keyPoints = rawPoints.map(trimText).filter(Boolean);

  if (!summary || !example || keyPoints.length < 4 || keyPoints.length > 5) {
    throw new Error('Explanation response did not match the expected shape.');
  }

  return { summary, keyPoints, example };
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

  try {
    const prompt = buildExplainPrompt(topic, level, language);
    const rawResult = await askGeminiJSON(prompt);
    const validated = validateExplainResponse(rawResult);
    return res.json(validated);
  } catch (err) {
    console.error('Error in POST /api/explain:', err.message);
    const isMissingKey = err.message.includes('GEMINI_API_KEY');
    const status = isMissingKey ? 500 : 502;
    const message = isMissingKey
      ? 'Server is missing the Gemini API key configuration.'
      : 'Sorry, we could not generate an explanation right now. Please try again.';
    return res.status(status).json({ error: message });
  }
});

/**
 * Build a prompt instructing Gemini to generate a 5-question multiple-choice quiz.
 */
function buildQuizPrompt(topic, level, language) {
  return [
    `You are StudyBuddy, a friendly AI study helper for students.`,
    `Create a multiple-choice quiz on the topic "${topic}" for a ${level} level student.`,
    getLanguageInstruction(language),
    `Return ONLY a valid JSON object with this exact shape:`,
    `{`,
    `  "questions": [`,
    `    {`,
    `      "question": "Question text",`,
    `      "options": ["Option A", "Option B", "Option C", "Option D"],`,
    `      "correctIndex": 0,`,
    `      "explanation": "Short explanation of why the correct option is right"`,
    `    }`,
    `  ]`,
    `}`,
    `Rules:`,
    `- "questions" must contain EXACTLY 5 questions.`,
    `- Each question must have EXACTLY 4 distinct options and only one correct answer.`,
    `- "correctIndex" must be an integer from 0 to 3 matching the correct option.`,
    `- Do not include markdown or any text outside the JSON object.`,
  ].join('\n');
}

/**
 * Strictly validate the quiz JSON returned by Gemini:
 * 5 questions, 4 non-empty options each, integer correctIndex 0..3, non-empty explanation.
 */
function validateQuizResponse(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) {
    throw new Error('Quiz response must contain a questions array.');
  }

  if (data.questions.length !== 5) {
    throw new Error(`Expected 5 questions, received ${data.questions.length}.`);
  }

  const questions = data.questions.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Question ${idx + 1} is invalid.`);
    }

    const question = trimText(item.question);
    const explanation = trimText(item.explanation);
    const options = Array.isArray(item.options)
      ? item.options.map(trimText).filter(Boolean)
      : [];
    const { correctIndex } = item;

    if (!question) {
      throw new Error(`Question ${idx + 1} is missing text.`);
    }
    if (options.length !== 4) {
      throw new Error(`Question ${idx + 1} must have exactly 4 options.`);
    }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
      throw new Error(`Question ${idx + 1} has an invalid correctIndex.`);
    }
    if (!explanation) {
      throw new Error(`Question ${idx + 1} is missing an explanation.`);
    }

    return { question, options, correctIndex, explanation };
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
      if (err.message.includes('GEMINI_API_KEY')) {
        break;
      }
    }
  }

  console.error('Error in POST /api/quiz:', lastError.message);
  const isMissingKey = lastError.message.includes('GEMINI_API_KEY');
  const status = isMissingKey ? 500 : 502;
  const message = isMissingKey
    ? 'Server is missing the Gemini API key configuration.'
    : 'Sorry, we could not generate a valid quiz right now. Please try again.';
  return res.status(status).json({ error: message });
});

/**
 * Build a prompt asking Gemini to produce a 3-day revision plan for weak topics.
 */
function buildRevisionPrompt(weakTopics, language) {
  const topicList = weakTopics
    .map((t) => `  - ${t.topic} (score: ${t.score}/5)`)
    .join('\n');

  return [
    `You are StudyBuddy, a friendly AI study helper for students.`,
    `A student is struggling with these topics:`,
    topicList,
    getLanguageInstruction(language),
    `Create a simple 3-day revision plan to help them improve.`,
    `Return ONLY a valid JSON object with this exact shape:`,
    `{`,
    `  "days": [`,
    `    {`,
    `      "day": 1,`,
    `      "focus": "One clear sentence about what this day covers",`,
    `      "tasks": ["Task 1", "Task 2", "Task 3"],`,
    `      "tips": ["Tip 1", "Tip 2"]`,
    `    }`,
    `  ]`,
    `}`,
    `Rules:`,
    `- "days" must contain EXACTLY 3 objects (day 1, 2, 3).`,
    `- "tasks" must have EXACTLY 3 non-empty strings per day.`,
    `- "tips" must have EXACTLY 2 non-empty strings per day.`,
    `- Do not include markdown or any text outside the JSON object.`,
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
    const tips  = Array.isArray(item.tips)  ? item.tips.map(trimText).filter(Boolean)  : [];

    if (!Number.isInteger(day) || day < 1 || day > 3) {
      throw new Error(`Day entry ${idx + 1} has an invalid day number.`);
    }
    if (!focus) throw new Error(`Day ${day} is missing a focus sentence.`);
    if (tasks.length !== 3) throw new Error(`Day ${day} must have exactly 3 tasks.`);
    if (tips.length  !== 2) throw new Error(`Day ${day} must have exactly 2 tips.`);

    return { day, focus, tasks, tips };
  });

  return { days };
}

// Feature 3: Revision plan endpoint
app.post('/api/revision', async (req, res) => {
  // Validate weakTopics input
  const rawTopics = req.body?.weakTopics;
  if (!Array.isArray(rawTopics) || rawTopics.length === 0) {
    return res.status(400).json({ error: 'weakTopics must be a non-empty array.' });
  }
  if (rawTopics.length > 5) {
    return res.status(400).json({ error: 'weakTopics may contain at most 5 topics.' });
  }

  // Validate each { topic, score } entry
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

  // Validate language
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
      if (err.message.includes('GEMINI_API_KEY')) break;
    }
  }

  console.error('Error in POST /api/revision:', lastError.message);
  const isMissingKey = lastError.message.includes('GEMINI_API_KEY');
  return res.status(isMissingKey ? 500 : 502).json({
    error: isMissingKey
      ? 'Server is missing the Gemini API key configuration.'
      : 'Sorry, we could not generate a revision plan right now. Please try again.',
  });
});

// Start Express server
app.listen(PORT, () => {
  console.log(`StudyBuddy server is running on http://localhost:${PORT}`);
  console.log(`Configured Gemini Model: ${GEMINI_MODEL}`);
});
