/*
 * Replica exchange with noisy energies, in the browser.
 *
 * Follows the first simulation of Deng, Feng, Gao, Liang & Lin (ICML 2020,
 * Section 5.1): the target is 0.4 N(-3, 0.7^2) + 0.6 N(2, 0.5^2), a low- and a
 * high-temperature Langevin chain (tau = 1 and 10, step size 0.03) run for
 * 100,000 iterations, and only noisy energies U + N(0, sigma^2) are available
 * for the swaps. The swap rate is
 *   S = exp( d (U1 - U2 - d * s2 / F) ),   d = 1/tau1 - 1/tau2,
 * where s2 is the running estimate of sigma^2 (10 energies every 100
 * iterations, averaged with weight 1/m) and F is the correction factor.
 * F = Infinity is the naive swap. Gradients are exact here, so every
 * difference between the methods comes from the swaps.
 *
 * Mount point: <div id="replica-demo"></div>. Needs plot.js.
 */
(function (root) {
    'use strict';

    var T1 = 1, T2 = 10, ETA = 0.03, D = 1 / T1 - 1 / T2, STEPS = 100000;
    var W = [0.4, 0.6], M = [-3, 2], S = [0.7, 0.5];
    var LO = -6, HI = 5, BINS = 55;

    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            var t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function normals(rand) {
        var spare = null;
        return function () {
            if (spare !== null) { var s = spare; spare = null; return s; }
            var r = Math.sqrt(-2 * Math.log(1 - rand())), a = 2 * Math.PI * rand();
            spare = r * Math.sin(a);
            return r * Math.cos(a);
        };
    }
    function density(x) {
        var p = 0;
        for (var i = 0; i < 2; i++) { var z = (x - M[i]) / S[i]; p += W[i] / S[i] * Math.exp(-0.5 * z * z); }
        return p / Math.sqrt(2 * Math.PI);
    }
    // Energy and gradient, computed in log space so the tails stay finite.
    var out = [0, 0];
    function energy(x) {
        var za = (x - M[0]) / S[0], zb = (x - M[1]) / S[1];
        var la = Math.log(W[0] / S[0]) - 0.5 * za * za, lb = Math.log(W[1] / S[1]) - 0.5 * zb * zb;
        var m = Math.max(la, lb), ea = Math.exp(la - m), eb = Math.exp(lb - m);
        out[0] = -(m + Math.log(ea + eb));
        out[1] = (ea * za / S[0] + eb * zb / S[1]) / (ea + eb);
        return out;
    }

    /* mode: 'single' (one chain, no swaps) or 'swap'. Returns the histogram of the cold chain. */
    function run(sigma, F, mode, seed) {
        var rand = mulberry32(seed || 1), gauss = normals(rand);
        var a = 2, b = 2, na = Math.sqrt(2 * ETA * T1), nb = Math.sqrt(2 * ETA * T2);
        var hist = new Float64Array(BINS), s2 = 0, m = 0, swaps = 0, left = 0, k, i, trace = [];
        for (k = 0; k < STEPS; k++) {
            a += -ETA * energy(a)[1] + na * gauss();
            if (mode !== 'single') {
                b += -ETA * energy(b)[1] + nb * gauss();
                if (k % 100 === 0) { // stochastic approximation of the energy variance
                    var e = [], mu = 0, v = 0;
                    for (i = 0; i < 10; i++) { e.push(sigma * gauss()); mu += e[i] / 10; }
                    for (i = 0; i < 10; i++) v += (e[i] - mu) * (e[i] - mu) / 9;
                    m++; s2 += (v - s2) / m;
                }
                var ua = energy(a)[0] + sigma * gauss(), ub = energy(b)[0] + sigma * gauss();
                if (Math.log(1 - rand()) < D * (ua - ub - D * s2 / F)) { var t = a; a = b; b = t; swaps++; }
            }
            var j = Math.floor((a - LO) / (HI - LO) * BINS);
            if (j >= 0 && j < BINS) hist[j]++;
            if (a < -0.4) left++;
            if (k % 1000 === 999) trace.push(left / (k + 1));
        }
        var tv = 0, w = (HI - LO) / BINS;
        for (i = 0; i < BINS; i++) {
            hist[i] /= STEPS;
            tv += Math.abs(hist[i] - truthBins()[i]) / 2;
            hist[i] /= w;
        }
        return { hist: hist, rate: swaps / STEPS, left: left / STEPS, tv: tv, trace: trace, s2: s2 };
    }
    var tb = null;
    function truthBins() {
        if (tb) return tb;
        tb = [];
        for (var i = 0; i < BINS; i++) {
            var s = 0, w = (HI - LO) / BINS;
            for (var q = 0; q < 20; q++) s += density(LO + (i + (q + 0.5) / 20) * w) * w / 20;
            tb.push(s);
        }
        return tb;
    }

    /* ───────────── UI ───────────── */
    var FS = [1, 1.5, 2, 3, 4, 8, Infinity], SEEDS = 6;
    function fmtF(F) { return F === Infinity ? '\u221e' : String(F); }

    function mount(el) {
        var P = root.BlogPlot;
        el.classList.add('demo');
        el.innerHTML =
            '<div class="demo-controls">' +
            '  <label><span>Energy noise <i>\u03c3</i> = <output data-o="sigma"></output></span>' +
            '    <input type="range" data-i="sigma" min="0" max="6" step="0.5" value="2" aria-label="Standard deviation of the energy noise"></label>' +
            '  <label><span>Correction factor <i>F</i> = <output data-o="F"></output></span>' +
            '    <input type="range" data-i="F" min="0" max="6" step="1" value="0" aria-label="Correction factor, from 1 (full correction) to infinity (no correction)"></label>' +
            '  <button type="button" class="demo-reset">Reset</button>' +
            '</div>' +
            '<div class="demo-grid demo-grid-even">' +
            '  <div class="demo-panel"><p class="demo-title">(a) samples of the low-temperature chain</p>' +
            '    <canvas data-o="hist" aria-label="Density of samples for one chain, naive swaps and corrected swaps against the target"></canvas></div>' +
            '  <div class="demo-panel"><p class="demo-title">(b) share of samples in the left mode</p>' +
            '    <canvas data-o="trace" aria-label="Running share of samples in the left mode over 100,000 iterations"></canvas></div>' +
            '</div>' +
            '<div class="demo-panel demo-panel-wide"><p class="demo-title">(c) error vs. correction factor at the current noise, mean and range of ' + SEEDS + ' runs</p>' +
            '  <canvas data-o="sweep" aria-label="Total variation error as a function of the correction factor, with swap rates"></canvas></div>' +
            '<p class="demo-status" data-o="status"></p>';
        var q = function (s) { return el.querySelector(s); };
        var sigIn = q('[data-i="sigma"]'), fIn = q('[data-i="F"]');
        var single = run(0, 1, 'single', 1), cache = {}, sweeps = {}, job = 0;
        function get(sigma, F) {
            var k = sigma + '|' + F;
            return cache[k] || (cache[k] = run(sigma, F, 'swap', 1));
        }

        function legend(ctx, items, x, y) {
            items.forEach(function (it, i) {
                P.line(ctx, [[x, y + 16 * i], [x + 18, y + 16 * i]], it[1], 2.2, it[2]);
                P.text(ctx, it[0], x + 23, y + 16 * i, { size: 12 });
            });
        }
        function drawHist(ours, naive) {
            var g = P.setup(q('[data-o="hist"]'), 0.68, 220);
            var ax = P.axes(g, { x0: LO, x1: HI, y0: 0, y1: 0.8, xticks: [-6, -4, -2, 0, 2, 4], yticks: [0, 0.2, 0.4, 0.6, 0.8],
                xlabel: 'x', ylabel: 'density', margin: { l: 48, b: 38 } });
            function curve(h) {
                return Array.prototype.map.call(h, function (v, i) { return [ax.px(LO + (i + 0.5) * (HI - LO) / BINS), ax.py(Math.min(v, 0.8))]; });
            }
            var ctx = g.ctx, t = curve(truthBins().map(function (v) { return v * BINS / (HI - LO); }));
            ctx.beginPath(); ctx.moveTo(t[0][0], ax.box.b);
            t.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
            ctx.lineTo(t[t.length - 1][0], ax.box.b); ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.fill();
            P.line(ctx, curve(single.hist), P.C.purple, 1.6, [2, 3]);
            P.line(ctx, curve(naive.hist), P.C.orange, 2, [7, 3]);
            P.line(ctx, curve(ours.hist), P.C.blue, 2.2);
            legend(ctx, [['target', 'rgba(0,0,0,0.3)'], ['one chain', P.C.purple, [2, 3]], ['naive swaps', P.C.orange, [7, 3]], ['corrected', P.C.blue]], ax.box.l + 8, ax.box.t + 8);
        }
        function drawTrace(ours, naive) {
            var g = P.setup(q('[data-o="trace"]'), 0.68, 220);
            var ax = P.axes(g, { x0: 0, x1: 100, y0: 0, y1: 0.8, xticks: [0, 25, 50, 75, 100], yticks: [0, 0.2, 0.4, 0.6, 0.8],
                xlabel: 'iterations (thousands)', ylabel: 'share', margin: { l: 48, b: 38, r: 16 } });
            function curve(r) { return r.trace.map(function (v, i) { return [ax.px(i + 1), ax.py(Math.min(v, 0.8))]; }); }
            P.line(g.ctx, [[ax.box.l, ax.py(0.4)], [ax.box.r, ax.py(0.4)]], '#000', 1);
            P.text(g.ctx, 'target: 0.4', ax.box.r - 2, ax.py(0.4) + 10, { size: 12, align: 'right' });
            P.line(g.ctx, curve(single), P.C.purple, 1.6, [2, 3]);
            P.line(g.ctx, curve(naive), P.C.orange, 2, [7, 3]);
            P.line(g.ctx, curve(ours), P.C.blue, 2.2);
        }
        function drawSweep(sigma, fi) {
            var g = P.setup(q('[data-o="sweep"]'), 0.3, 190);
            var ax = P.axes(g, { x0: -0.4, x1: 6.4, y0: 0, y1: 0.4, xticks: [0, 1, 2, 3, 4, 5, 6], yticks: [0, 0.1, 0.2, 0.3, 0.4],
                xtickfmt: function (i) { return i === 6 ? '\u221e (naive)' : fmtF(FS[i]); },
                xlabel: 'correction factor F', ylabel: 'error', margin: { l: 48, b: 40, t: 26 } });
            var ctx = g.ctx, pts = sweeps[sigma] || [];
            if (g.w > 480) P.text(ctx, 'swap rate', 0, 10, { size: 12 });
            pts.forEach(function (p, i) {
                P.line(ctx, [[ax.px(i), ax.py(Math.min(0.4, p.hi))], [ax.px(i), ax.py(p.lo)]], P.C.purple, 1.4);
                P.text(ctx, p.rate < 0.001 ? '<0.1%' : (100 * p.rate).toFixed(p.rate < 0.1 ? 1 : 0) + '%', ax.px(i), 10, { size: 12, align: 'center' });
            });
            P.line(ctx, pts.map(function (p, i) { return [ax.px(i), ax.py(p.tv)]; }), P.C.purple, 2);
            pts.forEach(function (p, i) {
                ctx.fillStyle = i === fi ? P.C.orange : P.C.purple; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.arc(ax.px(i), ax.py(p.tv), i === fi ? 5.5 : 3.5, 0, 7); ctx.fill(); ctx.stroke();
            });
        }
        // The sweep needs 42 runs, so it is filled in one correction factor at a time.
        function fillSweep(sigma) {
            var id = ++job, pts = sweeps[sigma] || (sweeps[sigma] = []);
            (function next() {
                if (id !== job || pts.length === FS.length) return;
                var tv = 0, rate = 0, lo = 1, hi = 0;
                for (var s = 1; s <= SEEDS; s++) {
                    var r = run(sigma, FS[pts.length], 'swap', s);
                    tv += r.tv / SEEDS; rate += r.rate / SEEDS; lo = Math.min(lo, r.tv); hi = Math.max(hi, r.tv);
                }
                pts.push({ tv: tv, rate: rate, lo: lo, hi: hi });
                drawSweep(sigma, +fIn.value);
                setTimeout(next, 0);
            })();
        }
        function update() {
            var sigma = +sigIn.value, fi = +fIn.value, F = FS[fi];
            q('[data-o="sigma"]').textContent = sigma.toFixed(1);
            q('[data-o="F"]').textContent = fmtF(F) + (F === 1 ? ' (full correction)' : F === Infinity ? ' (no correction)' : '');
            var ours = get(sigma, F), naive = get(sigma, Infinity);
            drawHist(ours, naive); drawTrace(ours, naive); drawSweep(sigma, fi);
            q('[data-o="status"]').textContent = 'Error in this run (total variation distance to the target): one chain ' + single.tv.toFixed(2) +
                ', naive swaps ' + naive.tv.toFixed(2) + ', corrected swaps ' + ours.tv.toFixed(2) + '. The corrected chains swap in ' +
                (100 * ours.rate).toFixed(ours.rate < 0.1 ? 2 : 0) + '% of iterations.';
            clearTimeout(update.timer);
            update.timer = setTimeout(function () { fillSweep(sigma); }, 120);
        }
        var raf = 0;
        function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
        sigIn.addEventListener('input', schedule);
        fIn.addEventListener('input', schedule);
        q('.demo-reset').addEventListener('click', function () { sigIn.value = 2; fIn.value = 0; update(); });
        window.addEventListener('resize', schedule);
        update();
    }

    root.ReplicaDemo = { run: run, density: density, mount: mount };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.ReplicaDemo;

    if (typeof document !== 'undefined') {
        var start = function () {
            var el = document.getElementById('replica-demo');
            if (el) mount(el);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})(typeof window !== 'undefined' ? window : globalThis);
