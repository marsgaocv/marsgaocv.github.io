/*
 * Generative cover art for the blog, computed live from each paper's own
 * dynamics. Mount with <canvas class="post-art" data-art="sindy|multiscale|replica|rst|society">.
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
 * rst:        the symmetry behind roto-scale-translation equivariant networks (Gao et al.,
 *             TMLR 2022). A pattern rotates and grows without end, under a slowly changing
 *             deformation; next to it, the same pattern in rotation-scale coordinates,
 *             where the motion is a plain shift.
 * society:    the papers of Ahmad et al. (2026), one page for each of the 936 studies. One page is
 *             written and corrected in orange, the camera pulls back while the wall fills, two waves
 *             turn the pages over and rearrange the topics, and the camera returns. The colors
 *             are the ten research topics, with their real sizes.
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

    /* ───────────── Equivariance: rotating and growing in the plane is a shift in group coordinates ───────────── */
    function rstArt(canvas) {
        // One tile of the pattern, periodic in rotation (columns) and in log2 of the radius (rows, two octaves).
        var TW = 256, TH = 128, OCT = 2, tile = new Float32Array(TW * TH), i, j;
        var M = [[3, 1, 1, 0.3], [2, -1, 0.8, 1.9], [5, 0, 0.5, 4.1], [1, 2, 0.6, 2.6], [4, -2, 0.45, 0.9], [0, 1, 0.45, 5.2], [6, 1, 0.3, 3.3]];
        for (j = 0; j < TH; j++) for (i = 0; i < TW; i++) {
            var th = 2 * Math.PI * i / TW, sc = 2 * Math.PI * j / TH, v0 = 0;
            for (var k = 0; k < M.length; k++) v0 += M[k][2] * Math.cos(M[k][0] * th + M[k][1] * sc + M[k][3]);
            tile[j * TW + i] = v0 / 2.3;
        }
        function look(th, s) { // th in turns, s in octaves
            var x = (th - Math.floor(th)) * TW, y = s / OCT; y = (y - Math.floor(y)) * TH;
            var a = Math.floor(x), b = Math.floor(y), f = x - a, g = y - b, a1 = (a + 1) % TW, b1 = (b + 1) % TH;
            a %= TW; b %= TH;
            return (tile[b * TW + a] * (1 - f) + tile[b * TW + a1] * f) * (1 - g) + (tile[b1 * TW + a] * (1 - f) + tile[b1 * TW + a1] * f) * g;
        }
        var GH = 84, S0 = -3.2, S1 = 1.2, t = 0, L = null;
        function layer(w, h) {
            var c = document.createElement('canvas'), gw = Math.max(8, Math.round(GH * w / h));
            c.width = gw; c.height = GH;
            var x = c.getContext('2d');
            return { c: c, x: x, w: gw, img: x.createImageData(gw, GH), val: new Float32Array(gw * GH), th: new Float32Array(gw * GH), s: new Float32Array(gw * GH), pw: w };
        }
        function build(w, h) {
            var gap = 8, wl = Math.round((w - gap) * 0.64), wr = w - gap - wl, A = layer(wl, h), B = layer(wr, h);
            var asp = wl / h;
            for (var q = 0; q < GH; q++) {
                for (var p = 0; p < A.w; p++) { // the plane, in units of the canvas height
                    var x = ((p + 0.5) / A.w - 0.5) * asp, y = 0.5 - (q + 0.5) / GH;
                    A.th[q * A.w + p] = Math.atan2(y, x) / (2 * Math.PI); A.s[q * A.w + p] = Math.log2(Math.hypot(x, y) * 2 + 1e-6);
                }
                for (p = 0; p < B.w; p++) { B.th[q * B.w + p] = (p + 0.5) / B.w; B.s[q * B.w + p] = S1 - (q + 0.5) / GH * (S1 - S0); }
            }
            L = { w: w, h: h, wl: wl, x: wl + gap, wr: wr, A: A, B: B, asp: asp };
        }
        var ROT = 1 / 2400, GROW = 1 / 420; // turns and octaves per frame
        function wob(th, s) { // the deformation, as a shift of (rotation, log radius)
            var a = 2 * Math.PI * th;
            return [0.012 * Math.sin(2 * a + 2.1 * s + t / 80) + 0.007 * Math.sin(3 * a - 3 * s + t / 57),
                0.085 * Math.sin(3 * a + 1.7 * s - t / 70) + 0.05 * Math.sin(a - 3.1 * s + t / 93)];
        }
        function paint(ctx, l, x, w, h) {
            for (var p = 0; p < l.val.length; p++) {
                var d = wob(l.th[p], l.s[p]), v = look(l.th[p] + d[0] - t * ROT, l.s[p] + d[1] - t * GROW);
                l.val[p] = v;
                var c = lerpColor(SST_STOPS, 0.5 + 0.52 * v);
                l.img.data[4 * p] = c[0]; l.img.data[4 * p + 1] = c[1]; l.img.data[4 * p + 2] = c[2]; l.img.data[4 * p + 3] = 255;
            }
            l.x.putImageData(l.img, 0, 0);
            ctx.save();
            ctx.beginPath(); ctx.rect(x, 0, w, h); ctx.clip(); ctx.translate(x, 0);
            ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(l.c, 0, 0, w, h);
            ctx.lineWidth = 0.8;
            for (var q = 0; q < 6; q++) {
                ctx.strokeStyle = 'rgba(255,255,255,' + (q % 2 ? 0.3 : 0.55) + ')';
                contours(ctx, l.val, l.w, GH, w / l.w, h / GH, -0.75 + q * 0.3);
            }
            ctx.restore();
        }
        function dot(ctx, x, y, r) {
            ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
        }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            if (!L || L.w !== w || L.h !== h) build(w, h);
            ctx.clearRect(0, 0, w, h);
            paint(ctx, L.A, 0, L.wl, h); paint(ctx, L.B, L.x, L.wr, h);
            // Three points carried by the rotation and scaling: spirals on the left, straight lines on the right.
            ctx.lineCap = 'round';
            for (var n = 0; n < 3; n++) {
                var span = S1 - S0, life = span / GROW, age = (t + n * life / 3) % life, turn0 = 0.08 + n / 3 + 0.21 * Math.floor((t + n * life / 3) / life);
                var prev = null, r = w > 420 ? 4.5 : 3.2;
                for (var b = Math.max(0, age - 300); ; b = Math.min(age, b + 12)) {
                    var s = S0 + b * GROW, th = turn0 + b * ROT, rad = Math.pow(2, s) / 2 * h, a = 2 * Math.PI * th;
                    var now = [L.wl / 2 + rad * Math.cos(a), h / 2 - rad * Math.sin(a), L.x + (th - Math.floor(th)) * L.wr, (S1 - s) / span * h];
                    if (prev) {
                        ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * (1 - (age - b) / 300)).toFixed(3) + ')'; ctx.lineWidth = 1.8;
                        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, L.wl, h); ctx.clip();
                        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(now[0], now[1]); ctx.stroke(); ctx.restore();
                        if (now[2] >= prev[2]) { ctx.beginPath(); ctx.moveTo(prev[2], prev[3]); ctx.lineTo(now[2], now[3]); ctx.stroke(); }
                    }
                    prev = now;
                    if (b >= age) break;
                }
                if (prev[0] < L.wl - r && prev[0] > r && prev[1] > -r && prev[1] < h + r) dot(ctx, prev[0], prev[1], r);
                dot(ctx, Math.max(L.x + r, Math.min(w - r, prev[2])), prev[3], r);
            }
        }
        return { step: function () { t += 1; }, draw: draw, seek: function (v) { t = v; draw(); } };
    }

    /* ───────────── A society of AI scientists: papers raise the terrain around them and cite recent neighbors ───────────── */
    function societyArt(canvas) {
        var TOTAL = 936, T = 1920, HOLD = 1000, WAVE = 310, WAVES = 2, END = 1620, t = 990, Z0 = 10.5, wall = null;
        var TOPICS = [238, 137, 144, 98, 94, 70, 15, 77, 48, 15]; // studies per topic, from the paper
        var COLORS = ['#483e8c', '#dfe8f6', '#1b76d2', '#c9c3ea', '#123f86', '#8fbdee', '#ffffff', '#7a70c0', '#eceaf8', '#5a9be0'];
        var DARK = [1, 0, 1, 0, 1, 0, 0, 1, 0, 1];
        function rnd(i, k) { var x = Math.sin(12.9898 * (i + 1) + 78.233 * k) * 43758.5453; return x - Math.floor(x); }
        function build(w, h) { // pages in rows, numbered from the center outward
            var rows = Math.round(Math.sqrt(TOTAL * 0.8 * h / w)), cols = Math.ceil(TOTAL / rows), cells = [], i, j;
            var ci = Math.floor(cols / 2), cj = Math.floor(rows / 2);
            for (j = 0; j < rows; j++) for (i = 0; i < cols; i++) {
                var dx = (i - ci) / cols, dy = (j - cj) / rows;
                cells.push({ i: i, j: j, d: i === ci && j === cj ? -1 : Math.pow(dx * dx * dx * dx + dy * dy * dy * dy, 0.25) + 0.035 * rnd(i + 97 * j, 1) });
            }
            cells.sort(function (a, b) { return a.d - b.d; });
            cells.length = TOTAL;
            // Topics are patches on the wall, and each has as many pages as the study has papers.
            // The first wave rearranges the patches, and the second one brings back the first arrangement.
            cells.forEach(function (c) { c.topics = []; c.when = []; });
            function field(c, e) {
                var x = (c.i + 0.5 - cols / 2) / rows, y = (c.j + 0.5) / rows - 0.5, a = 1.9 * e;
                return x * Math.cos(a) + 1.6 * y * Math.sin(a) + 0.45 * Math.sin(4.2 * y + 1.5 * x + 2.1 * e) + 0.25 * Math.sin(3.4 * x - 3 * y - 1.3 * e);
            }
            for (var e = 0; e < WAVES; e++) {
                cells.map(function (c) { return { c: c, v: field(c, e) }; }).sort(function (a, b) { return a.v - b.v; }).forEach(function (o, n) {
                    for (var k = 0; n >= TOPICS[k]; k++) n -= TOPICS[k];
                    o.c.topics.push(k);
                });
                cells.forEach(function (c, n) { // the first wave starts at the left, the second at the center
                    var x = (c.i + 0.5) / cols, y = (c.j + 0.5) / rows, d = Math.sqrt((x - 0.5) * (x - 0.5) + 0.3 * (y - 0.5) * (y - 0.5)) / 0.57;
                    var far = e === 0 ? 0.85 * x + 0.15 * y : d;
                    c.when.push(HOLD + e * WAVE + 165 * far + 10 * rnd(n, 40 + e));
                });
            }
            cells.forEach(function (c, n) {
                c.lines = []; for (var k = 0; k < 7; k++) c.lines.push(k === 6 ? 0.35 + 0.4 * rnd(n, k + 3) : 0.82 + 0.18 * rnd(n, k + 3));
                c.fig = n > 0 && rnd(n, 12) < 0.35; c.fix = n === 0 ? 3 : rnd(n, 13) < 0.09 ? (c.fig ? 5 : 1 + Math.floor(5 * rnd(n, 14))) : -1;
            });
            return { w: w, h: h, rows: rows, cols: cols, cells: cells, ci: ci, cj: cj };
        }
        // One loop: write and correct one paper, pull back over the wall, let the waves pass, return.
        function camera(u) {
            var a = u < 300 ? 0 : u < 960 ? smooth((u - 300) / 660) : u < END ? 1 : 1 - smooth((u - END) / 300);
            return { a: a, z: Math.pow(Z0, 1 - a) };
        }
        var born = []; // frame of the loop at which the n-th page appears
        (function () {
            for (var n = 0, u = 200; n < TOTAL; u++) {
                var z = camera(u).z, m = u >= 960 ? TOTAL : 1 + 7 * smooth((u - 200) / 160) + (TOTAL - 8) * (1 / (z * z) - 1 / (Z0 * Z0)) / (1 - 1 / (Z0 * Z0));
                while (n < TOTAL && n < m) born[n++] = u;
            }
            born[0] = 0;
        })();
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h, u = t % T, cam = camera(u), k;
            if (!w || !h) return;
            if (!wall || wall.w !== w || wall.h !== h) wall = build(w, h);
            var cw = w / wall.cols * cam.z, ch = h / wall.rows * cam.z;
            // The camera starts on the first page and ends on the center of the wall.
            var blend = (1 / cam.z - 1 / Z0) / (1 - 1 / Z0);
            var cx = (wall.ci + 0.5) * (1 - blend) + wall.cols / 2 * blend, cy = (wall.cj + 0.5) * (1 - blend) + wall.rows / 2 * blend;
            ctx.fillStyle = '#e9edf5'; ctx.fillRect(0, 0, w, h);
            var ph = Math.min(0.88 * ch, 0.86 * cw / 0.77), pw = Math.min(0.86 * cw, ph * 0.84);
            wall.cells.forEach(function (c, n) {
                var x = w / 2 + (c.i + 0.5 - cx) * cw, y = h / 2 + (c.j + 0.5 - cy) * ch;
                if (x < -cw || x > w + cw || y < -ch || y > h + ch) return;
                var age = u - born[n] - 30 * rnd(n, 20) * (n > 0), show = n === 0 ? 1 : smooth(age / 34);
                var gone = smooth((u - END - 10 - 200 * rnd(n, 21)) / 60);
                if (n > 0) show *= 1 - gone;
                if (show <= 0) return;
                // A wave turns the page over to its next topic.
                var e = 0, turn = 1;
                while (e < WAVES && u > c.when[e] + 20) e++;
                for (k = 0; k < WAVES; k++) { var q0 = Math.abs(u - c.when[k] - 20) / 20; if (q0 < 1) turn = Math.sin(Math.PI / 2 * q0); }
                var topic = c.topics[e % WAVES];
                // Pages rise for a moment, as if another paper cites them.
                var beat = (u + 1000 * rnd(n, 22)) % 520, lift = n > 0 && u > born[n] + 90 && beat < 60 ? Math.sin(Math.PI * beat / 60) : 0;
                var W = pw * show * Math.max(0.04, turn), H = ph * (0.75 + 0.25 * show), up1 = 1 + 0.16 * lift;
                W *= up1; H *= up1; x -= W / 2; y -= H / 2;
                ctx.fillStyle = 'rgba(30,36,80,' + (0.13 + 0.12 * lift).toFixed(3) + ')';
                ctx.fillRect(x + 0.05 * pw * up1, y + 0.045 * ph * up1, W, H);
                ctx.fillStyle = COLORS[topic]; ctx.fillRect(x, y, W, H);
                var ink = DARK[topic] ? '255,255,255' : '40,38,92', m = 0.13 * W, lw = W - 2 * m, row = H * 0.098;
                // Text is written line by line on a new page.
                var pen = n === 0 ? (u > END + 180 ? 9 * (1 - smooth((u - END - 180) / 100)) : u / 16) : age / 9;
                function line(yy, len, f, style) { f = Math.max(0, Math.min(1, f)); if (f > 0) { ctx.fillStyle = style; ctx.fillRect(x + m, yy, lw * len * f, row * 0.42); } }
                ctx.fillStyle = 'rgba(' + ink + ',0.95)';
                ctx.fillRect(x + m, y + 0.1 * H, lw * 0.72 * Math.max(0, Math.min(1, pen)), row * 0.72);
                for (k = 0; k < 7; k++) {
                    var yy = y + 0.255 * H + k * row, f = pen - 1 - k;
                    if (c.fig && k < 4) continue;
                    if (k !== c.fix) { line(yy, c.lines[k], f, 'rgba(' + ink + ',0.55)'); continue; }
                    // A correction: the line is struck out and written again in orange.
                    var s = n === 0 ? (u > END + 180 ? 0 : (u - 150) / 26) : (age - 80) / 14, q = Math.max(0, Math.min(1, s - 1.2));
                    if (s < 1.2) line(yy, c.lines[k], f, 'rgba(' + ink + ',0.55)');
                    else line(yy, c.lines[k], 1, 'rgba(' + ink + ',' + (0.55 * (1 - q)).toFixed(3) + ')');
                    if (s > 0 && s < 2.4) { ctx.fillStyle = 'rgba(214,90,48,' + Math.max(0, Math.min(1, 2.4 - s)).toFixed(3) + ')'; ctx.fillRect(x + m, yy + row * 0.13, lw * c.lines[k] * Math.min(1, s), row * 0.16); }
                    if (q > 0) { ctx.fillStyle = '#ec8a5e'; ctx.fillRect(x + m, yy - row * 0.1, lw * c.lines[k] * q, row * 0.62); }
                }
                if (c.fig && pen > 1) { // a small bar chart in place of four lines
                    var fh = 3.5 * row, up = smooth((pen - 1) / 4);
                    ctx.fillStyle = 'rgba(' + ink + ',0.8)';
                    for (k = 0; k < 4; k++) { var bh = fh * (0.3 + 0.7 * rnd(n, 30 + k)) * up; ctx.fillRect(x + m + lw * k / 4, y + 0.255 * H + fh - bh, lw * 0.17, bh); }
                }
            });
        }
        return { step: function () { t++; }, draw: draw, seek: function (v) { t = v; draw(); } };
    }

    var ARTS = { sindy: sindyArt, multiscale: multiscaleArt, replica: replicaArt, rst: rstArt, society: societyArt };

    function start(canvas) {
        var name = canvas.getAttribute('data-art'), make = ARTS[name] || (window.PostArts || {})[name]; // the rest are in pub-art.js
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
