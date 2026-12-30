/*
 * Generative cover art for the blog, computed live from each paper's own
 * dynamics. Mount with <canvas class="post-art" data-art="sindy|multiscale|replica|society">.
 *
 * sindy:      a schematic ocean temperature field whose seasonal seesaw, tropical
 *             Pacific pulse, and drifting bands are weighted by the latent state of
 *             the sparse ODE SINDy-SHRED learns on sea-surface temperature (PNAS 2026),
 *             integrated live, with three sensors sampling it.
 * multiscale: the two-scale Lorenz-96 system of Bao et al. (K = 8, J = 32,
 *             F = 10, b = c = 10, h = 1) drawn in space and time. The field
 *             periodically separates into its slow and fast layers and merges back.
 * replica:    replica exchange Langevin dynamics (Deng et al., ICML 2020) on a 2-D
 *             energy landscape with many wells. A cold particle (white) and a hot one
 *             (orange) swap positions with the noise-corrected swap rate.
 * society:    a map of research topics in the spirit of Ahmad et al. (2026). Simulated papers
 *             appear near recent ones, raise the terrain around them, cite recent work,
 *             and fade. The white line is the longest citation chain in view.
 *
 * Honors prefers-reduced-motion and the site's "Pause motion" toggle, and
 * only animates while visible.
 */
