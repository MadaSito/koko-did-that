/* ==========================================================================
   KOKO DID THAT — privacy choices
   Granular consent, no optional storage before a choice, GPC honoured.
   ========================================================================== */
(function () {
  "use strict";

  var VERSION = "1.1";
  var KEY = "kdt.consent.v1";
  var COOKIE = "kdt_aid";
  var banner = document.getElementById("cookie-banner");
  var dialog = document.getElementById("cookie-dialog");
  var statusEl = dialog ? dialog.querySelector("[data-cookie-status]") : null;
  var gpc = false;

  try {
    gpc = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1";
  } catch (error) {
    gpc = false;
  }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var value = JSON.parse(raw);
      if (!value || value.version !== VERSION) return null;
      return value;
    } catch (error) {
      return null;
    }
  }

  var current = read();

  function cookie(name, value, days) {
    if (days === 0) {
      document.cookie = name + "=; Max-Age=0; Path=/; SameSite=Lax";
      return;
    }
    var expires = new Date(Date.now() + days * 864e5).toUTCString();
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = name + "=" + encodeURIComponent(value) + "; Expires=" + expires + "; Path=/; SameSite=Lax" + secure;
  }

  function analyticsId() {
    try {
      var existing = document.cookie.match(new RegExp("(?:^|; )" + COOKIE + "=([^;]*)"));
      if (existing) return decodeURIComponent(existing[1]);
    } catch (error) {
      /* ignore */
    }
    var id = "";
    if (window.crypto && window.crypto.getRandomValues) {
      var bytes = new Uint8Array(12);
      window.crypto.getRandomValues(bytes);
      id = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    } else {
      id = String(Date.now()) + Math.random().toString(16).slice(2, 10);
    }
    cookie(COOKIE, id, 395);
    return id;
  }

  function apply(value) {
    if (!value) return;
    if (value.analytics && !gpc) {
      analyticsId();
      beacon();
    } else {
      cookie(COOKIE, "", 0);
    }
    document.documentElement.dataset.consent = value.analytics ? "analytics" : "essential";
    document.dispatchEvent(new CustomEvent("kdt:consent", { detail: value }));
  }

  function beacon() {
    try {
      var body = JSON.stringify({
        path: location.pathname,
        referrer: document.referrer ? new URL(document.referrer).hostname : "",
        viewport: window.innerWidth < 720 ? "small" : window.innerWidth < 1100 ? "medium" : "large"
      });
      fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Consent": "analytics" },
        body: body,
        keepalive: true,
        credentials: "omit"
      }).catch(function () { /* analytics must never break the page */ });
    } catch (error) {
      /* ignore */
    }
  }

  function log(value) {
    try {
      fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: VERSION,
          preferences: !!value.preferences,
          analytics: !!value.analytics,
          marketing: !!value.marketing,
          gpc: gpc,
          source: value.source || "banner"
        }),
        keepalive: true,
        credentials: "omit"
      }).catch(function () { /* the local record is the source of truth for the UI */ });
    } catch (error) {
      /* ignore */
    }
  }

  function save(value, source) {
    value.version = VERSION;
    value.ts = new Date().toISOString();
    value.gpc = gpc;
    value.source = source || "banner";
    current = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(value));
    } catch (error) {
      /* storage may be blocked; the session still respects the choice */
    }
    log(value);
    apply(value);
    setBanner(false);
    if (dialog && dialog.open) dialog.close();
  }

  function syncInputs(value) {
    if (!dialog) return;
    dialog.querySelectorAll("[data-cookie]").forEach(function (input) {
      var key = input.getAttribute("data-cookie");
      input.checked = !!(value && value[key]);
      if (gpc && (key === "analytics" || key === "marketing")) {
        input.checked = false;
        input.disabled = true;
      }
    });
    var notice = dialog.querySelector("[data-gpc]");
    if (notice) notice.hidden = !gpc;
  }

  function openDialog(trigger) {
    if (!dialog) return;
    syncInputs(current);
    if (statusEl) statusEl.textContent = "";
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    var first = dialog.querySelector("[data-cookie]");
    if (first) first.focus();
    dialog.dataset.trigger = trigger ? "true" : "";
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function setBanner(visible) {
    if (!banner) return;
    banner.hidden = !visible;
    document.body.classList.toggle("consent-open", !!visible);
  }

  if (banner) {
    setBanner(!current);
    banner.querySelectorAll("[data-cookie-action]").forEach(function (button) {
      button.addEventListener("click", function () {
        var action = button.getAttribute("data-cookie-action");
        save({ preferences: action === "all", analytics: action === "all", marketing: action === "all" }, "banner");
      });
    });
  }

  if (dialog) {
    dialog.querySelectorAll("[data-cookie-action]").forEach(function (button) {
      button.addEventListener("click", function () {
        var action = button.getAttribute("data-cookie-action");
        if (action === "all" || action === "reject") {
          save({ preferences: action === "all", analytics: action === "all", marketing: action === "all" }, "dialog");
          return;
        }
        var value = { preferences: false, analytics: false, marketing: false };
        dialog.querySelectorAll("[data-cookie]").forEach(function (input) {
          value[input.getAttribute("data-cookie")] = input.checked;
        });
        if (gpc) {
          value.analytics = false;
          value.marketing = false;
        }
        save(value, "dialog");
        if (statusEl) statusEl.textContent = "Your preferences have been saved.";
      });
    });

    dialog.querySelector("[data-cookie-close]").addEventListener("click", closeDialog);
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeDialog();
    });
    dialog.addEventListener("close", function () {
      var trigger = document.querySelector("[data-cookie-open]");
      if (trigger && dialog.dataset.trigger === "true") trigger.focus();
    });
  }

  document.addEventListener("click", function (event) {
    var trigger = event.target.closest("[data-cookie-open]");
    if (!trigger) return;
    event.preventDefault();
    openDialog(trigger);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && dialog && dialog.open) closeDialog();
  });

  if (current) apply(current);
  else setBanner(true);

  window.KDT = window.KDT || {};
  window.KDT.consent = {
    get: function () { return current; },
    open: openDialog,
    reset: function () {
      try { localStorage.removeItem(KEY); } catch (error) { /* ignore */ }
      cookie(COOKIE, "", 0);
      current = null;
      setBanner(true);
      closeDialog();
    },
    version: VERSION
  };
})();
