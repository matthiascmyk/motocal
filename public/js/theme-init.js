// Runs before the page paints so the saved theme doesn't flash.
(function () {
  try {
    var t = localStorage.getItem("motocal.theme");
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
  } catch (e) {}
})();