(function () {
    'use strict';

    var PURPLE = '#483e8c', BLUE = '#1b76d2', ORANGE = '#dc8969';
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function sitePaused() {
        try { return localStorage.getItem('science-bg-paused') === '1'; } catch (e) { return false; }
    }

    function fit(canvas) {
        var dpr = window.devicePixelRatio || 1;
        var w = canvas.clientWidth, h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
        }
        var ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx: ctx, w: w, h: h };
    }

    function rk4(f, s, dt) {
        var n = s.length, k1 = f(s), t = new Array(n), i;
        for (i = 0; i < n; i++) t[i] = s[i] + 0.5 * dt * k1[i];
        var k2 = f(t);
        for (i = 0; i < n; i++) t[i] = s[i] + 0.5 * dt * k2[i];
        var k3 = f(t);
        for (i = 0; i < n; i++) t[i] = s[i] + dt * k3[i];
        var k4 = f(t);
        for (i = 0; i < n; i++) s[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    }

    function lerpColor(stops, t) {
        t = Math.max(0, Math.min(1, t));
        var x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
        var a = stops[i], b = stops[i + 1];
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
    function hex(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
    // Marching squares for one contour level of a GW x GH grid.
    function contours(ctx, val, GW, GH, sx, sy, level) {
        ctx.beginPath();
        for (var j = 0; j < GH - 1; j++) for (var i = 0; i < GW - 1; i++) {
            var a = val[j * GW + i] - level, b = val[j * GW + i + 1] - level,
                c = val[(j + 1) * GW + i + 1] - level, d = val[(j + 1) * GW + i] - level;
            var code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
            if (code === 0 || code === 15) continue;
            var pts = [];
            if ((a > 0) !== (b > 0)) pts.push([i + a / (a - b), j]);
            if ((b > 0) !== (c > 0)) pts.push([i + 1, j + b / (b - c)]);
            if ((d > 0) !== (c > 0)) pts.push([i + d / (d - c), j + 1]);
            if ((a > 0) !== (d > 0)) pts.push([i, j + a / (a - d)]);
            for (var k = 0; k + 1 < pts.length; k += 2) {
                ctx.moveTo((pts[k][0] + 0.5) * sx, (pts[k][1] + 0.5) * sy);
                ctx.lineTo((pts[k + 1][0] + 0.5) * sx, (pts[k + 1][1] + 0.5) * sy);
            }
        }
        ctx.stroke();
    }
    function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

    /* ───────────── SINDy-SHRED: a temperature field driven by the learned latent ODE ───────────── */
    // dz/dt = A z, the sparse linear system SINDy-SHRED learns on global sea-surface temperature.
    function sindyRHS(z) {
        return [4.68 * z[1] - 2.37 * z[2], -3.10 * z[0] + 3.25 * z[2], 2.72 * z[0] - 5.55 * z[1]];
    }
    var SST_STOPS = ['#173a6e', '#1b76d2', '#9cc3ea', '#f3f1ee', '#f2c3a6', '#dc8969', '#9c4426'].map(hex);

    function sindyArt(canvas) {
        var GW = 192, GH = 60, LAT = 72;
        var grid = document.createElement('canvas'); grid.width = GW; grid.height = GH;
        var gctx = grid.getContext('2d'), img = gctx.createImageData(GW, GH);
        // Fixed spatial patterns (a schematic decoder): the latent state weights them.
        var P = GW * GH, base = new Float32Array(P), seas = new Float32Array(P), pac = new Float32Array(P),
            wc = new Float32Array(P), ws = new Float32Array(P), val = new Float32Array(P);
        for (var j = 0; j < GH; j++) for (var i = 0; i < GW; i++) {
            var p = j * GW + i, lon = (i + 0.5) / GW * 2 * Math.PI, lat = (LAT - (j + 0.5) / GH * 2 * LAT) * Math.PI / 180;
            var cl = Math.cos(lat), dl = Math.atan2(Math.sin(lon - 4.1), Math.cos(lon - 4.1));
            base[p] = 0.95 * cl * cl - 0.1 + 0.05 * Math.sin(2 * lon + 1.3 * lat);
            seas[p] = Math.sin(lat) * (0.4 + 0.6 * cl);
            pac[p] = Math.exp(-dl * dl / 0.45 - lat * lat / 0.06);
            wc[p] = Math.cos(3 * lon + 2 * lat) * cl * cl;
            ws[p] = Math.sin(3 * lon + 2 * lat) * cl * cl;
        }
        var SENS = [[0.56, 0.45], [0.86, 0.3], [0.22, 0.68]];
        var z = [1, 0, 0.3], meanNorm = 1, t = 0, E = null, center = [0, 0, 0], scale = 1;
        var DT = 1 / 420;

        function step() {
            rk4(sindyRHS, z, DT);
            var nrm = Math.hypot(z[0], z[1], z[2]);
            meanNorm += 0.01 * (nrm - meanNorm);
            var g = Math.pow(1 / meanNorm, 0.02);
            z[0] *= g; z[1] *= g; z[2] *= g;
            t += 1;
        }
        function coords() {
            var q = [z[0] - center[0], z[1] - center[1], z[2] - center[2]];
            return E.map(function (e) { return (q[0] * e[0] + q[1] * e[1] + q[2] * e[2]) / scale; });
        }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            var c = coords(), ph = Math.atan2(c[1], c[0]), cp = Math.cos(ph), sp = Math.sin(ph);
            for (var p = 0; p < P; p++) {
                var v = base[p] + 0.4 * c[0] * seas[p] + 0.25 * c[1] * pac[p] + 0.15 * (wc[p] * cp + ws[p] * sp) + 0.05 * c[2] * seas[p];
                val[p] = v;
                var col = lerpColor(SST_STOPS, (v + 0.32) / 1.24);
                img.data[4 * p] = col[0]; img.data[4 * p + 1] = col[1]; img.data[4 * p + 2] = col[2]; img.data[4 * p + 3] = 255;
            }
            gctx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(grid, 0, 0, w, h);
            var sx = w / GW, sy = h / GH;
            ctx.lineWidth = 0.8;
            for (var L = 0; L < 9; L++) {
                ctx.strokeStyle = 'rgba(255,255,255,' + (L % 2 ? 0.28 : 0.5) + ')';
                contours(ctx, val, GW, GH, sx, sy, -0.2 + L * 0.13);
            }
            // Three sensors, each sending out a ring as it samples the field.
            SENS.forEach(function (s, k) {
                var x = s[0] * w, y = s[1] * h, age = ((t + k * 70) % 210) / 210;
                ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * (1 - age)).toFixed(3) + ')';
                ctx.lineWidth = 1.4;
                ctx.beginPath(); ctx.arc(x, y, 5 + 22 * age, 0, 7); ctx.stroke();
                ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2;
                ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); ctx.stroke();
            });
        }

        // Spin up, then find the plane of the seasonal loop (the matrix is non-normal,
        // so raw coordinates give a thin ellipse) and normalize it to unit radius.
        var cyc = [];
        for (var n = 0; n < 900; n++) { step(); if (n >= 480) cyc.push(z.slice()); }
        cyc.forEach(function (q) { for (var d = 0; d < 3; d++) center[d] += q[d] / cyc.length; });
        function sub(q) { return [q[0] - center[0], q[1] - center[1], q[2] - center[2]]; }
        function unit(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
        var e1 = unit(sub(cyc[0])), w2 = sub(cyc[105]), dp = w2[0] * e1[0] + w2[1] * e1[1] + w2[2] * e1[2];
        var e2 = unit([w2[0] - dp * e1[0], w2[1] - dp * e1[1], w2[2] - dp * e1[2]]);
        E = [e1, e2, [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]];
        scale = 0;
        cyc.forEach(function (q) { var r = sub(q); scale = Math.max(scale, Math.hypot(r[0] * e1[0] + r[1] * e1[1] + r[2] * e1[2], r[0] * e2[0] + r[1] * e2[1] + r[2] * e2[2])); });
        return { step: step, draw: draw };
    }

    /* ───────────── Multiscale: two-scale Lorenz-96 in space and time, peeling into scales ───────────── */
    var FULL_STOPS = ['#173a6e', '#1b76d2', '#a9cbec', '#f3f1ee', '#f2c3a6', '#dc8969', '#9c4426'].map(hex);
    var SLOW_STOPS = ['#f3f1ee', '#c9c3e3', '#8d82c4', '#483e8c', '#231c52'].map(hex);
    var FAST_STOPS = ['#5a2a14', '#dc8969', '#f7efe8', '#9cc3ea', '#1b4f8a'].map(hex);

    function multiscaleArt(canvas) {
        var K = 8, J = 32, N = K * J, F = 10, b = 10, c = 10, hc = 1, cpl = hc * c / b;
        var s = new Array(K + N), i;
        for (i = 0; i < K; i++) s[i] = F * (0.5 + 0.1 * Math.sin(i));
        for (i = 0; i < N; i++) s[K + i] = 0.1 * Math.sin(7.3 * i);
        function f(v) {
            var d = new Array(K + N), k, j;
            for (k = 0; k < K; k++) {
                var sumY = 0;
                for (j = 0; j < J; j++) sumY += v[K + k * J + j];
                d[k] = -v[(k + K - 1) % K] * (v[(k + K - 2) % K] - v[(k + 1) % K]) - v[k] + F - cpl * sumY;
            }
            for (j = 0; j < N; j++) {
                var y = function (m) { return v[K + ((m % N) + N) % N]; };
                d[K + j] = -c * b * y(j + 1) * (y(j + 2) - y(j - 1)) - c * v[K + j] + cpl * v[Math.floor(j / J)];
            }
            return d;
        }
        // Space-time picture: one column per sample (time runs left to right), one row per
        // fast site, with the slow X interpolated onto the fast sites.
        var COLS = 360, DT = 0.0025, frame = 0, clock = 0;
        function slowAt(x) {
            var k = Math.floor(x), t = x - k;
            var p0 = s[(k - 1 + K) % K], p1 = s[k % K], p2 = s[(k + 1) % K], p3 = s[(k + 2) % K];
            return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
        }
        var layers = [FULL_STOPS, SLOW_STOPS, FAST_STOPS].map(function (stops) {
            var cv = document.createElement('canvas'); cv.width = COLS; cv.height = N;
            var cx = cv.getContext('2d');
            return { cv: cv, cx: cx, col: cx.createImageData(1, N), stops: stops };
        });
        function sample() {
            var means = [];
            for (var k = 0; k < K; k++) { var m = 0; for (var q = 0; q < J; q++) m += s[K + k * J + q] / J; means.push(m); }
            for (var L = 0; L < 3; L++) {
                var l = layers[L], d = l.col.data;
                for (var j = 0; j < N; j++) {
                    var X = slowAt((j + 0.5) / J), Y = s[K + j];
                    var t = L === 0 ? (X + 7 * Y + 1) / 11.5 : L === 1 ? (X + 0.6) / 7 : 0.5 + (Y - means[Math.floor(j / J)]) / 0.85;
                    var c3 = lerpColor(l.stops, t);
                    d[4 * j] = c3[0]; d[4 * j + 1] = c3[1]; d[4 * j + 2] = c3[2]; d[4 * j + 3] = 255;
                }
                l.cx.drawImage(l.cv, -1, 0);
                l.cx.putImageData(l.col, COLS - 1, 0);
            }
        }
        function step() {
            rk4(f, s, DT); rk4(f, s, DT);
            if (++frame % 2 === 0) sample();
            clock += 1;
        }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
            // A 16 s cycle: whole field, split into slow and fast layers, hold, merge back.
            var cyc = (clock % 960) / 960;
            var sp = cyc < 0.3 ? 0 : cyc < 0.45 ? smooth((cyc - 0.3) / 0.15) : cyc < 0.8 ? 1 : 1 - smooth((cyc - 0.8) / 0.15);
            var gap = 10 * sp, half = (h - gap) / 2;
            ctx.clearRect(0, 0, w, h);
            if (sp < 1) {
                ctx.globalAlpha = 1 - sp;
                ctx.drawImage(layers[0].cv, 0, 0, w, h);
            }
            if (sp > 0) {
                ctx.globalAlpha = sp;
                var hs = h + (half - h) * sp;
                ctx.drawImage(layers[1].cv, 0, 0, w, hs);
                ctx.drawImage(layers[2].cv, 0, h - hs, w, hs);
                ctx.globalAlpha = sp;
                if (w > 420) {
                    ctx.font = '12px Arial, Helvetica, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                    [['slow scales', 8], ['fast scales', h - hs + 8]].forEach(function (lb) {
                        var tw = ctx.measureText(lb[0]).width;
                        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(8, lb[1], tw + 10, 18);
                        ctx.fillStyle = '#000'; ctx.fillText(lb[0], 13, lb[1] + 3);
                    });
                }
            }
            ctx.globalAlpha = 1;
        }
        for (i = 0; i < 1200; i++) rk4(f, s, DT);
        for (i = 0; i < COLS * 2; i++) step();
        clock = 0;
        return { step: step, draw: draw };
    }

    /* ───────────── Replica exchange: a cold and a hot particle on one energy landscape ───────────── */
    var WELL_STOPS = ['#122f5c', '#1b5fb0', '#5f9edb', '#b4d1ee', '#eef0f1', '#f5e4d8', '#f0cdb6'].map(hex);

    function replicaArt(canvas) {
        var asp = canvas.clientWidth / canvas.clientHeight, GH = 64, GW = Math.round(GH * asp);
        var seed = 11;
        function rand() { // mulberry32, so the picture starts the same way on every visit
            seed |= 0; seed = seed + 0x6D2B79F5 | 0;
            var q = Math.imul(seed ^ seed >>> 15, 1 | seed);
            q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q;
            return ((q ^ q >>> 14) >>> 0) / 4294967296;
        }
        function gauss() { return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); }

        // Wells in units of the canvas height: a zigzag with jitter in place, width and depth.
        var wells = [], nw = Math.max(3, Math.round(asp / 0.4)), i, j;
        for (i = 0; i < nw; i++) {
            wells.push({ x: (i + 0.5) / nw * asp + 0.05 * (rand() - 0.5), y: (i % 2 ? 0.7 : 0.3) + 0.1 * (rand() - 0.5),
                s: 0.1 + 0.035 * rand(), w: 0.45 + 0.55 * rand() });
        }
        var FLOOR = 0.0025, T1 = 1, T2 = 7, D = 1 / T1 - 1 / T2, SIGMA = 1, DT = 2.6e-5;
        // U = -log(floor + sum of Gaussians) + soft walls; out = [U, dU/dx, dU/dy]
        var out = [0, 0, 0];
        function energy(x, y) {
            var p = FLOOR, gx = 0, gy = 0;
            for (var k = 0; k < wells.length; k++) {
                var q = wells[k], dx = x - q.x, dy = y - q.y, v = 1 / (q.s * q.s), e = q.w * Math.exp(-0.5 * v * (dx * dx + dy * dy));
                p += e; gx += e * v * dx; gy += e * v * dy;
            }
            out[0] = -Math.log(p); out[1] = gx / p; out[2] = gy / p;
            var m = 0.09, wx = x < m ? x - m : x > asp - m ? x - asp + m : 0, wy = y < m ? y - m : y > 1 - m ? y - 1 + m : 0;
            out[0] += 400 * (wx * wx + wy * wy); out[1] += 800 * wx; out[2] += 800 * wy;
            return out;
        }

        var grid = document.createElement('canvas'); grid.width = GW; grid.height = GH;
        var gctx = grid.getContext('2d'), img = gctx.createImageData(GW, GH);
        var base = new Float32Array(GW * GH), val = new Float32Array(GW * GH);
        for (j = 0; j < GH; j++) for (i = 0; i < GW; i++) base[j * GW + i] = energy((i + 0.5) / GW * asp, (j + 0.5) / GH)[0];

        var cold = { x: wells[1].x, y: wells[1].y, trail: [] }, hot = { x: wells[nw - 1].x, y: wells[nw - 1].y, trail: [] };
        var visits = [], swap = null, t = 0;
        function move(p, T) {
            var g = energy(p.x, p.y), n = Math.sqrt(2 * DT * T);
            p.x += -DT * g[1] + n * gauss(); p.y += -DT * g[2] + n * gauss();
        }
        function step() {
            for (var k = 0; k < 4; k++) { move(cold, T1); move(hot, T2); }
            t += 1;
            if (t % 30 === 0) { // one swap attempt every half second, with noisy energies and the correction
                var u1 = energy(cold.x, cold.y)[0] + SIGMA * gauss(), u2 = energy(hot.x, hot.y)[0] + SIGMA * gauss();
                if (Math.log(1 - rand()) < D * (u1 - u2 - D * SIGMA * SIGMA)) {
                    var x = cold.x, y = cold.y;
                    swap = { t: t, a: [x, y], b: [hot.x, hot.y] };
                    cold.x = hot.x; cold.y = hot.y; hot.x = x; hot.y = y;
                    cold.trail.push(null); hot.trail.push(null);
                }
            }
            cold.trail.push([cold.x, cold.y]); hot.trail.push([hot.x, hot.y]);
            if (cold.trail.length > 90) cold.trail.shift();
            if (hot.trail.length > 150) hot.trail.shift();
            if (t % 4 === 0) { visits.push([cold.x, cold.y]); if (visits.length > 900) visits.shift(); }
        }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h, sx = w / asp, sy = h, k;
            // The landscape sways slightly: each mini-batch sees slightly different energies.
            var a = t / 95, b = t / 140;
            for (j = 0; j < GH; j++) for (i = 0; i < GW; i++) {
                var p = j * GW + i, X = i / GH, Y = j / GH;
                var v = val[p] = base[p] + 0.16 * Math.sin(7 * X + 4 * Y + a) + 0.13 * Math.sin(-5 * X + 9 * Y + b);
                var col = lerpColor(WELL_STOPS, v / 6.4);
                img.data[4 * p] = col[0]; img.data[4 * p + 1] = col[1]; img.data[4 * p + 2] = col[2]; img.data[4 * p + 3] = 255;
            }
            gctx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(grid, 0, 0, w, h);
            ctx.lineWidth = 0.8;
            for (var L = 0; L < 9; L++) {
                ctx.strokeStyle = 'rgba(255,255,255,' + (L % 2 ? 0.35 : 0.6) + ')';
                contours(ctx, val, GW, GH, w / GW, h / GH, 0.5 + L * 0.65);
            }
            // Where the cold particle has been: its samples.
            visits.forEach(function (q, n) {
                ctx.fillStyle = 'rgba(255,255,255,' + (0.12 + 0.5 * n / visits.length).toFixed(3) + ')';
                ctx.beginPath(); ctx.arc(q[0] * sx, q[1] * sy, 1.1, 0, 7); ctx.fill();
            });
            [[hot, '201,92,40', 1.6], [cold, '255,255,255', 1.6]].forEach(function (c) {
                var tr = c[0].trail;
                ctx.lineWidth = c[2]; ctx.lineCap = 'round';
                for (k = 1; k < tr.length; k++) {
                    if (!tr[k] || !tr[k - 1]) continue;
                    ctx.strokeStyle = 'rgba(' + c[1] + ',' + (0.85 * k / tr.length).toFixed(3) + ')';
                    ctx.beginPath(); ctx.moveTo(tr[k - 1][0] * sx, tr[k - 1][1] * sy); ctx.lineTo(tr[k][0] * sx, tr[k][1] * sy); ctx.stroke();
                }
            });
            if (swap && t - swap.t < 60) { // an arc joins the two places that were exchanged
                var f = 1 - (t - swap.t) / 60, x0 = swap.a[0] * sx, y0 = swap.a[1] * sy, x1 = swap.b[0] * sx, y1 = swap.b[1] * sy;
                ctx.strokeStyle = 'rgba(17,17,17,' + (0.8 * f).toFixed(3) + ')'; ctx.lineWidth = 1.4;
                ctx.beginPath(); ctx.moveTo(x0, y0);
                ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - 0.35 * h, x1, y1); ctx.stroke();
                [[x0, y0], [x1, y1]].forEach(function (q) { ctx.beginPath(); ctx.arc(q[0], q[1], 6 + 20 * (1 - f), 0, 7); ctx.stroke(); });
            }
            [[hot, ORANGE], [cold, '#fff']].forEach(function (c) {
                ctx.fillStyle = c[1]; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.3;
                ctx.beginPath(); ctx.arc(c[0].x * sx, c[0].y * sy, 5, 0, 7); ctx.fill(); ctx.stroke();
            });
        }
        for (i = 0; i < 900; i++) step(); // so the still picture already shows a few wells visited
        return { step: step, draw: draw, state: function () { return { cold: cold, hot: hot, swap: swap, t: t, wells: wells }; } };
    }

    /* ───────────── A society of AI scientists: papers raise the terrain around them and cite recent neighbors ───────────── */
    function societyArt(canvas) {
        var GH = 60, LIFE = 1000, EVERY = 24, seed = 7, t = 0, papers = [], next = 0, G = null;
        function r() { // seeded, so that every visit starts from the same picture
            seed = seed + 0x6D2B79F5 | 0;
            var x = Math.imul(seed ^ seed >>> 15, 1 | seed);
            x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
            return ((x ^ x >>> 14) >>> 0) / 4294967296;
        }
        function gauss() { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
        function recent() { // attention fades with age
            var s = 0, i, w = papers.map(function (p) { var a = Math.exp(-(t - p.t) / 230); s += a; return a; }), u = r() * s;
            for (i = 0; i < w.length - 1; i++) { u -= w[i]; if (u < 0) break; }
            return papers[i];
        }
        // Positions are in units of the cover height; x runs over ASP heights.
        var ASP = 3.2;
        function publish() {
            var p = { t: t, x: 0, y: 0, a: 0.75 + 0.5 * r(), s: 0.13 + 0.07 * r(), refs: [], depth: 0, via: null };
            var src = papers.length && r() > 0.1 ? recent() : null;
            for (var k = 0; k < 12; k++) {
                p.x = src ? src.x + 0.24 * gauss() : ASP * (0.08 + 0.84 * r());
                p.y = src ? src.y + 0.19 * gauss() : 0.14 + 0.72 * r();
                if (p.x > 0.1 && p.x < ASP - 0.1 && p.y > 0.09 && p.y < 0.91) break;
            }
            p.x = Math.max(0.1, Math.min(ASP - 0.1, p.x)); p.y = Math.max(0.09, Math.min(0.91, p.y));
            if (src) p.refs.push(src);
            for (k = 0; k < 2 && papers.length > 2; k++) { var q = recent(); if (p.refs.indexOf(q) < 0) p.refs.push(q); }
            p.refs.forEach(function (q) { if (q.depth + 1 > p.depth) { p.depth = q.depth + 1; p.via = q; } });
            papers.push(p);
        }
        function step() {
            t++;
            if (t >= next) { publish(); next = t + EVERY * (0.4 + 1.2 * r()); }
            while (papers.length && t - papers[0].t > LIFE) {
                var old = papers.shift(); // forget it, so that the history does not grow without end
                papers.forEach(function (p) { p.refs = p.refs.filter(function (q) { return q !== old; }); if (p.via === old) p.via = null; });
            }
        }
        function weight(p) { var a = t - p.t; return smooth(a / 70) * (1 - smooth((a - 350) / (LIFE - 350))); }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h, i, j;
            var gw = Math.max(8, Math.round(GH * w / h));
            if (!G || G.w !== gw) {
                var c = document.createElement('canvas'); c.width = gw; c.height = GH;
                var x = c.getContext('2d');
                G = { c: c, x: x, w: gw, img: x.createImageData(gw, GH), val: new Float32Array(gw * GH) };
            }
            var kx = ASP / gw, ky = 1 / GH, val = G.val;
            for (j = 0; j < GH; j++) for (i = 0; i < gw; i++) {
                var X = i * kx, Y = j * ky;
                val[j * gw + i] = 0.1 + 0.07 * Math.sin(2.3 * X + 1.7 * Y + t / 190) + 0.06 * Math.sin(3.1 * Y - 1.3 * X + t / 240);
            }
            papers.forEach(function (p) {
                var a = 0.42 * p.a * weight(p), R = 2.6 * p.s;
                if (a < 0.002) return;
                var i0 = Math.max(0, Math.floor((p.x - R) / kx)), i1 = Math.min(gw - 1, Math.ceil((p.x + R) / kx)),
                    j0 = Math.max(0, Math.floor((p.y - R) / ky)), j1 = Math.min(GH - 1, Math.ceil((p.y + R) / ky));
                for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
                    var dx = (i + 0.5) * kx - p.x, dy = (j + 0.5) * ky - p.y;
                    val[j * gw + i] += a * Math.exp(-(dx * dx + dy * dy) / (2 * p.s * p.s));
                }
            });
            for (i = 0; i < val.length; i++) {
                val[i] = 1.25 * (1 - Math.exp(-val[i])); // crowded topics saturate
                var col = lerpColor(SST_STOPS, val[i]);
                G.img.data[4 * i] = col[0]; G.img.data[4 * i + 1] = col[1]; G.img.data[4 * i + 2] = col[2]; G.img.data[4 * i + 3] = 255;
            }
            G.x.putImageData(G.img, 0, 0);
            ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(G.c, 0, 0, w, h);
            ctx.lineWidth = 0.8;
            for (i = 0; i < 6; i++) {
                ctx.strokeStyle = 'rgba(255,255,255,' + (i % 2 ? 0.28 : 0.5) + ')';
                contours(ctx, val, gw, GH, w / gw, h / GH, 0.26 + 0.14 * i);
            }
            var sx = w / ASP, sy = h, big = w > 420;
            function curve(p, q, f) { // a citation, drawn from the new paper back to the older one
                var x0 = p.x * sx, y0 = p.y * sy, x1 = q.x * sx, y1 = q.y * sy;
                var mx = (x0 + x1) / 2 + 0.16 * (y1 - y0), my = (y0 + y1) / 2 - 0.16 * (x1 - x0);
                ctx.beginPath(); ctx.moveTo(x0, y0);
                ctx.quadraticCurveTo(x0 + (mx - x0) * f, y0 + (my - y0) * f, // the first part of the curve, up to the fraction f
                    (1 - f) * (1 - f) * x0 + 2 * f * (1 - f) * mx + f * f * x1, (1 - f) * (1 - f) * y0 + 2 * f * (1 - f) * my + f * f * y1);
                ctx.stroke();
            }
            ctx.lineCap = 'round';
            papers.forEach(function (p) {
                var f = smooth((t - p.t) / 45);
                p.refs.forEach(function (q) {
                    ctx.strokeStyle = 'rgba(20,30,60,' + (0.4 * Math.min(weight(p), weight(q)) + 0.06).toFixed(3) + ')'; ctx.lineWidth = big ? 0.9 : 0.6;
                    curve(p, q, f);
                });
            });
            // The longest chain among the papers in view.
            var best = null;
            papers.forEach(function (p) { if (t - p.t > 45) { var n = 0, q = p; while (q.via) { n++; q = q.via; } if (!best || n > best.n) best = { n: n, p: p }; } });
            for (var b = best && best.p; b && b.via; b = b.via) {
                ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * Math.min(1, 0.15 + weight(b.via))).toFixed(3) + ')'; ctx.lineWidth = big ? 2.2 : 1.5;
                curve(b, b.via, 1);
            }
            papers.forEach(function (p) {
                var a = t - p.t, m = weight(p), rad = (big ? 3.4 : 2.3) * (0.55 + 0.45 * m);
                if (a < 60) { // a ring for each new paper
                    ctx.strokeStyle = 'rgba(255,255,255,' + (1 - a / 60).toFixed(3) + ')'; ctx.lineWidth = 1.4;
                    ctx.beginPath(); ctx.arc(p.x * sx, p.y * sy, rad + a * (big ? 0.3 : 0.17), 0, 7); ctx.stroke();
                }
                ctx.globalAlpha = a < 60 ? 1 : 0.2 + 0.8 * m;
                ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = big ? 1.1 : 0.8;
                ctx.beginPath(); ctx.arc(p.x * sx, p.y * sy, rad, 0, 7); ctx.fill(); ctx.stroke();
                ctx.globalAlpha = 1;
            });
        }
        for (var k = 0; k < 900; k++) step(); // start with a populated map
        return { step: step, draw: draw, seek: function (v) { while (t < 900 + v) step(); draw(); } };
    }

    var ARTS = { sindy: sindyArt, multiscale: multiscaleArt, replica: replicaArt, society: societyArt };

    function start(canvas) {
        var make = ARTS[canvas.getAttribute('data-art')];
        if (!make) return;
        var art = make(canvas), visible = true, running = false;
        art.draw();
        if (reduce) return;
        function frame() {
            if (!visible || document.hidden || sitePaused()) { running = false; return; }
            art.step(); art.draw();
            requestAnimationFrame(frame);
        }
        function kick() { if (!running && visible && !document.hidden && !sitePaused()) { running = true; requestAnimationFrame(frame); } }
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (es) { visible = es[0].isIntersecting; kick(); }).observe(canvas);
        }
        document.addEventListener('visibilitychange', kick);
        document.addEventListener('click', function () { setTimeout(kick, 50); }); // resume after the site's motion toggle
        window.addEventListener('resize', function () { art.draw(); });
        kick();
    }

    function init() { document.querySelectorAll('canvas.post-art').forEach(start); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
