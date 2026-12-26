/*
 * Generative cover art for the blog, computed live from each paper's own
 * dynamics. Mount with <canvas class="post-art" data-art="sindy|multiscale">.
 *
 * sindy:      the latent ODE that SINDy-SHRED learns on global sea-surface
 *             temperature (PNAS 2026, Eq. 18), integrated with RK4 and slowly
 *             rotated, fed by three scrolling "sensor" read-outs.
 * multiscale: the two-scale Lorenz-96 system of Bao et al. (K = 8 slow and
 *             J = 32 fast variables per slow one, F = 10, b = c = 10, h = 1),
 *             drawn as a slow ring and a fast ring, beside a scrolling trace
 *             of one site u = X + 3Y with its slow part.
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

    /* ───────────── SINDy-SHRED: learned SST latent ODE ───────────── */
    function sindyArt(canvas) {
        var f = function (z) {
            return [4.68 * z[1] - 2.37 * z[2], -3.10 * z[0] + 3.25 * z[2], 2.72 * z[0] - 5.55 * z[1]];
        };
        var z = [1, 0, 0.3], trail = [], sensors = [[], [], []], meanNorm = 1, theta = 0.6;
        var W = [[0.8, 0.5, -0.3], [-0.2, 0.9, 0.4], [0.5, -0.4, 0.8]];
        var DT = 1 / 360; // time in years: one seasonal cycle is about 6 s at 60 fps

        function step() {
            rk4(f, z, DT / 2); rk4(f, z, DT / 2);
            // Learned eigenvalues have small positive real parts (slow growth);
            // rescale gently so the picture stays a steady orbit.
            var nrm = Math.hypot(z[0], z[1], z[2]);
            meanNorm += 0.01 * (nrm - meanNorm);
            var g = Math.pow(1 / meanNorm, 0.02);
            z[0] *= g; z[1] *= g; z[2] *= g;
            trail.push(z.slice());
            if (trail.length > 420) trail.shift();
            for (var i = 0; i < 3; i++) {
                var s = W[i][0] * z[0] + W[i][1] * z[1] + W[i][2] * z[2];
                pushTrace(sensors[i], s + 0.05 * (Math.random() - 0.5), 260);
            }
            theta += 0.0025;
        }

        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            ctx.clearRect(0, 0, w, h);
            var wide = w > 420;
            var cx = wide ? w * 0.72 : w / 2, cy = h / 2, R = Math.min(h * 0.55, (wide ? w * 0.22 : w * 0.38));

            if (wide) {
                var x0 = w * 0.04, x1 = w * 0.36;
                [0.25, 0.5, 0.75].forEach(function (fy, i) {
                    drawTrace(ctx, sensors[i].map(function (v) { return v / sAmp[i]; }), x0, x1, h * fy, h * 0.09, '#000', 1.2);
                    ctx.fillStyle = [BLUE, PURPLE, ORANGE][i];
                    ctx.beginPath(); ctx.arc(x1, h * fy - sensors[i][sensors[i].length - 1] / sAmp[i] * h * 0.09, 3.5, 0, 7); ctx.fill();
                });
                // thin arrow from sensors to latent space
                ctx.strokeStyle = '#000'; ctx.fillStyle = '#000'; ctx.lineWidth = 1.2;
                var ax0 = w * 0.41, ax1 = w * 0.47;
                ctx.beginPath(); ctx.moveTo(ax0, cy); ctx.lineTo(ax1 - 9, cy); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(ax1, cy); ctx.lineTo(ax1 - 10, cy - 4); ctx.lineTo(ax1 - 10, cy + 4); ctx.fill();
            }

            // View the orbit in its own plane: the learned matrix is non-normal, so in raw
            // coordinates the seasonal loop is a very thin ellipse.
            var tilt = 0.35 + 0.25 * Math.sin(theta), spin = theta * 0.6;
            var cs = Math.cos(spin), sn = Math.sin(spin), ctl = Math.cos(tilt), stl = Math.sin(tilt);
            function proj(p) {
                var q = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
                var u = (q[0] * E[0][0] + q[1] * E[0][1] + q[2] * E[0][2]) / scale;
                var v = (q[0] * E[1][0] + q[1] * E[1][1] + q[2] * E[1][2]) / scale;
                var n = (q[0] * E[2][0] + q[1] * E[2][1] + q[2] * E[2][2]) / scale;
                var x = u * cs - v * sn, y = u * sn + v * cs;
                return [cx + x * R, cy - (y * ctl - n * stl) * R * 0.75, 0];
            }
            // faint axes through the origin
            ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
            [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(function (e) {
                var k = 1.25 * scale, a = proj([center[0] - e[0] * k, center[1] - e[1] * k, center[2] - e[2] * k]), b = proj([center[0] + e[0] * k, center[1] + e[1] * k, center[2] + e[2] * k]);
                ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            });
            for (var i = 1; i < trail.length; i++) {
                var a = proj(trail[i - 1]), b = proj(trail[i]);
                var age = i / trail.length;
                ctx.strokeStyle = 'rgba(27,118,210,' + (0.08 + 0.85 * age).toFixed(3) + ')';
                ctx.lineWidth = 0.8 + 1.8 * age;
                ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
            var head = proj(z);
            ctx.fillStyle = ORANGE; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(head[0], head[1], 5, 0, 7); ctx.fill(); ctx.stroke();
        }

        for (var i = 0; i < 500; i++) step();
        // Orthonormal basis of the loop's plane from one cycle of the trajectory.
        var cyc = trail.slice(-360), center = [0, 0, 0];
        cyc.forEach(function (p) { for (var d = 0; d < 3; d++) center[d] += p[d] / cyc.length; });
        function sub(p) { return [p[0] - center[0], p[1] - center[1], p[2] - center[2]]; }
        function nrm(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
        var e1 = nrm(sub(cyc[0])), w2 = sub(cyc[90]);
        var dp = w2[0] * e1[0] + w2[1] * e1[1] + w2[2] * e1[2];
        var e2 = nrm([w2[0] - dp * e1[0], w2[1] - dp * e1[1], w2[2] - dp * e1[2]]);
        var e3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        var E = [e1, e2, e3], scale = 0;
        cyc.forEach(function (p) { var q = sub(p); scale = Math.max(scale, Math.hypot(q[0] * e1[0] + q[1] * e1[1] + q[2] * e1[2], q[0] * e2[0] + q[1] * e2[1] + q[2] * e2[2])); });
        // Sensor read-outs, normalized to unit amplitude.
        var sAmp = sensors.map(function (b) { return Math.max.apply(null, b.map(Math.abs)) || 1; });
        return { step: step, draw: draw };
    }

    /* ───────────── Multiscale: two-scale Lorenz-96 ───────────── */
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
        var trace = [], slow = [], DT = 0.0025;
        function step() {
            for (var r = 0; r < 3; r++) rk4(f, s, DT);
            pushTrace(trace, s[0] + 3 * s[K] - 3, 300);
            pushTrace(slow, s[0] - 3, 300);
        }
        function slowAt(phi) { // periodic Catmull-Rom interpolation of X over angle
            var x = phi / (2 * Math.PI) * K, k = Math.floor(x), t = x - k;
            var p0 = s[(k - 1 + K) % K], p1 = s[k % K], p2 = s[(k + 1) % K], p3 = s[(k + 2) % K];
            return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
        }
        function draw() {
            var g = fit(canvas), ctx = g.ctx, w = g.w, h = g.h;
            ctx.clearRect(0, 0, w, h);
            var wide = w > 420;
            var cx = wide ? w * 0.22 : w / 2, cy = h / 2, R = h * 0.44;
            var off = -Math.PI / 2;

            // fast ring
            ctx.strokeStyle = ORANGE; ctx.lineWidth = 1.3;
            ctx.beginPath();
            for (var j = 0; j <= N; j++) {
                var phi = off + 2 * Math.PI * j / N, r = R * (0.84 + 0.13 * s[K + (j % N)]);
                var x = cx + r * Math.cos(phi), y = cy + r * Math.sin(phi);
                if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
            // slow ring
            ctx.strokeStyle = PURPLE; ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (var m = 0; m <= 240; m++) {
                var ph = 2 * Math.PI * m / 240, rr = R * (0.36 + 0.04 * slowAt(ph));
                var xx = cx + rr * Math.cos(off + ph), yy = cy + rr * Math.sin(off + ph);
                if (m) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy);
            }
            ctx.stroke();
            // the 8 slow sites
            ctx.fillStyle = PURPLE; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
            for (var k = 0; k < K; k++) {
                var pk = 2 * Math.PI * k / K, rk = R * (0.36 + 0.04 * s[k]);
                ctx.beginPath(); ctx.arc(cx + rk * Math.cos(off + pk), cy + rk * Math.sin(off + pk), k === 0 ? 4.5 : 3, 0, 7);
                ctx.fill(); if (k === 0) ctx.stroke();
            }

            if (wide) {
                var x0 = w * 0.48, x1 = w * 0.96;
                // thin arrow from site 0 to its trace
                ctx.strokeStyle = '#000'; ctx.fillStyle = '#000'; ctx.lineWidth = 1.2;
                var ax0 = w * 0.4, ax1 = w * 0.45;
                ctx.beginPath(); ctx.moveTo(ax0, cy); ctx.lineTo(ax1 - 9, cy); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(ax1, cy); ctx.lineTo(ax1 - 10, cy - 4); ctx.lineTo(ax1 - 10, cy + 4); ctx.fill();
                var amp = h * 0.055, yc = cy;
                ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(x0, yc); ctx.lineTo(x1, yc); ctx.stroke();
                drawTrace(ctx, trace, x0, x1, yc, amp, '#000', 1.1);
                drawTrace(ctx, slow, x0, x1, yc, amp, PURPLE, 2.4);
            }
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
