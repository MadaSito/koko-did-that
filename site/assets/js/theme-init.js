/* KOKO DID THAT — apply the saved appearance before first paint.
   Runs synchronously in <head>. Stores only the visitor's own choice. */
(function () {
  var choice = "system";
  try {
    var saved = localStorage.getItem("kdt.theme.v1");
    if (saved === "light" || saved === "dark" || saved === "system") choice = saved;
  } catch (error) {
    /* storage blocked — fall back to the system preference */
  }
  var systemLight = false;
  try {
    systemLight = window.matchMedia("(prefers-color-scheme: light)").matches;
  } catch (error) {
    systemLight = false;
  }
  var resolved = choice === "system" ? (systemLight ? "light" : "dark") : choice;
  var root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-choice", choice);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolved === "light" ? "#FAF9F6" : "#0D0D0D");
})();
