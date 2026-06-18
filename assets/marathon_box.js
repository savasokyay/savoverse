// WP-117: behaviour of the Cinema page's "Top N marathons" card (src/ui/components/marathon_box.py).
//
// The card ships fully rendered: three multi-day definition panels and the single-day panel, all in the DOM.
// CSS decides which one shows (the shared .clock-mode class = multi-day, flipped by assets/showtime_toggle.js;
// .is-active = the chosen definition). This file adds what CSS cannot do:
//   * the definition menu (a button + list: dcc.Dropdown would be dropped by the static export): open / close,
//     keyboard (arrows, Home, End, Enter, Escape), the choice remembered in localStorage under the key the card
//     carries in data-storage-key (config cinema_marathons.storage_key); the sun / calendar switch is NOT remembered;
//   * equal column widths: cells 1 and 2 of every row take the widest content of the single-day panel and the
//     SELECTED definition, so nothing shifts when the mode or the definition changes;
//   * the poster strips: ‹ › buttons and a thin position indicator, only while a strip really overflows;
//   * the title keeps clear of the controls (it ellipsises instead of running under the menu).
//
// Delegated and idempotent: boxes are initialised wherever they appear (the live Dash app re-renders the page,
// the static shell shows it at once). Dash serves every assets/*.js; export_static.py copies this file and loads
// it with <script src>. Plain DOM APIs only.
(function () {
  "use strict";

  var SEL = ".marathon-box";

  function lazy() {                                           // assets/lazy_images.js: look for newly visible posters
    if (window.lbxdLazyImages) window.lbxdLazyImages.schedule();
  }

  // ---- column widths -----------------------------------------------------------------------------
  function eqHeads(box) {
    box.classList.add("is-measuring");                        // every panel laid out invisibly, stacked
    box.style.setProperty("--mc1w", "max-content");
    box.style.setProperty("--mc2w", "max-content");
    var m1 = 0, m2 = 0, def = box.getAttribute("data-def");
    [].forEach.call(box.querySelectorAll(".marathon-panel"), function (panel) {
      var d = panel.getAttribute("data-def");
      if (d && d !== def) return;                             // single-day panel + the selected definition only
      [].forEach.call(panel.querySelectorAll(".mc1"), function (e) { m1 = Math.max(m1, e.getBoundingClientRect().width); });
      [].forEach.call(panel.querySelectorAll(".mc2"), function (e) { m2 = Math.max(m2, e.getBoundingClientRect().width); });
    });
    box.classList.remove("is-measuring");
    if (m1) box.style.setProperty("--mc1w", Math.ceil(m1) + "px");
    if (m2) box.style.setProperty("--mc2w", (Math.ceil(m2) + 4) + "px");     // +4 px: >= 2 px of air on each side of the centred text
  }

  // the title ellipsises before it would run under the controls: reserve = controls width - 7 px (they hang into the card padding) + 8 px gap
  function titleReserve(box) {
    var ctl = box.querySelector(".marathon-controls");
    if (ctl && ctl.offsetWidth) box.style.setProperty("--marathon-ctl-reserve", (ctl.offsetWidth + 1) + "px");
  }

  // ---- strips ------------------------------------------------------------------------------------
  function updateNav(sw) {
    var st = sw.querySelector(".marathon-strip");
    if (!st) return;
    sw.classList.toggle("ov", st.scrollWidth > st.clientWidth + 1);
    sw.classList.toggle("at-start", st.scrollLeft <= 1);
    sw.classList.toggle("at-end", st.scrollLeft + st.clientWidth >= st.scrollWidth - 1);
    var th = sw.querySelector(".marathon-sthumb"), bar = sw.querySelector(".marathon-sbar");
    if (th && bar && st.scrollWidth > st.clientWidth + 1) {
      var tw = bar.clientWidth, thw = Math.max(14, tw * st.clientWidth / st.scrollWidth);
      var prog = st.scrollLeft / (st.scrollWidth - st.clientWidth);
      th.style.width = thw + "px";
      th.style.left = Math.max(0, Math.min(1, prog)) * (tw - thw) + "px";
    }
  }

  // ---- definition ----------------------------------------------------------------------------------
  function setDef(box, value, persist) {
    box.setAttribute("data-def", value);
    [].forEach.call(box.querySelectorAll(".marathon-multi"), function (p) {
      p.classList.toggle("is-active", p.getAttribute("data-def") === value);
    });
    var label = null, shortLabel = null;
    [].forEach.call(box.querySelectorAll(".marathon-deflist li"), function (o) {
      var on = o.getAttribute("data-v") === value;
      o.setAttribute("aria-selected", on ? "true" : "false");
      if (on) { label = o.textContent; shortLabel = o.getAttribute("data-short") || o.textContent; }
    });
    var longL = box.querySelector(".marathon-deflbl-long"), shortL = box.querySelector(".marathon-deflbl-short");
    if (longL && label) longL.textContent = label;
    if (shortL && shortLabel) shortL.textContent = shortLabel;
    var btn = box.querySelector(".marathon-defbtn");
    if (btn && label) btn.setAttribute("title", "Marathon definition: " + label);
    if (persist) {
      try { localStorage.setItem(box.getAttribute("data-storage-key"), value); } catch (e) { /* private mode: not remembered */ }
    }
    eqHeads(box);
    lazy();
  }

  function initMenu(box) {
    var menu = box.querySelector(".marathon-defmenu");
    if (!menu) return;
    var btn = menu.querySelector(".marathon-defbtn"), opts = [].slice.call(menu.querySelectorAll(".marathon-deflist li"));
    opts.forEach(function (o) { o.tabIndex = -1; });
    function isOpen() { return menu.classList.contains("open"); }
    function open() {
      menu.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      (opts.filter(function (o) { return o.getAttribute("aria-selected") === "true"; })[0] || opts[0]).focus();
    }
    function close(refocus) {
      if (!isOpen()) return;
      menu.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      if (refocus) btn.focus();
    }
    function choose(o, refocus) { setDef(box, o.getAttribute("data-v"), true); close(refocus); }
    btn.addEventListener("click", function () { if (isOpen()) close(false); else open(); });
    btn.addEventListener("keydown", function (e) { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
    menu.addEventListener("click", function (e) { var o = e.target.closest("li"); if (o) choose(o, true); });
    menu.addEventListener("keydown", function (e) {
      var i = opts.indexOf(document.activeElement);
      if (!isOpen()) return;
      if (e.key === "ArrowDown") { e.preventDefault(); opts[(i + 1) % opts.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
      else if (e.key === "Home") { e.preventDefault(); opts[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); opts[opts.length - 1].focus(); }
      else if (e.key === "Enter" || e.key === " ") { if (i >= 0) { e.preventDefault(); choose(opts[i], true); } }
      else if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") { close(false); }
    });
    document.addEventListener("click", function (e) { if (box.isConnected && !menu.contains(e.target)) close(false); });
    function sync() {                                         // single-day mode: the menu keeps its place but cannot be reached
      var daily = !box.classList.contains("clock-mode");
      if (daily) close(false);
      menu.setAttribute("aria-hidden", daily ? "true" : "false");
      btn.tabIndex = daily ? -1 : 0;
    }
    sync();
    // only a real mode change counts: eqHeads() itself toggles a class on the box, which must not re-trigger this
    var wasMulti = box.classList.contains("clock-mode");
    new MutationObserver(function () {
      var multi = box.classList.contains("clock-mode");
      if (multi === wasMulti) return;
      wasMulti = multi;
      sync(); eqHeads(box); lazy();
    }).observe(box, { attributes: true, attributeFilter: ["class"] });
  }

  function initBox(box) {
    if (box.__marathonInit) return;
    box.__marathonInit = true;
    var key = box.getAttribute("data-storage-key"), saved = null;
    try { saved = localStorage.getItem(key); } catch (e) { /* not remembered */ }
    var valid = [].map.call(box.querySelectorAll(".marathon-deflist li"), function (o) { return o.getAttribute("data-v"); });
    var def = valid.indexOf(saved) >= 0 ? saved : box.getAttribute("data-default-def");
    initMenu(box);
    setDef(box, def, false);
    [].forEach.call(box.querySelectorAll(".marathon-stripw"), function (sw) {
      var st = sw.querySelector(".marathon-strip");
      st.addEventListener("scroll", function () { updateNav(sw); }, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(function () { updateNav(sw); }).observe(st);   // also fires when a hidden panel is shown
      updateNav(sw);
    });
    if (window.ResizeObserver) {
      new ResizeObserver(function () { eqHeads(box); titleReserve(box); }).observe(box);
    }
    titleReserve(box);
  }

  // ‹ › scroll a strip by about two posters
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest ? ev.target.closest(".marathon-nav") : null;
    if (!b) return;
    var st = b.parentNode.querySelector(".marathon-strip"), cell = st.querySelector(".marathon-cell");
    st.scrollBy({ left: +b.getAttribute("data-d") * (cell ? cell.getBoundingClientRect().width + 5 : 60) * 2, behavior: "smooth" });
  });

  var timer = 0;
  function scan() {
    timer = 0;
    [].forEach.call(document.querySelectorAll(SEL), initBox);
  }
  function schedule() { if (!timer) timer = setTimeout(scan, 60); }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("load", schedule);
  schedule();
})();
