/*
 * Same RMSE, different scales.
 *
 * A two-scale signal y = slow + fast is reconstructed four ways, each defect
 * tuned so that every reconstruction has exactly the same NRMSE (that of
 * dropping the fast band). We then split truth and prediction into a slow and
 * a fast band with an FFT mask and compute the per-band diagnostics of
 * Bao, Zhang, Gao & Kutz (arXiv:2612.25079):
 *   r_b   = sd(ŷ_b) / sd(y_b)                    amplitude ratio
 *   ρ_b   = corr(y_b, ŷ_b)                        timing / phase agreement
 *   E_b   = <(ŷ_b - y_b)^2> / (var y_b + var ŷ_b + (mean ŷ_b - mean y_b)^2)
 *   BB-CE = mean_b E_b                            (equal band weights)
 *
 * Mount point: <div id="multiscale-demo"></div>.
 */
(function (root) {
    'use strict';

    var N = 1024, CUT = 24; // FFT bin separating slow (< CUT) from fast (>= CUT)
    var SLOW_BINS = [2, 3, 5, 7, 9, 12];
    var FAST_BINS = [48, 61, 75, 90, 110, 133, 160];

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

    // In-place radix-2 FFT. inv=true gives the unnormalized inverse.
    function fft(re, im, inv) {
        var n = re.length, i, j, k;
        for (i = 1, j = 0; i < n; i++) {
            var bit = n >> 1;
            for (; j & bit; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                var t = re[i]; re[i] = re[j]; re[j] = t;
                t = im[i]; im[i] = im[j]; im[j] = t;
            }
        }
        for (var len = 2; len <= n; len <<= 1) {
            var ang = 2 * Math.PI / len * (inv ? 1 : -1);
            var wr = Math.cos(ang), wi = Math.sin(ang);
            for (i = 0; i < n; i += len) {
                var cr = 1, ci = 0;
                for (k = 0; k < len / 2; k++) {
                    var a = i + k, b = a + len / 2;
                    var xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
                    re[b] = re[a] - xr; im[b] = im[a] - xi;
                    re[a] += xr; im[a] += xi;
                    var ncr = cr * wr - ci * wi;
                    ci = cr * wi + ci * wr; cr = ncr;
                }
            }
        }
    }

    // Split x into [slow, fast] with an ideal mask at bin CUT (exact: slow + fast = x).
    function bandSplit(x) {
        var re = Float64Array.from(x), im = new Float64Array(N);
        fft(re, im, false);
        var sr = new Float64Array(N), si = new Float64Array(N);
        for (var k = 0; k < N; k++) {
            var f = Math.min(k, N - k);
            if (f < CUT) { sr[k] = re[k]; si[k] = im[k]; }
        }
        fft(sr, si, true);
        var slow = new Float64Array(N), fast = new Float64Array(N);
        for (var i = 0; i < N; i++) { slow[i] = sr[i] / N; fast[i] = x[i] - slow[i]; }
        return [slow, fast];
    }

    function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
    function variance(a) { var m = mean(a), s = 0; for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return s / a.length; }
    function mse(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += (a[i] - b[i]) * (a[i] - b[i]); return s / a.length; }

    function bandStats(y, yh) {
        var vy = variance(y), vh = variance(yh), my = mean(y), mh = mean(yh);
        var cov = 0;
        for (var i = 0; i < y.length; i++) cov += (y[i] - my) * (yh[i] - mh);
        cov /= y.length;
        var e = mse(y, yh);
        return {
            r: Math.sqrt(vh / vy),
            rho: vh > 1e-14 ? cov / Math.sqrt(vy * vh) : 0,
            E: e / (vy + vh + (mh - my) * (mh - my)),
            nmse: e / vy
        };
    }

    /* Build truth with a given fast-band variance share, then four defects. */
    function build(fastShare) {
        var rand = mulberry32(7);
        var t = [];
        for (var i = 0; i < N; i++) t.push(i / N);
        function comps(bins, decay) {
            return bins.map(function (b, k) {
                return { bin: b, amp: Math.pow(decay, k) * (0.7 + 0.6 * rand()), ph: 2 * Math.PI * rand() };
            });
        }
        var slowC = comps(SLOW_BINS, 0.8), fastC = comps(FAST_BINS, 0.85);
        function synth(cs, phaseShift) {
            var out = new Float64Array(N);
            cs.forEach(function (c) {
                for (var i = 0; i < N; i++) out[i] += c.amp * Math.sin(2 * Math.PI * c.bin * t[i] + c.ph + (phaseShift || 0));
            });
            return out;
        }
        var s = synth(slowC), f = synth(fastC);
        // Rescale so var(slow) = 1 - share, var(fast) = share; total var = 1 (+ orthogonality).
        var ks = Math.sqrt((1 - fastShare) / variance(s)), kf = Math.sqrt(fastShare / variance(f));
        var fShift = synth(fastC, Math.PI / 3); // 60° phase rotation: |e^{iπ/3} - 1| = 1
        var noiseRaw = new Float64Array(N);
        for (i = 0; i < N; i++) {
            s[i] *= ks; f[i] *= kf; fShift[i] *= kf;
            noiseRaw[i] = gaussian(rand);
        }
        var y = new Float64Array(N);
        for (i = 0; i < N; i++) y[i] = s[i] + f[i];
        var target = Math.sqrt(fastShare); // NRMSE of dropping the fast band (var y = 1)
        var vy = variance(y);

        var preds = [];
        // (a) fast band missing
        preds.push({ key: 'a', name: 'Fast band missing', yh: Float64Array.from(s) });
        // (b) slow band damped by alpha, chosen so the error matches
        var alpha = 1 - target * Math.sqrt(vy) / Math.sqrt(variance(s));
        var b = new Float64Array(N);
        for (i = 0; i < N; i++) b[i] = alpha * s[i] + f[i];
        preds.push({ key: 'b', name: 'Slow band damped', yh: b, param: alpha >= 0 ? 'slow × ' + alpha.toFixed(2) : null, valid: alpha >= 0 });
        // (c) fast band rotated by 60°
        var c = new Float64Array(N);
        for (i = 0; i < N; i++) c[i] = s[i] + fShift[i];
        preds.push({ key: 'c', name: 'Fast band mistimed', yh: c, param: 'fast shifted 60°' });
        // (d) white noise, scaled so the realized MSE matches exactly
        var nScale = target * Math.sqrt(vy) / Math.sqrt(mean(noiseRaw.map(function (v) { return v * v; })));
        var d = new Float64Array(N);
        for (i = 0; i < N; i++) d[i] = y[i] + nScale * noiseRaw[i];
        preds.push({ key: 'd', name: 'Noise added', yh: d });

        var yb = bandSplit(y);
        preds.forEach(function (p) {
            var hb = bandSplit(p.yh);
            p.nrmse = Math.sqrt(mse(y, p.yh) / vy);
            p.slow = bandStats(yb[0], hb[0]);
            p.fast = bandStats(yb[1], hb[1]);
            p.bbce = (p.slow.E + p.fast.E) / 2;
            if (p.valid === undefined) p.valid = true;
        });
        return { y: y, preds: preds, target: target };
    }

    /* ───────────── UI ───────────── */
    var LABELS = { a: '(a) fast band missing', b: '(b) slow band damped', c: '(c) fast band mistimed', d: '(d) noise added' };

    function mount(el) {
        var P = root.BlogPlot;
        el.classList.add('demo');
        el.innerHTML =
            '<div class="demo-controls">' +
            '  <label><span>Fast-band share of variance = <output data-o="share"></output></span>' +
            '    <input type="range" data-i="share" min="0.05" max="0.5" step="0.01" value="0.15" aria-label="Fast-band share of variance"></label>' +
            '</div>' +
            '<div class="demo-grid demo-grid-even">' +
            '  <div class="demo-panel"><p class="demo-title">(i) scores at the current setting</p>' +
            '    <canvas data-o="bars" aria-label="Bar chart of NRMSE and BB-CE for the four reconstructions"></canvas></div>' +
            '  <div class="demo-panel"><p class="demo-title">(ii) scores as the fast band gains energy</p>' +
            '    <canvas data-o="sweep" aria-label="NRMSE and BB-CE as a function of the fast-band share of variance"></canvas></div>' +
            '</div>' +
            '<div class="demo-panel demo-panel-wide"><p class="demo-title">(iii) truth (black) and reconstruction (blue), first quarter of the record</p>' +
            '  <div class="ms-series">' +
            ['a', 'b', 'c', 'd'].map(function (k) {
                return '<div><p class="ms-label">' + LABELS[k] + '</p><canvas data-s="' + k + '" aria-hidden="true"></canvas></div>';
            }).join('') +
            '  </div></div>' +
            '<div class="table-wrap"><table class="data demo-table"><thead><tr>' +
            '<th>reconstruction</th><th>NRMSE</th><th>BB-CE</th><th>slow <i>r</i></th><th>slow <i>ρ</i></th><th>fast <i>r</i></th><th>fast <i>ρ</i></th>' +
            '</tr></thead><tbody data-o="tbody"></tbody></table></div>';

        var shareIn = el.querySelector('[data-i="share"]');

        // The sweep does not depend on the slider, so compute it once.
        var sweep = [];
        for (var s = 0.05; s <= 0.5001; s += 0.01) sweep.push({ share: s, preds: build(s).preds });

        function drawBars(res) {
            var g = P.setup(el.querySelector('[data-o="bars"]'), 0.62, 200);
            var ax = P.axes(g, {
                x0: 0, x1: 4, y0: 0, y1: 0.8,
                xticks: [], yticks: [0, 0.2, 0.4, 0.6, 0.8],
                ylabel: 'score', margin: { l: 48, b: 34, t: 26 }
            });
            var ctx = g.ctx, bw = (ax.px(1) - ax.px(0)) * 0.3;
            res.preds.forEach(function (p, i) {
                var cx = ax.px(i + 0.5);
                [[p.nrmse, P.C.purple, -1], [p.bbce, P.C.orange, 0]].forEach(function (b) {
                    var x = cx + b[2] * bw, y = ax.py(Math.min(b[0], 0.8));
                    ctx.fillStyle = b[1];
                    ctx.fillRect(x, y, bw, ax.box.b - y);
                    ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
                    ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, ax.box.b - y - 1);
                    P.text(ctx, b[0].toFixed(2), x + bw / 2, y - 8, { align: 'center', size: 12 });
                });
                P.text(ctx, '(' + p.key + ')', cx, ax.box.b + 14, { align: 'center' });
            });
            var lx = ax.box.l + 8;
            ctx.fillStyle = P.C.purple; ctx.fillRect(lx, 6, 12, 12); ctx.strokeRect(lx + 0.5, 6.5, 11, 11);
            P.text(ctx, 'NRMSE', lx + 17, 12);
            ctx.fillStyle = P.C.orange; ctx.fillRect(lx + 78, 6, 12, 12); ctx.strokeRect(lx + 78.5, 6.5, 11, 11);
            P.text(ctx, 'BB-CE', lx + 95, 12);
        }

        function drawSweep(share) {
            var g = P.setup(el.querySelector('[data-o="sweep"]'), 0.62, 200);
            var ax = P.axes(g, {
                x0: 0.05, x1: 0.5, y0: 0, y1: 0.8,
                xticks: [0.1, 0.2, 0.3, 0.4, 0.5], yticks: [0, 0.2, 0.4, 0.6, 0.8],
                xtickfmt: function (v) { return Math.round(v * 100) + '%'; },
                xlabel: 'fast-band share of variance', ylabel: 'score', margin: { l: 48, b: 38, t: 26, r: 30 }
            });
            var ctx = g.ctx;
            P.line(ctx, [[ax.px(share), ax.box.t], [ax.px(share), ax.box.b]], '#000', 1, [4, 4]);
            P.line(ctx, sweep.map(function (d) { return [ax.px(d.share), ax.py(d.preds[0].nrmse)]; }), P.C.purple, 2.2);
            var dashes = { a: [], b: [6, 3], c: [2, 3], d: [8, 3, 2, 3] };
            var ends = [];
            ['a', 'b', 'c', 'd'].forEach(function (k, i) {
                var pts = sweep.filter(function (d) { return d.preds[i].valid; })
                    .map(function (d) { return [ax.px(d.share), ax.py(d.preds[i].bbce)]; });
                P.line(ctx, pts, P.C.orange, 2, dashes[k]);
                var last = pts[pts.length - 1];
                ends.push({ k: k, x: last[0], y: last[1] });
            });
            // Direct labels at the line ends, nudged apart so they never overlap.
            ends.sort(function (u, v) { return u.y - v.y; });
            for (var e = 1; e < ends.length; e++) ends[e].y = Math.max(ends[e].y, ends[e - 1].y + 13);
            ends.forEach(function (o) { P.text(ctx, '(' + o.k + ')', o.x + 4, o.y, { size: 12 }); });
            P.text(ctx, 'NRMSE, all four', ax.px(0.2), ax.py(0.62), { color: P.C.purple, size: 12 });
            P.text(ctx, 'BB-CE', ax.px(0.4), ax.py(0.08), { color: '#000', size: 12 });
        }

        function drawSeries(res) {
            res.preds.forEach(function (p) {
                var g = P.setup(el.querySelector('[data-s="' + p.key + '"]'), 0.42, 80);
                var n = N / 4, amp = 0;
                for (var i = 0; i < n; i++) amp = Math.max(amp, Math.abs(res.y[i]), Math.abs(p.yh[i]));
                var X = function (i) { return 2 + i / (n - 1) * (g.w - 4); };
                var Y = function (v) { return g.h / 2 - v / amp * (g.h / 2 - 3); };
                var t = [], r = [];
                for (i = 0; i < n; i++) { t.push([X(i), Y(res.y[i])]); r.push([X(i), Y(p.yh[i])]); }
                P.line(g.ctx, t, '#000', 1.2);
                P.line(g.ctx, r, P.C.blue, 1.2);
            });
        }

        function drawTable(res) {
            el.querySelector('[data-o="tbody"]').innerHTML = res.preds.map(function (p) {
                return '<tr><td>' + LABELS[p.key] + '</td><td>' + p.nrmse.toFixed(2) + '</td><td>' + p.bbce.toFixed(2) +
                    '</td><td>' + p.slow.r.toFixed(2) + '</td><td>' + p.slow.rho.toFixed(2) +
                    '</td><td>' + p.fast.r.toFixed(2) + '</td><td>' + p.fast.rho.toFixed(2) + '</td></tr>';
            }).join('');
        }

        function update() {
            var share = +shareIn.value;
            el.querySelector('[data-o="share"]').textContent = Math.round(share * 100) + '%';
            var res = build(share);
            drawBars(res);
            drawSweep(share);
            drawSeries(res);
            drawTable(res);
        }
        var raf = 0;
        function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
        shareIn.addEventListener('input', schedule);
        window.addEventListener('resize', schedule);
        update();
    }

    root.MultiscaleDemo = { build: build, bandSplit: bandSplit, mount: mount };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.MultiscaleDemo;

    if (typeof document !== 'undefined') {
        var start = function () {
            var el = document.getElementById('multiscale-demo');
            if (el) mount(el);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})(typeof window !== 'undefined' ? window : globalThis);
