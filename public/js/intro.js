/* Logo intro: plays on the first visit of a session and on every reload, click or Esc to skip */
(function () {
  var root = document.documentElement;
  var intro = document.querySelector('[data-intro]');
  if (!intro) return;
  if (!root.classList.contains('intro-on')) { intro.remove(); return; }

  try { sessionStorage.setItem('zs_intro', '1'); } catch (e) {}

  var done = false;
  function finish() {
    if (done) return;
    done = true;
    intro.classList.add('is-leaving');
    root.classList.remove('intro-on');
    setTimeout(function () { intro.remove(); }, 800);
  }

  intro.addEventListener('click', finish);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') finish(); });
  setTimeout(finish, 5200);
})();
