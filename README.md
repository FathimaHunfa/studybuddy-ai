# 📚 StudyBuddy

An AI-powered study helper for students that explains topics, generates quizzes, tracks progress, and builds personalised revision plans — in English, Tamil, or both.

---

## Problem and Solution

Students often struggle to find simple, level-appropriate explanations for topics and have no easy way to test themselves or identify what needs more practice.  
**StudyBuddy** solves this by using the Google Gemini API to generate explanations, quizzes, and revision plans on demand — tailored to the student's level and preferred language — all in one lightweight web app.

---

## Implemented Features

| Feature | Description |
|---|---|
| **Explain a Topic** | Enter any topic; get a summary, 4–5 key points, and a real-world example |
| **Ask about a Photo** | Upload a photo (textbook, diagram, math problem) and get an AI answer |
| **Quiz Yourself** | 5 AI-generated MCQs with instant per-question feedback and a score |
| **My Progress** | Quiz history stored in the browser; tracks scores per topic over time |
| **Revision Plan** | AI-generated 3-day plan for topics scored below 60 % |
| **Tamil / bilingual support** | All features work in English, Tamil script, or Tamil + English |
| **Friendly error handling** | Clear messages for network failure, rate limits, missing API key, bad AI response — with Retry button |
| **Rate limiting** | Max 20 API requests per minute per IP, no extra library |
| **Accessible UI** | `aria-live` regions, `aria-busy`, focus styles, mobile-responsive at 360 px |

---

## Technologies

- **Backend:** Node.js, Express 5
- **AI:** Google Gemini API (`gemini-3-flash-preview`) via REST
- **Frontend:** Vanilla HTML, CSS (custom properties, CSS Grid/Flex), Vanilla JS (ES2020)
- **Storage:** Browser `localStorage` (no database)
- **Fonts:** Google Fonts — Inter + Noto Sans Tamil

---

## Setup and Run

### Prerequisites
- Node.js 18 or later
- A [Google Gemini API key](https://aistudio.google.com/app/apikey)

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/FathimaHunfa/studybuddy-ai.git
cd studybuddy-ai

# 2. Install dependencies
npm install

# 3. Set up environment variables
cp .env.example .env
# Open .env and set GEMINI_API_KEY=your_key_here

# 4. Start the server
npm start          # production
npm run dev        # hot-reload (Node 18+)
```

Open `http://localhost:3000` in your browser.

### Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | ✅ | — | Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-3-flash-preview` | Gemini model identifier |
| `PORT` | No | `3000` | HTTP port |

---

## Project Structure

```
studybuddy-ai/
├── server.js          # Express server, API endpoints, rate limiter
├── gemini.js          # Gemini API helper, error codes, multimodal & text validation
├── public/
│   ├── index.html     # Learn page
│   ├── ask.html       # Ask a Photo page
│   ├── quiz.html      # Quiz page
│   ├── progress.html  # My Progress page
│   ├── style.css      # Shared stylesheet
│   ├── utils.js       # Shared fetch helper and UI utilities
│   ├── nav.js         # Mobile navigation toggle
│   ├── explain.js     # Learn page logic
│   ├── ask.js         # Ask a Photo page logic
│   ├── quiz.js        # Quiz page logic
│   └── progress.js    # Progress page logic
├── .env.example       # Environment variable template
└── README.md
```

---

## Individual Contributions

- **[NAME 1 — FathimaHunfa]:** Project setup, Express server architecture, Gemini API integration (`gemini.js`), `/api/explain` and `/api/quiz` endpoints, shared CSS shell, navigation, quiz UI and grading logic, localStorage progress tracking.

- **[NAME 2 — ZHF-Diyaana]:** `/api/revision` endpoint, Progress page UI and revision plan rendering, app-wide hardening (friendly error messages, Retry button, rate limiter, `aria-live` regions, mobile 360 px fixes, footer disclaimer, `utils.js` shared helper, bug fixes, final documentation).

---

## External Resources and AI Tools Used

- **[Google Gemini API](https://ai.google.dev/)** — Used to generate explanations, quiz questions, and revision plans at runtime.
- **[Antigravity (AGY)](https://antigravity.dev)** — AI coding assistant used to scaffold, review, debug, and harden the codebase during development.
- **[Google Fonts](https://fonts.google.com/)** — Inter and Noto Sans Tamil typefaces for English and Tamil readability.
- **[MDN Web Docs](https://developer.mozilla.org/)** — Reference for Web APIs, ARIA attributes, and CSS.

---

## Known Limitations

- **Progress is stored in the browser only.** Clearing browser data or switching devices loses all quiz history.
- **No login or accounts.** Progress is not shared across devices or users.
- **AI answers can be wrong.** Gemini can hallucinate or produce inaccurate explanations and quiz answers. Always verify important facts from a trusted source.
- **Tamil output quality depends on Gemini.** The model's Tamil script generation is generally good but may occasionally produce errors.
- **Rate limit is in-memory.** The 20 req/min limit resets if the server restarts and is not shared across multiple server instances.

---

> **AI can make mistakes. Check important facts.**
