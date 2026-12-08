(function () {
  setTimeout(function () {
    var splash = document.getElementById('tm-initial-splash');
    if (splash && !splash.classList.contains('tm-splash-hidden')) {
      splash.classList.add('tm-splash-hidden');
      setTimeout(function () {
        if (splash && splash.parentNode) splash.remove();
      }, 260);
    }
  }, 3000);
})();
