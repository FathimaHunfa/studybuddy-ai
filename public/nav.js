// nav.js – shared mobile nav toggle for all pages
// Toggles the site-nav links open/closed on small screens.

(function () {
  var toggle = document.querySelector('.site-nav__toggle');
  var links  = document.getElementById('main-nav-links');

  if (!toggle || !links) return;

  toggle.addEventListener('click', function () {
    var open = links.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });

  // Close menu when any nav link is clicked (phone UX)
  links.addEventListener('click', function (e) {
    if (e.target.classList.contains('site-nav__link')) {
      links.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  // Close on Escape
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && links.classList.contains('is-open')) {
      links.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  });
}());
