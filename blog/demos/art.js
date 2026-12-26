/*
 * Generative cover art for the blog, computed live from each paper's own
 * dynamics. Mount with <canvas class="post-art" data-art="sindy|multiscale">.
 *
 * sindy:      the SINDy-SHRED pipeline on sea-surface temperature (PNAS 2026):
 *             a coarse ocean field with three sensors, their scrolling histories,
 *             the learned latent ODE integrated live with a dashed forecast, and
 *             the sparse coefficient matrix whose cells light up with each
 *             term's current contribution.
 * multiscale: the two-scale Lorenz-96 system of Bao et al. (K = 8, J = 32,
 *             F = 10, b = c = 10, h = 1). One site is split into a slow and a
 *             fast band, and two reconstructions with equal NRMSE are scored
 *             band by band: model A drops the fast band, model B damps the slow.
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

    function pushTrace(buf, v, max) {
        buf.push(v);
        if (buf.length > max) buf.shift();
    }

    function drawTrace(ctx, buf, x0, x1, yc, amp, color, width) {
        if (buf.length < 2) return;
        ctx.strokeStyle = color; ctx.lineWidth = width;
        ctx.beginPath();
        var n = buf.length;
        for (var i = 0; i < n; i++) {
            var x = x1 - (n - 1 - i) / (n - 1) * (x1 - x0);
            var y = yc - buf[i] * amp;
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.stroke();
    }

    function label(ctx, txt, x, y, align, size, color) {
        ctx.font = (size || 12) + 'px Arial, Helvetica, sans-serif';
        ctx.fillStyle = color || '#000';
        ctx.textAlign = align || 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, x, y);
    }

    function arrow(ctx, x0, x1, y) {
        ctx.strokeStyle = '#000'; ctx.fillStyle = '#000'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1 - 8, y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x1 - 9, y - 4); ctx.lineTo(x1 - 9, y + 4); ctx.fill();
    }

    function mix(c0, c1, t) {
        return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }

    /* ───────────── SINDy-SHRED: field → sensors → latent ODE → sparse Ξ ───────────── */
    // The sparse coefficient matrix Ξ that SINDy-SHRED learns on global sea-surface
    // temperature (PNAS 2026). Rows: library terms; columns: dz1/dt, dz2/dt, dz3/dt.
    var LIB = ['1', 'z\u2081', 'z\u2082', 'z\u2083', 'z\u2081\u00b2', 'z\u2081z\u2082', 'z\u2081z\u2083', 'z\u2082\u00b2', 'z\u2082z\u2083', 'z\u2083\u00b2'];
    var XI = [[0, 0, 0], [0, -3.10, 2.72], [4.68, 0, -5.55], [-2.37, 3.25, 0],
        [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    function theta(z) {
        return [1, z[0], z[1], z[2], z[0] * z[0], z[0] * z[1], z[0] * z[2], z[1] * z[1], z[1] * z[2], z[2] * z[2]];
    }
    function sindyRHS(z) {
        var th = theta(z), d = [0, 0, 0];
        for (var r = 0; r < LIB.length; r++) for (var k = 0; k < 3; k++) d[k] += XI[r][k] * th[r];
        return d;
    }

    // A coarse ocean map (longitude 0..360, latitude -90..90) with rough continents.
    var GW = 72, GH = 36;
    var LAND = [[260, 45, 35, 22], [300, -15, 14, 28], [20, 5, 22, 30], [95, 50, 62, 20], [135, -25, 17, 10]];
    function dlon(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
    function isLand(lon, lat) {
        if (lat < -68) return true;
        for (var i = 0; i < LAND.length; i++) {
            var L = LAND[i], dx = dlon(lon, L[0]) / L[2], dy = (lat - L[1]) / L[3];
            if (dx * dx + dy * dy < 1) return true;
        }
        return false;
    }
    var SENSORS = [[200, 8, BLUE], [325, 32, PURPLE], [75, -32, ORANGE]];
    var COLD = [27, 118, 210], MID = [246, 246, 246], WARM = [220, 137, 105];

    function sindyArt(canvas) {
        var z = [1, 0, 0.3], trail = [], sensors = [[], [], []], meanNorm = 1, theta0 = 0.6;
        var DT = 1 / 360; // time in years: one seasonal cycle is about 6 s at 60 fps
        var grid = document.createElement('canvas'); grid.width = GW; grid.height = GH;
        var gctx = grid.getContext('2d'), img = gctx.createImageData(GW, GH);
        var land = [], lats = [], lons = [];
        for (var j = 0; j < GH; j++) for (var i = 0; i < GW; i++) {
            var lon = (i + 0.5) / GW * 360, lat = 90 - (j + 0.5) / GH * 180;
            lons.push(lon); lats.push(lat); land.push(isLand(lon, lat));
        }
        var E, center, scale, sAmp = [1, 1, 1], sMean = [0, 0, 0];

        function planeCoords(p) {
            var q = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
            return [0, 1, 2].map(function (r) { return (q[0] * E[r][0] + q[1] * E[r][1] + q[2] * E[r][2]) / scale; });
        }
        // Decoder stand-in: the field is a fixed spatial pattern plus latent-weighted modes
        // (a hemispheric seasonal mode and a tropical Pacific mode).
        function sst(lon, lat, c) {
            var phi = lat * Math.PI / 180;
            var pac = Math.exp(-Math.pow(dlon(lon, 235) / 45, 2) - Math.pow(lat / 14, 2));
            return 0.95 * Math.cos(phi) - 0.15 + 0.32 * c[0] * Math.sin(phi) * (0.5 + 0.5 * Math.cos(phi)) + 0.22 * c[1] * pac;
        }
        function readSensors(c) {
            return SENSORS.map(function (s) { return sst(s[0], s[1], c); });
        }

        function step() {
            rk4(sindyRHS, z, DT / 2); rk4(sindyRHS, z, DT / 2);
            // The learned eigenvalues have small real parts (slow growth or decay);
            // rescale gently so the picture stays a steady orbit.
            var nrm = Math.hypot(z[0], z[1], z[2]);
            meanNorm += 0.01 * (nrm - meanNorm);
            var g = Math.pow(1 / meanNorm, 0.02);
            z[0] *= g; z[1] *= g; z[2] *= g;
            trail.push(z.slice());
            if (trail.length > 420) trail.shift();
            if (E) {
                var v = readSensors(planeCoords(z));
                for (var k = 0; k < 3; k++) pushTrace(sensors[k], (v[k] - sMean[k]) / sAmp[k] + 0.06 * (Math.random() - 0.5), 240);
            }
            theta0 += 0.0025;
        }

        function drawField(ctx, x, y, fw, fh, c) {
            for (var p = 0; p < GW * GH; p++) {
                var col;
                if (land[p]) col = [214, 214, 214];
                else {
                    var t = Math.max(0, Math.min(1, 0.5 + 1.5 * (sst(lons[p], lats[p], c) - 0.4)));
                    col = t < 0.5 ? mix(COLD, MID, t / 0.5) : mix(MID, WARM, (t - 0.5) / 0.5);
                }
                img.data[4 * p] = col[0]; img.data[4 * p + 1] = col[1]; img.data[4 * p + 2] = col[2]; img.data[4 * p + 3] = 255;
            }
            gctx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(grid, x, y, fw, fh);
            ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, fw - 1, fh - 1);
            SENSORS.forEach(function (s) {
                var sx = x + s[0] / 360 * fw, sy = y + (90 - s[1]) / 180 * fh;
                ctx.fillStyle = s[2]; ctx.strokeStyle = '#000';
                ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, 7); ctx.fill(); ctx.stroke();
            });
        }

        function drawOrbit(ctx, cx, cy, R) {
            // View the orbit in its own plane: the learned matrix is non-normal, so in raw
            // coordinates the seasonal loop is a very thin ellipse.
            var tilt = 0.35 + 0.25 * Math.sin(theta0), spin = theta0 * 0.6;
            var cs = Math.cos(spin), sn = Math.sin(spin), ctl = Math.cos(tilt), stl = Math.sin(tilt);
            function proj(p) {
                var c = planeCoords(p), x = c[0] * cs - c[1] * sn, y = c[0] * sn + c[1] * cs;
                return [cx + x * R, cy - (y * ctl - c[2] * stl) * R * 0.75];
            }
            ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
            [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(function (e) {
                var k = 1.25 * scale;
                var a = proj([center[0] - e[0] * k, center[1] - e[1] * k, center[2] - e[2] * k]);
                var b = proj([center[0] + e[0] * k, center[1] + e[1] * k, center[2] + e[2] * k]);
                ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            });
            for (var i = 1; i < trail.length; i++) {
                var a = proj(trail[i - 1]), b = proj(trail[i]), age = i / trail.length;
                ctx.strokeStyle = 'rgba(27,118,210,' + (0.08 + 0.85 * age).toFixed(3) + ')';
                ctx.lineWidth = 0.8 + 1.8 * age;
                ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
            // Forecast: integrate the learned ODE forward from the current state.
            var f = z.slice(), prev = proj(f);
            ctx.strokeStyle = ORANGE; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
            ctx.beginPath(); ctx.moveTo(prev[0], prev[1]);
            for (var s = 0; s < 120; s++) { rk4(sindyRHS, f, DT); var p = proj(f); ctx.lineTo(p[0], p[1]); }
            ctx.stroke(); ctx.setLineDash([]);
            var head = proj(z);
            ctx.fillStyle = ORANGE; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(head[0], head[1], 5, 0, 7); ctx.fill(); ctx.stroke();
        }

        function drawXi(ctx, x0, y0, x1, y1) {
            var th = theta(z), labW = 44, cw = (x1 - x0 - labW) / 3, rh = (y1 - y0) / (LIB.length + 1);
            var heads = ['dz\u2081/dt', 'dz\u2082/dt', 'dz\u2083/dt'];
            for (var k = 0; k < 3; k++) label(ctx, heads[k], x0 + labW + (k + 0.5) * cw, y0 + rh * 0.5, 'center', 11);
            for (var r = 0; r < LIB.length; r++) {
                var yy = y0 + (r + 1) * rh;
                label(ctx, LIB[r], x0 + labW - 6, yy + rh / 2, 'right', 11);
                for (k = 0; k < 3; k++) {
                    var xx = x0 + labW + k * cw, xi = XI[r][k];
                    if (xi) {
                        // Opacity follows the term's current contribution |xi * theta(z)|.
                        var contrib = Math.min(1, Math.abs(xi * th[r]) / (5.55 * scale * 1.2));
                        var base = xi > 0 ? WARM : COLD;
                        ctx.fillStyle = 'rgba(' + base.join(',') + ',' + (0.25 + 0.75 * contrib).toFixed(3) + ')';
                        ctx.fillRect(xx + 1, yy + 1, cw - 2, rh - 2);
                        label(ctx, xi.toFixed(2).replace('-', '\u2212'), xx + cw / 2, yy + rh / 2, 'center', 10);
                    } else {
                        ctx.strokeStyle = '#e3e3e3'; ctx.lineWidth = 1;
                        ctx.strokeRect(xx + 1.5, yy + 1.5, cw - 3, rh - 3);
                    }
                }
            }
        }

        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            ctx.clearRect(0, 0, w, h);
            var c = planeCoords(z);
            if (w > 560) {
                var labY = h - 16, top = 14, bot = h - 34, mid = (top + bot) / 2;
                var fw = w * 0.27, fh = Math.min(fw / 2, bot - top), fx = w * 0.02, fy = mid - fh / 2;
                drawField(ctx, fx, fy, fw, fh, c);
                label(ctx, 'Field and three sensors', fx + fw / 2, labY);
                var tx0 = w * 0.33, tx1 = w * 0.49;
                [0, 1, 2].forEach(function (k) {
                    var yc = top + (k + 0.5) * (bot - top) / 3;
                    drawTrace(ctx, sensors[k], tx0, tx1, yc, (bot - top) * 0.11, '#000', 1.1);
                    var last = sensors[k][sensors[k].length - 1] || 0;
                    ctx.fillStyle = SENSORS[k][2]; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
                    ctx.beginPath(); ctx.arc(tx1, yc - last * (bot - top) * 0.11, 3.5, 0, 7); ctx.fill(); ctx.stroke();
                });
                label(ctx, 'Sensor histories', (tx0 + tx1) / 2, labY);
                arrow(ctx, w * 0.305, w * 0.325, mid);
                arrow(ctx, w * 0.505, w * 0.545, mid);
                var R = Math.min((bot - top) * 0.5, w * 0.085);
                drawOrbit(ctx, w * 0.635, mid, R);
                label(ctx, 'Latent state and forecast', w * 0.635, labY);
                arrow(ctx, w * 0.73, w * 0.765, mid);
                drawXi(ctx, w * 0.77, top - 4, w * 0.985, bot + 4);
                label(ctx, 'Sparse equations \u039e', w * 0.89, labY);
            } else {
                var fw2 = w * 0.54, fh2 = Math.min(fw2 / 2, h * 0.8);
                drawField(ctx, w * 0.03, (h - fh2) / 2, fw2, fh2, c);
                drawOrbit(ctx, w * 0.79, h / 2, Math.min(h * 0.36, w * 0.17));
            }
        }

        for (var n = 0; n < 500; n++) step();
        // Orthonormal basis of the loop's plane from one cycle of the trajectory.
        var cyc = trail.slice(-360);
        center = [0, 0, 0];
        cyc.forEach(function (p) { for (var d = 0; d < 3; d++) center[d] += p[d] / cyc.length; });
        function sub(p) { return [p[0] - center[0], p[1] - center[1], p[2] - center[2]]; }
        function unit(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
        var e1 = unit(sub(cyc[0])), w2 = sub(cyc[90]);
        var dp = w2[0] * e1[0] + w2[1] * e1[1] + w2[2] * e1[2];
        var e2 = unit([w2[0] - dp * e1[0], w2[1] - dp * e1[1], w2[2] - dp * e1[2]]);
        var e3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        E = [e1, e2, e3]; scale = 0;
        cyc.forEach(function (p) {
            var q = sub(p);
            scale = Math.max(scale, Math.hypot(q[0] * e1[0] + q[1] * e1[1] + q[2] * e1[2], q[0] * e2[0] + q[1] * e2[1] + q[2] * e2[2]));
        });
        // Sensor read-outs, centered and normalized to unit amplitude over one cycle.
        var reads = cyc.map(function (p) { return readSensors(planeCoords(p)); });
        for (var k = 0; k < 3; k++) {
            var col = reads.map(function (r) { return r[k]; });
            var lo = Math.min.apply(null, col), hi = Math.max.apply(null, col);
            sMean[k] = (lo + hi) / 2; sAmp[k] = (hi - lo) / 2 || 1;
        }
        for (n = 0; n < 240; n++) step();
        return { step: step, draw: draw };
    }

    /* ───────────── Multiscale: one signal, two bands, two models with equal error ───────────── */
    function movingAverage(a, W) {
        var out = new Array(a.length);
        for (var i = 0; i < a.length; i++) {
            var lo = Math.max(0, i - W), hi = Math.min(a.length - 1, i + W), s = 0;
            for (var j = lo; j <= hi; j++) s += a[j];
            out[i] = s / (hi - lo + 1);
        }
        return out;
    }

    function multiscaleArt(canvas) {
        var K = 8, J = 32, N = K * J, F = 10, b = 10, c = 10, hc = 1;
        var cpl = hc * c / b;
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
        var trace = [], DT = 0.0025, BAND_W = 6, LEN = 300;
        var bars = [0, 0, 0, 0, 0, 0], st = null, amps = [0, 0];
        function step() {
            for (var r = 0; r < 3; r++) rk4(f, s, DT);
            pushTrace(trace, s[0] + 10 * s[K], LEN);
        }
        // Split the observed site into slow and fast bands, then build two
        // reconstructions with the same overall error: model A drops the fast band,
        // model B keeps it but damps the slow band.
        function analyse() {
            var n = trace.length, su = movingAverage(trace, BAND_W), m = 0, vs = 0, vf = 0, vu = 0, mu = 0, i;
            var fu = trace.map(function (v, i) { return v - su[i]; });
            for (i = 0; i < n; i++) { m += su[i] / n; mu += trace[i] / n; }
            for (i = 0; i < n; i++) { vs += (su[i] - m) * (su[i] - m); vf += fu[i] * fu[i]; vu += (trace[i] - mu) * (trace[i] - mu); }
            var alpha = Math.sqrt(vf / vs);
            var A = su.slice(), B = trace.map(function (v, i) { return v - alpha * (su[i] - m); });
            function score(R) {
                var sr = movingAverage(R, BAND_W), e = 0, es = 0, ef = 0;
                for (var i = 0; i < n; i++) {
                    var d = R[i] - trace[i], ds = sr[i] - su[i];
                    e += d * d; es += ds * ds; ef += (d - ds) * (d - ds);
                }
                return { nrmse: Math.sqrt(e / vu), slow: es / vs, fast: ef / vf, sr: sr };
            }
            var a = score(A), bb = score(B);
            return { su: su, fu: fu, m: m, A: A, B: B, a: a, b: bb, ampS: 1.1 * Math.max.apply(null, su.map(function (v) { return Math.abs(v - m); })), ampF: 1.1 * Math.max.apply(null, fu.map(Math.abs)) };
        }
        function slowAt(phi) { // periodic Catmull-Rom interpolation of X over angle
            var x = phi / (2 * Math.PI) * K, k = Math.floor(x), t = x - k;
            var p0 = s[(k - 1 + K) % K], p1 = s[k % K], p2 = s[(k + 1) % K], p3 = s[(k + 2) % K];
            return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
        }
        function drawRings(ctx, cx, cy, R) {
            var off = -Math.PI / 2;
            ctx.strokeStyle = ORANGE; ctx.lineWidth = 1.3;
            ctx.beginPath();
            for (var j = 0; j <= N; j++) {
                var phi = off + 2 * Math.PI * j / N, r = R * (0.84 + 0.13 * s[K + (j % N)]);
                var x = cx + r * Math.cos(phi), y = cy + r * Math.sin(phi);
                if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
            ctx.strokeStyle = PURPLE; ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (var m = 0; m <= 240; m++) {
                var ph = 2 * Math.PI * m / 240, rr = R * (0.36 + 0.04 * slowAt(ph));
                var xx = cx + rr * Math.cos(off + ph), yy = cy + rr * Math.sin(off + ph);
                if (m) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy);
            }
            ctx.stroke();
            ctx.fillStyle = PURPLE; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
            for (var k = 0; k < K; k++) {
                var pk = 2 * Math.PI * k / K, rk = R * (0.36 + 0.04 * s[k]);
                ctx.beginPath(); ctx.arc(cx + rk * Math.cos(off + pk), cy + rk * Math.sin(off + pk), k === 0 ? 4.5 : 3, 0, 7);
                ctx.fill(); if (k === 0) ctx.stroke();
            }
        }
        function series(ctx, a, x0, x1, yc, amp, color, width, dash) {
            ctx.setLineDash(dash || []);
            drawTrace(ctx, a, x0, x1, yc, amp, color, width);
            ctx.setLineDash([]);
        }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            ctx.clearRect(0, 0, w, h);
            if (w <= 560) { drawRings(ctx, w / 2, h / 2, h * 0.44); return; }
            st = analyse();
            // Smooth the display scales so the rows do not jump as bursts enter and leave.
            amps[0] = amps[0] ? amps[0] + 0.05 * (st.ampS - amps[0]) : st.ampS;
            amps[1] = amps[1] ? Math.max(st.ampF * 0.8, amps[1] + 0.05 * (st.ampF - amps[1])) : st.ampF;
            st.ampS = Math.max(amps[0], st.ampS * 0.9); st.ampF = amps[1];
            var top = 12, bot = h - 34, labY = h - 16, mid = (top + bot) / 2;
            drawRings(ctx, w * 0.13, mid, Math.min((bot - top) * 0.5, w * 0.12));
            label(ctx, 'Two-scale Lorenz-96', w * 0.13, labY);
            arrow(ctx, w * 0.255, w * 0.29, mid);

            // Traces: slow band and fast band of one site (each scaled to its own range).
            var x0 = w * 0.30, x1 = w * 0.70, rowH = (bot - top) / 2;
            var ys = top + rowH * 0.5, yf = top + rowH * 1.5;
            var slowT = st.su.map(function (v) { return (v - st.m) / st.ampS; });
            var slowA = st.a.sr.map(function (v) { return (v - st.m) / st.ampS; });
            var slowB = st.b.sr.map(function (v) { return (v - st.m) / st.ampS; });
            ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1;
            [ys, yf].forEach(function (y) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); });
            series(ctx, slowA, x0, x1, ys, rowH * 0.45, BLUE, 3.2);
            series(ctx, slowB, x0, x1, ys, rowH * 0.45, ORANGE, 1.8, [5, 3]);
            series(ctx, slowT, x0, x1, ys, rowH * 0.45, '#000', 1.1);
            var fastT = st.fu.map(function (v) { return v / st.ampF; });
            var fastA = st.A.map(function (v, i) { return (v - st.a.sr[i]) / st.ampF; });
            var fastB = st.B.map(function (v, i) { return (v - st.b.sr[i]) / st.ampF; });
            series(ctx, fastB, x0, x1, yf, rowH * 0.45, ORANGE, 3.2);
            series(ctx, fastA, x0, x1, yf, rowH * 0.45, BLUE, 1.8, [5, 3]);
            series(ctx, fastT, x0, x1, yf, rowH * 0.45, '#000', 1.0);
            label(ctx, 'slow band', x0, top + 4, 'left', 11);
            label(ctx, 'fast band', x0, top + rowH + 4, 'left', 11);
            // legend
            var lx = x0, ly = labY;
            [['#000', 'truth'], [BLUE, 'model A'], [ORANGE, 'model B']].forEach(function (e, k) {
                var xx = lx + k * (x1 - x0) / 3.2;
                ctx.strokeStyle = e[0]; ctx.lineWidth = 2.4;
                ctx.beginPath(); ctx.moveTo(xx, ly); ctx.lineTo(xx + 18, ly); ctx.stroke();
                label(ctx, e[1], xx + 24, ly, 'left', 12);
            });

            // Bars: overall NRMSE (equal by construction) and per-band normalized error.
            var target = [st.a.nrmse, st.b.nrmse, st.a.slow, st.b.slow, st.a.fast, st.b.fast];
            for (var q = 0; q < 6; q++) bars[q] += 0.15 * (Math.min(1.2, target[q]) - bars[q]);
            var bx0 = w * 0.76, bx1 = w * 0.985, by0 = top + 14, by1 = bot - 12;
            ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(bx0, by1 + 0.5); ctx.lineTo(bx1, by1 + 0.5); ctx.stroke();
            ctx.setLineDash([3, 3]); ctx.strokeStyle = '#d0d0d0';
            var yOne = by1 - (by1 - by0) / 1.2;
            ctx.beginPath(); ctx.moveTo(bx0, yOne); ctx.lineTo(bx1, yOne); ctx.stroke(); ctx.setLineDash([]);
            label(ctx, '1', bx0 - 4, yOne, 'right', 10);
            var groupW = (bx1 - bx0) / 3, bw = groupW * 0.3;
            ['NRMSE', 'slow', 'fast'].forEach(function (name, gI) {
                var gx = bx0 + gI * groupW + groupW / 2;
                [BLUE, ORANGE].forEach(function (col, k) {
                    var v = bars[gI * 2 + k], bh = v / 1.2 * (by1 - by0);
                    ctx.fillStyle = col;
                    ctx.fillRect(gx - bw - 1 + k * (bw + 2), by1 - bh, bw, bh);
                });
                label(ctx, name, gx, by1 + 11, 'center', 11);
            });
            label(ctx, 'Error by band', (bx0 + bx1) / 2, labY);
        }
        for (i = 0; i < 1500; i++) step();
        return { step: step, draw: draw };
    }

    var ARTS = { sindy: sindyArt, multiscale: multiscaleArt };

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
