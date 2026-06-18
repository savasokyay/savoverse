// WP-118: "Hours in the dark" -- the 🍿 / ⏱️ switch of the Cinema "savo-cine-verse by year" card turns that card and the
// "{year} by month" cards from film counts to hours of cinema. Client-side only, no Dash callback, nothing remembered.
//
// Markup contract (src/modules/mod_cinema_stats.py):
//   .hours-scope                      the Cinema page's root
//     .hours-master                   the by-year card; its switch is the shared .showtime-mode-toggle-wrap, so
//                                     assets/showtime_toggle.js flips .clock-mode on THIS card (clock-mode = hours)
//     .hours-panel-count / .hours-panel-hours   the two pre-drawn figures of every card (by-year, last / max / this by-month)
//     .hours-only                     the title chips "(⏱ 267 h)", shown in hours mode only
// This script mirrors the master's .clock-mode as .hours-mode on the scope; app.css swaps which variant is displayed.
// Every variant is drawn in the DOM, so the swap is a class flip plus a Plotly resize of the panels that became visible
// (a chart drawn under display:none sized itself against a zero-width box -- same reason as showtime_toggle.js).
//
// A MutationObserver covers cards that appear later (the live app rebuilds a page's cards on every navigation).
// Copied into the static export (export_static.py _copy_assets() + shell <script> list): referenced, not duplicated.
(function () {
  "use strict";

  function resizeShown(scope) {
    if (!window.Plotly) return;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        [].forEach.call(scope.querySelectorAll(".hours-panel-count, .hours-panel-hours"), function (panel) {
          if (!panel.offsetWidth) return;                       // hidden variant: resized when it is revealed
          [].forEach.call(panel.querySelectorAll(".js-plotly-plot"), function (gd) {
            try { window.Plotly.Plots.resize(gd); } catch (e) { /* not a plotly div yet */ }
          });
        });
      });
    });
  }

  function sync(master) {
    var scope = master.closest(".hours-scope");
    if (!scope) return;
    var on = master.classList.contains("clock-mode");
    if (scope.classList.contains("hours-mode") === on) return;
    scope.classList.toggle("hours-mode", on);
    resizeShown(scope);
  }

  function scan() {
    [].forEach.call(document.querySelectorAll(".hours-master:not([data-hours-bound])"), function (master) {
      master.setAttribute("data-hours-bound", "1");
      new MutationObserver(function () { sync(master); }).observe(master, { attributes: true, attributeFilter: ["class"] });
      sync(master);
    });
  }

  var queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; scan(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
