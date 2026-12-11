/* KOKO DID THAT — appearance control.
   Choices: system (default), light, dark. Saved in localStorage under
   kdt.theme.v1. theme-init.js applies the choice before first paint; this
   file keeps the control, the document and other tabs in sync. */
(function () {
  "use strict";

  var KEY = "kdt.theme.v1";
  var root = document.documentElement;
  var control = document.querySelector("[data-theme-control]");
  if (!control) return;

  var button = control.querySelector("[data-theme-button]");
  var panel = control.querySelector("[data-theme-panel]");
  var hint = control.querySelector("[data-theme-hint]");
  var inputs = Array.prototype.slice.call(control.querySelectorAll("[data-theme-input]"));
  var media = window.matchMedia("(prefers-color-scheme: light)");
  var labels = { system: "System", light: "Light", dark: "Dark" };
  var hints = {
    system: "Follows your device setting.",
    light: "Light appearance, saved on this device.",
    dark: "Dark appearance, saved on this device."
  };
  var choice = read();

  function read() {
    try {
      var saved = localStorage.getItem(KEY);
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch (error) {
      /* storage unavailable */
    }
    return "system";
  }

  function write(value) {
    try {
      localStorage.setItem(KEY, value);
    } catch (error) {
      /* storage unavailable — the choice still applies for this page view */
    }
  }

  function resolved(value) {
    if (value === "light" || value === "dark") return value;
    return media.matches ? "light" : "dark";
  }

  function paint() {
    var theme = resolved(choice);
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-theme-choice", choice);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#FAF9F6" : "#0D0D0D");
    button.setAttribute("aria-label", "Appearance: " + labels[choice]);
    button.setAttribute("title", "Appearance: " + labels[choice]);
    inputs.forEach(function (input) {
      input.checked = input.value === choice;
    });
    if (hint) hint.textContent = hints[choice];
  }

  function close(returnFocus) {
    if (panel.hidden) return;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (returnFocus) button.focus();
  }

  function open() {
    if (!panel.hidden) return;
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    var current = inputs.filter(function (input) { return input.checked; })[0] || inputs[0];
    if (current) current.focus();
  }

  button.addEventListener("click", function () {
    if (panel.hidden) open();
    else close(true);
  });

  inputs.forEach(function (input) {
    input.addEventListener("change", function () {
      if (!input.checked) return;
      choice = input.value;
      write(choice);
      paint();
      close(true);
    });
  });

  panel.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  });

  document.addEventListener("click", function (event) {
    if (panel.hidden) return;
    if (!control.contains(event.target)) close(false);
  });

  control.addEventListener("focusout", function (event) {
    if (panel.hidden) return;
    var next = event.relatedTarget;
    if (next && !control.contains(next)) close(false);
  });

  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", function () {
      if (choice === "system") paint();
    });
  } else if (typeof media.addListener === "function") {
    media.addListener(function () {
      if (choice === "system") paint();
    });
  }

  window.addEventListener("storage", function (event) {
    if (event.key !== KEY) return;
    choice = read();
    paint();
  });

  paint();
})();
