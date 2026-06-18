// WP-141: draws the pop-over of a stacked bar from the model Python wrote (src/story/chart_tip.py). Pure: a model, the pointed-at bar and the view in, HTML out. No number is counted or
// rounded here; story.js opens and places the card. The rows' labels are the page's label table (the film card's tag badges): view.label(i) gives the markup of entry i.
window.LbxdChartTip = (function () {
  "use strict";
  // a row of a column: [trace, value, share, rank, own share, hours (1 decimal), hours (whole)]
  var CURVE = 0, VALUE = 1, SHARE = 2, RANK = 3, OWN = 4, H1 = 5, H0 = 6;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function num(v) { return Number(v).toLocaleString("en-US"); }
  function units(model, v) { return model.u[v === 1 ? 0 : 1]; }
  function rowOf(col, curve) { for (var i = 0; i < col.r.length; i++) if (col.r[i][CURVE] === curve) return i; return -1; }
  // "of its 89 all time" on the running year's page, "of its 89 through 2025" later; a total of the year alone: "of its 67 in 2026". *view.year*: the viewer's calendar year
  function ownWords(model, view, total) { return "of its " + num(total) + (model.own === "year" ? " in " + model.y : view.year === model.y ? " all time" : " through " + model.y); }
  function bar(colour, value, total) { return '<div class="ct-bar"><span style="width:' + Math.max(2, 100 * value / total) + "%;background:" + esc(colour || "#8b949e") + '"></span></div>'; }
  function line(words, figure) { return '<div class="ct-line"><span>' + esc(words) + "</span><span>" + esc(figure) + "</span></div>"; }
  function head(label, period) { return '<div class="ct-head">' + label + '<span class="ct-period">' + esc(period) + "</span></div>"; }

  // one item: its label and period, the big number (with the hours), the rank, the share bar, the share of the column and of its own total
  function single(model, col, row, view) {
    // a clock's single box is headed by its slot, its period the weekday; any other by the row's label, its period the column
    var key = model.k[row[CURVE]], html = col.one !== undefined ? head('<b class="ct-word">' + esc(col.one) + "</b>", key[3]) : head(view.label(key[0]), col.t);
    html += '<div class="ct-big"><b class="ct-v">' + num(row[VALUE]) + '</b><span class="ct-u">' + units(model, row[VALUE]) + "</span>";
    if (view.hours && row[H1] !== null) html += '<span class="ct-h">· ' + esc(row[H1]) + " h</span>";
    if (view.share_rank) html += '<span class="ct-rank">#' + row[RANK] + " <i>of " + col.r.length + "</i></span>";
    html += "</div>";
    if (view.share_rank) html += bar(key[1], row[VALUE], col.s) + line("of " + num(col.s) + " " + col["in"], row[SHARE]);
    if (view.own_total && row[OWN] !== null) html += line(ownWords(model, view, key[2]), row[OWN]);
    return html;
  }
  // a finished item (the "items" and "line" models): a bar of Release Years or Ratings, a donut's slice, a point of a progress line
  function item(model, it, view) {
    var period = it.t !== null ? it.t : view.year === model.y ? "All time" : "Through " + model.y;
    var html = head(view.label(it.l), period) + '<div class="ct-big"><b class="ct-v">' + num(it.v) + '</b><span class="ct-u">' + units(model, it.v) + "</span>";
    if (view.share_rank) html += '<span class="ct-rank">#' + it.r + " <i>of " + it.n + "</i></span>";
    html += "</div>";
    if (view.share_rank) html += bar(it.c, it.v, it.s) + line(it.of, it.p);
    if (view.own_total && it.own !== null) html += line(ownWords(model, view, it.own), it.op);
    return html;
  }
  // the whole column: at most *cap* rows ("+N more" for the rest; the pointed-at row takes the last place when it is further down), the pointed-at one marked; *foot* = its own line under it
  function list(model, col, at, onDays, view, cap, foot) {
    var shown = col.all ? col.r : col.r.slice(0, cap), more = col.m && col.m[String(cap)], left = null;      // a clock lists its weekdays whole
    if (more) {
      if (at >= cap) { shown = col.r.slice(0, cap - 1).concat([col.r[at]]); left = more[String(at)]; }
      else left = more["-"];
    }
    var html = '<div class="ct-head ct-lhead"><span><b>' + esc(col.t) + "</b>" + (col.sub ? ' <span class="ct-mut">' + esc(col.sub) + "</span>" : "") + '</span><span class="ct-sum">' + num(col.s) + " " + units(model, col.s);
    if (view.hours && col.h !== null) html += " · " + esc(col.h) + " h";
    html += '</span></div><table class="ct-list">';
    shown.forEach(function (row) {
      var key = model.k[row[CURVE]], on = !onDays && at >= 0 && row === col.r[at];
      html += '<tr class="' + (on ? "on" : "") + '" style="--c:' + esc(key[1] || "#8b949e") + '"><td>' + view.label(key[0]) + '</td><td class="ct-n">' + num(row[VALUE]) + "</td>" +
        (view.share_rank ? '<td class="ct-p">' + esc(row[SHARE]) + "</td>" : "") + "</tr>";
    });
    if (left) html += '<tr class="ct-more"><td>+' + left[0] + ' more</td><td class="ct-n">' + num(left[1]) + "</td>" + (view.share_rank ? '<td class="ct-p">' + esc(left[2]) + "</td>" : "") + "</tr>";
    html += "</table>";
    if (!foot) return html;
    // under the list: the pointed-at row's own line, then the DOW card's days with a film (marked when their bar is the pointed-at one)
    var under = "";
    if (!onDays && at >= 0) {
      var row = col.r[at], key = model.k[row[CURVE]], facts = [];
      if (view.hours && row[H0] !== null) facts.push(row[H0] + " h");
      if (view.own_total && row[OWN] !== null) facts.push(row[OWN] + " " + ownWords(model, view, key[2]));
      if (facts.length) under += '<div class="ct-own">' + view.label(key[0]) + "<span>" + esc(facts.join(" · ")) + "</span></div>";
    }
    if (col.x) under += '<div class="ct-days' + (onDays ? " on" : "") + '">' + esc(col.x.text) + "</div>";
    return under ? html + '<div class="ct-foot">' + under + "</div>" : html;
  }
  function wrap(view, body) { return '<div class="hm-box ct-box ct-' + esc(view.bars) + '">' + body + "</div>"; }
  // the card's content for trace *curve* at point *index* (the column, the slice); "" when there is nothing to say (no bar there, a zero)
  function html(model, index, curve, view) {
    if (!model) return "";
    if (model.kind === "items" || model.kind === "line") {
      var points = model.kind === "line" ? model.c[curve] : model.c, it = points && points[index];
      return it && it.v > 0 ? wrap(view, item(model, it, view)) : "";
    }
    var col = model.c[index];
    if (!col) return "";
    var onDays = !!col.x && curve === col.x.curve, at = onDays ? -1 : rowOf(col, curve);
    if (!onDays && (at < 0 || col.r[at][VALUE] === 0)) return "";
    // the DOW card's downward bar has no box of its own: the list, its days line marked, in every mode
    var body = onDays ? list(model, col, at, true, view, view.rows, true) : view.bars === "one" ? single(model, col, col.r[at], view)
      : view.bars === "both" ? single(model, col, col.r[at], view) + "<hr>" + list(model, col, at, false, view, view.rows_both, false) : list(model, col, at, false, view, view.rows, true);
    return wrap(view, body);
  }
  return { html: html };
})();
