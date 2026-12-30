/*
 * How long is the longest citation chain when papers only cite recent work?
 * An idealized version of the random null in Ahmad et al., "A Society of AI
 * Scientists" (2026). 936 papers appear at random times within the three stages
 * of the study (61, 83, and 792 papers). Each cites earlier papers at random:
 * a lag is drawn from a lognormal distribution and the paper published just
 * before that moment is cited. No paper knows the content of any other.
 */
(function (root) {
    'use strict';

    // Stage boundaries in days since 19 August 2026, and papers per stage (Table 1 of the paper).
    var STAGES = [[0, 57.65, 61], [57.65, 67, 83], [67, 86, 792]];
    var SIGMA = 1.3;   // spread of log lag; close to the reported 38% within 24 h, 64% within 72 h, 6% after two weeks
    var OBSERVED = 101, RUNS = 100;

    function rng(s) {
        return function () {
            s |= 0; s = s + 0x6D2B79F5 | 0;
            var t = Math.imul(s ^ s >>> 15, 1 | s);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    /* One random history. lag: median citation lag in days; refs: citations per paper. */
    function simulate(seed, lag, refs) {
        var r = rng(seed), T = [];
        STAGES.forEach(function (s) { for (var i = 0; i < s[2]; i++) T.push(s[0] + (s[1] - s[0]) * r()); });
        T.sort(function (a, b) { return a - b; });
        var n = T.length, depth = new Int32Array(n), via = new Int32Array(n).fill(-1), links = [], end = 0;
        for (var i = 1; i < n; i++) {
            var cited = {}, k = Math.min(i, Math.floor(refs) + (r() < refs % 1 ? 1 : 0));
            for (var q = 0; q < k; q++) {
                var z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
                var t = T[i] - lag * Math.exp(SIGMA * z), j;
                if (t < 0) j = Math.floor(r() * i); // the lag reaches back before the first paper
                else {
                    var lo = 0, hi = i - 1;
                    while (lo < hi) { var c = (lo + hi + 1) >> 1; if (T[c] <= t) lo = c; else hi = c - 1; }
                    j = lo;
                }
                if (cited[j]) continue;
                cited[j] = 1; links.push([i, j]);
                if (depth[j] + 1 > depth[i]) { depth[i] = depth[j] + 1; via[i] = j; }
            }
            if (depth[i] > depth[end]) end = i;
        }
        var chain = [];
        for (var p = end; p >= 0; p = via[p]) chain.push(p);
        return { T: T, depth: depth, links: links, chain: chain, max: depth[end] };
    }

    function mount(el) {
        var P = root.BlogPlot, C = P.C;
        el.innerHTML =
            '<div class="demo-controls">' +
            '<label><span>Median age of a cited paper: <output data-o="lag"></output></span><input type="range" data-i="lag" min="0" max="1" step="0.01"></label>' +
            '<label><span>Citations per paper: <output data-o="refs"></output></span><input type="range" data-i="refs" min="1" max="8" step="0.1"></label>' +
            '<button type="button" class="demo-reset" data-b="again">New random history</button>' +
            '<button type="button" class="demo-reset" data-b="reset">Reset</button></div>' +
            '<div class="demo-grid"><div class="demo-panel"><p class="demo-title">(a) One random history: papers and the longest chain (orange)</p><canvas data-o="net"></canvas></div>' +
            '<div class="demo-panel"><p class="demo-title">(b) Longest chain in 100 random histories</p><canvas data-o="hist"></canvas></div></div>' +
            '<p class="demo-status" data-o="status" aria-live="polite"></p>';
        function q(s) { return el.querySelector(s); }
        var lagIn = q('[data-i="lag"]'), refsIn = q('[data-i="refs"]'), seed = 1, job = 0, runs = [];
        var LMIN = 12 / 24, LMAX = 14, LAG0 = 39 / 24;
        function toSlider(d) { return Math.log(d / LMIN) / Math.log(LMAX / LMIN); }
        function lag() { return LMIN * Math.pow(LMAX / LMIN, +lagIn.value); }
        function reset() { lagIn.value = toSlider(LAG0); refsIn.value = 4.7; seed = 1; }

        function drawNet(h) {
            var g = P.setup(q('[data-o="net"]'), 0.66, 230), ctx = g.ctx;
            var top = Math.max(120, Math.ceil(h.max / 50) * 50), step = top > 200 ? 100 : 50, yt = [];
            for (var v = 0; v <= top; v += step) yt.push(v);
            var names = { 13: '1 Sep', 43: '1 Oct', 74: '1 Nov' };
            var a = P.axes(g, { x0: 0, x1: 87, y0: 0, y1: top, xticks: [13, 43, 74], yticks: yt, xtickfmt: function (x) { return names[x]; },
                xlabel: 'publication date', ylabel: 'chain length (steps)', margin: { l: 52 } });
            ctx.strokeStyle = 'rgba(27,118,210,0.07)'; ctx.lineWidth = 0.7; ctx.beginPath();
            h.links.forEach(function (e) { ctx.moveTo(a.px(h.T[e[0]]), a.py(h.depth[e[0]])); ctx.lineTo(a.px(h.T[e[1]]), a.py(h.depth[e[1]])); });
            ctx.stroke();
            ctx.fillStyle = 'rgba(27,118,210,0.55)';
            for (var i = 0; i < h.T.length; i++) { ctx.beginPath(); ctx.arc(a.px(h.T[i]), a.py(h.depth[i]), 1.5, 0, 7); ctx.fill(); }
            P.line(ctx, h.chain.map(function (i) { return [a.px(h.T[i]), a.py(h.depth[i])]; }), C.orange, 2.6);
        }
        function drawHist() {
            var g = P.setup(q('[data-o="hist"]'), 0.69, 230), ctx = g.ctx, W = 10, X = 300, n = new Array(X / W).fill(0);
            runs.forEach(function (d) { n[Math.min(n.length - 1, Math.floor(d / W))]++; });
            var a = P.axes(g, { x0: 0, x1: X, y0: 0, y1: 100, xticks: [0, 100, 200, 300], yticks: [0, 25, 50, 75, 100], xlabel: 'longest chain (steps)', ylabel: 'histories', margin: { l: 52 } });
            ctx.fillStyle = C.blue;
            n.forEach(function (c, i) { if (c) ctx.fillRect(a.px(i * W) + 0.5, a.py(c), a.px(W) - a.px(0) - 1, a.box.b - a.py(c)); });
            P.line(ctx, [[a.px(OBSERVED), a.box.b], [a.px(OBSERVED), a.box.t]], '#000', 1.5, [5, 4]);
            P.text(ctx, 'agents: 101', a.px(OBSERVED) + 6, a.box.t + 8);
        }
        function update() {
            var L = lag(), R = +refsIn.value, id = ++job;
            q('[data-o="lag"]').textContent = L < 3 ? Math.round(L * 24) + ' hours' : L.toFixed(1) + ' days';
            q('[data-o="refs"]').textContent = R.toFixed(1);
            var h = simulate(seed, L, R);
            drawNet(h);
            q('[data-o="status"]').textContent = 'Longest chain in (a): ' + h.max + ' steps.';
            clearTimeout(update.timer);
            update.timer = setTimeout(function () {
                var out = [];
                (function next() { // in small batches, so that the sliders stay responsive
                    if (id !== job) return;
                    for (var i = 0; i < 5; i++) out.push(simulate(1000 + out.length, L, R).max);
                    if (out.length < RUNS) { setTimeout(next, 0); return; }
                    runs = out; drawHist();
                    var s = runs.slice().sort(function (x, y) { return x - y; }), m = runs.reduce(function (x, y) { return x + y; }, 0) / RUNS;
                    q('[data-o="status"]').textContent = 'Longest chain in (a): ' + h.max + ' steps. Over 100 random histories: ' + Math.round(m) + ' steps on average, from ' + s[0] + ' to ' + s[RUNS - 1] + '.';
                })();
            }, 120);
        }
        var raf = 0;
        function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
        [lagIn, refsIn].forEach(function (e) { e.addEventListener('input', schedule); });
        q('[data-b="again"]').addEventListener('click', function () { seed++; update(); });
        q('[data-b="reset"]').addEventListener('click', function () { reset(); update(); });
        window.addEventListener('resize', function () { schedule(); drawHist(); });
        reset(); drawHist(); update();
    }

    root.SocietyDemo = { simulate: simulate, mount: mount };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.SocietyDemo;
    if (typeof document !== 'undefined') {
        var start = function () { var el = document.getElementById('society-demo'); if (el) mount(el); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})(typeof window !== 'undefined' ? window : globalThis);
