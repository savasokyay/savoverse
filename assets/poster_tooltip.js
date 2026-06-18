// WP-116a: Static-export poster tooltip -- ONE position:fixed card per hover instead of
// one absolute .film-hover-panel per poster (WP-65 / WP-83).
//
// What the user sees (decision A + 15 % zoom, 2026-12-06): the strip poster grows by
// cfg.zoom and the film card opens on top of it, positioned so that the card's OWN poster
// slot coincides with the grown strip poster -- exactly one poster on screen, no hole and
// no clip-path. Near the right edge the card mirrors (poster block on the right) instead
// of running into the legend panel or the viewport edge. The card never takes pointer
// events (hovering the next poster just moves the card), the click still reaches the
// strip poster's own link. The frame colour is cfg.frame_color.
//
// Why a fixed layer: the scroll containers of the strips (WP-117) clip an absolute child,
// and the old panel's width/side depended on the poster's position inside the grid.
//
// Config: window.LBXD_FILM_TIP, written into the shell <head> by scripts/export_static.py
// from config.json > film_card.strip_tooltip (zoom, zoom_ms, delay_ms, swap_window_ms,
// frame_color, edge_margin_px, viewport_pad_px). The same inline script sets the CSS custom
// properties --film-tip-zoom / --film-tip-zoom-ms / --film-tip-frame and the class
// html.film-tip-on that hides the legacy panels (assets/app.css, "WP-116a"). Without that
// config this file does nothing and the legacy CSS-only panel keeps working.
//
// Scoped to .spage (only present in the static shell), so it is inert if Dash serves it
// in the live app, which keeps its Popper-positioned dbc.Tooltip.
//
// Referenced, not duplicated: copied into the export next to the other assets/*.js files.
(function () {
  "use strict";

  var cfg = window.LBXD_FILM_TIP;
  if (!cfg) return;

  var WRAP = ".spage .film-hover-wrap";
  var tip = document.createElement("div");
  tip.id = "film-tip";
  document.body.appendChild(tip);

  var cur = null;          // the .film-hover-wrap the pointer is on
  var timer = 0;
  var lastHide = -1e9;     // performance.now() of the last hide (neighbour swap detection)

  function hideTip() {
    if (tip.classList.contains("on")) lastHide = performance.now();
    tip.classList.remove("on");
  }
  function cancel() {
    cur = null;
    clearTimeout(timer);
    hideTip();
  }

  // The strip poster as it is AFTER the zoom transition, whatever the transition's progress
  // right now: scaling is about the centre, so the centre is invariant and the size is the
  // layout size times cfg.zoom (layout size = current box / current scale).
  function grownRect(img) {
    var r = img.getBoundingClientRect();
    var m = /^matrix\(([-0-9.e]+)/.exec(getComputedStyle(img).transform || "");
    var s = m ? parseFloat(m[1]) : 1;
    // WP-117: a strip may set its own growth in --film-zoom (marathon strips: they scroll and clip); default = the shared cfg.zoom
    var z = parseFloat(getComputedStyle(img).getPropertyValue("--film-zoom")) || cfg.zoom;
    var w = r.width / s * z, h = r.height / s * z;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return { cx: cx, cy: cy, width: w, height: h, left: cx - w / 2, top: cy - h / 2, right: cx + w / 2 };
  }

  function showTip(wrap) {
    if (wrap !== cur) return;
    var panel = wrap.querySelector(".film-hover-panel");
    var img = wrap.querySelector("img.poster-hover");
    if (!panel || !img) return;
    tip.innerHTML = panel.innerHTML;
    // WP-116b: the panel's poster is lazy (export_static turns src into data-src); the strip poster has loaded the
    // same URL by now, so this is a cache hit
    [].forEach.call(tip.querySelectorAll("img[data-src]"), function (im) {
      im.src = im.getAttribute("data-src");
      im.removeAttribute("data-src");
    });
    // WP-117: the panel's small images (source logos) are stored once for the whole page (window.LBXD_URI_POOL,
    // export_static._UriPool); the panel only carries an index
    var pool = window.LBXD_URI_POOL || [];
    [].forEach.call(tip.querySelectorAll("img[data-uri]"), function (im) {
      var uri = pool[+im.getAttribute("data-uri")];
      if (uri) im.src = uri;
      im.removeAttribute("data-uri");
    });
    var card = tip.firstElementChild;
    if (!card) return;
    placeCard(wrap, img);
    // WP-116a (found in WP-117 testing): an image of the card that finishes loading AFTER it is up can change its width or height
    // (a late logo, a decoded poster): place it again so the poster slot stays on the grown strip poster
    [].forEach.call(card.querySelectorAll("img"), function (im) {
      if (im.complete) return;
      var again = function () { if (cur === wrap && tip.classList.contains("on")) placeCard(wrap, img); };
      im.addEventListener("load", again, { once: true });
      im.addEventListener("error", again, { once: true });
    });
    tip.classList.add("on");
  }

  // WP-116a (found in WP-117 testing): the card turned upside down. Its sections run in REVERSE order (review, list pills, tag badges
  // on top; the title row with the poster slot at the bottom) and what separates them flips with them: the margins of the sections
  // and of the list divider, the review's rule (app.css, ".film-card-vm"). Toggling twice restores the original margins.
  function flipVertical(card, on) {
    if (card.classList.contains("film-card-vm") === on) return;
    card.classList.toggle("film-card-vm", on);
    var swap = function (el) {
      var cs = getComputedStyle(el), t = cs.marginTop;
      el.style.marginTop = cs.marginBottom;
      el.style.marginBottom = t;
    };
    [].forEach.call(card.children, swap);
    var hr = card.querySelector(":scope > div > hr");       // the divider of the tracking-list section
    if (hr) {
      hr.parentNode.classList.toggle("film-card-vm-list", on);
      swap(hr);
    }
  }

  // Puts the card where its OWN poster slot coincides with the grown strip poster, and the badge copy on top of it. Called
  // again when an image of the card loads late (see showTip). Orientation, in this order:
  //   normal (opens downwards, title row on top); mirrored horizontally when it would run into the legend / the right edge;
  //   mirrored vertically (opens upwards, the slot stays on the poster) when its bottom would leave the viewport;
  //   when it fits in neither direction (a card taller than the room above AND below the poster) the old clamp: normal
  //   orientation, pushed into the viewport (the slot then no longer sits on the poster).
  function placeCard(wrap, img) {
    var card = tip.firstElementChild;
    var ir = grownRect(img);
    var row = card.firstElementChild;                       // flex row: poster block + metadata
    var block = row && row.firstElementChild;               // poster block (poster + rating/date)
    var link = block && block.firstElementChild;            // <a> around the poster
    var slot = link && (link.querySelector("img") || link.firstElementChild);   // poster <img> or the no-poster box
    var pad = cfg.viewport_pad_px;
    var legend = document.querySelector(".sleg");
    var bound = ((legend && legend.offsetParent !== null) ? legend.getBoundingClientRect().left
                                                          : window.innerWidth) - cfg.edge_margin_px;
    var left, top;

    if (slot) {
      // the card's poster slot takes the size of the grown strip poster
      block.style.width = ir.width + "px";
      slot.style.width = ir.width + "px";
      slot.style.height = ir.height + "px";

      var place = function (mirrorX, mirrorY) {
        flipVertical(card, mirrorY);
        row.style.flexDirection = mirrorX ? "row-reverse" : "";
        tip.style.left = "0px";
        tip.style.top = "0px";
        var cr = card.getBoundingClientRect(), sr = slot.getBoundingClientRect();
        return { left: ir.cx - sr.width / 2 - (sr.left - cr.left),
                 top: ir.cy - sr.height / 2 - (sr.top - cr.top), w: cr.width, h: cr.height };
      };
      var mx = false;
      var g = place(false, false);
      if (g.left + g.w > bound) { mx = true; g = place(true, false); }   // right edge: mirror, poster block on the right
      if (g.top + g.h > window.innerHeight - pad) {                      // bottom edge: open upwards if that fits
        var gv = place(mx, true);
        if (gv.top >= pad && gv.top + gv.h <= window.innerHeight - pad) g = gv;
        else g = place(mx, false);                                       // neither fits: the old clamp below
      }
      left = Math.max(pad, g.left);
      top = Math.min(g.top, window.innerHeight - g.h - pad);
      top = Math.max(pad, top);
    } else {
      // unknown card structure: still show it, beside the poster
      tip.style.left = "0px";
      tip.style.top = "0px";
      var c2 = card.getBoundingClientRect();
      left = ir.right + cfg.edge_margin_px;
      if (left + c2.width > bound) left = ir.left - cfg.edge_margin_px - c2.width;
      left = Math.max(pad, left);
      top = Math.max(pad, Math.min(ir.top, window.innerHeight - c2.height - pad));
    }
    tip.style.left = Math.round(left * 100) / 100 + "px";
    tip.style.top = Math.round(top * 100) / 100 + "px";

    // WP-116b: the card covers the strip poster and with it the review badge. The badge must neither grow nor move
    // while the card is up: a COPY of the real badge (its getBoundingClientRect, i.e. the unzoomed corner chip) is put
    // into the tooltip layer on top of the card. Like the card it takes no pointer events, so a click still reaches
    // the poster link underneath.
    [].forEach.call(tip.querySelectorAll(".strip-rvb-top"), function (n) { n.remove(); });   // WP-116a: a second placement replaces the copy
    var badge = wrap.querySelector(".strip-rvb");
    if (badge) {
      var tr = tip.getBoundingClientRect(), br = badge.getBoundingClientRect();
      // WP-116a (found in WP-117 testing): the badge always sits on the poster the user SEES. While the card's slot coincides with the grown
      // strip poster that is the real badge's own rect; in the clamp fallback the slot is elsewhere and the copy moves with it: same
      // offset from the slot as the real badge has from the grown strip poster, same size.
      var ox = 0, oy = 0;
      if (slot) {
        var sr2 = slot.getBoundingClientRect();
        ox = sr2.left - ir.left;
        oy = sr2.top - ir.top;
        if (Math.abs(ox) < 0.5 && Math.abs(oy) < 0.5) ox = oy = 0;     // coincident (within rounding): exactly the real badge's rect
      }
      var copy = badge.cloneNode(true);
      copy.classList.add("strip-rvb-top");
      copy.style.cssText = "right:auto;left:" + (br.left + ox - tr.left) + "px;top:" + (br.top + oy - tr.top) +
                           "px;width:" + br.width + "px;height:" + br.height + "px";
      tip.appendChild(copy);
    }
  }

  document.addEventListener("mouseover", function (ev) {
    var wrap = ev.target.closest ? ev.target.closest(WRAP) : null;
    if (!wrap || wrap === cur) return;
    cur = wrap;
    clearTimeout(timer);
    hideTip();
    // moving to a neighbour within swap_window_ms of a hide: only the zoom time, not the full delay
    var delay = (performance.now() - lastHide < cfg.swap_window_ms) ? cfg.zoom_ms
                                                                    : Math.max(cfg.zoom_ms, cfg.delay_ms);
    timer = setTimeout(function () { showTip(wrap); }, delay);
  });

  document.addEventListener("mouseout", function (ev) {
    var wrap = ev.target.closest ? ev.target.closest(WRAP) : null;
    if (!wrap) return;
    if (ev.relatedTarget && wrap.contains(ev.relatedTarget)) return;
    if (wrap === cur) cancel();
  });

  window.addEventListener("scroll", cancel, true);
  window.addEventListener("resize", cancel);
  window.addEventListener("blur", cancel);

  // WP-122: assets/drag_scroll.js closes an open card when a mouse drag-scroll of a strip starts
  window.lbxdFilmTip = { cancel: cancel };
})();
