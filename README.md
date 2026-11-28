# StudyBuddy

AI-powered study helper for students — explain topics, take quizzes, and get a personalised 3-day revision plan. Supports English, Tamil, and Tamil + English.

## Features

| Feature | Description |
|---|---|
| **Learn** | Enter any topic; get a summary, key points, and a real-world example |
| **Quiz** | 5 AI-generated multiple-choice questions with instant feedback |
| **My Progress** | Track quiz history; auto-detect weak topics |
| **Revision Plan** | AI-generated 3-day plan for topics scored below 60 % |

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Copy the example env and add your Gemini API key
cp .env.example .env
# edit .env → set GEMINI_API_KEY=...

# 3. Start the server
npm start          # production
npm run dev        # hot-reload (Node 18+)
```

Then open `http://localhost:3000` in your browser.

## Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | ✅ | — | Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier |
| `PORT` | No | `3000` | HTTP port |

## Project structure

```
studybuddy-ai/
├── server.js          # Express server & API endpoints
├── gemini.js          # Gemini API helper, validation, error codes
├── public/
│   ├── index.html     # Learn page
│   ├── quiz.html      # Quiz page
│   ├── progress.html  # My Progress page
│   ├── style.css      # Shared stylesheet
│   ├── utils.js       # Shared fetch helper & UI utilities
│   ├── nav.js         # Mobile nav toggle
│   ├── explain.js     # Learn page logic
│   ├── quiz.js        # Quiz page logic
│   └── progress.js    # Progress page logic
└── .env.example
```

## Notes

- Rate limiting: max **20 requests per minute per IP** (in-memory, no extra library).
- All AI output is validated on the server before being sent to the browser.
- No sensitive data (API keys, prompts) is ever logged or exposed to the client.
- **AI can make mistakes. Check important facts.**
