// Frontend logic for StudyBuddy Progress page (uses textContent only, never innerHTML)

const { postJSON, showError, clearError, setLoadingBanner } = window.StudyBuddyUI;

const PROGRESS_STORAGE_KEY = 'studybuddy_progress';

const emptyState      = document.getElementById('empty-state');
const progressContent = document.getElementById('progress-content');
const statQuizzes     = document.getElementById('stat-quizzes');
const statAverage     = document.getElementById('stat-average');
const statWeakest     = document.getElementById('stat-weakest');
const topicsList      = document.getElementById('topics-list');
const clearBtn        = document.getElementById('clear-btn');

// Revision plan elements
const revisionAllGood = document.getElementById('revision-all-good');
const revisionTrigger = document.getElementById('revision-trigger');
const revisionBtn     = document.getElementById('revision-btn');
const revisionLoading = document.getElementById('revision-loading');
const revisionError   = document.getElementById('revision-error');
const revisionPlan    = document.getElementById('revision-plan');

// Store current weak topics and language for the revision call
let currentWeakTopics = [];
let currentLanguage   = 'English';

// ── Storage helpers ───────────────────────────────────────────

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

function formatDate(isoDate) {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function calcPercentage(score, total) {
  if (!total || total <= 0) return 0;
  return Math.round((score / total) * 100);
}

/**
 * Group newest-first entries by topic; each topic keeps only its latest result.
 */
function getLatestByTopic(entries) {
  const seen   = new Set();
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

// ── Render progress ───────────────────────────────────────────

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
  const totalPct     = entries.reduce(
    (sum, item) => sum + calcPercentage(Number(item.score) || 0, Number(item.total) || 5),
    0
  );
  const avgPct = Math.round(totalPct / totalQuizzes);

  const latestTopics = getLatestByTopic(entries);

  // Find weakest topic by latest percentage
  let weakest    = latestTopics[0];
  let weakestPct = weakest ? calcPercentage(weakest.score, weakest.total || 5) : 100;
  for (const item of latestTopics) {
    const pct = calcPercentage(item.score, item.total || 5);
    if (pct < weakestPct) { weakest = item; weakestPct = pct; }
  }

  statQuizzes.textContent = String(totalQuizzes);
  statAverage.textContent = `${avgPct}%`;
  statWeakest.textContent = weakest ? `${weakest.topic} (${weakestPct}%)` : '—';

  // Build weak topics list (below 60%) for the revision plan
  currentWeakTopics = latestTopics
    .filter((item) => calcPercentage(item.score, item.total || 5) < 60)
    .slice(0, 5)
    .map((item) => ({ topic: item.topic, score: Number(item.score) || 0 }));

  // Detect most common language from recent entries for revision prompt
  const langCount = {};
  latestTopics.forEach((item) => {
    if (item.language) langCount[item.language] = (langCount[item.language] || 0) + 1;
  });
  currentLanguage =
    Object.keys(langCount).sort((a, b) => langCount[b] - langCount[a])[0] || 'English';

  // Show revision UI depending on whether there are weak topics
  revisionAllGood.classList.toggle('hidden', currentWeakTopics.length > 0);
  revisionTrigger.classList.toggle('hidden', currentWeakTopics.length === 0);
  revisionPlan.replaceChildren();
  clearError(revisionError);
  setLoadingBanner(revisionLoading, false);

  // Reset revision button state in case it was disabled from a previous session
  revisionBtn.disabled = false;
  revisionBtn.textContent = '📋 Build my revision plan';

  // Render per-topic list with latest score, percentage, date, bar, and badge
  topicsList.replaceChildren();
  latestTopics.forEach((item) => {
    const total = Number(item.total) || 5;
    const score = Number(item.score) || 0;
    const pct   = calcPercentage(score, total);

    const row    = document.createElement('div');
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
    meta.textContent =
      `Latest: ${score}/${total} (${pct}%) · ${item.level} · ${item.language} · ${formatDate(item.date)}`;

    const barTrack = document.createElement('div');
    barTrack.className = 'bar-track';
    barTrack.setAttribute('role', 'progressbar');
    barTrack.setAttribute('aria-valuenow', String(pct));
    barTrack.setAttribute('aria-valuemin', '0');
    barTrack.setAttribute('aria-valuemax', '100');
    barTrack.setAttribute('aria-label', `${item.topic} score: ${pct}%`);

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

// ── Clear progress ────────────────────────────────────────────

clearBtn.addEventListener('click', () => {
  if (!window.confirm('Are you sure you want to clear all your quiz progress?')) return;
  try {
    localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  renderProgress();
});

// ── Revision plan ─────────────────────────────────────────────

function renderRevisionPlan(data) {
  revisionPlan.replaceChildren();

  data.days.forEach((day) => {
    const card = document.createElement('div');
    card.className = 'card';

    const heading = document.createElement('h3');
    heading.className = 'card__title';
    heading.textContent = `Day ${day.day}: ${day.focus}`;
    card.appendChild(heading);

    const tasksLabel = document.createElement('p');
    tasksLabel.className = 'list-heading';
    tasksLabel.textContent = 'Tasks';
    card.appendChild(tasksLabel);

    const tasksList = document.createElement('ul');
    tasksList.className = 'plain-list plain-list--spaced';
    day.tasks.forEach((task) => {
      const li = document.createElement('li');
      li.textContent = task;
      tasksList.appendChild(li);
    });
    card.appendChild(tasksList);

    const tipsLabel = document.createElement('p');
    tipsLabel.className = 'list-heading';
    tipsLabel.textContent = '💡 Tips';
    card.appendChild(tipsLabel);

    const tipsList = document.createElement('ul');
    tipsList.className = 'plain-list';
    day.tips.forEach((tip) => {
      const li = document.createElement('li');
      li.textContent = tip;
      tipsList.appendChild(li);
    });
    card.appendChild(tipsList);

    revisionPlan.appendChild(card);
  });
}

/**
 * Fetch and render the revision plan.
 * Extracted so the Retry button can invoke it directly without going through .click()
 * on a potentially still-disabled button.
 */
async function fetchRevisionPlan() {
  clearError(revisionError);
  revisionPlan.replaceChildren();
  setLoadingBanner(revisionLoading, true);
  revisionBtn.disabled = true;
  revisionBtn.textContent = 'Generating…';

  try {
    const data = await postJSON('/api/revision', {
      weakTopics: currentWeakTopics,
      language:   currentLanguage,
    });
    revisionTrigger.classList.add('hidden');
    renderRevisionPlan(data);
  } catch (err) {
    showError(revisionError, err.message, fetchRevisionPlan);
  } finally {
    setLoadingBanner(revisionLoading, false);
    revisionBtn.disabled = false;
    revisionBtn.textContent = '📋 Build my revision plan';
  }
}

revisionBtn.addEventListener('click', fetchRevisionPlan);

// ── Init ──────────────────────────────────────────────────────

renderProgress();
