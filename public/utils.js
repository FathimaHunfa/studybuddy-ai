// Shared API and UI helpers for StudyBuddy pages (never uses innerHTML)

(function (global) {
  /**
   * Return a clear, friendly error message based on HTTP status or network state.
   */
  function getFriendlyErrorMessage(response, data, err) {
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
      return 'You opened this file directly from disk (file://). Please start the server with "npm start" in your terminal and visit http://localhost:3000 instead.';
    }

    if (err || !response) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return 'You appear to be offline. Please check your internet connection and try again.';
      }
      return 'Could not connect to StudyBuddy. Please make sure the server is running ("npm start") and refresh http://localhost:3000.';
    }

    if (data && typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }

    if (response.status === 429) {
      return 'Too many requests right now. Please wait a minute and try again.';
    }
    if (response.status === 500) {
      return 'The AI service is missing its API key configuration. Please check the server setup.';
    }
    if (response.status === 502) {
      return 'The AI returned an unexpected response. Please try again.';
    }
    if (response.status === 503) {
      return 'Could not reach the AI service right now. Please try again in a moment.';
    }
    if (response.status === 400) {
      return 'Please check your input and try again.';
    }

    return 'Something went wrong. Please try again.';
  }

  /**
   * Send a JSON POST request and parse the response safely.
   * Throws an Error with a user-friendly message if the request fails.
   */
  async function postJSON(url, payload) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      throw new Error(getFriendlyErrorMessage(null, null, err));
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      // Ignore JSON parse errors on non-JSON error responses
    }

    if (!response.ok) {
      throw new Error(getFriendlyErrorMessage(response, data, null));
    }

    if (!data || typeof data !== 'object') {
      throw new Error('The AI returned an unexpected response. Please try again.');
    }

    return data;
  }

  /**
   * Display a friendly error message and optional Retry button inside an alert container.
   */
  function showError(container, message, onRetry) {
    if (!container) return;
    container.replaceChildren();

    const text = document.createElement('p');
    text.className = 'error-box__text';
    text.textContent = message;
    container.appendChild(text);

    if (typeof onRetry === 'function') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn--sm error-box__retry';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', () => {
        if (retryBtn.disabled) return;
        retryBtn.disabled = true;
        onRetry();
      });
      container.appendChild(retryBtn);
    }

    container.classList.remove('hidden');
  }

  /**
   * Clear and hide an alert container.
   */
  function clearError(container) {
    if (!container) return;
    container.replaceChildren();
    container.classList.add('hidden');
  }

  /**
   * Toggle loading banner visibility and aria-busy state.
   */
  function setLoadingBanner(element, isLoading) {
    if (!element) return;
    element.setAttribute('aria-busy', String(Boolean(isLoading)));
    element.classList.toggle('hidden', !isLoading);
  }

  global.StudyBuddyUI = {
    postJSON,
    showError,
    clearError,
    setLoadingBanner,
  };
}(window));

