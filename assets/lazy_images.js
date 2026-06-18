// WP-116b: lazy poster images for the strips (Cinema Last Visits, Stream Last Streams, Plex).
//
// Dash's html.Img has no `loading` prop, so film_card.poster_mini_grid puts a 1x1 placeholder in
// `src` and the real poster URL in `data-src`. This file sets `src` for the images that are
// actually VISIBLE (the page that is shown, the cells that are not clipped by the strip) and only
// when they come near the viewport (IntersectionObserver, rootMargin below).
//
// Hidden-ancestor trap (memory: feedback_intersectionobserver_hidden_ancestor): an element that is
// observed while a display:none ancestor hides it may never fire after the page is shown. So only
// elements that are laid out RIGHT NOW (offsetParent !== null) are observed, and the scan runs again
// on every DOM / style / class change (debounced) — i.e. at every page switch of the static shell
// (showPage toggles style.display) and every Dash re-render.
//
// Loaded by Dash automatically (assets/*.js) and by the static shell via <script src> (export_static
// copies this file). Plain DOM APIs only.
(function () {
  "use strict";

  var ROOT_MARGIN = "300px";       // start loading a little before a poster scrolls into view
  var DEBOUNCE_MS = 120;           // Plotly restyles a lot while it draws; one scan per burst is enough
  var observed = typeof WeakSet === "function" ? new WeakSet() : null;
  var timer = 0;
  var io = null;

  function load(img) {
    var url = img.getAttribute("data-src");
    if (!url) return;
    img.src = url;
    img.removeAttribute("data-src");
  }

  // WP-124: the image fallback chain. A diary entry the user chose another poster for carries `data-fb`: the NEXT addresses, separated by spaces (the entry's Letterboxd image, the film's
  // own poster, the app icon). When the image that is shown fails to load, the next one is tried; every failure uses one address up, so the chain always ends (then the broken image stays).
  function nextFallback(img) {
    var rest = (img.getAttribute("data-fb") || "").split(/\s+/).filter(Boolean);
    var next = rest.shift();
    if (rest.length) img.setAttribute("data-fb", rest.join(" ")); else img.removeAttribute("data-fb");
    if (!next) return false;
    if (window.LbxdFilmCard) window.LbxdFilmCard.setCrossOrigin(img, next);      // WP-137: the film card's banner is asked with CORS only while its address is TMDB's (assets/film_card.js)
    img.src = next;
    return true;
  }

  // `error` does not bubble but it can be caught on its way DOWN: one capturing listener on the document serves every image, also the ones that are added later (the hover cards copied
  // into the tooltip layer, whose src poster_tooltip.js sets itself).
  document.addEventListener("error", function (e) {
    var t = e.target;
    if (t && t.tagName === "IMG" && window.LbxdFilmCard && window.LbxdFilmCard.corsRetry(t)) return;      // WP-137: the same banner address once more without CORS, before the chain
    if (t && t.tagName === "IMG" && t.hasAttribute("data-fb")) nextFallback(t);
  }, true);

  // An image that failed BEFORE the listener existed fires no second event: look for the ones that are finished, empty, no longer waiting for their data-src, and still have a chain.
  function rescue() {
    var imgs = document.querySelectorAll("img[data-fb]");
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i], src = img.getAttribute("src");
      if (src && src.indexOf("data:") !== 0 && !img.hasAttribute("data-src") && img.complete && img.naturalWidth === 0) nextFallback(img);
    }
  }

  function onIntersect(entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting || !(e.intersectionRatio > 0)) return;
      io.unobserve(e.target);
      load(e.target);
    });
  }

  function scan() {
    timer = 0;
    rescue();                                              // WP-124
    var imgs = document.querySelectorAll("img[data-src]");
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.offsetParent === null) continue;             // hidden page / clipped away: look again on the next change
      if (!io) { load(img); continue; }                    // no IntersectionObserver: load what is visible
      if (observed && observed.has(img)) continue;
      if (observed) observed.add(img);
      io.observe(img);
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(scan, DEBOUNCE_MS);
  }

  // WP-117: a change that CSS handles without touching style / class (the marathon box's data-def) asks for a scan itself
  window.lbxdLazyImages = { schedule: schedule };

  if ("IntersectionObserver" in window) io = new IntersectionObserver(onIntersect, { rootMargin: ROOT_MARGIN });
  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class", "hidden"]
  });
  window.addEventListener("load", schedule);
  window.addEventListener("hashchange", schedule);
  window.addEventListener("resize", schedule);
  schedule();
})();
