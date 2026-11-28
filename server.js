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
 * Build a clear prompt instructing Gemini to return simple JSON explanations.
 */
function buildExplainPrompt(topic, level, language) {
  let languageInstruction = 'Write in simple, clear English.';
  if (language === 'Tamil') {
    languageInstruction = 'Write completely in simple Tamil using Tamil script (தமிழ் எழுத்து).';
  } else if (language === 'Tamil + English') {
    languageInstruction =
      'Write in a friendly bilingual mix of simple English and Tamil script (தமிழ் எழுத்து) so students can understand easily.';
  }

  return [
    `You are StudyBuddy, a friendly AI study helper for students.`,
    `Explain the topic "${topic}" for a ${level} level student.`,
    languageInstruction,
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

// Start Express server
app.listen(PORT, () => {
  console.log(`StudyBuddy server is running on http://localhost:${PORT}`);
  console.log(`Configured Gemini Model: ${GEMINI_MODEL}`);
});
