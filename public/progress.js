// Frontend logic for StudyBuddy Progress page (uses textContent only, never innerHTML)

const PROGRESS_STORAGE_KEY = 'studybuddy_progress';

const emptyState = document.getElementById('empty-state');
const progressContent = document.getElementById('progress-content');
const statQuizzes = document.getElementById('stat-quizzes');
const statAverage = document.getElementById('stat-average');
const statWeakest = document.getElementById('stat-weakest');
const topicsList = document.getElementById('topics-list');
const clearBtn = document.getElementById('clear-btn');

/**
 * Safely read quiz history array from localStorage.
 */
function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Format ISO date string into a readable local date.
 */
function formatDate(isoDate) {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Group newest-first entries by topic so each topic shows its latest result.
 */
function getLatestByTopic(entries) {
  const seen = new Set();
  const latest = [];

  for (const item of entries) {
    if (!item || typeof item.topic !== 'string') continue;
    const key = item.topic.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    latest.push(item);
  }

  return latest;
}

function calcPercentage(score, total) {
  if (!total || total <= 0) return 0;
  return Math.round((score / total) * 100);
}

function renderProgress() {
  const entries = loadProgress();

  if (!entries.length) {
    progressContent.classList.add('hidden');
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  progressContent.classList.remove('hidden');

  // Summary statistics across all completed quizzes
  const totalQuizzes = entries.length;
  const totalPercentage = entries.reduce(
    (sum, item) => sum + calcPercentage(Number(item.score) || 0, Number(item.total) || 5),
    0
  );
  const avgPercentage = Math.round(totalPercentage / totalQuizzes);

  const latestTopics = getLatestByTopic(entries);

  // Find weakest topic based on latest percentage
  let weakest = latestTopics[0];
  let weakestPct = weakest ? calcPercentage(weakest.score, weakest.total || 5) : 100;
  for (const item of latestTopics) {
    const pct = calcPercentage(item.score, item.total || 5);
    if (pct < weakestPct) {
      weakest = item;
      weakestPct = pct;
    }
  }

  statQuizzes.textContent = String(totalQuizzes);
  statAverage.textContent = `${avgPercentage}%`;
  statWeakest.textContent = weakest ? `${weakest.topic} (${weakestPct}%)` : '-';

  // Render per-topic list with latest score, percentage, date, bar, and badge
  topicsList.replaceChildren();

  latestTopics.forEach((item) => {
    const total = Number(item.total) || 5;
    const score = Number(item.score) || 0;
    const pct = calcPercentage(score, total);

    const row = document.createElement('div');
    row.className = 'topic-row';

    const header = document.createElement('div');
    header.className = 'topic-row__header';

    const title = document.createElement('span');
    title.className = 'topic-row__title';
    title.textContent = item.topic;
    header.appendChild(title);

    if (pct < 60) {
      const badge = document.createElement('span');
      badge.className = 'badge badge--warn';
      badge.textContent = 'Needs revision';
      header.appendChild(badge);
    }

    const meta = document.createElement('div');
    meta.className = 'topic-row__meta';
    meta.textContent = `Latest score: ${score}/${total} (${pct}%) • ${item.level} • ${item.language} • ${formatDate(item.date)}`;

    const barTrack = document.createElement('div');
    barTrack.className = 'bar-track';

    const barFill = document.createElement('div');
    barFill.className = pct < 60 ? 'bar-fill bar-fill--low' : 'bar-fill';
    barFill.style.width = `${pct}%`;

    barTrack.appendChild(barFill);
    row.appendChild(header);
    row.appendChild(meta);
    row.appendChild(barTrack);
    topicsList.appendChild(row);
  });
}

clearBtn.addEventListener('click', () => {
  const confirmed = window.confirm('Are you sure you want to clear all your quiz progress?');
  if (!confirmed) return;

  try {
    localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }

  renderProgress();
});

renderProgress();
