/*
 * SINDy in the browser.
 *
 * Simulates Lorenz-63 with RK4, adds Gaussian measurement noise, estimates
 * derivatives by central differences, and runs sequentially thresholded least
 * squares (STLSQ; Brunton, Proctor & Kutz 2016) on a degree-2 polynomial
 * library. The discovered model is then re-integrated from the same initial
 * condition and drawn on top of the true attractor.
 *
 * Mount point: <div id="sindy-demo"></div>. Needs KaTeX (optional: falls back
 * to plain text).
 */
(function (root) {
    'use strict';

    var TERMS = ['1', 'x', 'y', 'z', 'x^2', 'xy', 'xz', 'y^2', 'yz', 'z^2'];
    var VARS = ['x', 'y', 'z'];
    var TRUE_XI = [ // rows: library terms, cols: x', y', z'
        [0, 0, 0],
        [-10, 28, 0],
        [10, -1, 0],
        [0, 0, -8 / 3],
        [0, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
    ];

    function lib(x, y, z) {
        return [1, x, y, z, x * x, x * y, x * z, y * y, y * z, z * z];
    }

    function rhsFromXi(Xi) {
        return function (s) {
            var th = lib(s[0], s[1], s[2]);
            var out = [0, 0, 0];
            for (var k = 0; k < th.length; k++) {
                for (var j = 0; j < 3; j++) out[j] += th[k] * Xi[k][j];
            }
            return out;
        };
    }

    function rk4(f, s0, dt, n) {
        var out = [s0.slice()];
        var s = s0.slice();
        for (var i = 1; i < n; i++) {
            var k1 = f(s);
            var a = [s[0] + 0.5 * dt * k1[0], s[1] + 0.5 * dt * k1[1], s[2] + 0.5 * dt * k1[2]];
            var k2 = f(a);
            var b = [s[0] + 0.5 * dt * k2[0], s[1] + 0.5 * dt * k2[1], s[2] + 0.5 * dt * k2[2]];
            var k3 = f(b);
            var c = [s[0] + dt * k3[0], s[1] + dt * k3[1], s[2] + dt * k3[2]];
            var k4 = f(c);
            for (var j = 0; j < 3; j++) s[j] += dt / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]);
            if (!isFinite(s[0]) || Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2]) > 1e4) break;
            out.push(s.slice());
        }
        return out;
    }

    // Seeded RNG so a given noise level always gives the same data.
    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            var t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function gaussian(rand) {
        var u = 1 - rand(), v = rand();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    // Solve (A^T A) x = A^T b for the columns in `active` (Gaussian elimination).
    function lstsq(Theta, b, active) {
        var m = active.length;
        if (m === 0) return [];
        var M = [], r = [];
        for (var i = 0; i < m; i++) {
            M.push(new Array(m).fill(0));
            r.push(0);
        }
        for (var t = 0; t < Theta.length; t++) {
            var row = Theta[t];
            for (i = 0; i < m; i++) {
                var ai = row[active[i]];
                r[i] += ai * b[t];
                for (var j = i; j < m; j++) M[i][j] += ai * row[active[j]];
            }
        }
        for (i = 0; i < m; i++) for (j = 0; j < i; j++) M[i][j] = M[j][i];
        for (i = 0; i < m; i++) M[i][i] += 1e-9 * (M[i][i] + 1);
        for (var p = 0; p < m; p++) {
            var piv = p;
            for (i = p + 1; i < m; i++) if (Math.abs(M[i][p]) > Math.abs(M[piv][p])) piv = i;
            var tmp = M[p]; M[p] = M[piv]; M[piv] = tmp;
            var tr = r[p]; r[p] = r[piv]; r[piv] = tr;
            for (i = p + 1; i < m; i++) {
                var f = M[i][p] / M[p][p];
                for (j = p; j < m; j++) M[i][j] -= f * M[p][j];
                r[i] -= f * r[p];
            }
        }
        var x = new Array(m).fill(0);
        for (i = m - 1; i >= 0; i--) {
            var s = r[i];
            for (j = i + 1; j < m; j++) s -= M[i][j] * x[j];
            x[i] = s / M[i][i];
        }
        return x;
    }

    function stlsq(Theta, dX, lambda, iters) {
        var K = Theta[0].length;
        var Xi = [];
        for (var k = 0; k < K; k++) Xi.push([0, 0, 0]);
        for (var j = 0; j < 3; j++) {
            var b = dX.map(function (d) { return d[j]; });
            var active = [];
            for (k = 0; k < K; k++) active.push(k);
            var coef = lstsq(Theta, b, active);
            for (var it = 0; it < iters; it++) {
                var next = [];
                for (var a = 0; a < active.length; a++) {
                    if (Math.abs(coef[a]) >= lambda) next.push(active[a]);
                }
                if (next.length === active.length) break;
                active = next;
                coef = lstsq(Theta, b, active);
            }
            for (a = 0; a < active.length; a++) Xi[active[a]][j] = coef[a];
        }
        return Xi;
    }

    var DT = 0.005, N = 4000, S0 = [-8, 8, 27];
    var cleanCache = null;
    function cleanData() {
        if (!cleanCache) cleanCache = rk4(rhsFromXi(TRUE_XI), S0, DT, N);
        return cleanCache;
    }

    /* noisePct: noise std as a percentage of each coordinate's std. */
    function fit(noisePct, lambda) {
        var X = cleanData();
        var n = X.length;
        var sd = [0, 1, 2].map(function (j) {
            var m = 0, v = 0;
            for (var i = 0; i < n; i++) m += X[i][j];
            m /= n;
            for (i = 0; i < n; i++) v += (X[i][j] - m) * (X[i][j] - m);
            return Math.sqrt(v / n);
        });
        var rand = mulberry32(12345);
        var Y = X.map(function (s) {
            return [0, 1, 2].map(function (j) { return s[j] + noisePct / 100 * sd[j] * gaussian(rand); });
        });
        var Theta = [], dX = [];
        for (var i = 1; i < n - 1; i++) {
            Theta.push(lib(Y[i][0], Y[i][1], Y[i][2]));
            dX.push([0, 1, 2].map(function (j) { return (Y[i + 1][j] - Y[i - 1][j]) / (2 * DT); }));
        }
        var Xi = stlsq(Theta, dX, lambda, 10);
        var nnz = 0, err = 0, ref = 0, correct = true;
        for (var k = 0; k < TERMS.length; k++) {
            for (var j = 0; j < 3; j++) {
                if (Xi[k][j] !== 0) nnz++;
                if ((Xi[k][j] !== 0) !== (TRUE_XI[k][j] !== 0)) correct = false;
                err += Math.pow(Xi[k][j] - TRUE_XI[k][j], 2);
                ref += Math.pow(TRUE_XI[k][j], 2);
            }
        }
        return { Xi: Xi, nnz: nnz, relErr: Math.sqrt(err / ref), correct: correct, noisy: Y };
    }

    function fmt(v) {
        var a = Math.abs(v);
        return a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a.toFixed(2);
    }

    function equationTex(Xi, j) {
        var parts = [];
        for (var k = 0; k < TERMS.length; k++) {
            var c = Xi[k][j];
            if (c === 0) continue;
            var term = TERMS[k] === '1' ? '' : TERMS[k];
            var mag = fmt(c);
            var sign = c < 0 ? '-' : '+';
            parts.push({ sign: sign, body: mag + (term ? '\\,' + term : '') });
        }
        var lhs = '\\dot ' + VARS[j] + ' &= ';
        if (!parts.length) return lhs + '0';
        return lhs + parts.map(function (p, i) {
            return (i === 0 ? (p.sign === '-' ? '-' : '') : ' ' + p.sign + ' ') + p.body;
        }).join('');
    }

    /* ───────────── UI ───────────── */
    function mount(el) {
        var P = root.BlogPlot;
        el.classList.add('demo');
        el.innerHTML =
            '<div class="demo-controls">' +
            '  <label><span>Threshold <i>λ</i> = <output data-o="lam"></output></span>' +
            '    <input type="range" data-i="lam" min="-2.5" max="1.3" step="0.05" value="-1" aria-label="Sparsity threshold, log scale"></label>' +
            '  <label><span>Measurement noise = <output data-o="noise"></output> of signal std</span>' +
            '    <input type="range" data-i="noise" min="0" max="5" step="0.1" value="0" aria-label="Noise level in percent"></label>' +
            '  <button type="button" class="demo-reset">Reset</button>' +
            '</div>' +
            '<div class="demo-grid">' +
            '  <div class="demo-panel">' +
            '    <p class="demo-title">(a) discovered equations</p>' +
            '    <div class="demo-eqs" data-o="eqs"></div>' +
            '    <p class="demo-title">(b) coefficient matrix Ξ</p>' +
            '    <div class="demo-matrix" data-o="matrix"></div>' +
            '    <p class="demo-status" data-o="status"></p>' +
            '  </div>' +
            '  <div class="demo-panel">' +
            '    <p class="demo-title">(c) data and re-simulated model</p>' +
            '    <canvas data-o="canvas" aria-label="Noisy Lorenz data in gray and the trajectory of the discovered model in blue, x against z"></canvas>' +
            '  </div>' +
            '</div>' +
            '<div class="demo-panel demo-panel-wide">' +
            '  <p class="demo-title">(d) number of kept terms vs. threshold, at the current noise level</p>' +
            '  <canvas data-o="sweep" aria-label="Number of kept terms as a function of the threshold"></canvas>' +
            '</div>';

        var q = function (s) { return el.querySelector(s); };
        var lamIn = q('[data-i="lam"]'), noiseIn = q('[data-i="noise"]');
        var canvas = q('[data-o="canvas"]'), sweepCanvas = q('[data-o="sweep"]');

        var matrix = q('[data-o="matrix"]');
        var head = '<div class="mx-row mx-head"><span></span>' +
            TERMS.map(function (t) {
                var label = t === '1' ? '1' : t.replace('^2', '<sup>2</sup>');
                return '<span class="mx-term">' + label + '</span>';
            }).join('') + '</div>';
        var rows = VARS.map(function (v, j) {
            var cells = TERMS.map(function (_, k) { return '<span class="mx-cell" data-k="' + k + '" data-j="' + j + '"></span>'; }).join('');
            return '<div class="mx-row"><span class="mx-var">' + v + '′</span>' + cells + '</div>';
        }).join('');
        matrix.innerHTML = head + rows +
            '<div class="mx-key"><span class="mx-sw" style="background:#1b76d2"></span>negative ' +
            '<span class="mx-sw" style="background:#dc8969"></span>positive ' +
            '<span class="mx-sw mx-sw-missed"></span>true term, pruned</div>';
        var cellEls = matrix.querySelectorAll('.mx-cell');

        function drawAttractor(res, sim) {
            var g = P.setup(canvas, 0.78, 220);
            var ax = P.axes(g, {
                x0: -25, x1: 25, y0: 0, y1: 55,
                xticks: [-20, -10, 0, 10, 20], yticks: [0, 10, 20, 30, 40, 50],
                xlabel: 'x', ylabel: 'z', margin: { l: 40, b: 38 }
            });
            var ctx = g.ctx, Y = res.noisy, b = ax.box;
            ctx.save();
            ctx.beginPath(); ctx.rect(b.l, b.t, b.r - b.l, b.b - b.t); ctx.clip();
            ctx.fillStyle = P.C.data;
            for (var i = 0; i < Y.length; i += 2) ctx.fillRect(ax.px(Y[i][0]) - 0.7, ax.py(Y[i][2]) - 0.7, 1.4, 1.4);
            P.line(ctx, sim.map(function (s) { return [ax.px(s[0]), ax.py(s[2])]; }), P.C.blue, 1.4);
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.arc(ax.px(S0[0]), ax.py(S0[2]), 3.5, 0, 2 * Math.PI); ctx.fill();
            ctx.restore();
            P.text(ctx, 'start', ax.px(S0[0]) + 7, ax.py(S0[2]) - 8, { size: 12 });
        }

        var sweepCache = { noise: null, pts: [] };
        function drawSweep(noise, lam) {
            if (sweepCache.noise !== noise) {
                var pts = [];
                for (var e = -2.5; e <= 1.3001; e += 0.1) {
                    var l = Math.pow(10, e);
                    pts.push([l, fit(noise, l).nnz]);
                }
                sweepCache = { noise: noise, pts: pts };
            }
            var g = P.setup(sweepCanvas, 0.26, 150);
            var ax = P.axes(g, {
                x0: Math.pow(10, -2.5), x1: 20, y0: 0, y1: 30, logx: true,
                xticks: [0.01, 0.1, 1, 10], yticks: [0, 10, 20, 30],
                xlabel: 'threshold λ (log scale)', ylabel: 'kept terms', margin: { l: 46, b: 38 }
            });
            var ctx = g.ctx;
            P.line(ctx, [[ax.box.l, ax.py(7)], [ax.box.r, ax.py(7)]], '#000', 1, [5, 4]);
            P.text(ctx, 'true model: 7 terms', ax.box.r - 4, ax.py(7) - 9, { align: 'right', size: 12 });
            P.line(ctx, sweepCache.pts.map(function (p) { return [ax.px(p[0]), ax.py(p[1])]; }), P.C.purple, 2);
            var cur = fit(noise, lam).nnz;
            ctx.fillStyle = P.C.orange; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(ax.px(lam), ax.py(cur), 5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
        }

        function update() {
            var lam = Math.pow(10, +lamIn.value);
            var noise = +noiseIn.value;
            q('[data-o="lam"]').textContent = lam < 1 ? lam.toFixed(lam < 0.1 ? 3 : 2) : lam.toFixed(1);
            q('[data-o="noise"]').textContent = noise.toFixed(1) + '%';
            var res = fit(noise, lam);

            var tex = '\\begin{aligned}' + [0, 1, 2].map(function (j) { return equationTex(res.Xi, j); }).join('\\\\') + '\\end{aligned}';
            var eqs = q('[data-o="eqs"]');
            if (root.katex) root.katex.render(tex, eqs, { throwOnError: false, displayMode: true });
            else eqs.textContent = [0, 1, 2].map(function (j) { return equationTex(res.Xi, j).replace('&', ''); }).join('\n');

            for (var c = 0; c < cellEls.length; c++) {
                var cell = cellEls[c];
                var k = +cell.getAttribute('data-k'), j = +cell.getAttribute('data-j');
                var v = res.Xi[k][j];
                var a = Math.min(1, Math.log10(1 + Math.abs(v)) / Math.log10(29));
                cell.style.background = v === 0 ? '' :
                    (v > 0 ? 'rgba(220,137,105,' : 'rgba(27,118,210,') + (0.25 + 0.75 * a).toFixed(3) + ')';
                cell.classList.toggle('mx-missed', v === 0 && TRUE_XI[k][j] !== 0);
                cell.title = TERMS[k] + ' in ' + VARS[j] + '′: ' + (v === 0 ? '0' : v.toFixed(3));
            }

            var sim = rk4(rhsFromXi(res.Xi), S0, DT, 2400);
            var s = res.nnz + ' of 30 terms kept. ';
            if (res.correct) s += 'The structure matches the Lorenz system; coefficient error ' + (100 * res.relErr).toFixed(1) + '%.';
            else if (res.nnz > 7) s += 'Extra terms are fitting the noise.';
            else s += 'True terms have been pruned.';
            if (sim.length < 2400) s += ' The re-simulated model diverges.';
            q('[data-o="status"]').textContent = s;
            drawAttractor(res, sim);
            drawSweep(noise, lam);
        }

        var raf = 0;
        function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
        lamIn.addEventListener('input', schedule);
        noiseIn.addEventListener('input', schedule);
        q('.demo-reset').addEventListener('click', function () { lamIn.value = -1; noiseIn.value = 0; update(); });
        window.addEventListener('resize', schedule);
        update();
    }

    root.SindyDemo = { fit: fit, stlsq: stlsq, TRUE_XI: TRUE_XI, mount: mount };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.SindyDemo;

    if (typeof document !== 'undefined') {
        var start = function () {
            var el = document.getElementById('sindy-demo');
            if (el) mount(el);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})(typeof window !== 'undefined' ? window : globalThis);
