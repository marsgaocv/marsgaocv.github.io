/*
 * Roto-scale-translation equivariance under input deformation, in the browser.
 *
 * Implements the first (lifting) layer of the RST-CNN of Gao, Lin & Zhu
 * (TMLR 2022), Equation 6, with random filters:
 *   x1(u, t, a) = relu( sum_u' x0(u + u') 2^(-2a) W(2^(-a) R_(-t) u') ),
 * where W is expanded in the first K Fourier-Bessel modes of the unit disk
 * (Dirichlet Laplacian, sorted by eigenvalue) with standard normal coefficients.
 * The input is a digit drawn from a formula, so it can be rotated, rescaled and
 * deformed without interpolation: every error left comes from the deformation
 * and from summing the filter on a pixel grid.
 *
 * Mount point: <div id="rst-demo"></div>. Needs plot.js.
 */
(function (root) {
    'use strict';

    var N = 56, H = 2 / N, R0 = 0.26;          // image grid on [-1, 1]^2, filter radius at scale 0
    var NT = 24, NA = 9, A0 = -1, DA = 0.25;   // rotations (15 degrees apart) and scales of the feature map

    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            var t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    /* ───────────── Fourier-Bessel basis ───────────── */
    function besselJ(m, x) { // integral form, midpoint rule (spectrally accurate for a periodic integrand)
        var s = 0, n = 60;
        for (var i = 0; i < n; i++) { var t = Math.PI * (i + 0.5) / n; s += Math.cos(m * t - x * Math.sin(t)); }
        return s / n;
    }
    var MODES = (function () { // {m, j, trig}: J_m(j r) cos(m phi) or sin(m phi), sorted by j
        var out = [];
        for (var m = 0; m <= 16; m++) {
            for (var x = m + 0.5, f = besselJ(m, x); x < 17; x += 0.1) {
                var g = besselJ(m, x + 0.1);
                if (f * g < 0) {
                    var lo = x, hi = x + 0.1;
                    for (var k = 0; k < 40; k++) { var c = (lo + hi) / 2; if (besselJ(m, c) * f > 0) lo = c; else hi = c; }
                    out.push({ m: m, j: lo, trig: 0 });
                    if (m) out.push({ m: m, j: lo, trig: 1 });
                }
                f = g;
            }
        }
        out.sort(function (a, b) { return a.j - b.j || a.trig - b.trig; });
        var NR = 256;
        out = out.slice(0, 60);
        out.forEach(function (q) { // radial table and unit L2 norm on the disk
            var tab = new Float64Array(NR + 2), s = 0;
            for (var i = 0; i <= NR; i++) { tab[i] = besselJ(q.m, q.j * i / NR); s += tab[i] * tab[i] * (i / NR) / NR; }
            var c = 1 / Math.sqrt(s * (q.m ? Math.PI : 2 * Math.PI));
            for (i = 0; i <= NR; i++) tab[i] *= c;
            q.tab = tab; q.NR = NR;
        });
        return out;
    })();
    function makeFilter(seed) { // coefficients for all modes; the first K are used
        var r = mulberry32(seed), a = [];
        for (var i = 0; i < MODES.length; i++) a.push(Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));
        return a;
    }
    function evalFilter(a, K, x, y) { // W on the unit disk
        var r = Math.hypot(x, y);
        if (r >= 1) return 0;
        var phi = Math.atan2(y, x), s = 0;
        for (var k = 0; k < K; k++) {
            var q = MODES[k], p = r * q.NR, i = Math.floor(p), f = p - i;
            s += a[k] * (q.tab[i] * (1 - f) + q.tab[i + 1] * f) * (q.m ? (q.trig ? Math.sin(q.m * phi) : Math.cos(q.m * phi)) : 1);
        }
        return s;
    }
    /* Taps of the filter rotated by t and rescaled by 2^a, sampled on the pixel grid. */
    function taps(a, K, t, al) {
        var sc = Math.pow(2, al) * R0, n = Math.floor(sc / H), c = Math.cos(t), s = Math.sin(t), out = { dx: [], dy: [], w: [] };
        for (var j = -n; j <= n; j++) for (var i = -n; i <= n; i++) {
            var x = i * H, y = j * H;
            if (x * x + y * y >= sc * sc) continue;
            out.dx.push(i); out.dy.push(j);
            out.w.push(evalFilter(a, K, (c * x + s * y) / sc, (-s * x + c * y) / sc) * H * H / (sc * sc));
        }
        return out;
    }

    /* ───────────── Input: a digit 2 as a smooth stroke, evaluated anywhere ───────────── */
    var STROKE = (function () {
        var P = [[-0.24, 0.2], [-0.16, 0.37], [0.05, 0.42], [0.21, 0.31], [0.19, 0.12], [0.04, -0.09], [-0.15, -0.27], [-0.25, -0.37], [-0.08, -0.36], [0.11, -0.37], [0.28, -0.33]], out = [];
        for (var i = 0; i + 1 < P.length; i++) for (var k = 0; k < 5; k++) { // Catmull-Rom
            var t = k / 5, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
            out.push([0, 1].map(function (q) {
                return 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (-a[q] + 3 * b[q] - 3 * c[q] + d[q]) * t * t * t);
            }));
        }
        out.push(P[P.length - 1]);
        return out;
    })();
    function digit(x, y) {
        if (Math.abs(x) > 0.6 || Math.abs(y) > 0.7) return 0;
        var best = 9;
        for (var i = 0; i + 1 < STROKE.length; i++) {
            var a = STROKE[i], b = STROKE[i + 1], ex = b[0] - a[0], ey = b[1] - a[1];
            var t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey)));
            best = Math.min(best, Math.hypot(x - a[0] - t * ex, y - a[1] - t * ey));
        }
        return 1 / (1 + Math.exp((best - 0.065) / 0.016));
    }
    // tau(u) = g * T(u), with T scaled so that the largest operator norm of its gradient is 1.
    function rawTau(x, y) {
        return [Math.sin(5.2 * y + 0.6) / 5.2 + 0.45 * Math.sin(6.4 * x - 3 * y + 1) / 6.4,
            0.8 * Math.sin(5.6 * x + 1.1) / 5.6 + 0.45 * Math.sin(3.4 * x + 6 * y + 2.2) / 6.4];
    }
    var TNORM = (function () {
        var best = 0, e = 1e-4;
        for (var x = -1; x <= 1; x += 0.04) for (var y = -1; y <= 1; y += 0.04) {
            var p = rawTau(x + e, y), q = rawTau(x - e, y), r = rawTau(x, y + e), s = rawTau(x, y - e);
            var a = (p[0] - q[0]) / 2 / e, c = (p[1] - q[1]) / 2 / e, b = (r[0] - s[0]) / 2 / e, d = (r[1] - s[1]) / 2 / e;
            var S = a * a + b * b + c * c + d * d, D = a * d - b * c;
            best = Math.max(best, Math.sqrt((S + Math.sqrt(Math.max(0, S * S - 4 * D * D))) / 2));
        }
        return best;
    })();
    /* The image D_(eta, beta) D_tau x0 on the pixel grid. */
    function image(eta, beta, g) {
        var out = new Float32Array(N * N), c = Math.cos(eta), s = Math.sin(eta), z = Math.pow(2, -beta);
        for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
            var x = (i + 0.5) * H - 1, y = 1 - (j + 0.5) * H;
            var X = z * (c * x + s * y), Y = z * (-s * x + c * y);
            if (g) { var t = rawTau(X, Y); X -= g / TNORM * t[0]; Y -= g / TNORM * t[1]; }
            out[j * N + i] = digit(X, Y);
        }
        return out;
    }
    /* Response of one oriented, rescaled filter at a point (x, y) given by continuous coordinates of the pixel grid. */
    function respond(img, tp, ci, cj) {
        var s = 0;
        for (var k = 0; k < tp.w.length; k++) {
            var i = ci + tp.dx[k], j = cj - tp.dy[k];
            if (i >= 0 && j >= 0 && i < N && j < N) s += img[j * N + i] * tp.w[k];
        }
        return s > 0 ? s : 0;
    }
    /* Strongest response over position for every rotation (columns) and scale (rows). */
    function groupMap(img, a, K) {
        var out = new Float32Array(NT * NA);
        for (var q = 0; q < NA; q++) for (var t = 0; t < NT; t++) {
            // every second pixel, then the neighbors of the best one
            var tp = tapCache(a, K, t, q), m = 0, bi = 1, bj = 1, v;
            for (var j = 1; j < N; j += 2) for (var i = 1; i < N; i += 2) if ((v = respond(img, tp, i, j)) > m) { m = v; bi = i; bj = j; }
            for (j = bj - 1; j <= bj + 1; j++) for (i = bi - 1; i <= bi + 1; i++) m = Math.max(m, respond(img, tp, i, j));
            out[q * NT + t] = m;
        }
        return out;
    }
    var tc = {}, ids = [];
    function tapCache(a, K, t, q) {
        var id = ids.indexOf(a); if (id < 0) id = ids.push(a) - 1;
        var k = id + '|' + K + '|' + t + '|' + q;
        return tc[k] || (tc[k] = taps(a, K, 2 * Math.PI * t / NT, A0 + q * DA));
    }
    /*
     * Relative equivariance error of the first layer at rotation 0 and scale 0,
     *   || x1[D D_tau x0] - D x1[x0] || / || D x1[x0] ||,
     * where D x1[x0](u, 0, 0) = x1[x0](2^(-beta) R_(-eta) u, -eta, -beta). The second term is
     * evaluated by moving the image instead of the feature map, so it needs no interpolation.
     */
    function eqErrors(a, K, eta, beta, gs, imgs) {
        var t1 = taps(a, K, 0, 0), t2 = taps(a, K, -eta, -beta), c = Math.cos(eta), s = Math.sin(eta), z = Math.pow(2, -beta);
        var num = gs.map(function () { return 0; }), den = 0;
        for (var j = 1; j < N; j += 3) for (var i = 1; i < N; i += 3) {
            var x = (i + 0.5) * H - 1, y = 1 - (j + 0.5) * H, X = z * (c * x + s * y), Y = z * (-s * x + c * y), v = 0;
            for (var k = 0; k < t2.w.length; k++) v += t2.w[k] * digit(X + t2.dx[k] * H, Y + t2.dy[k] * H);
            v = v > 0 ? v : 0;
            den += v * v;
            for (k = 0; k < gs.length; k++) { var d = respond(imgs[k], t1, i, j) - v; num[k] += d * d; }
        }
        return num.map(function (n) { return Math.sqrt(n / den); });
    }

    /* ───────────── UI ───────────── */
    var KS = [5, 10, 40], GS = [0, 0.05, 0.1, 0.15, 0.2], SEEDS = 8, SHOW = 10;
    var SEQ = [[255, 255, 255], [169, 203, 236], [27, 118, 210], [18, 47, 92]];
    var DIV = [[27, 79, 138], [120, 175, 228], [247, 246, 244], [220, 137, 105], [140, 60, 32]];
    function ramp(st, t) {
        t = Math.max(0, Math.min(1, t)) * (st.length - 1);
        var i = Math.min(st.length - 2, Math.floor(t)), f = t - i;
        return [0, 1, 2].map(function (k) { return Math.round(st[i][k] + (st[i + 1][k] - st[i][k]) * f); });
    }
    function bitmap(w, h, fn) {
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var x = c.getContext('2d'), d = x.createImageData(w, h);
        for (var i = 0; i < w * h; i++) { var q = fn(i % w, Math.floor(i / w)); d.data[4 * i] = q[0]; d.data[4 * i + 1] = q[1]; d.data[4 * i + 2] = q[2]; d.data[4 * i + 3] = 255; }
        x.putImageData(d, 0, 0);
        return c;
    }
    function argmax(m) { var b = 0; for (var i = 1; i < m.length; i++) if (m[i] > m[b]) b = i; return b; }

    function mount(el) {
        var P = root.BlogPlot;
        el.classList.add('demo');
        el.innerHTML =
            '<div class="demo-controls">' +
            '  <label><span>Rotation = <output data-o="rot"></output></span>' +
            '    <input type="range" data-i="rot" min="-180" max="180" step="15" value="90" aria-label="Rotation of the input in degrees"></label>' +
            '  <label><span>Size = <output data-o="size"></output></span>' +
            '    <input type="range" data-i="size" min="-0.75" max="0.5" step="0.25" value="-0.5" aria-label="Scaling of the input, as a power of two"></label>' +
            '  <label><span>Deformation = <output data-o="def"></output></span>' +
            '    <input type="range" data-i="def" min="0" max="0.2" step="0.02" value="0" aria-label="Strength of the deformation, the largest gradient norm"></label>' +
            '  <button type="button" class="demo-reset">Reset</button>' +
            '</div>' +
            '<div class="demo-panel"><p class="demo-title">(a) one filter, every rotation and size: strongest response over position</p>' +
            '  <canvas data-o="maps" role="img" aria-label="The input digit and its transformed version, each with a map of filter responses over rotation and scale"></canvas></div>' +
            '<div class="demo-grid demo-grid-even" style="margin-top:0.75rem">' +
            '  <div class="demo-panel"><p class="demo-title">(b) equivariance error vs. deformation</p>' +
            '    <canvas data-o="err" role="img" aria-label="Relative equivariance error against deformation strength for 5, 10 and 40 filter modes"></canvas></div>' +
            '  <div class="demo-panel"><p class="demo-title">(c) filters with 5, 10 and 40 modes</p>' +
            '    <canvas data-o="filt" role="img" aria-label="Example filters, smoother with fewer modes"></canvas></div>' +
            '</div>' +
            '<p class="demo-status" data-o="status" aria-live="polite"></p>';
        var q = function (s) { return el.querySelector(s); };
        var rot = q('[data-i="rot"]'), size = q('[data-i="size"]'), def = q('[data-i="def"]');
        var fs = []; for (var i = 1; i <= SEEDS; i++) fs.push(makeFilter(i));
        var img0 = image(0, 0, 0), shown = makeFilter(24), map0 = groupMap(img0, shown, SHOW), top = Math.max.apply(null, map0), peak = argmax(map0);
        var curves = {}, job = 0;

        function drawMaps(img1, map1, st, sq) {
            var cv = q('[data-o="maps"]'), narrow = cv.clientWidth < 480;
            var g = P.setup(cv, 0.46, 270), ctx = g.ctx, L = narrow ? 0 : 4, gap = narrow ? 46 : 74;
            var h = (g.h - 74) / 2, side = Math.min(h, g.w * 0.3), x0 = L + side + gap, w = g.w - x0 - 8, cw = w / NT, ch = h / NA;
            [[img0, map0, 'input'], [img1, map1, 'transformed']].forEach(function (r, n) {
                var y = 20 + n * (h + 24);
                P.text(ctx, r[2], L, y - 9);
                ctx.imageSmoothingEnabled = true;
                ctx.drawImage(bitmap(N, N, function (i, j) { var v = 255 * r[0][j * N + i]; return [v, v, v]; }), L, y, side, side);
                ctx.imageSmoothingEnabled = false;
                // rows run from the largest filter (top) to the smallest
                ctx.drawImage(bitmap(NT, NA, function (t, s) { return ramp(SEQ, (r[1][(NA - 1 - s) * NT + t] / top - 0.25) / 0.75); }), x0, y, w, h);
                ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(x0, y, w, h);
                [0, 4, 8].forEach(function (s) {
                    P.text(ctx, ['0.5\u00d7', '1\u00d7', '2\u00d7'][s / 4], x0 - 5, y + (NA - 0.5 - s) * ch, { size: 12, align: 'right' });
                });
                if (!narrow) {
                    ctx.save(); ctx.translate(x0 - 46, y + h / 2); ctx.rotate(-Math.PI / 2);
                    P.text(ctx, 'filter size', 0, 0, { align: 'center' }); ctx.restore();
                }
            });
            function box(n, t, s) {
                ctx.strokeStyle = P.C.orange; ctx.lineWidth = 3;
                ctx.strokeRect(x0 + t * cw - 1, 20 + n * (h + 24) + (NA - 1 - s) * ch - 1, cw + 2, ch + 2);
            }
            box(0, peak % NT, Math.floor(peak / NT));
            box(1, st, sq);
            var yb = 20 + 2 * h + 24;
            [0, 6, 12, 18].forEach(function (t) { P.text(ctx, 15 * t + '\u00b0', x0 + (t + 0.5) * cw, yb + 10, { size: 12, align: 'center' }); });
            P.text(ctx, 'filter rotation', x0 + w / 2, yb + 24, { align: 'center' });
        }
        function key() { return rot.value + '|' + size.value; }
        function drawErr() {
            var g = P.setup(q('[data-o="err"]'), 0.68, 220);
            var ax = P.axes(g, { x0: 0, x1: 0.2, y0: 0, y1: 50, xticks: [0, 0.05, 0.1, 0.15, 0.2], yticks: [0, 10, 20, 30, 40, 50],
                xlabel: 'deformation strength', ylabel: 'error (%)', margin: { l: 46, b: 38, r: 16 } });
            P.line(g.ctx, [[ax.px(+def.value), ax.box.t], [ax.px(+def.value), ax.box.b]], '#000', 1, [2, 3]);
            var st = [[P.C.blue], [P.C.purple, [2, 3]], [P.C.orange, [7, 3]]];
            KS.slice().reverse().forEach(function (K, n) {
                var c = st[2 - n], v = (curves[key()] || {})[K];
                if (v) P.line(g.ctx, v.map(function (e, i) { return [ax.px(GS[i]), ax.py(Math.min(50, 100 * e))]; }), c[0], 2.2, c[1]);
                P.line(g.ctx, [[ax.box.l + 10, ax.box.t + 9 + 17 * n], [ax.box.l + 34, ax.box.t + 9 + 17 * n]], c[0], 2.2, c[1]);
                P.text(g.ctx, K + ' modes', ax.box.l + 40, ax.box.t + 9 + 17 * n, { size: 12 });
            });
        }
        function fill() { // one filter size at a time, so the sliders stay responsive
            var id = ++job, k = key(), c = curves[k] || (curves[k] = {}), eta = rot.value * Math.PI / 180, beta = +size.value, imgs = null;
            (function next() {
                var K = KS.filter(function (v) { return !c[v]; })[0];
                if (id !== job || !K) return;
                imgs = imgs || GS.map(function (g) { return image(eta, beta, g); });
                var m = GS.map(function () { return 0; });
                fs.forEach(function (a) { eqErrors(a, K, eta, beta, GS, imgs).forEach(function (e, i) { m[i] += e / SEEDS; }); });
                c[K] = m; drawErr();
                setTimeout(next, 0);
            })();
        }
        function drawFilters() {
            var g = P.setup(q('[data-o="filt"]'), 0.68, 220), M = 64, pad = 10, s = (g.w - 2 * pad) / 3, y0 = 24;
            s = Math.min(s, (g.h - y0 - 14) / 2);
            var x0 = (g.w - 3 * s - 2 * pad) / 2;
            KS.forEach(function (K, n) {
                P.text(g.ctx, K + ' modes', x0 + n * (s + pad) + s / 2, 10, { align: 'center' });
                [0, 1].forEach(function (f) {
                    var v = new Float32Array(M * M), mx = 0;
                    for (var i = 0; i < M * M; i++) { v[i] = evalFilter(fs[f], K, ((i % M) + 0.5) / M * 2 - 1, 1 - (Math.floor(i / M) + 0.5) / M * 2); mx = Math.max(mx, Math.abs(v[i])); }
                    g.ctx.save();
                    var x = x0 + n * (s + pad), y = y0 + f * (s + pad);
                    g.ctx.beginPath(); g.ctx.arc(x + s / 2, y + s / 2, s / 2 - 1, 0, 7); g.ctx.clip();
                    g.ctx.drawImage(bitmap(M, M, function (i, j) { return ramp(DIV, 0.5 + 0.5 * v[j * M + i] / mx); }), x, y, s, s);
                    g.ctx.restore();
                    g.ctx.strokeStyle = '#000'; g.ctx.lineWidth = 1; g.ctx.beginPath(); g.ctx.arc(x + s / 2, y + s / 2, s / 2 - 1, 0, 7); g.ctx.stroke();
                });
            });
        }
        function update() {
            var r = +rot.value, b = +size.value, d = +def.value;
            q('[data-o="rot"]').textContent = (r < 0 ? '\u2212' : '') + Math.abs(r) + '\u00b0';
            q('[data-o="size"]').textContent = Math.pow(2, b).toFixed(2) + '\u00d7';
            q('[data-o="def"]').textContent = d.toFixed(2);
            var img1 = image(r * Math.PI / 180, b, d), map1 = groupMap(img1, shown, SHOW);
            var st = (peak % NT + r / 15 + 2 * NT) % NT, sq = Math.floor(peak / NT) + Math.round(b / DA);
            drawMaps(img1, map1, st, sq); drawErr();
            q('[data-o="status"]').textContent = 'Strongest response over all rotations and sizes: ' + top.toFixed(2) + ' for the input and ' +
                Math.max.apply(null, map1).toFixed(2) + ' for the transformed input. ' + 'The orange box in the lower map is where the shift predicts the peak.';
            clearTimeout(update.timer); update.timer = setTimeout(fill, 120);
        }
        var raf = 0;
        function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
        [rot, size, def].forEach(function (e) { e.addEventListener('input', schedule); });
        q('.demo-reset').addEventListener('click', function () { rot.value = 90; size.value = -0.5; def.value = 0; update(); });
        window.addEventListener('resize', function () { schedule(); drawFilters(); });
        drawFilters(); update();
    }

    root.RSTDemo = { image: image, groupMap: groupMap, eqErrors: eqErrors, mount: mount, makeFilter: makeFilter, evalFilter: evalFilter, MODES: MODES, N: N, NT: NT, NA: NA, A0: A0, DA: DA };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.RSTDemo;

    if (typeof document !== 'undefined') {
        var start = function () {
            var el = document.getElementById('rst-demo');
            if (el) mount(el);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})(typeof window !== 'undefined' ? window : globalThis);
