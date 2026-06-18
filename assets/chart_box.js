// WP-143: the main page's own box for the charts whose Plotly box was broken: the by-year bars of Cinema and Stream, the "N Most Watched" bars and the venue donuts (the boxes of the
// story page, WP-141), the day lists of the heat maps and the notes of the tracking circles. Plotly draws a box inside the figure and drops or cuts what does not fit there; this one
// lies on the page.
//
// Contract (src/ui/components/chart_box.py): the figure carries layout.meta.box, and its traces have hoverinfo "none" (Plotly writes nothing and still sends its events):
//   {kind: "stack" | "items", ..., view}   a model of src/story/chart_tip.py, its labels as markup; window.LbxdChartTip (src/story/static/chart_tip.js, inlined in the page's head)
//                                          draws it: a stacked bar's column, a donut's slice
//   {kind: "text"}                         the box shows the text of the pointed-at cell (a heat map's day) or slice (a tracking circle)
//
// One element for the whole page, position: fixed, never under the pointer: beside the pointed-at column or the whole donut (right, else left; on a narrow screen under or above the
// chart), under or above the pointed-at day. A mouse opens it by pointing. A finger opens it with a tap; a tap on the same mark or anywhere else closes it.
// Nothing is bound at load: a chart is hooked when the pointer first reaches it, so the charts that the live app draws later, or draws again, work too.
(function () {
  "use strict";
  var GAP = 10, EDGE = 6, CLOSE_MS = 120, TWICE_MS = 250;      // px, px, ms, ms: Plotly can report one finger tap twice
  var box = null, cur = null, timer = 0, shut = { id: "", at: 0 }, kept = [];
  var mouse = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);

  function modelOf(gd) { var meta = gd && gd.layout && gd.layout.meta; return (meta && meta.box) || null; }
  function pool() { return window.LBXD_URI_POOL || []; }
  function close() {
    clearTimeout(timer);
    cur = null;
    if (box) { box.hidden = true; box.innerHTML = ""; box.style.minWidth = ""; }
  }

  // ── what the box says ──
  // a cell's text is written for Plotly (b, br, span with a colour, &nbsp;): everything else in it is a film's name and stays text
  function safe(text) { return text.replace(/&(?!nbsp;|amp;|lt;|gt;|quot;|#\d+;)/g, "&amp;").replace(/<(?!\/?b>|br>|span style='color:[#\w(),.\s]*'>|\/span>)/g, "&lt;"); }
  function viewOf(model) {
    var view = { year: new Date().getFullYear(), label: function (markup) { return markup; } };
    for (var key in model.view) view[key] = model.view[key];
    return view;
  }
  function markupOf(gd, model, index, curve) {
    if (model.kind === "text") {
      var texts = (gd.data[curve] && gd.data[curve].text) || [], day = Array.isArray(index), text = day ? (texts[index[0]] || [])[index[1]] : texts[index];
      return text ? '<div class="' + (day ? "cb-day" : "cb-note") + '">' + safe(text) + "</div>" : "";
    }
    return window.LbxdChartTip ? window.LbxdChartTip.html(model, index, curve, viewOf(model)) : "";
  }
  function pictures(again) {
    [].forEach.call(box.querySelectorAll("img[data-uri]"), function (im) {
      im.src = pool()[parseInt(im.getAttribute("data-uri"), 10)] || "";
      if (again && !im.complete) im.addEventListener("load", again, { once: true });
    });
  }
  // the logos a chart's box can show are asked for when the pointer reaches the chart: the box then has its final width when it opens
  function preload(model) {
    (JSON.stringify(model.k || []).match(/data-uri=\\"(\d+)/g) || []).forEach(function (hit) {
      var n = parseInt(hit.replace(/\D+/g, ""), 10);
      if (!kept[n] && pool()[n]) { kept[n] = new Image(); kept[n].src = pool()[n]; }
    });
  }

  // ── where it stands ──
  function anchorOf(gd, model, index) {
    var fl = gd._fullLayout, xa = fl.xaxis, ya = fl.yaxis, s = gd.querySelector("svg.main-svg").getBoundingClientRect(), left = s.left, top = s.top;
    if (!xa) return { left: s.left, right: s.right, top: s.top, bottom: s.bottom, under: s.bottom };      // a donut, a circle
    left += xa._offset; top += ya._offset;
    if (Array.isArray(index)) {
      var y0 = ya.l2p(index[0] - 0.5), y1 = ya.l2p(index[0] + 0.5);
      return { left: left + xa.l2p(index[1] - 0.5), right: left + xa.l2p(index[1] + 0.5), top: top + Math.min(y0, y1), bottom: top + Math.max(y0, y1), under: top + Math.max(y0, y1) };
    }
    var x0 = 0, x1 = xa._length;
    gd.calcdata.some(function (trace, i) {
      var bar = gd._fullData[i].type === "bar" && trace[index];
      if (!bar || bar.p0 === undefined) return false;
      x0 = xa.l2p(bar.p0); x1 = xa.l2p(bar.p1);
      return true;
    });
    return { left: left + x0, right: left + x1, top: top, bottom: top + ya._length, under: s.bottom };
  }
  function place() {
    if (!cur) return;
    var a = anchorOf(cur.gd, cur.model, cur.index), vw = document.documentElement.clientWidth, vh = window.innerHeight, w = box.offsetWidth, h = box.offsetHeight, left, top;
    var foot = document.getElementById("sfooter"), fr = foot && foot.getBoundingClientRect();
    if (fr && fr.height && fr.top > vh / 2) vh = Math.min(vh, fr.top);                       // the static page's footer strip
    var beside = !Array.isArray(cur.index) && (a.right + GAP + w <= vw - EDGE ? a.right + GAP : a.left - GAP - w >= EDGE ? a.left - GAP - w : null);
    if (typeof beside === "number") { left = beside; top = (a.top + a.bottom - h) / 2; }
    else { left = (a.left + a.right - w) / 2; top = a.under + GAP + h <= vh - EDGE || a.top - GAP - h < EDGE ? a.under + GAP : a.top - GAP - h; }
    box.style.left = Math.max(EDGE, Math.min(vw - w - EDGE, left)) + "px";
    box.style.top = Math.max(EDGE, Math.min(vh - h - EDGE, top)) + "px";
  }

  // ── opening and closing ──
  // the width of the widest state of a column's box (each of its rows pointed at): the box opens that wide and does not jump while the pointer moves along the column
  function widest() {
    var width = 0;
    box.style.minWidth = "";
    cur.model.c[cur.index].r.forEach(function (row) { box.innerHTML = markupOf(cur.gd, cur.model, cur.index, row[0]); pictures(); width = Math.max(width, box.offsetWidth); });
    return width;
  }
  function draw() {
    if (!cur) return;
    if (cur.model.kind === "stack" && !cur.width) cur.width = widest();
    box.style.minWidth = cur.width ? cur.width + "px" : "";
    box.innerHTML = markupOf(cur.gd, cur.model, cur.index, cur.curve);
    pictures(function () { if (cur) { cur.width = 0; draw(); } });
    place();
  }
  function idOf(gd, index, curve) { return gd.id + ":" + index + ":" + curve; }
  function show(gd, model, index, curve) {
    if (!markupOf(gd, model, index, curve)) return false;                                      // no segment there, a day outside the year
    if (!box || !box.isConnected) { box = document.createElement("div"); box.className = "chart-box"; box.setAttribute("role", "tooltip"); document.body.appendChild(box); }
    var same = cur && cur.gd === gd && cur.model === model && cur.index === index;
    cur = { gd: gd, model: model, index: index, curve: curve, width: same ? cur.width : 0, id: idOf(gd, index, curve), at: Date.now() };
    box.hidden = false;
    draw();
    return true;
  }
  function hook(gd) {
    function pointed(ev) { var p = ev.points && ev.points[0], model = modelOf(gd); return p && model ? [gd, model, p.pointNumber, p.curveNumber] : null; }
    gd.__box = function (ev) {
      var at = mouse && pointed(ev);
      if (!at) return;
      clearTimeout(timer);
      if (!show.apply(null, at)) close();
    };
    gd.on("plotly_hover", gd.__box);
    gd.on("plotly_unhover", function () { if (mouse) { clearTimeout(timer); timer = setTimeout(close, CLOSE_MS); } });
    gd.on("plotly_click", function (ev) {
      var at = !mouse && pointed(ev), now = Date.now();
      if (!at) return;
      var id = idOf(at[0], at[2], at[3]);
      if (cur && cur.id === id) { if (now - cur.at > TWICE_MS) { close(); shut = { id: id, at: now }; } return; }
      if (shut.id === id && now - shut.at < TWICE_MS) return;
      if (!show.apply(null, at)) close();
    });
  }
  function hooked(gd) { return !!gd.__box && (!gd._ev || !gd._ev.listeners || gd._ev.listeners("plotly_hover").indexOf(gd.__box) >= 0); }      // a chart that was purged and drawn again lost its listeners
  document.addEventListener("pointerover", function (e) {
    var gd = e.target && e.target.closest && e.target.closest(".js-plotly-plot"), model = modelOf(gd);
    if (!model || !gd.on || hooked(gd)) return;
    hook(gd);
    preload(model);
  }, true);
  document.addEventListener("pointerdown", function (e) { if (cur && !cur.gd.contains(e.target)) close(); }, true);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  window.addEventListener("scroll", function () { if (cur) close(); }, true);                    // the box is fixed, what it belongs to has moved
  window.addEventListener("resize", close);
})();
