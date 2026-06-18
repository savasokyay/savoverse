// WP-122: mouse drag-scrolling of the main page's horizontal poster strips — the savo-moments strip (.strip-scroll, src/ui/components/moments_strip.py)
// and the poster strips of the Top N marathons card (.marathon-strip, src/ui/components/marathon_box.py).
//
// Same behaviour as the story page's dragScroll (src/story/static/story.js), adapted to the main page:
//   * only pointerType "mouse" (a finger keeps the native scroll); the left button;
//   * a movement under DRAG_PX is a click (the poster link opens as before); beyond it the strip follows the pointer 1:1 and the click that
//     ends the drag is swallowed (no link opens, no card);
//   * while dragging: an open hover card closes (assets/poster_tooltip.js, window.lbxdFilmTip.cancel; the live app's Popper tooltips close
//     because the posters stop taking pointer events, app.css "is-drag-scrolling"), no new one opens, no text selection, no native image / link
//     drag (dragstart is cancelled), the cursor is "grabbing";
//   * pointermove / pointerup are listened for on the WINDOW (capture phase), so the strip follows the pointer even when it leaves the strip.
// Delegated at document level: nothing to initialise, strips that Dash re-renders keep working. Dash serves every assets/*.js; export_static.py
// copies this file and loads it with <script src>. Plain DOM APIs only. The thin position indicator of the strips is not a handle (it takes no
// pointer events); the drag is what moves a strip by hand.
(function () {
  "use strict";

  var SEL = ".marathon-strip, .strip-scroll";
  var DRAG_PX = 5;                 // a movement under this is a click, not a drag
  var CLICK_GUARD_MS = 300;        // the click that ends a drag arrives within this many ms of the pointerup
  var root = document.documentElement;
  var st = null;                   // the drag in progress: { id, x, sl, box, on }
  var dragEndAt = 0;

  function boxOf(node) { return node && node.closest ? node.closest(SEL) : null; }

  function onMove(e) {
    if (!st || e.pointerId !== st.id) return;
    var dx = e.clientX - st.x;
    if (!st.on) {
      if (Math.abs(dx) < DRAG_PX) return;
      st.on = true;
      root.classList.add("is-drag-scrolling");
      if (window.lbxdFilmTip) window.lbxdFilmTip.cancel();                 // an open hover card closes
    }
    var s = st.box.getBoundingClientRect().width / st.box.offsetWidth || 1;   // screen px per css px (1 unless the page is scaled)
    st.box.scrollLeft = st.sl - dx / s;
    e.preventDefault();
  }

  function onUp(e) {
    if (!st || e.pointerId !== st.id) return;
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onUp, true);
    if (st.on) dragEndAt = Date.now();
    root.classList.remove("is-drag-scrolling");
    st = null;
  }

  document.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    var box = boxOf(e.target);
    if (!box || box.scrollWidth <= box.clientWidth + 1) return;            // nothing to scroll
    st = { id: e.pointerId, x: e.clientX, sl: box.scrollLeft, box: box, on: false };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
  }, true);

  // the browser must never start dragging the poster image or its link
  document.addEventListener("dragstart", function (e) { if (boxOf(e.target)) e.preventDefault(); }, true);

  // the click that ends a drag is swallowed: no link, no card
  document.addEventListener("click", function (e) {
    if (Date.now() - dragEndAt < CLICK_GUARD_MS) { dragEndAt = 0; e.preventDefault(); e.stopPropagation(); }
  }, true);
})();
