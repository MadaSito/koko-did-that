/* ==========================================================================
   KOKO DID THAT — optional analytics
   Microsoft Clarity and PostHog load only after the visitor grants analytics
   consent, and are switched off again the moment that consent is withdrawn.
   No identifiers are sent to either vendor before consent. Configuration is
   read from the same-origin /api/config endpoint, so self-hosted deployments
   can enable, change or remove either vendor without touching the site.
   ========================================================================== */
(function () {
  "use strict";

  var state = {
    config: null,
    requested: false,
    clarity: false,
    posthog: false
  };

  function consent() {
    try {
      return window.KDT && window.KDT.consent ? window.KDT.consent.get() : null;
    } catch (error) {
      return null;
    }
  }

  function globalOptOut() {
    try {
      return navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1";
    } catch (error) {
      return false;
    }
  }

  function allowed() {
    var value = consent();
    return !!(value && value.analytics === true) && !globalOptOut();
  }

  function announce() {
    document.dispatchEvent(
      new CustomEvent("kdt:analytics", {
        detail: { clarity: state.clarity, posthog: state.posthog }
      })
    );
  }

  /* --- Microsoft Clarity --------------------------------------------------- */
  function loadClarity(id) {
    if (state.clarity) return;
    state.clarity = true;
    window.clarity =
      window.clarity ||
      function () {
        (window.clarity.q = window.clarity.q || []).push(arguments);
      };
    window.clarity("consent", true);
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.clarity.ms/tag/" + encodeURIComponent(id);
    script.setAttribute("data-vendor", "clarity");
    document.head.appendChild(script);
    announce();
  }

  function clarityConsent(granted) {
    if (!state.clarity || typeof window.clarity !== "function") return;
    window.clarity("consent", granted);
  }

  /* --- PostHog ------------------------------------------------------------- */
  function loadPosthog(key, host) {
    if (state.posthog) return;
    state.posthog = true;
    var script = document.createElement("script");
    script.async = true;
    script.src = host + "/static/array.js";
    script.setAttribute("data-vendor", "posthog");
    script.addEventListener("load", function () {
      if (!allowed()) {
        state.posthog = false;
        announce();
        return;
      }
      if (!window.posthog || typeof window.posthog.init !== "function") return;
      var cloudHost = host.replace(/^https:\/\//, "");
      var uiHost = /(^|\.)posthog\.com$/.test(cloudHost)
        ? cloudHost.indexOf("eu.") === 0
          ? "https://eu.posthog.com"
          : "https://us.posthog.com"
        : undefined;
      window.posthog.init(key, {
        api_host: host,
        ui_host: uiHost,
        person_profiles: "identified_only",
        autocapture: true,
        capture_pageview: true,
        capture_pageleave: true,
        respect_dnt: true,
        /* IP capture is a project-level PostHog setting; the browser cannot
           hide the source address of its own requests. Disable IP capture in
           the PostHog project before launch. */
        persistence: "localStorage+cookie",
        secure_cookie: location.protocol === "https:",
        cross_subdomain_cookie: false,
        disable_surveys: true,
        disable_session_recording: false,
        session_recording: {
          maskAllInputs: true,
          maskTextSelector: "[data-private], .cookie, .cookie-banner, #cookie-dialog, .form-aside"
        },
        loaded: function (posthog) {
          if (!allowed()) {
            posthog.opt_out_capturing();
            posthog.reset(true);
          }
        }
      });
      announce();
    });
    script.addEventListener("error", function () {
      state.posthog = false;
      announce();
    });
    document.head.appendChild(script);
  }

  function posthogConsent(granted) {
    if (!state.posthog || !window.posthog || typeof window.posthog.opt_in_capturing !== "function") return;
    if (granted) {
      window.posthog.opt_in_capturing();
      return;
    }
    window.posthog.opt_out_capturing();
    window.posthog.reset(true);
  }

  /* --- Lifecycle ----------------------------------------------------------- */
  function enable(config) {
    if (!allowed()) return;
    if (config.clarity && config.clarity.id) {
      if (state.clarity) clarityConsent(true);
      else loadClarity(config.clarity.id);
    }
    if (config.posthog && config.posthog.key && config.posthog.host) {
      if (state.posthog) posthogConsent(true);
      else loadPosthog(config.posthog.key, config.posthog.host);
    }
  }

  function start() {
    if (!allowed()) return;
    if (state.config) {
      enable(state.config);
      return;
    }
    if (state.requested) return;
    state.requested = true;
    fetch("/api/config", {
      method: "GET",
      credentials: "omit",
      headers: { Accept: "application/json" },
      cache: "no-store"
    })
      .then(function (response) {
        if (!response.ok) throw new Error("config unavailable");
        return response.json();
      })
      .then(function (payload) {
        state.requested = false;
        if (!payload || !payload.analytics) return;
        state.config = payload.analytics;
        enable(state.config);
      })
      .catch(function () {
        state.requested = false;
      });
  }

  function stop() {
    clarityConsent(false);
    posthogConsent(false);
  }

  document.addEventListener("kdt:consent", function (event) {
    if (event.detail && event.detail.analytics === true && !globalOptOut()) start();
    else stop();
  });

  if (allowed()) start();
})();
