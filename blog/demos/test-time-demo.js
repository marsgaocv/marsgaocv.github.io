/*
 * Learning at test time, on a toy system.
 *
 * A model is trained on a damped oscillator with natural frequency w = 1 and
 * damping ratio z = 0.05:
 *   x'' + 2 z w x' + w^2 x = 0,   x(0) = 1, x'(0) = 0.
 * At deployment the system has a different frequency (slider). The fixed
 * model keeps the training parameters. The adapted model sees n noisy
 * readings in the first TW time units and re-estimates (w, z) by maximum a
 * posteriori fitting, with a Gaussian prior centered on the training values
 * (so n = 0 returns the fixed model). Both then forecast past the window.
 *
 * Mount point: <div id="tta-demo"></div>.
 */
(function (root) {
    'use strict';

    var W0 = 1, Z0 = 0.05;      // training system
    var ZT = 0.05;              // test-system damping (unknown to the model)
    var SIG = 0.05;             // measurement noise
    var TW = 8, T1 = 40;        // test-time window and forecast horizon
    var PRIOR_W = 0.4, PRIOR_Z = 0.05;

    function traj(t, w, z) {
        var wd = w * Math.sqrt(1 - z * z);
        return Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t));
    }

    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            var t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function gaussian(r) {
        var u = 1 - r(), v = r();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    /* n readings spread over the window, with seeded jitter and noise. */
    function observe(w, n) {
        var r = mulberry32(11), o = [];
        for (var k = 0; k < n; k++) {
            var t = (k + 0.2 + 0.6 * r()) * TW / n;
            o.push([t, traj(t, w, ZT) + SIG * gaussian(r)]);
        }
        return o;
    }

    function loss(o, w, z) {
        var s = 0;
        for (var i = 0; i < o.length; i++) {
            var d = traj(o[i][0], w, z) - o[i][1];
            s += d * d;
        }
        return s / (SIG * SIG) + Math.pow((w - W0) / PRIOR_W, 2) + Math.pow((z - Z0) / PRIOR_Z, 2);
    }

    /* Global grid search, then a local refinement. */
    function fit(o) {
        var best = [W0, Z0], bl = loss(o, W0, Z0);
        function scan(w0, w1, dw, z0, z1, dz) {
            for (var w = w0; w <= w1 + 1e-9; w += dw)
                for (var z = Math.max(0, z0); z <= z1 + 1e-9; z += dz) {
                    var l = loss(o, w, z);
                    if (l < bl) { bl = l; best = [w, z]; }
                }
        }
        if (!o.length) return best;
        scan(0.3, 2.6, 0.02, 0, 0.3, 0.01);
        var c = best.slice();
        scan(c[0] - 0.02, c[0] + 0.02, 0.002, c[1] - 0.01, c[1] + 0.01, 0.001);
        return best;
    }

    /* Root-mean-square forecast error past the window, in units of x(0). */
    function forecastErr(w, p) {
        var s = 0, m = 0;
        for (var t = TW; t <= T1; t += 0.05) {
            var d = traj(t, p[0], p[1]) - traj(t, w, ZT);
            s += d * d; m++;
        }
        return Math.sqrt(s / m);
    }

    function mount(el) {
        var P = root.BlogPlot, C = P.C;
        el.innerHTML =
            '<div class="demo-controls">' +
            '  <label><span>Test-system frequency \u03c9 = <output data-o="w"></output> (training: 1.00)</span>' +
            '    <input type="range" data-i="w" min="0.5" max="2" step="0.05" value="1.4" aria-label="Test-system frequency"></label>' +
            '  <label><span>Test-time readings n = <output data-o="n"></output></span>' +
            '    <input type="range" data-i="n" min="0" max="12" step="1" value="5" aria-label="Number of test-time readings"></label>' +
            '</div>' +
            '<div class="demo-panel"><p class="demo-title">(a) the new system (black), its readings (dots), the fixed model (orange) and the adapted model (blue)</p>' +
            '  <canvas data-o="traj" aria-label="Trajectories of the test system, the fixed model and the adapted model"></canvas></div>' +
            '<div class="demo-grid demo-grid-even" style="margin-top:0.75rem">' +
            '  <div class="demo-panel"><p class="demo-title">(b) forecast error after the window, across shifts</p>' +
            '    <canvas data-o="sweep" aria-label="Forecast error of the fixed and adapted models as the test frequency changes"></canvas></div>' +
            '  <div class="demo-panel"><p class="demo-title">(c) forecast error as readings are added</p>' +
            '    <canvas data-o="nsweep" aria-label="Forecast error of the adapted model as the number of readings grows"></canvas></div>' +
            '</div>' +
            '<p class="demo-status" data-o="status"></p>';

        var wIn = el.querySelector('[data-i="w"]'), nIn = el.querySelector('[data-i="n"]');
        var cTraj = el.querySelector('[data-o="traj"]');
        var cSweep = el.querySelector('[data-o="sweep"]');
        var cN = el.querySelector('[data-o="nsweep"]');
        var sweepCache = {};

        function sweep(n) {
            if (sweepCache[n]) return sweepCache[n];
            var out = [];
            for (var w = 0.5; w <= 2.0001; w += 0.05) {
                out.push([w, forecastErr(w, [W0, Z0]), forecastErr(w, fit(observe(w, n)))]);
            }
            return (sweepCache[n] = out);
        }

        function render() {
            var w = +wIn.value, n = +nIn.value;
            el.querySelector('[data-o="w"]').textContent = w.toFixed(2);
            el.querySelector('[data-o="n"]').textContent = n;
            var o = observe(w, n), p = fit(o);
            var eFix = forecastErr(w, [W0, Z0]), eAd = forecastErr(w, p);

            // (a) trajectories
            var g = P.setup(cTraj, 0.3, 190);
            var ax = P.axes(g, {
                x0: 0, x1: T1, y0: -1, y1: 1,
                xticks: [0, 10, 20, 30, 40], yticks: [-1, 0, 1],
                xlabel: 'time', ylabel: 'x', margin: { l: 40, b: 38 }
            });
            var ctx = g.ctx, b = ax.box;
            ctx.save();
            ctx.fillStyle = 'rgba(72,62,140,0.08)';
            ctx.fillRect(ax.px(0), b.t, ax.px(TW) - ax.px(0), b.b - b.t);
            ctx.restore();
            P.text(ctx, 'test-time window', ax.px(TW / 2), b.t + 9, { size: 12, align: 'center' });
            function curve(wv, zv) {
                var pts = [];
                for (var t = 0; t <= T1; t += 0.05) pts.push([ax.px(t), ax.py(traj(t, wv, zv))]);
                return pts;
            }
            P.line(ctx, curve(w, ZT), C.ink, 1.6);
            P.line(ctx, curve(W0, Z0), C.orange, 1.8, [6, 4]);
            if (n > 0) P.line(ctx, curve(p[0], p[1]), C.blue, 1.8);
            ctx.save();
            ctx.fillStyle = '#fff'; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.3;
            o.forEach(function (q) {
                ctx.beginPath(); ctx.arc(ax.px(q[0]), ax.py(q[1]), 3.6, 0, 2 * Math.PI);
                ctx.fill(); ctx.stroke();
            });
            ctx.restore();

            // (b) error across shifts
            var sw = sweep(n);
            var ymax = 0.6;
            var g2 = P.setup(cSweep, 0.62, 170);
            var a2 = P.axes(g2, {
                x0: 0.5, x1: 2, y0: 0, y1: ymax,
                xticks: [0.5, 1, 1.5, 2], yticks: [0, 0.2, 0.4, 0.6],
                xlabel: 'test-system frequency \u03c9', ylabel: 'forecast error', margin: { l: 44, b: 38 }
            });
            var c2 = g2.ctx;
            P.line(c2, [[a2.px(w), a2.box.t], [a2.px(w), a2.box.b]], 'rgba(0,0,0,0.35)', 1, [2, 3]);
            P.line(c2, sw.map(function (s) { return [a2.px(s[0]), a2.py(Math.min(ymax, s[1]))]; }), C.orange, 1.8, [6, 4]);
            P.line(c2, sw.map(function (s) { return [a2.px(s[0]), a2.py(Math.min(ymax, s[2]))]; }), C.blue, 1.8);
            P.text(c2, 'training system', a2.px(1) + 4, a2.box.t + 8, { size: 12 });
            P.line(c2, [[a2.px(1), a2.box.t], [a2.px(1), a2.box.b]], 'rgba(0,0,0,0.6)', 1);

            // (c) error vs number of readings at the current shift
            var ns = [];
            for (var k = 0; k <= 12; k++) ns.push([k, forecastErr(w, fit(observe(w, k)))]);
            var g3 = P.setup(cN, 0.62, 170);
            var a3 = P.axes(g3, {
                x0: 0, x1: 12, y0: 0, y1: ymax,
                xticks: [0, 3, 6, 9, 12], yticks: [0, 0.2, 0.4, 0.6],
                xlabel: 'test-time readings n', ylabel: 'forecast error', margin: { l: 44, b: 38 }
            });
            var c3 = g3.ctx;
            P.line(c3, [[a3.px(0), a3.py(Math.min(ymax, eFix))], [a3.px(12), a3.py(Math.min(ymax, eFix))]], C.orange, 1.8, [6, 4]);
            P.line(c3, ns.map(function (s) { return [a3.px(s[0]), a3.py(Math.min(ymax, s[1]))]; }), C.blue, 1.8);
            c3.save();
            c3.fillStyle = C.blue;
            ns.forEach(function (s) {
                c3.beginPath(); c3.arc(a3.px(s[0]), a3.py(Math.min(ymax, s[1])), s[0] === n ? 4.5 : 2.2, 0, 2 * Math.PI); c3.fill();
            });
            c3.restore();

            el.querySelector('[data-o="status"]').textContent = n === 0
                ? 'With no readings, the adapted model is the training model. Forecast error after the window: ' + eFix.toFixed(2) + '.'
                : 'Estimated \u03c9 = ' + p[0].toFixed(2) + ' (true ' + w.toFixed(2) + '). Forecast error after the window: fixed model ' +
                  eFix.toFixed(2) + ', adapted model ' + eAd.toFixed(2) + '.';
        }

        var pending = false;
        function schedule() {
            if (pending) return;
            pending = true;
            requestAnimationFrame(function () { pending = false; render(); });
        }
        wIn.addEventListener('input', schedule);
        nIn.addEventListener('input', schedule);
        window.addEventListener('resize', schedule);
        render();
    }

    function start() {
        var el = document.getElementById('tta-demo');
        if (el && root.BlogPlot) mount(el);
    }
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})(typeof window !== 'undefined' ? window : globalThis);
