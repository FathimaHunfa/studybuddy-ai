// Load environment variables from .env file
require('dotenv').config();

const express = require('express');
const path = require('path');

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

// Start Express server
app.listen(PORT, () => {
  console.log(`StudyBuddy server is running on http://localhost:${PORT}`);
  console.log(`Configured Gemini Model: ${GEMINI_MODEL}`);
});
