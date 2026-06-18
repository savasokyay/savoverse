// WP-119: Popcorn Time weekday rings -- client-side only, no Dash callback.
//
// What it does:
//  1. The ring switch (".ring-switch", bottom right of the all-time card; markup in
//     src/ui/components/popcorn_rings.py) toggles the class html.popcorn-rings. app.css shows the ring variants of the
//     Popcorn figures (".showtime-panel-ring": clock slices split into weekday rings, bars stacked by weekday), hides the
//     flat ones, shows the weekday key, and turns the "by weekday" heat maps two-tone. Every variant ships fully drawn in
//     the DOM, so the swap is a class flip plus a Plotly resize of the panels that became visible (a chart drawn under
//     display:none sized itself against a zero-width box -- same reason as showtime_toggle.js).
//  2. The choice is remembered in localStorage under the key the switch carries in data-storage-key (config.json >
//     cinema_weekday.ring_storage_key). The static export additionally applies it from a <head> script BEFORE the first
//     paint (window.LBXD_POPCORN_RINGS_KEY); the live Dash app applies it as soon as the switch is rendered. Every
//     storage access is try/catch'd: with storage blocked the switch still works, it just is not remembered.
//     WP-119: a visitor who has not chosen yet (no entry under the key, or storage unreadable) gets the default of
//     config.json > cinema_weekday.ring_default_on, carried by the switch in data-default-on (the head script of the static
//     export uses the same value). The default itself is never stored: only a click stores "1" (on) or "0" (off), and "0"
//     keeps the rings off from then on.
//  3. The 📊/🕛 switch exists on the all-time card only (".popcorn-master"); the last-year and this-year cards
//     (".popcorn-slave") follow its .clock-mode class (assets/showtime_toggle.js flips the master's).
//
// A MutationObserver covers cards that appear later (the live app rebuilds a page's cards on every navigation).
// Copied into the static export (export_static.py _copy_assets() + shell <script> list): referenced, not duplicated.
(function () {
  "use strict";

  var ROOT_CLASS = "popcorn-rings";
  var root = document.documentElement;
  var restored = false;

  function storageKey() {
    var sw = document.querySelector(".ring-switch[data-storage-key]");
    return sw ? sw.getAttribute("data-storage-key") : (window.LBXD_POPCORN_RINGS_KEY || null);
  }
  // WP-119: the visitor's choice as true / false, or null when there is none ("1" -> true, "0" -> false, anything else or unreadable -> null)
  function stored(key) {
    try {
      var v = key ? window.localStorage.getItem(key) : null;
      return v === "1" ? true : (v === "0" ? false : null);
    } catch (e) { return null; }
  }
  // WP-119: the mode while there is no choice (config.json > cinema_weekday.ring_default_on, from the switch's data-default-on)
  function defaultOn() {
    var sw = document.querySelector(".ring-switch[data-default-on]");
    return !!sw && sw.getAttribute("data-default-on") === "true";
  }
  function store(key, on) {
    try { if (key) window.localStorage.setItem(key, on ? "1" : "0"); } catch (e) { /* storage blocked: not remembered */ }
  }

  // Resize the Plotly graphs of every Popcorn panel that is displayed now (hidden variants are resized when revealed).
  function resizeShown() {
    if (!window.Plotly) return;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        [].forEach.call(document.querySelectorAll(".popcorn-ring-card .showtime-panel"), function (panel) {
          if (!panel.offsetWidth) return;
          [].forEach.call(panel.querySelectorAll(".js-plotly-plot"), function (gd) {
            try { window.Plotly.Plots.resize(gd); } catch (e) { /* not a plotly div yet */ }
          });
        });
        if (typeof window._resizeVisible === "function") window._resizeVisible();
      });
    });
  }

  function syncSwitches() {
    var on = root.classList.contains(ROOT_CLASS);
    [].forEach.call(document.querySelectorAll(".ring-switch-rail"), function (b) {
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function setRings(on, persist) {
    root.classList.toggle(ROOT_CLASS, on);
    syncSwitches();
    if (persist) store(storageKey(), on);
    resizeShown();
  }

  document.addEventListener("click", function (ev) {
    var sw = ev.target && ev.target.closest ? ev.target.closest(".ring-switch") : null;
    if (!sw) return;
    setRings(!root.classList.contains(ROOT_CLASS), true);
  });

  // 📊/🕛: the slave cards follow the master's .clock-mode
  function mirror(master) {
    var on = master.classList.contains("clock-mode");
    var scope = master.closest(".cinema-bottom-row") || document;
    var changed = false;
    [].forEach.call(scope.querySelectorAll(".popcorn-slave"), function (card) {
      if (card.classList.contains("clock-mode") !== on) { card.classList.toggle("clock-mode", on); changed = true; }
    });
    if (changed) resizeShown();
  }

  function scan() {
    [].forEach.call(document.querySelectorAll(".popcorn-master:not([data-popcorn-bound])"), function (master) {
      master.setAttribute("data-popcorn-bound", "1");
      new MutationObserver(function () { mirror(master); }).observe(master, { attributes: true, attributeFilter: ["class"] });
      mirror(master);
    });
    var sw = document.querySelector(".ring-switch");
    if (sw) {
      if (!restored) {                       // the live app: apply the remembered choice once the switch exists
        restored = true;
        var choice = stored(storageKey());
        var want = choice === null ? defaultOn() : choice;
        if (want !== root.classList.contains(ROOT_CLASS)) setRings(want, false);
      }
      syncSwitches();
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; scan(); });
  }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
