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
// Scoped to .spage (the static shell) and, since WP-137, to the live app's page (#react-entry-point): there the panel carries the card in data-card and the settings come
// from the index page (src/ui/live_card.py); without them (window.LBXD_FILM_TIP) this file does nothing.
//
// Referenced, not duplicated: copied into the export next to the other assets/*.js files.
//
// WP-137: the card in the panels is the story page's film card (.film-card-e, src/ui/components/film_card_e.py); the card of before remains only in an export without a card kit.
// The E5 card keeps its OWN poster size (83 x 124) and sits on the strip poster's centre; mirrored or upside down, the rows under its poster go with it (app.css,
// ".film-card-mx" / ".film-card-vm"). What it leaves to the browser is assets/film_card.js (window.LbxdFilmCard); config.json > film_card.card_e.ground comes as window.LBXD_CARD.
(function () {
  "use strict";

  var cfg = window.LBXD_FILM_TIP;
  if (!cfg) return;

  var WRAP = ".spage .film-hover-wrap, #react-entry-point .film-hover-wrap";      // WP-137: the live app's strips too
  var tip = document.createElement("div");
  tip.id = "film-tip";
  document.body.appendChild(tip);

  var cur = null;          // the .film-hover-wrap the pointer is on
  var timer = 0;
  var lastHide = -1e9;     // performance.now() of the last hide (neighbour swap detection)

  // WP-140: how the card opens (config.json > film_card.strip_tooltip.open_style + styles.<name>; CONTEXT § WP-140):
  //   "direct"   no wait: the card grows out of the strip poster at once (the poster itself does not grow);
  //   "grow"     after the wait the whole card grows out of the grown poster;
  //   "curtain"  after the wait a copy of the poster flies into the card's poster box and the card opens outwards from it;
  //   "stagger"  after the wait the copy flies, the card's frame fades in and its parts glide in one after another.
  // For the last three the poster grows over the whole wait at one speed and the opening starts at that speed: nothing stops in between.
  // A page without the E5 card (no window.LBXD_CARD) or without open_style, and prefers-reduced-motion: reduce, keep the opening of before.
  var style = window.LBXD_CARD && cfg.styles && cfg.styles[cfg.open_style] ? cfg.open_style : "";
  var times = style ? cfg.styles[style] : null;
  var reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var fx = null;           // the opening with motion that is up: its animations, its layers on <body>, its poster wrap
  if (style) document.documentElement.classList.add(style === "direct" ? "ft-direct" : "ft-lead");
  if (style && style !== "direct") document.documentElement.style.setProperty("--film-tip-grow-ms", Math.max(cfg.zoom_ms, cfg.delay_ms) + "ms");

  function moving() { return !!style && !!tip.animate && !(reduce && reduce.matches); }

  // Everything an opening put on the page, at once (a hide of any kind, or the next opening)
  function stopFx() {
    if (!fx) return;
    var f = fx;
    fx = null;
    f.anims.forEach(function (a) { a.cancel(); });
    f.layers.forEach(function (n) { n.remove(); });
    f.wrap.classList.remove("ft-open");
    tip.classList.remove("ft-anim");
    tip.style.transformOrigin = "";
  }

  function hideTip() {
    if (tip.classList.contains("on")) lastHide = performance.now();
    tip.classList.remove("on");
    stopFx();                                                    // WP-140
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
    var z = zoomOf(img);
    var w = r.width / s * z, h = r.height / s * z;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return { cx: cx, cy: cy, width: w, height: h, left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 };
  }
  function zoomOf(img) { return parseFloat(getComputedStyle(img).getPropertyValue("--film-zoom")) || cfg.zoom; }

  // WP-140 (grow / curtain / stagger), at the start of the wait: the growth's duration and the badge's ride for the CSS, and the growth itself, so that the opening can be
  // put on the same clock (a timer that fires a frame late or early must not make the poster stop or jump)
  function leadPoster(wrap, wait) {
    var img = wrap.querySelector("img.poster-hover");
    if (!img) return null;
    wrap.style.setProperty("--film-tip-grow-ms", wait + "ms");   // before anything below flushes the style
    var z = zoomOf(img), lead = { growth: null };
    wrap.style.setProperty("--ft-bx", (img.offsetWidth * (z - 1) / 2) + "px");
    wrap.style.setProperty("--ft-by", (-img.offsetHeight * (z - 1) / 2) + "px");
    requestAnimationFrame(function () {
      lead.growth = (img.getAnimations ? img.getAnimations() : []).filter(function (a) { return a.transitionProperty === "transform"; })[0] || null;
    });
    return lead;
  }

  // WP-140: the curve of an opening that takes over the speed the poster has when the wait ends ((z - 1) of its width per `wait`; `big` = card poster width / strip poster
  // width) and comes to rest in the card: p(t) = m t + (10 - 6m) t^3 + (8m - 15) t^4 + (6 - 3m) t^5. Speed m and no acceleration at the start, so the speed does not jump
  // there (a cubic-bezier with the same first tangent had gained half as much speed again within 10 ms); no speed and no acceleration at the end. Rises all the way for m <= 2.
  var CAN_LINEAR = !!(window.CSS && CSS.supports && CSS.supports("animation-timing-function", "linear(0, 1)"));
  function takeOver(z, big, wait, dur) {
    var m = big > z && wait > 0 ? Math.min(2, (z - 1) / wait * dur / (big - z)) : 0, points = [];
    if (!CAN_LINEAR) return "cubic-bezier(0.5," + (0.5 * Math.min(1, m)).toFixed(4) + ",0.2,1)";
    for (var i = 0; i <= 50; i++) {
      var t = i / 50;
      points.push((m * t + (10 - 6 * m) * t * t * t + (8 * m - 15) * t * t * t * t + (6 - 3 * m) * t * t * t * t * t).toFixed(5));
    }
    return "linear(" + points.join(",") + ")";
  }

  // WP-140b: a picture of the card (the banner, above all) that arrives after the card is on screen fades in instead of popping up; only with an opening with motion
  function fadeIn(img) {
    if (!fx || img === fx.pic || !tip.contains(img)) return;
    fx.anims.push(img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: cfg.image_fade_ms }));
  }

  function showTip(wrap, how) {                                  // WP-140: how = { wait, swapped, lead }
    if (wrap !== cur || !wrap.isConnected) return;               // WP-137: the live app may have re-drawn the strip meanwhile
    var panel = wrap.querySelector(".film-hover-panel");
    var img = wrap.querySelector("img.poster-hover");
    if (!panel || !img) return;
    var own = panel.getAttribute("data-card");                   // WP-137: the live app's panel carries the card's markup here, the export's holds it
    tip.innerHTML = own || panel.innerHTML;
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
    stopFx();                                                  // WP-140
    dressCard(card);                                           // WP-137: before the card is measured
    placeCard(wrap, img);
    // WP-116a (found in WP-117 testing): an image of the card that finishes loading AFTER it is up can change its width or height
    // (a late logo, a decoded poster): place it again so the poster slot stays on the grown strip poster
    var painted = false;                                       // WP-140b: the card has been on screen (a picture that is there before that needs no fade)
    requestAnimationFrame(function () { requestAnimationFrame(function () { painted = true; }); });
    [].forEach.call(card.querySelectorAll("img"), function (im) {
      if (im.complete) return;
      var again = function () {
        if (cur !== wrap || !tip.classList.contains("on")) return;
        if (fx) fx.neutral();                                  // WP-140: measure the card untransformed ...
        placeCard(wrap, img);
        if (fx) fx.aim();                                      // ... and aim what is under way at the new places
      };
      im.addEventListener("load", again, { once: true });
      im.addEventListener("error", again, { once: true });
      im.addEventListener("load", function () { if (painted) fadeIn(im); }, { once: true });      // WP-140b
    });
    var motion = moving() && isE5(card);                       // WP-140
    if (motion) tip.classList.add("ft-anim");
    tip.classList.add("on");
    if (motion) openCard(wrap, img, card, how);
  }

  // WP-140: the opening of the style that is on. The card is already in its final place; every animation runs FROM the strip poster TO that place, so a hide only has to
  // cancel them. The keyframes that depend on the boxes are all written from the untransformed card and only then started (one of them transforms the card itself); aim()
  // writes them again when a late image moved the card, after neutral() has taken the card's transform off.
  function openCard(wrap, img, card, how) {
    var f = fx = { wrap: wrap, anims: [], layers: [], tracks: [], move: null, flying: false, neutral: null, aim: null, pic: null };
    var slot = card.querySelector(".p-pl"), pic = slot && slot.querySelector("img");
    var start = null;                                          // on the document's timeline; null = now
    var growth = how.lead && how.lead.growth;
    if (growth && typeof growth.startTime === "number" && Math.abs(growth.startTime + how.wait - document.timeline.currentTime) < 100) start = growth.startTime + how.wait;

    function anim(el, frames, opts) {
      var a = el.animate(frames, opts);
      if (start !== null) a.startTime = start;
      f.anims.push(a);
      return a;
    }
    var boxed = [];                                            // the animations whose keyframes depend on the boxes: [element, keyframes(), options, when done]
    function track(el, frames, opts, done) { boxed.push([el, frames, opts, done]); }
    function run() {
      var keys = boxed.map(function (b) { return b[1](); });
      boxed.forEach(function (b, i) {
        var a = anim(b[0], keys[i], b[2]);
        if (b[3]) a.onfinish = b[3];
        if (b[0] === tip) f.move = a;
        f.tracks.push([a, b[1]]);
      });
    }
    function copy() { return tip.querySelector(".strip-rvb-top"); }      // placeCard makes a new one every time
    function slotBox() { return slot.getBoundingClientRect(); }
    f.neutral = function () { if (f.move) f.move.effect.setKeyframes([{ transform: "none" }, { transform: "none" }]); };
    f.aim = function () {
      var keys = f.tracks.map(function (t) { return t[1](); });
      f.tracks.forEach(function (t, i) { t[0].effect.setKeyframes(keys[i]); });
      if (f.flying && copy()) copy().style.visibility = "hidden";
    };
    // the review badge as its own layer, its size unchanged: from the corner of the strip poster (as it is when the opening begins) to the card poster's
    function flyBadge(duration, easing) {
      var badge = wrap.querySelector(".strip-rvb");
      if (!badge || !copy()) return;
      var fly = badge.cloneNode(true);
      fly.className = "strip-rvb ft-badge" + (badge.classList.contains("strip-rvb-dark") ? " strip-rvb-dark" : "");
      document.body.appendChild(fly);
      f.layers.push(fly);
      f.flying = true;
      var bs = getComputedStyle(badge), right = parseFloat(bs.right) || 0, top = parseFloat(bs.top) || 0;
      track(fly, function () {
        var to = copy().getBoundingClientRect(), at = from();
        fly.style.left = to.left + "px"; fly.style.top = to.top + "px"; fly.style.width = to.width + "px"; fly.style.height = to.height + "px";
        return [{ transform: "translate(" + (at.right - right - to.width - to.left) + "px," + (at.top + top - to.top) + "px)" }, { transform: "translate(0px,0px)" }];
      }, { duration: duration, easing: easing, fill: "both" }, function () {
        if (fx !== f) return;
        f.flying = false;
        if (copy()) copy().style.visibility = "";
        fly.remove();
      });
      copy().style.visibility = "hidden";
    }
    wrap.classList.add("ft-open");
    if (!slot) return;

    var z = zoomOf(img), big = slotBox().width / img.offsetWidth;

    // the strip poster as it is when the opening begins: plain ("direct") or grown
    function from() {
      var ir = grownRect(img);
      if (style !== "direct") return ir;
      var w = img.offsetWidth, h = img.offsetHeight;
      return { cx: ir.cx, cy: ir.cy, width: w, height: h, left: ir.cx - w / 2, top: ir.cy - h / 2, right: ir.cx + w / 2, bottom: ir.cy + h / 2 };
    }

    if (style === "direct" || style === "grow") {
      // the whole card starts with its poster box on the strip poster and grows about that box's centre
      var ease = style === "direct" ? "cubic-bezier(.4,0,.2,1)" : takeOver(z, big, how.wait, times.grow_ms);
      track(tip, function () {
        var t = tip.getBoundingClientRect(), s = slotBox(), at = from(), cx = s.left + s.width / 2, cy = s.top + s.height / 2;
        tip.style.transformOrigin = (cx - t.left) + "px " + (cy - t.top) + "px";
        return [{ transform: "translate(" + (at.cx - cx) + "px," + (at.cy - cy) + "px) scale(" + at.width / s.width + ")" }, { transform: "translate(0px,0px) scale(1)" }];
      }, { duration: times.grow_ms, easing: ease, fill: "backwards" });
      anim(tip, [{ opacity: 0 }, { opacity: 1 }], { duration: times.fade_ms, fill: "backwards" });
      if (style === "direct") { flyBadge(times.grow_ms, ease); run(); return; }      // WP-140b: the badge does not fade and scale with the card
    }

    var flight = style === "curtain" ? times.open_ms : style === "stagger" ? times.fly_ms : times.grow_ms;
    var curve = takeOver(z, big, how.wait, flight);

    if (style !== "grow" && pic) {                             // the poster's copy flies into the card's poster box; the card's own poster shows when the copy has landed
      f.pic = pic;                                             // WP-140b: it must not fade in under the copy
      var ghost = document.createElement("img"), arrived = false;
      ghost.className = "ft-ghost";
      ghost.alt = "";
      ghost.src = img.currentSrc || img.src;
      document.body.appendChild(ghost);
      f.layers.push(ghost);
      pic.style.visibility = "hidden";
      var land = function () {
        if (fx !== f || !arrived || !pic.complete) return;
        pic.style.visibility = "";
        ghost.remove();
      };
      pic.addEventListener("load", land);
      pic.addEventListener("error", land);
      track(ghost, function () {
        var to = slotBox(), at = from();
        ghost.style.left = to.left + "px"; ghost.style.top = to.top + "px"; ghost.style.width = to.width + "px"; ghost.style.height = to.height + "px";
        return [{ transform: "translate(" + (at.left - to.left) + "px," + (at.top - to.top) + "px) scale(" + at.width / to.width + "," + at.height / to.height + ")" },
                { transform: "translate(0px,0px) scale(1,1)" }];
      }, { duration: flight, easing: curve, fill: "both" }, function () { arrived = true; land(); });
    }

    flyBadge(flight, curve);                                   // ... and so does the badge

    if (style === "curtain") {                                 // the card opens from the grown poster's rectangle to its own
      track(card, function () {
        var c = card.getBoundingClientRect(), at = from();
        return [{ clipPath: "inset(" + (at.top - c.top) + "px " + (c.right - at.right) + "px " + (c.bottom - at.bottom) + "px " + (at.left - c.left) + "px round 3px)" },
                { clipPath: "inset(0px 0px 0px 0px round 6px)" }];
      }, { duration: flight, easing: curve, fill: "backwards" });
    } else if (style === "stagger") {                          // the frame, then the parts from the poster outwards (an upside-down card has them in reverse order, so the same list)
      anim(tip, [{ opacity: 0 }, { opacity: 1 }], { duration: times.frame_ms, fill: "backwards" });
      var step = how.swapped ? times.swap_part_step_ms : times.part_step_ms, k = 0;
      [".p-ban", ".p-under", ".p-tags", ".p-lists", ".film-review"].forEach(function (sel) {
        var el = card.querySelector(sel);
        if (!el) return;
        anim(el, [{ opacity: 0, transform: "translateY(" + times.part_shift_px + "px)" }, { opacity: 1, transform: "translateY(0px)" }],
             { delay: times.part_first_ms + k++ * step, duration: times.part_ms, fill: "backwards" });
      });
    }
    run();
  }

  function isE5(card) { return card.classList.contains("film-card-e"); }      // WP-137

  // WP-137: what the E5 card leaves to the browser: the director's name and the stars row are fitted to their boxes, and the grounds behind the banner's texts get their opacity
  // from the banner's pixels once it has loaded (until then, and when the pixels cannot be read, the default one).
  function dressCard(card) {
    var FC = window.LbxdFilmCard;
    if (!FC || !isE5(card)) return;
    var ground = (window.LBXD_CARD || {}).ground;
    FC.fit(card);
    FC.groundsDefault(card, ground);
    var ban = card.querySelector("img.p-banner");
    if (!ban) return;
    var read = function () { if (card.isConnected) FC.bannerGrounds(card, ban, ground); };
    if (ban.complete && ban.naturalWidth) read(); else ban.addEventListener("load", read);
  }

  // WP-116a (found in WP-117 testing): the card turned upside down. Its sections run in REVERSE order (review, list pills, tag badges
  // on top; the title row with the poster slot at the bottom) and what separates them flips with them: the margins of the sections
  // and of the section dividers, the review's rule (app.css, ".film-card-vm"). Toggling twice restores the original margins.
  function flipVertical(card, on) {
    if (card.classList.contains("film-card-vm") === on) return;
    card.classList.toggle("film-card-vm", on);
    var swap = function (el) {
      var cs = getComputedStyle(el), t = cs.marginTop;
      el.style.marginTop = cs.marginBottom;
      el.style.marginBottom = t;
    };
    [].forEach.call(card.children, swap);
    // the dividers of the sections: the card of before has one (the tracking lists), the E5 card two (tags, lists)   // WP-137
    [].forEach.call(card.querySelectorAll(":scope > div > hr"), function (hr) {
      hr.parentNode.classList.toggle("film-card-vm-list", on);
      swap(hr);
    });
  }

  // Puts the card where its OWN poster slot coincides with the grown strip poster, and the badge copy on top of it. Called
  // again when an image of the card loads late (see showTip). Orientation, in this order:
  //   normal (opens downwards, title row on top); mirrored horizontally when it would run into the legend / the right edge;
  //   mirrored vertically (opens upwards, the slot stays on the poster) when its bottom would leave the viewport;
  //   when it fits in neither direction (a card taller than the room above AND below the poster) the old clamp: normal
  //   orientation, pushed into the viewport (the slot then no longer sits on the poster).
  function placeCard(wrap, img) {
    var card = tip.firstElementChild;
    var e5 = isE5(card);                                    // WP-137
    var ir = grownRect(img);
    var row = null, block = null, slot = null;
    if (e5) {
      slot = card.querySelector(".p-pl");                   // the card's own poster box: its size stays, it sits on the strip poster's centre
    } else {
      row = card.firstElementChild;                         // flex row: poster block + metadata
      block = row && row.firstElementChild;                 // poster block (poster + rating/date)
      var link = block && block.firstElementChild;          // <a> around the poster
      slot = link && (link.querySelector("img") || link.firstElementChild);   // poster <img> or the no-poster box
    }
    var pad = cfg.viewport_pad_px;
    var legend = document.querySelector(".sleg");
    var bound = ((legend && legend.offsetParent !== null) ? legend.getBoundingClientRect().left
                                                          : window.innerWidth) - cfg.edge_margin_px;
    var left, top;

    if (slot) {
      if (!e5) {
        // the card's poster slot takes the size of the grown strip poster
        block.style.width = ir.width + "px";
        slot.style.width = ir.width + "px";
        slot.style.height = ir.height + "px";
      }

      var place = function (mirrorX, mirrorY) {
        flipVertical(card, mirrorY);
        if (e5) card.classList.toggle("film-card-mx", mirrorX);      // WP-137: the poster row and the rating grid under it (app.css)
        else row.style.flexDirection = mirrorX ? "row-reverse" : "";
        tip.style.left = "0px";
        tip.style.top = "0px";
        var cr = card.getBoundingClientRect(), sr = slot.getBoundingClientRect();
        return { left: ir.cx - sr.width / 2 - (sr.left - cr.left),
                 top: ir.cy - sr.height / 2 - (sr.top - cr.top), w: cr.width, h: cr.height };
      };
      var mx = false;
      var g = place(false, false);
      if (g.left + g.w > bound) {                                        // right edge: mirror, poster block on the right
        // WP-137: on a narrow screen the mirrored E5 card may leave the window on the left: then the way that has to move less to stay in the window is taken (it is clamped to the
        // window only, so the legend panel, which covers much of a phone's screen, does not count here)
        var out = function (at) { return Math.max(0, at.left + at.w - (window.innerWidth - pad)) + Math.max(0, pad - at.left); };
        var normal = out(g);
        mx = true; g = place(true, false);
        if (e5 && g.left < pad && out(g) > normal) { mx = false; g = place(false, false); }
      }
      if (g.top + g.h > window.innerHeight - pad) {                      // bottom edge: open upwards if that fits
        var gv = place(mx, true);
        // WP-137 (user, 22.12.2026): the E5 card opens upwards also when its bottom still sticks out (a poster very close to the edge): the clamp below then pushes it up by just that much,
        // so its poster stays almost on the strip poster. Only a card with no room ABOVE the poster either keeps the normal way.
        var room = window.innerHeight - pad;
        if (gv.top >= pad && (e5 ? gv.h <= room - pad : gv.top + gv.h <= room)) g = gv;
        else g = place(mx, false);                                       // neither fits: the old clamp below
      }
      left = Math.max(pad, g.left);
      // WP-137: never past the window's right edge either (a narrow screen). The legend panel is the mirroring's business: clamping to it would move the card's poster off the strip poster.
      if (e5) left = Math.max(pad, Math.min(left, window.innerWidth - pad - g.w));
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
      var x = br.left, y = br.top;
      if (slot && e5) {
        // WP-137: the E5 card's poster is bigger than the grown strip poster and is the one seen: the badge goes into ITS corner, at the offsets the stylesheet gives it on a strip poster
        var sr3 = slot.getBoundingClientRect(), bs = getComputedStyle(badge);
        x = sr3.right - (parseFloat(bs.right) || 0) - br.width;
        y = sr3.top + (parseFloat(bs.top) || 0);
      } else if (slot) {
        var sr2 = slot.getBoundingClientRect(), ox = sr2.left - ir.left, oy = sr2.top - ir.top;
        if (Math.abs(ox) >= 0.5 || Math.abs(oy) >= 0.5) { x += ox; y += oy; }     // coincident (within rounding): exactly the real badge's rect
      }
      var copy = badge.cloneNode(true);
      copy.classList.add("strip-rvb-top");
      copy.style.cssText = "right:auto;left:" + (x - tr.left) + "px;top:" + (y - tr.top) +
                           "px;width:" + br.width + "px;height:" + br.height + "px";
      tip.appendChild(copy);
    }
  }

  document.addEventListener("mouseover", function (ev) {
    if (cur && !cur.isConnected) cancel();                       // WP-137: a card whose strip was re-drawn (live app) closes at the next move
    var wrap = ev.target.closest ? ev.target.closest(WRAP) : null;
    if (!wrap || wrap === cur) return;
    cur = wrap;
    clearTimeout(timer);
    hideTip();
    if (style === "direct" && moving()) { showTip(wrap, { wait: 0 }); return; }      // WP-140: no wait
    // moving to a neighbour within swap_window_ms of a hide: only the zoom time, not the full delay
    var swapped = performance.now() - lastHide < cfg.swap_window_ms;
    var delay = swapped ? cfg.zoom_ms : Math.max(cfg.zoom_ms, cfg.delay_ms);
    var lead = moving() ? leadPoster(wrap, delay) : null;        // WP-140
    timer = setTimeout(function () { showTip(wrap, { wait: delay, swapped: swapped, lead: lead }); }, delay);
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
