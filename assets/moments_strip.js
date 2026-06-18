// WP-122: behaviour of the main page's savo-moments strip (src/ui/components/moments_strip.py).
//
// The card ships fully rendered: one panel per view (💎 / ✨ / ...), all in the DOM, and CSS shows the one that carries .is-active (the card's data-moments-view
// names it). This file adds what CSS cannot do:
//   * the view menu: the vertical title is the trigger ("SAVO-MOMENTS 💎▾"); a click, ArrowDown / ArrowUp, Enter or Space opens a list of the views, the arrow keys, Home
//     and End move, Enter / Space choose, Escape and Tab close, a click anywhere else closes. A choice moves .is-active / data-moments-view, keeps title + aria-label of the
//     trigger and aria-selected of the list right, then asks assets/lazy_images.js for a scan. Nothing is remembered: the strip always opens on the view the server marked;
//   * ‹ › and a thin position indicator, only while the shown view really overflows (the marathon strips' look, own classes; the indicator is not a handle: mouse
//     drag-scrolling of the strip itself is assets/drag_scroll.js);
//   * ONE date font size for the whole strip: every date is the long form ("Dec 3, 2026"); every date of EITHER view is measured in its own computed style (the date row itself
//     is cloned, so a colour or weight a date carries counts) and, when the widest is wider than a poster, the size shrinks until it fits. The size lives in --moments-date-fs
//     on the card, so it does not change when the view does.
//
// Hidden-ancestor trap (memory: feedback_intersectionobserver_hidden_ancestor): the posters of the views that are not shown sit under display:none, where
// assets/lazy_images.js skips them (offsetParent === null); after every change of the shown view this file calls window.lbxdLazyImages.schedule(), which looks at what is
// visible NOW. Measuring needs a laid-out cell too: a card on a hidden page or an empty view is measured when its ResizeObserver fires after it appears.
//
// Delegated and idempotent: cards are initialised wherever they appear (the live Dash app re-renders the page, the static shell shows it at once). Dash serves every
// assets/*.js; export_static.py copies this file and loads it with <script src>. Plain DOM APIs only.
(function () {
  "use strict";

  var SEL = ".moments-strip";

  function lazy() {                                           // assets/lazy_images.js: look for newly visible posters
    if (window.lbxdLazyImages) window.lbxdLazyImages.schedule();
  }

  function shown(card) { return card.querySelector(".moments-view.is-active"); }
  function current(card) { return card.getAttribute("data-moments-view"); }
  function items(card) { return [].slice.call(card.querySelectorAll(".moments-list li")); }
  function info(li) { return { key: li.getAttribute("data-v"), glyph: li.getAttribute("data-glyph"), tip: li.getAttribute("data-tip") }; }
  function triggerLabel(glyph) { return "Choose the moments view (now " + glyph + ")"; }   // the same text as moments_strip.trigger_label

  // ---- ‹ › and the indicator ------------------------------------------------------------------------
  function updateNav(card) {
    var sw = card.querySelector(".moments-stripw"), st = shown(card);
    if (!sw || !st) return;
    var over = st.classList.contains("strip-scroll") && st.scrollWidth > st.clientWidth + 1;
    sw.classList.toggle("ov", over);
    sw.classList.toggle("at-start", st.scrollLeft <= 1);
    sw.classList.toggle("at-end", st.scrollLeft + st.clientWidth >= st.scrollWidth - 1);
    var th = sw.querySelector(".moments-sthumb"), bar = sw.querySelector(".moments-sbar");
    if (th && bar && over) {
      var tw = bar.clientWidth, thw = Math.max(14, tw * st.clientWidth / st.scrollWidth);
      var prog = st.scrollLeft / (st.scrollWidth - st.clientWidth);
      th.style.width = thw + "px";
      th.style.left = Math.max(0, Math.min(1, prog)) * (tw - thw) + "px";
    }
  }

  // ---- date font ------------------------------------------------------------------------------------
  function fitDates(card) {
    var cell = card.querySelector(".moments-view.is-active .strip-cell");
    if (!cell || !cell.offsetWidth) return;                   // not laid out: measured when the card appears (ResizeObserver)
    var img = cell.querySelector("img.poster-hover");
    var room = (img || cell).getBoundingClientRect().width;
    var base = parseFloat(getComputedStyle(card).getPropertyValue("--strip-date-fs")) || 9.5;
    if (card.__fitRoom === room && card.__fitBase === base) return;
    var seen = {}, dates = [];                                // one entry per distinct date row (text + style + class): the cells of BOTH views, display:none ones included
    [].forEach.call(card.querySelectorAll(".strip-date"), function (d) {
      var key = d.textContent + "\u0001" + (d.getAttribute("style") || "") + "\u0001" + d.className;
      if (!seen[key]) { seen[key] = 1; dates.push(d); }
    });
    var probe = document.createElement("span");
    cell.appendChild(probe);
    function width(d, px) {                                   // the date row's own style, laid out as an absolutely positioned inline box
      probe.className = d.className;
      probe.setAttribute("style", d.getAttribute("style") || "");
      probe.textContent = d.textContent;
      probe.style.cssText += ";position:absolute;left:0;top:0;width:auto;height:auto;visibility:hidden;white-space:nowrap;font-size:" + px + "px";
      return probe.getBoundingClientRect().width;
    }
    function widest(px) {                                     // [width, date row] of the widest date at *px*
      var best = [0, null];
      dates.forEach(function (d) { var w = width(d, px); if (w > best[0]) best = [w, d]; });
      return best;
    }
    var size = base, top = widest(size);
    if (top[0] > room) {
      size = Math.floor(base * room / top[0] * 20) / 20;      // 0.05 px steps: the widest date alone first, then every date
      for (var i = 0; i < 60 && width(top[1], size) > room; i++) size = Math.round((size - 0.05) * 100) / 100;
      for (var j = 0; j < 60 && widest(size)[0] > room; j++) size = Math.round((size - 0.05) * 100) / 100;
    }
    var final = widest(size);
    cell.removeChild(probe);
    card.style.setProperty("--moments-date-fs", size + "px");
    card.setAttribute("data-moments-date-fit", JSON.stringify({ base: base, size: size, room: room, widest: Math.round(final[0] * 100) / 100, text: final[1] ? final[1].textContent : "", dates: dates.length }));
    card.__fitRoom = room;
    card.__fitBase = base;
  }

  // ---- the views ------------------------------------------------------------------------------------
  function syncControls(card) {
    var key = current(card), its = items(card), idx = 0;
    its.forEach(function (li, i) {
      var on = li.getAttribute("data-v") === key;
      if (on) idx = i;
      li.setAttribute("aria-selected", on ? "true" : "false");
    });
    var cur = info(its[idx]);
    var glyph = card.querySelector(".moments-glyph"), btn = card.querySelector(".moments-trigger");
    if (glyph) glyph.textContent = cur.glyph;
    if (btn) { btn.setAttribute("title", triggerLabel(cur.glyph)); btn.setAttribute("aria-label", triggerLabel(cur.glyph)); }
  }

  function setView(card, key) {
    var target = null;
    [].forEach.call(card.querySelectorAll(".moments-view"), function (p) {
      if (p.getAttribute("data-moments-view") === key) target = p;
    });
    if (!target) return;
    [].forEach.call(card.querySelectorAll(".moments-view"), function (p) { p.classList.toggle("is-active", p === target); });
    card.setAttribute("data-moments-view", key);
    syncControls(card);
    updateNav(card);
    fitDates(card);
    lazy();
  }

  // ---- the list -------------------------------------------------------------------------------------
  function menuOf(card) { return card.querySelector(".moments-menu"); }
  function isOpen(card) { var m = menuOf(card); return !!m && m.classList.contains("open"); }
  function openMenu(card) {
    var m = menuOf(card), btn = card.querySelector(".moments-trigger");
    if (!m) return;
    m.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    var li = items(card).filter(function (o) { return o.getAttribute("aria-selected") === "true"; })[0] || items(card)[0];
    if (li) li.focus();
  }
  function closeMenu(card, refocus) {
    var m = menuOf(card), btn = card.querySelector(".moments-trigger");
    if (!m || !m.classList.contains("open")) return;
    m.classList.remove("open");
    if (btn) { btn.setAttribute("aria-expanded", "false"); if (refocus) btn.focus(); }
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target && ev.target.closest ? ev.target : null;
    if (!t) return;
    var card = t.closest(SEL);
    // a click anywhere else closes every open list
    [].forEach.call(document.querySelectorAll(SEL), function (c) { if (c !== card || !t.closest(".moments-menu")) closeMenu(c, false); });
    if (!card) return;
    var tb = t.closest(".moments-trigger");
    if (tb) { if (isOpen(card)) closeMenu(card, false); else openMenu(card); return; }
    var li = t.closest(".moments-list li");
    if (li) { setView(card, li.getAttribute("data-v")); closeMenu(card, true); return; }
    var nav = t.closest(".moments-nav");                      // ‹ › scroll the shown view by about four fifths of its width
    if (nav) {
      var st = nav.parentNode.querySelector(".moments-view.is-active");
      if (st) st.scrollBy({ left: +nav.getAttribute("data-d") * Math.max(60, st.clientWidth * 0.8), behavior: "smooth" });
    }
  });

  document.addEventListener("keydown", function (ev) {
    var t = ev.target && ev.target.closest ? ev.target : null;
    var card = t ? t.closest(SEL) : null;
    if (!card) return;
    var btn = t.closest(".moments-trigger"), li = t.closest(".moments-list li");
    if (btn && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) { ev.preventDefault(); openMenu(card); return; }
    if (!li || !isOpen(card)) return;
    var its = items(card), i = its.indexOf(li);
    if (ev.key === "ArrowDown") { ev.preventDefault(); its[(i + 1) % its.length].focus(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); its[(i - 1 + its.length) % its.length].focus(); }
    else if (ev.key === "Home") { ev.preventDefault(); its[0].focus(); }
    else if (ev.key === "End") { ev.preventDefault(); its[its.length - 1].focus(); }
    else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setView(card, info(li).key); closeMenu(card, true); }
    else if (ev.key === "Escape") { ev.preventDefault(); closeMenu(card, true); }
    else if (ev.key === "Tab") { closeMenu(card, false); }
  });

  function initCard(card) {
    if (card.__momentsInit) return;
    card.__momentsInit = true;
    items(card).forEach(function (li) { li.tabIndex = -1; });          // focusable by script (the arrow keys), not by Tab (Dash drops a tabIndex prop in the static export)
    [].forEach.call(card.querySelectorAll(".moments-view"), function (p) {
      p.addEventListener("scroll", function () { updateNav(card); }, { passive: true });
    });
    var sync = function () { updateNav(card); fitDates(card); };
    if (window.ResizeObserver) new ResizeObserver(sync).observe(card);   // also fires when a hidden page / tab shows the card
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { card.__fitRoom = null; sync(); });
    syncControls(card);
    sync();
  }

  var timer = 0;
  function scan() {
    timer = 0;
    [].forEach.call(document.querySelectorAll(SEL), initCard);
  }
  function schedule() { if (!timer) timer = setTimeout(scan, 60); }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("load", schedule);
  schedule();
})();
