/*
 * Minimal canvas plotting for the blog demos, following the lab figure guide:
 * Arial text close to caption size, black axes and labels, round tick values,
 * faint dashed grid, landscape panels.
 */
(function (root) {
    'use strict';

    var FONT = 'Arial, Helvetica, sans-serif';
    var C = {
        ink: '#000',
        grid: 'rgba(0,0,0,0.12)',
        purple: '#483e8c',
        blue: '#1b76d2',
        orange: '#dc8969',
        data: 'rgba(0,0,0,0.28)'
    };

    /* Size a canvas to its CSS width with a given aspect (h = w * aspect). */
    function setup(canvas, aspect, minH) {
        var dpr = window.devicePixelRatio || 1;
        var w = canvas.clientWidth || canvas.parentNode.clientWidth || 400;
        var h = Math.max(minH || 0, Math.round(w * aspect));
        canvas.style.height = h + 'px';
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        var ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        return { ctx: ctx, w: w, h: h };
    }

    function fmtTick(v) {
        if (Math.abs(v) < 1e-12) return '0';
        var s = String(+v.toFixed(6));
        return s.replace('-', '\u2212');
    }

    /*
     * Draw axes. opts: {x0,x1,y0,y1, xticks, yticks, xlabel, ylabel, logx,
     * margin:{l,r,t,b}, xtickfmt}. Returns {px, py, box}.
     */
    function axes(g, o) {
        var ctx = g.ctx;
        var m = Object.assign({ l: 46, r: 12, t: 10, b: 40 }, o.margin || {});
        var box = { l: m.l, r: g.w - m.r, t: m.t, b: g.h - m.b };
        var tx = o.logx ? function (v) { return Math.log10(v); } : function (v) { return v; };
        var px = function (x) { return box.l + (tx(x) - tx(o.x0)) / (tx(o.x1) - tx(o.x0)) * (box.r - box.l); };
        var py = function (y) { return box.b - (y - o.y0) / (o.y1 - o.y0) * (box.b - box.t); };

        ctx.save();
        ctx.font = '13px ' + FONT;
        ctx.fillStyle = C.ink;
        ctx.lineWidth = 1;
        // Grid
        ctx.strokeStyle = C.grid;
        ctx.setLineDash([3, 3]);
        (o.yticks || []).forEach(function (v) {
            ctx.beginPath(); ctx.moveTo(box.l, py(v)); ctx.lineTo(box.r, py(v)); ctx.stroke();
        });
        (o.xticks || []).forEach(function (v) {
            ctx.beginPath(); ctx.moveTo(px(v), box.t); ctx.lineTo(px(v), box.b); ctx.stroke();
        });
        ctx.setLineDash([]);
        // Axes (left + bottom)
        ctx.strokeStyle = C.ink;
        ctx.beginPath();
        ctx.moveTo(box.l, box.t); ctx.lineTo(box.l, box.b); ctx.lineTo(box.r, box.b);
        ctx.stroke();
        // Ticks + labels
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        (o.xticks || []).forEach(function (v) {
            ctx.beginPath(); ctx.moveTo(px(v), box.b); ctx.lineTo(px(v), box.b + 4); ctx.stroke();
            ctx.fillText(o.xtickfmt ? o.xtickfmt(v) : fmtTick(v), px(v), box.b + 6);
        });
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        (o.yticks || []).forEach(function (v) {
            ctx.beginPath(); ctx.moveTo(box.l - 4, py(v)); ctx.lineTo(box.l, py(v)); ctx.stroke();
            ctx.fillText(o.ytickfmt ? o.ytickfmt(v) : fmtTick(v), box.l - 7, py(v));
        });
        ctx.font = '14px ' + FONT;
        if (o.xlabel) {
            ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
            ctx.fillText(o.xlabel, (box.l + box.r) / 2, g.h - 2);
        }
        if (o.ylabel) {
            ctx.translate(13, (box.t + box.b) / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(o.ylabel, 0, 0);
        }
        ctx.restore();
        return { px: px, py: py, box: box };
    }

    function line(ctx, pts, color, width, dash) {
        if (!pts.length) return;
        ctx.save();
        ctx.strokeStyle = color; ctx.lineWidth = width || 1.5;
        ctx.setLineDash(dash || []);
        ctx.beginPath();
        pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        ctx.stroke();
        ctx.restore();
    }

    function text(ctx, s, x, y, opts) {
        opts = opts || {};
        ctx.save();
        ctx.font = (opts.size || 13) + 'px ' + FONT;
        ctx.fillStyle = opts.color || C.ink;
        ctx.textAlign = opts.align || 'left';
        ctx.textBaseline = opts.baseline || 'middle';
        ctx.fillText(s, x, y);
        ctx.restore();
    }

    root.BlogPlot = { setup: setup, axes: axes, line: line, text: text, C: C, FONT: FONT };
})(typeof window !== 'undefined' ? window : globalThis);
