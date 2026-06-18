// WP-137: what the E5 film card (src/ui/components/film_card_e.py) leaves to the browser, shared by the story page (inlined before story.js) and the main page (a file of assets/).
// It only DEFINES window.LbxdFilmCard: no listener, no timer, nothing runs on load. The live Dash app loads every file of assets/, where it therefore does nothing.
// Every function takes the element that holds ONE open card (*root*); the host (story.js, poster_tooltip.js) owns the pop-over, its position and its events.
(function () {
  "use strict";

  function each(root, selector, fn) { [].forEach.call(root.querySelectorAll(selector), fn); }

  // ── WP-135: the banner is asked WITH CORS (crossorigin="anonymous") while its address is TMDB's (image.tmdb.org answers with Access-Control-Allow-Origin: *), so that its pixels can be read ──
  function isTmdb(u) { return /^https:\/\/image\.tmdb\.org\//.test(u || ""); }
  // the next address of a banner's fallback chain: a TMDB one with CORS, any other without (Letterboxd's has no CORS header and would fail in CORS mode)
  function setCrossOrigin(img, next) {
    if (!img.classList || !img.classList.contains("p-banner")) return;
    if (isTmdb(next)) img.setAttribute("crossorigin", "anonymous"); else img.removeAttribute("crossorigin");
  }
  // a TMDB address that fails in CORS mode may be one the browser already holds from a request WITHOUT CORS: the SAME address is asked once more without it (true = done, the chain is not walked)
  function corsRetry(img) {
    if (!img.classList.contains("p-banner") || !img.hasAttribute("crossorigin") || img.__corsRetry) return false;
    img.__corsRetry = true;
    var again = img.getAttribute("src");
    img.removeAttribute("crossorigin"); img.removeAttribute("src"); img.src = again;
    return true;
  }

  // ── tags: the savo-moments tag and the addresses ──
  // a poster that already shows the moment mark does not repeat it in its card; a tags box left without a badge goes WITH its divider (<hr>)
  function dropMoments(root, marked) {
    if (marked) each(root, "a.p-tag[data-mom]", function (a) { a.remove(); });
    var box = root.querySelector(".p-tags");
    if (box && !box.querySelector("a.p-tag")) box.remove();
  }
  function pct(s) { return encodeURIComponent(s).replace(/[!'()*]/g, function (c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); }); }      // Python's urllib.parse.quote(s, safe="-_.~")
  function tagHref(user, slug) { return "https://letterboxd.com/" + user + "/tag/" + pct(slug) + "/diary/"; }
  function linkOut(a, href) { a.setAttribute("href", href); a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); }
  // for a card that takes clicks (the story's): tag badges (data-slug) and tracking-list badges (data-l: an index into *lists*) get their href
  function links(root, user, lists) {
    each(root, "a.p-tag[data-slug]", function (a) { linkOut(a, tagHref(user, a.getAttribute("data-slug"))); });
    each(root, "a.p-lst[data-l]", function (a) {
      var u = (lists || [])[parseInt(a.getAttribute("data-l"), 10)];
      if (u) linkOut(a, u);
    });
  }

  // ── texts chosen by measuring: the card has to be in the layout (visibility: hidden will do) ──
  function fit(root) {
    each(root, ".d-d[data-c]", function (el) {                        // the director: the first candidate (longest first) that fits the banner
      var t = el.querySelector(".d-dt"), cands;
      try { cands = JSON.parse(el.getAttribute("data-c")); } catch (e) { return; }
      if (!t || !cands || !cands.length) return;
      var pick = cands.length - 1;                                    // none fits: the shortest (the CSS cuts it with "…")
      for (var i = 0; i < cands.length; i++) { t.textContent = cands[i][0]; if (t.scrollWidth <= t.clientWidth + 0.5) { pick = i; break; } }
      t.textContent = cands[pick][0];
      el.setAttribute("data-step", cands[pick][1]);
    });
    each(root, ".p-r1", function (el) {       // the user's rule for a text that does not fit: it shrinks (0.2 px steps, no lower limit), it neither wraps nor is cut
      el.style.fontSize = "";
      var fs0 = parseFloat(getComputedStyle(el).fontSize), fs = fs0;
      for (var i = 0; i < 80 && el.scrollWidth > el.clientWidth + 0.5; i++) { fs -= 0.2; el.style.fontSize = fs.toFixed(1) + "px"; }
      if (fs < fs0 - 0.05) el.setAttribute("data-fs", fs.toFixed(1));
    });
    alignImax(root);
  }
  // WP-136 (user, 21.12.2026: the "2D" / "3D" of the IMAX badge "lined up with the IMAX letters from below"): the logo has transparent padding above and below its letters (data-yb = where its opaque pixels end,
  // a fraction of its height); the text's BASELINE goes to that line: measured with a zero-size inline-block at the text's start (it sits ON the baseline), the difference becomes the text's top margin (in the
  // card's own px: the story page is scaled as a whole)
  function alignImax(root) {
    each(root, ".imx-t", function (t) {
      var im = t.previousElementSibling, yb = im ? parseFloat(im.getAttribute("data-yb")) : NaN;
      if (!im || isNaN(yb)) return;
      var r = im.getBoundingClientRect(), k = r.width / (im.offsetWidth || 1) || 1;
      t.style.marginTop = "0px";
      var pr = document.createElement("i");
      pr.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      t.insertBefore(pr, t.firstChild);
      var have = pr.getBoundingClientRect().bottom;
      pr.remove();
      t.style.marginTop = ((r.top + yb * r.height - have) / k).toFixed(2) + "px";
    });
  }

  // ── WP-135: the grounds behind the texts of the banner ([data-chip]): the lowest opacity at which white text stays readable over the pixels behind it (canvas; *ground* = config.json > film_card.card_e.ground) ──
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function p95at(d, a) {                                                  // the 95th-percentile luminance of the pixels *d* (RGBA) when a black ground of opacity *a* lies over them
    var n = d.length / 4, Ls = new Array(n), k = 1 - a;
    for (var i = 0, j = 0; i < d.length; i += 4, j++) Ls[j] = 0.2126 * lin(d[i] * k) + 0.7152 * lin(d[i + 1] * k) + 0.0722 * lin(d[i + 2] * k);
    Ls.sort(function (x, y) { return x - y; });
    return Ls[Math.min(n - 1, Math.floor(n * 0.95))];
  }
  function needAlpha(d, g) {                                              // the lowest opacity in [min, max] at which white text keeps g.contrast over the p95 pixel (the text shadow is not counted: cautious)
    var maxL = 1.05 / g.contrast - 0.05;
    if (p95at(d, g.min_alpha) <= maxL) return g.min_alpha;
    if (p95at(d, g.max_alpha) > maxL) return g.max_alpha;
    var lo = g.min_alpha, hi = g.max_alpha;
    for (var i = 0; i < 9; i++) { var mid = (lo + hi) / 2; if (p95at(d, mid) <= maxL) hi = mid; else lo = mid; }
    return hi;
  }
  function setGround(ch, a) { ch.style.background = "rgba(0,0,0," + a.toFixed(2) + ")"; ch.setAttribute("data-alpha", a.toFixed(2)); }
  function groundsDefault(root, g) { if (g) each(root, "[data-chip]", function (ch) { setGround(ch, g.default_alpha); }); }
  // a banner's pixels can be read only when it came with CORS (a TMDB address); anything else (the same address asked again without CORS, a Letterboxd one) taints the canvas: the default opacity
  function bannerGrounds(root, ban, g) {
    var chips = [].slice.call(root.querySelectorAll("[data-chip]"));
    if (!g || !chips.length || !root.contains(ban) || !ban.naturalWidth) return;
    try {
      var box = ban.getBoundingClientRect(), W = Math.max(1, Math.round(box.width)), H = Math.max(1, Math.round(box.height)), cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      var cx = cv.getContext("2d"), sc = Math.max(W / ban.naturalWidth, H / ban.naturalHeight), dw = ban.naturalWidth * sc, dh = ban.naturalHeight * sc;
      cx.drawImage(ban, (W - dw) / 2, (H - dh) / 2, dw, dh);               // object-fit: cover, centred
      chips.forEach(function (ch) {
        var r = ch.getBoundingClientRect(), x0 = Math.max(0, Math.floor((r.left - box.left) / box.width * W)), y0 = Math.max(0, Math.floor((r.top - box.top) / box.height * H));
        var x1 = Math.min(W, Math.ceil((r.right - box.left) / box.width * W)), y1 = Math.min(H, Math.ceil((r.bottom - box.top) / box.height * H));
        setGround(ch, needAlpha(cx.getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)).data, g));
      });
      ban.setAttribute("data-dyn", "1");
    } catch (er) { ban.setAttribute("data-dyn", "default"); groundsDefault(root, g); }      // a tainted canvas
  }

  window.LbxdFilmCard = { isTmdb: isTmdb, setCrossOrigin: setCrossOrigin, corsRetry: corsRetry, dropMoments: dropMoments, tagHref: tagHref, links: links, fit: fit, groundsDefault: groundsDefault, bannerGrounds: bannerGrounds };
})();
