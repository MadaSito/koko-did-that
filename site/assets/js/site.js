/* ==========================================================================
   KOKO DID THAT — site interactions
   Vanilla ES2019. No dependencies, no third-party scripts, no trackers.
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  root.classList.add("js");

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var $ = function (selector, scope) { return (scope || doc).querySelector(selector); };
  var $$ = function (selector, scope) { return Array.prototype.slice.call((scope || doc).querySelectorAll(selector)); };

  /* --- Year -------------------------------------------------------------- */
  $$("[data-year]").forEach(function (el) { el.textContent = String(new Date().getFullYear()); });

  /* --- Current page in navigation ---------------------------------------- */
  var navKey = doc.body.getAttribute("data-nav");
  if (navKey) {
    $$('[data-link="' + navKey + '"]').forEach(function (link) { link.setAttribute("aria-current", "page"); });
  }

  /* --- Sticky header ----------------------------------------------------- */
  var header = $("[data-header]");
  if (header) {
    var onScroll = function () { header.classList.toggle("is-stuck", window.scrollY > 24); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* --- Mobile navigation ------------------------------------------------- */
  var toggle = $("[data-nav-toggle]");
  var menu = doc.getElementById("nav-menu");
  var label = $("[data-nav-label]");

  function focusables(container) {
    return $$('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', container)
      .filter(function (el) { return el.offsetParent !== null; });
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
    menu.addEventListener("click", function (event) { if (event.target.closest("a")) closeMenu(false); });
    doc.addEventListener("keydown", function (event) {
      if (menu.dataset.open !== "true") return;
      if (event.key === "Escape") { event.preventDefault(); closeMenu(true); return; }
      if (event.key === "Tab") {
        var items = focusables(menu);
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];
        if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth >= 1180 && menu.dataset.open === "true") closeMenu(false);
    });
  }

  /* --- Reveal on scroll --------------------------------------------------- */
  var revealables = $$(".reveal");
  if (revealables.length) {
    if (!("IntersectionObserver" in window) || reduceMotion.matches) {
      revealables.forEach(function (el) { el.classList.add("is-visible"); });
    } else {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { entry.target.classList.add("is-visible"); observer.unobserve(entry.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
      revealables.forEach(function (el) { observer.observe(el); });
    }
  }

  /* --- Page transitions --------------------------------------------------- */
  function isInternal(link) {
    if (!link || link.target === "_blank" || link.hasAttribute("download")) return false;
    if (link.hasAttribute("data-no-transition")) return false;
    var href = link.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#" || /^(mailto|tel|sms):/.test(href)) return false;
    var url;
    try { url = new URL(link.href, location.href); } catch (error) { return false; }
    if (url.origin !== location.origin) return false;
    if (url.pathname === location.pathname && url.search === location.search) return false;
    if (/\.(pdf|zip|jpg|jpeg|png|webp|svg|mp4)$/i.test(url.pathname)) return false;
    return true;
  }

  if (!reduceMotion.matches) {
    doc.addEventListener("click", function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var link = event.target.closest("a");
      if (!isInternal(link)) return;
      event.preventDefault();
      root.classList.add("is-leaving");
      window.setTimeout(function () { location.href = link.href; }, 300);
    });
    window.addEventListener("pageshow", function () { root.classList.remove("is-leaving"); });
  }

  /* --- Gallery filters ---------------------------------------------------- */
  var workGallery = $("[data-gallery]");
  if (workGallery) {
    var items = $$(".gallery-item", workGallery);
    var buttons = $$("[data-filter]");
    var count = $("[data-gallery-count]");
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        var filter = button.getAttribute("data-filter");
        var shown = 0;
        buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b === button)); });
        items.forEach(function (item) {
          var match = filter === "all" || item.getAttribute("data-cat") === filter;
          item.hidden = !match;
          if (match) shown += 1;
        });
        if (count) count.textContent = "Showing " + shown + " of " + items.length;
      });
    });
  }

  /* --- Lightbox ----------------------------------------------------------- */
  var dialog = doc.getElementById("lightbox");
  if (dialog && typeof dialog.showModal === "function") {
    var imgEl = doc.getElementById("lightbox-img");
    var captionEl = doc.getElementById("lightbox-caption");
    var countEl = doc.getElementById("lightbox-count");
    var gallery = $$("[data-lightbox]");
    var current = 0;
    var lastTrigger = null;

    var render = function (index) {
      var item = gallery[index];
      if (!item) return;
      current = index;
      imgEl.src = item.getAttribute("data-full");
      var inner = item.querySelector("img");
      imgEl.alt = inner ? inner.alt : "";
      captionEl.textContent = item.getAttribute("data-title") || "";
      countEl.textContent = String(index + 1).padStart(2, "0") + " / " + String(gallery.length).padStart(2, "0");
    };
    var close = function () { dialog.close(); };

    gallery.forEach(function (item, index) {
      item.addEventListener("click", function () {
        lastTrigger = item;
        render(index);
        dialog.showModal();
        doc.body.classList.add("no-scroll");
      });
    });
    dialog.addEventListener("close", function () {
      doc.body.classList.remove("no-scroll");
      if (lastTrigger) lastTrigger.focus();
    });
    dialog.addEventListener("click", function (event) { if (event.target === dialog) close(); });
    var closeBtn = $("[data-lightbox-close]", dialog);
    if (closeBtn) closeBtn.addEventListener("click", close);
    var prevBtn = $("[data-lightbox-prev]", dialog);
    var nextBtn = $("[data-lightbox-next]", dialog);
    if (prevBtn) prevBtn.addEventListener("click", function () { render((current - 1 + gallery.length) % gallery.length); });
    if (nextBtn) nextBtn.addEventListener("click", function () { render((current + 1) % gallery.length); });
    dialog.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight") { event.preventDefault(); render((current + 1) % gallery.length); }
      if (event.key === "ArrowLeft") { event.preventDefault(); render((current - 1 + gallery.length) % gallery.length); }
    });
  }

  /* --- Social feed -------------------------------------------------------- */
  var feed = $("[data-social-feed]");
  if (feed) {
    var status = $("[data-feed-status]");
    var statusText = $("[data-feed-status-text]");
    var platformFilter = "all";
    var allPosts = [];

    var PLATFORM = { instagram: "IG", x: "X", facebook: "FB" };
    var NAME = { instagram: "Instagram", x: "X", facebook: "Facebook" };

    var formatDate = function (iso) {
      var date = new Date(iso);
      if (isNaN(date.getTime())) return "";
      return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    };

    var linkify = function (text) {
      var fragment = doc.createDocumentFragment();
      var pattern = /(https?:\/\/[^\s]+)/g;
      var last = 0;
      var match;
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) fragment.appendChild(doc.createTextNode(text.slice(last, match.index)));
        var anchor = doc.createElement("a");
        anchor.href = match[0];
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer nofollow";
        anchor.textContent = match[0].replace(/^https?:\/\//, "").slice(0, 42);
        fragment.appendChild(anchor);
        last = match.index + match[0].length;
      }
      if (last < text.length) fragment.appendChild(doc.createTextNode(text.slice(last)));
      return fragment;
    };

    var card = function (post) {
      var article = doc.createElement("article");
      article.className = "post glass";
      article.setAttribute("data-platform", post.platform);

      var head = doc.createElement("div");
      head.className = "post__head";
      var badge = doc.createElement("span");
      badge.className = "post__platform";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = PLATFORM[post.platform] || "•";
      var handle = doc.createElement("span");
      handle.className = "post__handle";
      handle.textContent = post.handle || NAME[post.platform] || "";
      var time = doc.createElement("time");
      time.className = "post__date";
      time.dateTime = post.date;
      time.textContent = formatDate(post.date);
      head.appendChild(badge);
      head.appendChild(handle);
      head.appendChild(time);

      var text = doc.createElement("p");
      text.className = "post__text";
      text.appendChild(linkify(post.text || ""));

      article.appendChild(head);
      article.appendChild(text);

      if (post.media) {
        var media = doc.createElement("div");
        media.className = "post__media";
        var img = doc.createElement("img");
        img.src = post.media;
        img.alt = post.mediaAlt || "";
        img.loading = "lazy";
        img.decoding = "async";
        img.width = 800;
        img.height = 600;
        media.appendChild(img);
        article.appendChild(media);
      }

      var foot = doc.createElement("div");
      foot.className = "post__foot";
      var platformName = doc.createElement("span");
      platformName.textContent = NAME[post.platform] || "";
      foot.appendChild(platformName);
      if (post.url) {
        var link = doc.createElement("a");
        link.href = post.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "View post";
        foot.appendChild(link);
      }
      article.appendChild(foot);
      return article;
    };

    var paint = function () {
      var limit = Number(feed.getAttribute("data-limit") || 12);
      var visible = allPosts.filter(function (post) {
        return platformFilter === "all" || post.platform === platformFilter;
      }).slice(0, limit);
      feed.textContent = "";
      if (!visible.length) {
        var empty = doc.createElement("p");
        empty.className = "form__note";
        empty.textContent = "No posts in this filter yet.";
        feed.appendChild(empty);
        return;
      }
      visible.forEach(function (post) { feed.appendChild(card(post)); });
    };

    var setStatus = function (mode, when) {
      if (!status || !statusText) return;
      status.classList.toggle("feed-status--curated", mode !== "live");
      if (mode === "live") {
        statusText.textContent = "Live from Instagram, X and Facebook · updated " + when;
      } else {
        statusText.textContent = "Sample feed · connect accounts to go live";
      }
    };

    fetch("/api/social", { headers: { Accept: "application/json" }, credentials: "omit" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        allPosts = Array.isArray(data.posts) ? data.posts : [];
        paint();
        setStatus(data.mode, new Date(data.updatedAt || Date.now()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
        feed.setAttribute("aria-busy", "false");
      })
      .catch(function () {
        feed.textContent = "";
        var message = doc.createElement("p");
        message.className = "form__note";
        message.textContent = "The journal could not load just now. Please try again, or follow the atelier on Instagram, X or Facebook.";
        feed.appendChild(message);
        feed.setAttribute("aria-busy", "false");
        if (statusText) statusText.textContent = "Feed unavailable";
      });

    $$("[data-feed-filter]").forEach(function (button) {
      button.addEventListener("click", function () {
        platformFilter = button.getAttribute("data-feed-filter");
        $$("[data-feed-filter]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === button)); });
        paint();
      });
    });
  }

  /* --- Forms -------------------------------------------------------------- */
  var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function fieldError(form, name, message) {
    var el = form.querySelector('[data-error-for="' + name + '"]');
    if (el) el.textContent = message || "";
    var input = form.querySelector('[name="' + name + '"]');
    if (input) {
      if (message) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  function validate(form) {
    var errors = {};
    $$("[required]", form).forEach(function (input) {
      if (input.type === "checkbox") {
        if (!input.checked) errors[input.name] = "Please confirm this to continue.";
        return;
      }
      var value = (input.value || "").trim();
      if (!value) { errors[input.name] = "This field is required."; return; }
      if (input.type === "email" && !emailPattern.test(value)) errors[input.name] = "Enter a valid email address.";
      if (input.type === "tel" && value.replace(/[^\d]/g, "").length < 7) errors[input.name] = "Enter a phone number we can reach you on.";
      if (input.minLength > 0 && value.length < input.minLength) errors[input.name] = "Please use at least " + input.minLength + " characters.";
    });
    return errors;
  }

  function submitForm(form, endpoint, successMessage) {
    var statusEl = form.querySelector(".form__status");
    var button = form.querySelector('button[type="submit"]');
    var original = button ? button.innerHTML : "";
    var errors = validate(form);

    $$("[data-error-for]", form).forEach(function (el) { el.textContent = ""; });
    $$("[aria-invalid]", form).forEach(function (el) { el.removeAttribute("aria-invalid"); });

    if (Object.keys(errors).length) {
      Object.keys(errors).forEach(function (name) { fieldError(form, name, errors[name]); });
      if (statusEl) {
        statusEl.className = "form__status is-error";
        statusEl.textContent = "Please check the highlighted fields.";
      }
      var first = form.querySelector('[aria-invalid="true"]');
      if (first) first.focus();
      return;
    }

    if (form.querySelector('[name="company"]') && form.querySelector('[name="company"]').value) {
      if (statusEl) { statusEl.className = "form__status is-ok"; statusEl.textContent = successMessage; }
      return;
    }

    var payload = {};
    new FormData(form).forEach(function (value, key) {
      if (key === "company") return;
      payload[key] = typeof value === "string" ? value.trim() : value;
    });
    payload.consent = !!form.querySelector('[name="consent"]') && form.querySelector('[name="consent"]').checked;
    payload.marketing = !!form.querySelector('[name="marketing"]') && form.querySelector('[name="marketing"]').checked;

    if (button) { button.disabled = true; button.textContent = "Sending…"; }
    if (statusEl) { statusEl.className = "form__status"; statusEl.textContent = "Sending your request…"; }

    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit"
    })
      .then(function (response) {
        return response.json().then(function (data) { return { ok: response.ok, data: data }; });
      })
      .then(function (result) {
        if (!result.ok) {
          if (result.data && result.data.errors) {
            Object.keys(result.data.errors).forEach(function (name) { fieldError(form, name, result.data.errors[name]); });
          }
          throw new Error((result.data && result.data.message) || "We could not send that just now.");
        }
        form.reset();
        if (statusEl) {
          statusEl.className = "form__status is-ok";
          statusEl.textContent = successMessage + (result.data && result.data.reference ? " Reference " + result.data.reference + "." : "");
          statusEl.focus && statusEl.focus();
        }
      })
      .catch(function (error) {
        if (statusEl) {
          statusEl.className = "form__status is-error";
          statusEl.textContent = error.message || "Something went wrong. Please try again or message us on WhatsApp.";
        }
      })
      .finally(function () {
        if (button) { button.disabled = false; button.innerHTML = original; }
      });
  }

  $$("form[data-enquiry]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      submitForm(form, "/api/enquiries", "Thank you — your request is with the atelier. We reply within one working day.");
    });
  });

  $$("form[data-subscribe]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      submitForm(form, "/api/subscribe", "You are on the list. One email a month, and you can leave any time.");
    });
  });

  /* --- Booking prefill ---------------------------------------------------- */
  var experience = $('select[name="experience"]');
  if (experience) {
    try {
      var requested = new URLSearchParams(location.search).get("experience");
      if (requested) {
        Array.prototype.forEach.call(experience.options, function (option) {
          if (option.value === requested) experience.value = requested;
        });
      }
    } catch (error) { /* ignore */ }
  }

  var dateInput = $('input[type="date"]');
  if (dateInput) {
    var today = new Date();
    var iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    dateInput.min = iso;
  }
})();
