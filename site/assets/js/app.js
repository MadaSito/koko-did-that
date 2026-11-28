/* ==========================================================================
   KOKO DID THAT — interaction layer
   Vanilla ES2019. No dependencies, no trackers, no network calls.
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  root.classList.add("js");

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* --- Review mode ------------------------------------------------------- */
  try {
    var params = new URLSearchParams(window.location.search);
    if (params.get("review") === "0") doc.body.dataset.review = "off";
  } catch (e) {
    /* no-op */
  }

  /* --- Year -------------------------------------------------------------- */
  doc.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  /* --- Sticky header ----------------------------------------------------- */
  var header = doc.querySelector("[data-header]");
  if (header) {
    var onScroll = function () {
      header.classList.toggle("is-stuck", window.scrollY > 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* --- Mobile navigation ------------------------------------------------- */
  var toggle = doc.querySelector("[data-nav-toggle]");
  var menu = doc.getElementById("nav-menu");
  var label = doc.querySelector("[data-nav-label]");

  function focusables(container) {
    return Array.prototype.filter.call(
      container.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (el) {
        return el.offsetParent !== null;
      }
    );
  }

  function openMenu() {
    if (!menu || !toggle) return;
    menu.dataset.open = "true";
    toggle.setAttribute("aria-expanded", "true");
    if (label) label.textContent = "Close";
    doc.body.classList.add("no-scroll");
    var items = focusables(menu);
    if (items.length) items[0].focus();
  }

  function closeMenu(returnFocus) {
    if (!menu || !toggle) return;
    menu.dataset.open = "false";
    toggle.setAttribute("aria-expanded", "false");
    if (label) label.textContent = "Menu";
    doc.body.classList.remove("no-scroll");
    if (returnFocus) toggle.focus();
  }

  if (toggle && menu) {
    toggle.addEventListener("click", function () {
      if (toggle.getAttribute("aria-expanded") === "true") closeMenu(true);
      else openMenu();
    });

    menu.addEventListener("click", function (event) {
      var link = event.target.closest("a");
      if (link) closeMenu(false);
    });

    doc.addEventListener("keydown", function (event) {
      if (menu.dataset.open !== "true") return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key === "Tab") {
        var items = focusables(menu);
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];
        if (event.shiftKey && doc.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && doc.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth >= 1024 && menu.dataset.open === "true") closeMenu(false);
    });
  }

  /* --- Reveal on scroll -------------------------------------------------- */
  var revealables = doc.querySelectorAll(".reveal");
  if (revealables.length) {
    if (!("IntersectionObserver" in window) || reduceMotion.matches) {
      revealables.forEach(function (el) {
        el.classList.add("is-visible");
      });
    } else {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
      );
      revealables.forEach(function (el) {
        observer.observe(el);
      });
    }
  }

  /* --- Service image rail ------------------------------------------------ */
  var media = doc.querySelector(".services__media");
  if (media) {
    var images = media.querySelectorAll("img");
    var services = doc.querySelectorAll("[data-service]");
    services.forEach(function (service) {
      var activate = function () {
        var file = service.getAttribute("data-image");
        if (!file) return;
        images.forEach(function (img) {
          var match = img.getAttribute("src").indexOf(file) !== -1;
          img.classList.toggle("is-active", match);
        });
      };
      service.addEventListener("mouseenter", activate);
      var summary = service.querySelector("summary");
      if (summary) summary.addEventListener("focus", activate);
      service.addEventListener("toggle", function () {
        if (service.open) activate();
      });
    });
  }

  /* --- Gallery filters --------------------------------------------------- */
  var filterGroup = doc.querySelector("[role='group'][aria-label^='Filter']");
  if (filterGroup) {
    var items = Array.prototype.slice.call(doc.querySelectorAll("[data-gallery] .gallery-item"));
    var buttons = Array.prototype.slice.call(filterGroup.querySelectorAll("[data-filter]"));

    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        var filter = button.getAttribute("data-filter");
        buttons.forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === button));
        });
        items.forEach(function (item) {
          var match = filter === "all" || item.getAttribute("data-cat") === filter;
          item.hidden = !match;
        });
      });
    });
  }

  /* --- Lightbox ---------------------------------------------------------- */
  var dialog = doc.getElementById("lightbox");
  if (dialog && typeof dialog.showModal === "function") {
    var imgEl = doc.getElementById("lightbox-img");
    var captionEl = doc.getElementById("lightbox-caption");
    var countEl = doc.getElementById("lightbox-count");
    var gallery = Array.prototype.slice.call(doc.querySelectorAll("[data-lightbox]"));
    var current = 0;
    var lastTrigger = null;

    function render(index) {
      var item = gallery[index];
      if (!item) return;
      current = index;
      var full = item.getAttribute("data-full");
      imgEl.src = full;
      imgEl.alt = item.querySelector("img") ? item.querySelector("img").alt : "";
      captionEl.textContent = item.getAttribute("data-title") || "";
      countEl.textContent = String(index + 1).padStart(2, "0") + " / " + String(gallery.length).padStart(2, "0");
    }

    function open(index, trigger) {
      lastTrigger = trigger || null;
      render(index);
      dialog.showModal();
      doc.body.classList.add("no-scroll");
    }

    function close() {
      dialog.close();
    }

    gallery.forEach(function (item, index) {
      item.addEventListener("click", function () {
        open(index, item);
      });
    });

    dialog.addEventListener("close", function () {
      doc.body.classList.remove("no-scroll");
      if (lastTrigger) lastTrigger.focus();
    });

    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) close();
    });

    var closeBtn = dialog.querySelector("[data-lightbox-close]");
    if (closeBtn) closeBtn.addEventListener("click", close);

    var prevBtn = dialog.querySelector("[data-lightbox-prev]");
    var nextBtn = dialog.querySelector("[data-lightbox-next]");
    if (prevBtn)
      prevBtn.addEventListener("click", function () {
        render((current - 1 + gallery.length) % gallery.length);
      });
    if (nextBtn)
      nextBtn.addEventListener("click", function () {
        render((current + 1) % gallery.length);
      });

    dialog.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        render((current + 1) % gallery.length);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        render((current - 1 + gallery.length) % gallery.length);
      }
    });
  }

  /* --- Newsletter / enquiry forms --------------------------------------- */
  doc.querySelectorAll("[data-newsletter]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var status = form.querySelector(".form__status");
      var email = form.querySelector('input[type="email"]');
      var consent = form.querySelector('input[type="checkbox"]');
      if (!email || !email.checkValidity() || !email.value.trim()) {
        if (status) status.textContent = "Please enter a valid email address.";
        if (email) email.focus();
        return;
      }
      if (consent && !consent.checked) {
        if (status) status.textContent = "Please confirm you agree to receive updates.";
        consent.focus();
        return;
      }
      if (status) {
        status.textContent =
          "Thank you — you are on the list. This demo does not store your address; the production build connects to the mailing provider.";
      }
      form.reset();
    });
  });

  /* --- Cookie consent ---------------------------------------------------- */
  var KEY = "koko.consent.v1";
  var banner = doc.getElementById("consent");
  var stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || "null");
  } catch (e) {
    stored = null;
  }

  function saveConsent(value) {
    try {
      localStorage.setItem(KEY, JSON.stringify(value));
    } catch (e) {
      /* storage may be unavailable */
    }
    if (banner) banner.hidden = true;
    // Placeholder hook: only initialise analytics when consent.analytics is true.
    if (value && value.analytics && typeof window.kokoEnableAnalytics === "function") {
      window.kokoEnableAnalytics();
    }
  }

  if (banner && !stored) banner.hidden = false;

  if (banner) {
    banner.querySelectorAll("[data-consent]").forEach(function (button) {
      button.addEventListener("click", function () {
        var mode = button.getAttribute("data-consent");
        saveConsent({
          essential: true,
          analytics: mode === "all",
          marketing: mode === "all",
          ts: new Date().toISOString()
        });
      });
    });
  }

  function openPrefs() {
    if (doc.querySelector(".prefs")) return;
    var current = null;
    try {
      current = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch (e) {
      current = null;
    }
    var prefs = doc.createElement("dialog");
    prefs.className = "prefs";
    prefs.setAttribute("aria-labelledby", "prefs-title");
    prefs.innerHTML =
      '<h2 id="prefs-title">Cookie preferences</h2>' +
      "<p>Choose what this site may store. Essential cookies keep the site working and cannot be switched off.</p>" +
      '<div class="prefs__row"><div><h3>Essential</h3><p>Security, navigation and remembering this choice.</p></div><input type="checkbox" checked disabled aria-label="Essential cookies, always on"></div>' +
      '<div class="prefs__row"><div><h3>Analytics</h3><p>Anonymous page counts so we can improve the site.</p></div><input type="checkbox" data-pref="analytics" aria-label="Analytics cookies"></div>' +
      '<div class="prefs__row"><div><h3>Marketing</h3><p>Measuring campaign performance. Off by default.</p></div><input type="checkbox" data-pref="marketing" aria-label="Marketing cookies"></div>' +
      '<div class="prefs__actions"><button class="btn btn--gold" type="button" data-save>Save preferences</button><button class="btn btn--outline" type="button" data-cancel>Cancel</button></div>';
    prefs.querySelector('[data-pref="analytics"]').checked = !!(current && current.analytics);
    prefs.querySelector('[data-pref="marketing"]').checked = !!(current && current.marketing);
    doc.body.appendChild(prefs);
    prefs.showModal();
    prefs.querySelector("[data-save]").addEventListener("click", function () {
      saveConsent({
        essential: true,
        analytics: prefs.querySelector('[data-pref="analytics"]').checked,
        marketing: prefs.querySelector('[data-pref="marketing"]').checked,
        ts: new Date().toISOString()
      });
      prefs.close();
    });
    prefs.querySelector("[data-cancel]").addEventListener("click", function () {
      prefs.close();
    });
    prefs.addEventListener("close", function () {
      prefs.remove();
    });
  }

  doc.addEventListener("click", function (event) {
    var trigger = event.target.closest("[data-consent-open]");
    if (!trigger) return;
    event.preventDefault();
    openPrefs();
  });


  /* --- Horizontal gallery strip ------------------------------------------ */
  var strip = doc.getElementById("strip");
  if (strip) {
    var prev = doc.querySelector("[data-strip-prev]");
    var next = doc.querySelector("[data-strip-next]");
    var step = function () {
      var first = strip.querySelector(".strip__item");
      return first ? first.getBoundingClientRect().width + 16 : 340;
    };
    var sync = function () {
      var max = strip.scrollWidth - strip.clientWidth - 4;
      if (prev) prev.disabled = strip.scrollLeft <= 4;
      if (next) next.disabled = strip.scrollLeft >= max;
    };
    if (prev)
      prev.addEventListener("click", function () {
        strip.scrollBy({ left: -step() * 2, behavior: reduceMotion.matches ? "auto" : "smooth" });
      });
    if (next)
      next.addEventListener("click", function () {
        strip.scrollBy({ left: step() * 2, behavior: reduceMotion.matches ? "auto" : "smooth" });
      });
    strip.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  }

  /* --- Service menu preview ---------------------------------------------- */
  var preview = doc.querySelector("[data-menu-preview]");
  if (preview && window.matchMedia("(hover: hover) and (min-width: 1024px)").matches) {
    var previewImgs = preview.querySelectorAll("img");
    var menuItems = doc.querySelectorAll("[data-preview]");
    var raf = null;
    var target = { x: 0, y: 0 };

    var move = function () {
      raf = null;
      preview.style.left = target.x + "px";
      preview.style.top = target.y + "px";
    };

    menuItems.forEach(function (item) {
      var file = item.getAttribute("data-preview");
      item.addEventListener("mouseenter", function () {
        previewImgs.forEach(function (img) {
          img.classList.toggle("is-active", img.getAttribute("src").indexOf(file) !== -1);
        });
        preview.classList.add("is-active");
      });
      item.addEventListener("mouseleave", function () {
        preview.classList.remove("is-active");
      });
      item.addEventListener("mousemove", function (event) {
        target.x = event.clientX;
        target.y = event.clientY;
        if (!raf) raf = requestAnimationFrame(move);
      });
      item.addEventListener("focus", function () {
        preview.classList.remove("is-active");
      });
    });
  }

  /* --- Demo action toasts ------------------------------------------------ */
  doc.querySelectorAll("[data-demo-action]").forEach(function (el) {
    el.addEventListener("click", function (event) {
      event.preventDefault();
      var toast = doc.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.textContent = el.getAttribute("data-demo-action") || "Demo action";
      doc.body.appendChild(toast);
      requestAnimationFrame(function () {
        toast.classList.add("is-visible");
      });
      setTimeout(function () {
        toast.classList.remove("is-visible");
        setTimeout(function () {
          toast.remove();
        }, 400);
      }, 2600);
    });
  });
})();
