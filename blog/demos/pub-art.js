/*
 * Generative covers for the publications page, one per paper, in the spirit of art.js.
 * Load this file before art.js, which mounts <canvas class="post-art" data-art="..."> and
 * runs the animation only while it is visible. Every picture is an illustration computed
 * in the browser and not data from the paper.
 *
 * uq           sensor histories with fresh noise pass one network, and each draw adds a field to the stack (UQ-SHRED)
 * sendai       a smooth prior sharpened into parcels of land by a passing correction
 * power        four generators in two areas, with a slow and a fast mode of oscillation
 * tshred       causal attention over time that becomes sparse
 * meshfree     two KdV solitons (exact solution) seen only at scattered points
 * pendulum     a pendulum as video pixels, and its orbit for several sampled values of g
 * ridges       distributions of estimates that narrow and settle as the data grow
 * varcoef      a wave whose speed depends on the place, and the speed with its band
 * stopping     test error of gradient flow on linear models of growing dimension
 * gleam        an epidemic on a tile map of the US states: simulation plus learned correction
 * glow         four places: a sharp line up to now, then nested forecast intervals that open with the time ahead
 * tensors      strain-rate tensors of moving vortices, drawn as ellipses
 * hub          27 forecasts per week and their median
 * swarm        two kinds of drones that explore a floor plan together
 * quake        an earthquake swarm that climbs through the crust, and the record section its waves write at the surface
 * ensemble     a full turn unrolled: one curve per network, from spike to slab, over the digit at that angle
 */
(function () {
    'use strict';

    var TAU = 2 * Math.PI, PURPLE = '#483e8c', BLUE = '#1b76d2', ORANGE = '#dc8969', PAPER = '#f5f7fb', NIGHT = '#17153f';

    function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
    function ramp(list) {
        var stops = list.map(rgb);
        return function (v) {
            v = Math.max(0, Math.min(1, v)) * (stops.length - 1);
            var i = Math.min(stops.length - 2, Math.floor(v)), f = v - i, a = stops[i], b = stops[i + 1];
            return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * f) + ',' + Math.round(a[1] + (b[1] - a[1]) * f) + ',' + Math.round(a[2] + (b[2] - a[2]) * f) + ')';
        };
    }
    var VIOLET = ramp(['#eeecf8', '#b9b1de', '#7a70c0', '#483e8c', '#231c52']);
    function smooth(v) { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function rng(seed) { // mulberry32: every visit starts from the same picture
        return function () {
            seed = seed + 0x6D2B79F5 | 0;
            var x = Math.imul(seed ^ seed >>> 15, 1 | seed);
            x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
            return ((x ^ x >>> 14) >>> 0) / 4294967296;
        };
    }
    function normal(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r()); }
    function dot(ctx, x, y, r, fill, line, lw) {
        ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, 7);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw || 1; ctx.stroke(); }
    }
    function path(ctx, pts, color, lw) {
        ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke();
    }

    // draw(ctx, w, h, t, u): t counts frames, and u is a unit of length (1 on a 140 px high card).
    function art(start, setup) {
        return function (canvas) {
            var paint = setup(), t = start;
            function draw() {
                var dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
                if (!w || !h) return;
                if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
                var ctx = canvas.getContext('2d');
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.lineJoin = 'round'; ctx.lineCap = 'round';
                paint(ctx, w, h, t, h / 140);
            }
            return { step: function () { t++; }, draw: draw, seek: function (v) { t = v; draw(); } };
        };
    }
    var A = {};

    A.uq = art(520, function () {
        // Sensor history + a fresh draw of noise -> one network -> one possible field, again and again.
        var GX = 40, GY = 28, SHOW = 6, EVERY = 84, PINS = [[0.22, 0.3], [0.52, 0.74], [0.8, 0.28]], free = new Float32Array(GX * GY), L = [], i, j, k;
        for (j = 0; j < GY; j++) for (i = 0; i < GX; i++) { // samples agree at the sensors and differ away from them
            var d = 9; PINS.forEach(function (p) { d = Math.min(d, Math.hypot((i + 0.5) / GX - p[0], 0.7 * ((j + 0.5) / GY - p[1]))); });
            free[j * GX + i] = 1 - Math.exp(-d * d / 0.022);
        }
        var STOPS = ['#173a6e', '#1b76d2', '#9cc3ea', '#f3f1ee', '#f2c3a6', '#dc8969', '#9c4426'].map(rgb);
        for (k = 0; k <= SHOW; k++) { var c = document.createElement('canvas'); c.width = GX; c.height = GY; var x = c.getContext('2d'); L.push({ c: c, x: x, img: x.createImageData(GX, GY) }); }
        function hash(a, b) { var v = Math.sin(12.9898 * a + 78.233 * b) * 43758.5453; return v - Math.floor(v); }
        function paint(l, n, z) { // the field of draw n
            var a1 = TAU * hash(n, 1), a2 = TAU * hash(n, 2), f1 = 6 + 5 * hash(n, 3), f2 = 7 + 5 * hash(n, 4), m = 0;
            for (var j = 0; j < GY; j++) for (var i = 0; i < GX; i++, m++) {
                var X = i / GX, Y = j / GY, v = 0.5 + 0.24 * Math.sin(7 * X + 2.2 * Math.sin(4 * Y + z * 0.7) + z) + 0.14 * Math.sin(9 * Y - 5 * X - 0.8 * z);
                v += free[m] * (0.26 * Math.sin(f1 * X + 5 * Y + a1) + 0.2 * Math.sin(6 * X - f2 * Y + a2));
                v = clamp(v, 0, 0.9999) * 6; var a = Math.floor(v), f = v - a;
                for (var q = 0; q < 3; q++) l.img.data[4 * m + q] = STOPS[a][q] + (STOPS[a + 1][q] - STOPS[a][q]) * f;
                l.img.data[4 * m + 3] = 255;
            }
            l.x.putImageData(l.img, 0, 0);
        }
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
            var draw = Math.floor(t / EVERY), f = (t % EVERY) / EVERY, z = t / 170, n, m;
            var xa = 0.035 * w, xb = 0.33 * w, na = 0.365 * w, nb = 0.455 * w, mid = 0.5 * h;
            // Three sensors: the measured history in black, earlier draws in pale orange, the current draw in orange.
            for (var r = 0; r < 3; r++) {
                var y0 = h * (0.24 + 0.26 * r), pts = [];
                function base(q) { var s = t / 55 + 7 * q; return Math.sin(s + 1.9 * r) * 0.6 + 0.4 * Math.sin(2.3 * s + r); }
                for (n = draw - 3; n <= draw; n++) {
                    var seen = n < draw ? 1 : smooth(f / 0.4), line = [];
                    for (m = 0; m <= 44 * seen; m++) line.push([xa + (xb - xa) * m / 44, y0 - h * (0.062 * base(m / 44) + 0.075 * (hash(m + 50 * r, n) - 0.5))]);
                    if (line.length > 1) path(ctx, line, n < draw ? 'rgba(220,137,105,' + (0.12 + 0.09 * (n - draw + 3)) + ')' : '#d0683d', (n < draw ? 0.8 : 1.3) * u);
                }
                for (m = 0; m <= 44; m++) pts.push([xa + (xb - xa) * m / 44, y0 - h * 0.062 * base(m / 44)]);
                path(ctx, pts, '#17153f', 1.3 * u); dot(ctx, xa, pts[0][1], 2.6 * u, '#fff', '#111', 1.1 * u);
            }
            // The network: narrow where it reads the sensors, wide where it writes the field.
            var busy = smooth((f - 0.36) / 0.08) * (1 - smooth((f - 0.56) / 0.12));
            ctx.beginPath(); [[na, mid - 0.13 * h], [nb, mid - 0.32 * h], [nb, mid + 0.32 * h], [na, mid + 0.13 * h]].forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.closePath();
            ctx.fillStyle = PURPLE; ctx.fill(); ctx.globalAlpha = busy; ctx.fillStyle = ORANGE; ctx.fill(); ctx.globalAlpha = 1;
            for (var c0 = 0; c0 < 3; c0++) for (m = 0; m < 3 + 2 * c0; m++) dot(ctx, na + (nb - na) * (0.2 + 0.3 * c0), mid + (m - 1 - c0) * 0.078 * h, 1.5 * u, 'rgba(255,255,255,0.85)');
            // The stack: the newest field leaves the network and lands on top, and the oldest one fades below.
            var out = smooth((f - 0.5) / 0.42), W = 0.355 * w, skew = 0.115 * w, D = 0.25 * h, gap = 0.098 * h, x0 = 0.505 * w, top = 0.45 * h;
            for (n = draw - SHOW; n <= draw; n++) {
                var depth = draw - n - 1 + out; // 0 on top
                if (n === draw && out <= 0) continue;
                var alpha = n === draw ? smooth(out / 0.5) : 1 - smooth(depth - SHOW + 1), lift = Math.max(0, -depth), grow = n === draw ? 0.25 + 0.75 * out : 1;
                if (alpha <= 0) continue;
                var ox = x0 - lift * 0.05 * w, oy = top + Math.max(0, depth) * gap - lift * 0.04 * h, l = L[((n % L.length) + L.length) % L.length];
                function at(p) { return [ox + (p[0] * W + (1 - p[1]) * skew) * grow, oy - (1 - p[1]) * D * grow]; }
                paint(l, n, z);
                var o = at([0, 0]);
                ctx.save(); ctx.globalAlpha = alpha; ctx.transform(W * grow / GX, 0, -skew * grow / GY, D * grow / GY, o[0], o[1]);
                ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.beginPath(); ctx.rect(0, 0, GX, GY); ctx.clip(); ctx.drawImage(l.c, 0, 0); ctx.restore();
                ctx.save(); ctx.globalAlpha = alpha; path(ctx, [at([0, 0]), at([1, 0]), at([1, 1]), at([0, 1]), at([0, 0])], '#fff', 1.1 * u);
                PINS.forEach(function (p) { var b = at(p); dot(ctx, b[0], b[1], 2.2 * u * grow, '#fff', '#111', u); }); ctx.restore();
            }
        };
    });

    A.sendai = art(330, function () {
        var r = rng(5), cells = [], i, G = null, green = ramp(['#f4ead7', '#e3c98f', '#a9c08a', '#4f9b86', '#1b5f7a', '#173a6e']);
        for (i = 0; i < 34; i++) cells.push({ x: 1.6 * r(), y: r(), v: r(), p: TAU * r() });
        return function (ctx, w, h, t, u) {
            var GH = 70, GW = Math.round(GH * w / h);
            if (!G || G.w !== GW) {
                G = { w: GW, own: new Uint8Array(GW * GH), mix: [], edge: new Uint8Array(GW * GH) };
                for (var j = 0; j < GH; j++) for (i = 0; i < GW; i++) {
                    var X = (i + 0.5) / GW * 1.6, Y = (j + 0.5) / GH, best = 0, bd = 9, s = 0, ws = [];
                    X += 0.03 * Math.sin(9 * Y); Y += 0.03 * Math.sin(8 * X);
                    cells.forEach(function (c, k) { var d = (c.x - X) * (c.x - X) + (c.y - Y) * (c.y - Y), e = Math.exp(-d / 0.035); if (d < bd) { bd = d; best = k; } s += e; if (e > 0.02) ws.push([k, e]); });
                    G.own[j * GW + i] = best; G.mix.push(ws.map(function (q) { return [q[0], q[1] / s]; }));
                }
            }
            var val = cells.map(function (c) { return clamp(c.v + 0.17 * Math.sin(t / 90 + c.p), 0, 1); });
            var c = (t % 720) / 720, front = c < 0.45 ? smooth(c / 0.45) * 1.15 : c < 0.7 ? 1.15 : 1.15 - 1.3 * smooth((c - 0.7) / 0.3);
            var cw = w / GW, ch = h / GH;
            for (var q = 0; q < GH; q++) for (i = 0; i < GW; i++) {
                var n = q * GW + i, sharp = smooth((front - (i / GW + 0.06 * Math.sin(q / 9))) / 0.08), v = 0.5;
                if (sharp < 1) { var m = 0; G.mix[n].forEach(function (z) { m += z[1] * val[z[0]]; }); v = 0.5 + 0.75 * (m - 0.5); }
                v = v * (1 - sharp) + val[G.own[n]] * sharp;
                ctx.fillStyle = green(v); ctx.fillRect(i * cw, q * ch, cw + 0.6, ch + 0.6);
            }
            [[0.18, 0.3], [0.45, 0.72], [0.7, 0.25], [0.88, 0.68]].forEach(function (p, k) {
                var a = ((t + 45 * k) % 180) / 180;
                dot(ctx, p[0] * w, p[1] * h, (4 + 14 * a) * u, null, 'rgba(255,255,255,' + (1 - a) + ')', 1.3 * u);
                ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = u; ctx.fillRect(p[0] * w - 3 * u, p[1] * h - 3 * u, 6 * u, 6 * u); ctx.strokeRect(p[0] * w - 3 * u, p[1] * h - 3 * u, 6 * u, 6 * u);
            });
        };
    });

    A.power = art(150, function () {
        function swing(k, t) { // a slow mode between the areas and a fast one inside each area
            var area = k < 2 ? 1 : -1, inner = k % 2 ? 1 : -1;
            return { slow: area * Math.sin(t / 48), fast: inner * Math.sin(t / 13 + (k < 2 ? 0 : 1.3)) * (0.55 + 0.45 * Math.sin(t / 170)) };
        }
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
            var y = 0.32 * h, R = Math.min(0.105 * w, 0.21 * h), xs = [0.14, 0.38, 0.62, 0.86];
            path(ctx, [[xs[0] * w, y], [xs[3] * w, y]], '#111', 1.4 * u);
            var f = swing(0, t).slow; // power that flows between the two areas
            for (var i = 0; i < 5; i++) { var p = ((i / 5 + 0.9 * Math.sin(t / 48 - 1.57) / 3) % 1 + 1) % 1; dot(ctx, (0.5 + (p - 0.5) * 0.07) * w, y, 1.6 * u, f > 0 ? PURPLE : ORANGE); }
            xs.forEach(function (x, k) {
                var s = swing(k, t), a = -Math.PI / 2 + 0.6 * s.slow + 0.32 * s.fast, col = k < 2 ? PURPLE : ORANGE, cx = x * w;
                dot(ctx, cx, y, R, '#fff', '#111', 1.2 * u);
                ctx.beginPath(); ctx.moveTo(cx, y); ctx.arc(cx, y, R * 0.86, Math.min(-Math.PI / 2, a), Math.max(-Math.PI / 2, a)); ctx.closePath(); ctx.fillStyle = k < 2 ? 'rgba(72,62,140,0.25)' : 'rgba(220,137,105,0.35)'; ctx.fill();
                path(ctx, [[cx, y], [cx + 0.86 * R * Math.cos(a), y + 0.86 * R * Math.sin(a)]], col, 2.6 * u); dot(ctx, cx, y, 2.6 * u, '#111');
            });
            [['slow', 0.7, 0.085, 1.9], ['fast', 0.89, 0.06, 1.2]].forEach(function (q) {
                for (var k = 0; k < 4; k++) {
                    var pts = [];
                    for (var j = 0; j <= 150; j++) { var v = swing(k, t - (150 - j) * 1.9)[q[0]]; pts.push([w * j / 150, h * (q[1] - q[2] * v)]); }
                    path(ctx, pts, k < 2 ? (k ? '#8d82c4' : PURPLE) : (k === 2 ? ORANGE : '#efbfa9'), q[3] * u);
                }
            });
        };
    });

    A.tshred = art(260, function () {
        function hash(i, j) { var x = Math.sin(12.9898 * i + 78.233 * j + 3.1) * 43758.5453; return x - Math.floor(x); }
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
            var rows = 13, c = h / (rows + 1), cols = Math.floor(w / c) - 1, x0 = (w - cols * c) / 2, y0 = c / 2;
            var cyc = (t % 660) / 660, thr = cyc < 0.55 ? 0.62 * smooth((cyc - 0.1) / 0.35) : 0.62 * (1 - smooth((cyc - 0.85) / 0.15)), head = (t / 9) % (cols + 10);
            for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++) {
                var edge = (j + 1) / rows * cols; // each row attends only to the past
                if (i >= edge) { ctx.fillStyle = '#e6e9f1'; ctx.fillRect(x0 + (i + 0.44) * c, y0 + (j + 0.44) * c, 0.12 * c, 0.12 * c); continue; }
                var lag = Math.floor(edge) - i, v = 0.72 * Math.exp(-lag / 3) + 0.42 * Math.exp(-Math.pow(lag - 9, 2) / 5) + 0.45 * hash(i - 3 * j, lag) + 0.12 * Math.sin(t / 40 + i * 0.7 + j);
                var on = smooth((v - thr) / 0.12), lit = Math.max(0, 1 - Math.abs(i - head) / 2.5), s = 0.9 * c * (0.12 + 0.88 * on * (thr > 0.02 ? 1 : 0.95));
                ctx.fillStyle = on < 0.05 ? '#d9d5ec' : lag <= 1 && thr > 0.3 ? ORANGE : VIOLET(0.12 + 0.75 * v + 0.25 * lit);
                ctx.fillRect(x0 + (i + 0.5) * c - s / 2, y0 + (j + 0.5) * c - s / 2, s, s);
            }
        };
    });

    A.meshfree = art(300, function () {
        var r = rng(3), P = [];
        for (var i = 0; i < 1500; i++) P.push({ x: r(), y: r(), s: 0.5 + r(), life: 260 + 260 * r(), at: 600 * r() });
        function kdv(x, t) { // two solitons of u_t + 6 u u_x + u_xxx = 0
            var a = 1.1, b = 0.62, e1 = 2 * (a * x - 4 * a * a * a * t), e2 = 2 * (b * x - 4 * b * b * b * t), c = Math.pow((a - b) / (a + b), 2);
            function lg(d) { var p = Math.exp(clamp(e1 + 2 * a * d, -60, 60)), q = Math.exp(clamp(e2 + 2 * b * d, -60, 60)); return Math.log(1 + p + q + c * p * q); }
            var d = 0.05; return 2 * (lg(d) - 2 * lg(0) + lg(-d)) / (d * d);
        }
        var col = ramp(['#e3ebf7', '#9cc3ea', '#1b76d2', '#483e8c', '#dc8969', '#f6b18f']);
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, w, h);
            var time = -4.6 + 9.2 * ((t % 900) / 900);
            P.forEach(function (p) {
                var n = Math.floor((t + p.at) / p.life), a = ((t + p.at) % p.life) / p.life, x = (p.x + 0.618 * n) % 1, y = (p.y + 0.414 * n) % 1;
                // Space runs along x, and each row is slightly earlier than the one below it.
                var v = kdv(26 * (x - 0.5), time + 2.4 * (y - 0.5)) / 2.5, show = Math.min(1, 6 * a, 6 * (1 - a));
                dot(ctx, x * w, y * h, u * (0.8 + 1.3 * p.s + 2.6 * Math.max(0, v)) * show, col(v));
            });
        };
    });

    A.pendulum = art(120, function () {
        var G = [], r = rng(8), i;
        for (i = 0; i < 9; i++) G.push(i ? 9.81 + 1.5 * normal(r) : 9.81);
        function run(g) { // theta'' = -g sin(theta), one period sampled finely
            var th = 0.8, om = 0, out = [], dt = 0.01;
            for (var k = 0; k < 2400; k++) { om -= dt * g * Math.sin(th); th += dt * om; out.push([th, om]); }
            return out;
        }
        var S = G.map(run), n = 1; // frames of one period of the reference pendulum
        while (!(S[0][n - 1][1] >= 0 && S[0][n][1] < 0)) n++;
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, w, h);
            var k = Math.floor(t * 0.9) % n, th = S[0][k][0], split = 0.56 * w, c = h / 22, cols = Math.floor(split / c), j;
            var px = split / 2, py = 0.08 * h, L = Math.min(0.72 * h, (split / 2 - 0.07 * h) / 0.72), bx = px + L * Math.sin(th), by = py + L * Math.cos(th);
            for (j = 0; j < 22; j++) for (i = 0; i < cols; i++) { // the video, pixel by pixel
                var x = (i + 0.5) * c, y = (j + 0.5) * c, v = 0;
                for (var g = 0; g < 4; g++) { var q = S[0][(k - 5 * g + n) % n][0], X = px + L * Math.sin(q), Y = py + L * Math.cos(q); v = Math.max(v, (1 - 0.27 * g) * Math.exp(-((x - X) * (x - X) + (y - Y) * (y - Y)) / (h * h * 0.0052))); }
                var a = clamp(((x - px) * (bx - px) + (y - py) * (by - py)) / (L * L), 0, 1), d = Math.hypot(x - px - a * (bx - px), y - py - a * (by - py));
                v = Math.max(v, 0.42 * Math.exp(-d * d / (c * c * 0.5)));
                ctx.fillStyle = v > 0.03 ? 'rgba(' + (v > 0.6 ? '246,196,170' : '156,175,234') + ',' + (0.08 + 0.92 * v).toFixed(3) + ')' : 'rgba(255,255,255,0.05)';
                ctx.fillRect(i * c + 0.5, j * c + 0.5, c - 1, c - 1);
            }
            var cx = split + (w - split) / 2, cy = h / 2, sx = 0.4 * (w - split) / 0.8, sy = 0.34 * h / 2.5;
            function at(s) { return [cx + sx * s[0], cy - sy * s[1]]; }
            S.forEach(function (s, m) { if (m) path(ctx, s.slice(0, n + 12).filter(function (_, z) { return z % 3 === 0; }).map(at), 'rgba(141,130,196,0.55)', 0.8 * u); });
            path(ctx, S[0].slice(0, n + 1).map(at), '#fff', 1.3 * u);
            S.forEach(function (s, m) { if (m) { var p = at(s[k]); dot(ctx, p[0], p[1], 2 * u, 'rgba(185,177,222,0.9)'); } });
            var o = at(S[0][k]); dot(ctx, o[0], o[1], 4.2 * u, ORANGE, '#fff', 1.2 * u);
        };
    });

    A.ridges = art(300, function () {
        var TERMS = [2, 7, 12], ROWS = 15;
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, w, h);
            // The data grow for most of the loop: every curve narrows and settles on its own value.
            var c = (t % 900) / 900, few = c < 0.8 ? 1.5 * Math.pow(1 - smooth(c / 0.75), 1.3) : 1.5 * smooth((c - 0.86) / 0.14);
            for (var r = 0; r < ROWS; r++) {
                var near = Math.min.apply(null, TERMS.map(function (s) { return Math.abs(s - r); }));
                var y0 = h * (0.2 + 0.74 * r / (ROWS - 1)), sd = 0.016 + 0.004 * near + few * (0.008 + 0.022 * near);
                var mu = 0.5 + 0.2 * Math.sin(r * 0.42 + 0.9) + 0.07 * Math.sin(1 - r * 0.8) + 0.07 * few * Math.sin(t / 75 + r * 0.6), mu2 = mu + 0.06 * near * few * Math.sin(t / 130 + 2 * r);
                var peak = 30 * u * Math.pow(0.022 / sd, 0.55), pts = [], N = 120;
                for (var i = 0; i <= N; i++) {
                    var x = i / N, a = (x - mu) / sd, b = (x - mu2) / sd;
                    pts.push([x * w, y0 - peak * (0.65 * Math.exp(-a * a / 2) + 0.35 * Math.exp(-b * b / 2))]);
                }
                ctx.beginPath(); ctx.moveTo(0, y0); pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.lineTo(w, y0); ctx.closePath();
                ctx.fillStyle = NIGHT; ctx.fill();
                ctx.fillStyle = near ? 'rgba(122,112,192,0.45)' : 'rgba(220,137,105,0.75)'; ctx.fill();
                path(ctx, pts, near ? '#cfc9f0' : '#ffd9c6', 1.1 * u);
            }
        };
    });

    A.varcoef = art(100, function () {
        function speed(x) { return 0.62 + 0.34 * Math.sin(TAU * x * 1.05 - 0.9) + 0.12 * Math.sin(TAU * 2.3 * x); }
        var T = [0], N = 600; for (var i = 1; i <= N; i++) T.push(T[i - 1] + 1 / N / speed((i - 0.5) / N));
        return function (ctx, w, h, t, u) {
            for (var i = 0; i < N; i++) { // u(x, t) = g(t - travel time to x), so crests bunch up where the speed is low
                var p = T[i] * 9 - t / 60, v = 0.5 + 0.5 * Math.sin(TAU * p);
                ctx.fillStyle = VIOLET(0.05 + 0.85 * smooth(v)); ctx.fillRect(i / N * w, 0, w / N + 0.7, h);
            }
            function y(x, d) { return h * (0.93 - 0.72 * (speed(x) + d)); }
            var up = [], dn = [], M = 90, line = [];
            for (i = 0; i <= M; i++) { var x = i / M, s = 0.075 + 0.03 * Math.sin(5 * x + t / 80); up.push([x * w, y(x, s)]); dn.unshift([x * w, y(x, -s)]); line.push([x * w, y(x, 0.02 * Math.sin(9 * x + t / 50))]); }
            ctx.beginPath(); up.concat(dn).forEach(function (q) { ctx.lineTo(q[0], q[1]); }); ctx.closePath(); ctx.fillStyle = 'rgba(255,238,228,0.82)'; ctx.fill();
            path(ctx, line, '#c4623a', 2.4 * u);
        };
    });

    A.stopping = art(330, function () {
        var C = [], M = 16, N = 110;
        for (var m = 0; m < M; m++) { // risk of gradient flow: remaining bias plus fitted noise, summed over the spectrum
            var d = 5 + 2 * m, pts = [], best = 0;
            for (var i = 0; i <= N; i++) {
                var tm = Math.pow(10, -1 + 3.4 * i / N), r = 0;
                for (var k = 1; k <= d; k++) { var l = Math.pow(k, -1.1), e = Math.exp(-l * tm); r += (k <= 10 ? 0.1 : 0) * e * e + 0.0105 * (1 - e) * (1 - e) / l; }
                pts.push(r); if (r < pts[best]) best = i;
            }
            C.push({ p: pts, best: best });
        }
        var shade = ramp(['#9cc3ea', '#1b76d2', '#483e8c', '#231c52']);
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, w, h);
            var c = (t % 600) / 600, now = c < 0.8 ? c / 0.8 * N : N, fade = c < 0.92 ? 1 : 1 - (c - 0.92) / 0.08;
            function X(i) { return w * (0.04 + 0.92 * i / N); }
            function Y(v) { return h * (0.92 - 0.72 * Math.pow(clamp(v / 1.25, 0, 1.4), 0.8)); }
            C.forEach(function (q, m) {
                var all = q.p.map(function (v, i) { return [X(i), Y(v)]; }), n = Math.floor(now);
                path(ctx, all, 'rgba(72,62,140,0.13)', 0.8 * u);
                if (n > 0) { ctx.globalAlpha = fade; path(ctx, all.slice(0, n + 1), shade(m / (M - 1)), 1.5 * u); ctx.globalAlpha = 1; }
            });
            C.forEach(function (q) { var a = smooth((now - q.best) / 4) * fade; if (a > 0) dot(ctx, X(q.best), Y(q.p[q.best]), 3.3 * u * a, ORANGE, '#fff', u); });
        };
    });

    A.gleam = art(260, function () {
        var MAP = 'AK:0,0 ME:10,0 VT:9,1 NH:10,1 WA:0,2 ID:1,2 MT:2,2 ND:3,2 MN:4,2 IL:5,2 WI:6,2 MI:7,2 NY:8,2 RI:9,2 MA:10,2 OR:0,3 NV:1,3 WY:2,3 SD:3,3 IA:4,3 IN:5,3 OH:6,3 PA:7,3 NJ:8,3 CT:9,3 CA:0,4 UT:1,4 CO:2,4 NE:3,4 MO:4,4 KY:5,4 WV:6,4 VA:7,4 MD:8,4 DE:9,4 AZ:1,5 NM:2,5 KS:3,5 AR:4,5 TN:5,5 NC:6,5 SC:7,5 DC:8,5 OK:3,6 LA:4,6 MS:5,6 AL:6,6 GA:7,6 HI:0,7 TX:3,7 FL:8,7'.split(' ').map(function (s) { var p = s.split(':')[1].split(','); return { n: s.split(':')[0], x: +p[0], y: +p[1] }; });
        var DAYS = 420, H = [], S = MAP.map(function () { return 1; }), I = MAP.map(function (m) { return m.n === 'NY' || m.n === 'WA' ? 0.012 : 0.00002; }), R = MAP.map(function () { return 0; });
        for (var d = 0; d < DAYS; d++) { // SIRS on neighboring tiles, with a contact rate whose season arrives later in the west
            var J = I.slice();
            MAP.forEach(function (m, i) { MAP.forEach(function (q, j) { var a = Math.abs(m.x - q.x) + Math.abs(m.y - q.y); if (a === 1) J[i] += 0.05 * (I[j] - I[i]); else if (i !== j) J[i] += 0.00025 * I[j]; }); });
            I = J.map(function (v, i) { var beta = 0.2 * (1 + 0.42 * Math.sin(TAU * d / 150 + 0.8 - 0.42 * (10 - MAP[i].x) - 0.12 * MAP[i].y)), nw = beta * S[i] * v, rec = 0.095 * v, back = 0.012 * R[i]; S[i] = clamp(S[i] - nw + back, 0, 1); R[i] += rec - back; return Math.max(1e-6, v + nw - rec); });
            H.push(I.slice());
        }
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
            var c = Math.min(w / 11.8, h / 8.7), x0 = (w - 11 * c) / 2, y0 = (h - 8 * c) / 2, q = (t * 0.42) % (DAYS - 2), a = Math.floor(q), f = q - a, end = Math.min(1, q / 12, (DAYS - 2 - q) / 12);
            MAP.forEach(function (m, i) {
                var v = clamp(Math.pow((H[a][i] * (1 - f) + H[a + 1][i] * f) / 0.12, 0.8), 0, 0.8) * end, x = x0 + m.x * c, y = y0 + m.y * c, s = 0.9 * c;
                var e = v * (0.24 + 0.2 * Math.sin(1.7 * i + t / 60));
                ctx.fillStyle = '#dde3ef'; ctx.fillRect(x, y, s, s);
                ctx.fillStyle = BLUE; ctx.fillRect(x, y + s * (1 - v), s, s * v);
                ctx.fillStyle = ORANGE; ctx.fillRect(x, y + s * (1 - v - e), s, s * e);
            });
        };
    });

    A.glow = art(120, function () {
        var ROWS = 4, LEVELS = [2.4, 1.9, 1.45, 1.05, 0.7, 0.4, 0.18], C = [[90, 120, 255], [128, 104, 236], [220, 120, 150], [240, 150, 105]];
        function truth(r, s) { return 0.55 * Math.sin(s + 0.75 * r) + 0.3 * Math.sin(2.1 * s - 0.6 * r + 1) + 0.15 * Math.sin(4.7 * s + 2 * r); }
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = '#100f30'; ctx.fillRect(0, 0, w, h);
            var now = 0.36 * w, N = 90;
            for (var r = 0; r < ROWS; r++) {
                var y0 = h * (0.2 + 0.2 * r), amp = 0.085 * h, past = [], mids = [], sd = [], i;
                function clock(x) { return t / 85 + (x - now) / w * 6.5; }
                for (i = 0; i <= N; i++) {
                    var x = now * i / N; past.push([x, y0 - amp * truth(r, clock(x))]);
                    x = now + (w - now) * i / N; var s = clock(x), a = i / N; // the forecast drifts from the truth, and its interval opens
                    mids.push([x, y0 - amp * (truth(r, s) * (1 - 0.35 * a) + 0.5 * a * Math.sin(1.3 * s + 2 * r))]);
                    sd.push(h * 0.062 * Math.pow(a, 0.75) * (1 + 0.45 * Math.sin(1.7 * s + 1.4 * r)));
                }
                ctx.globalCompositeOperation = 'lighter';
                LEVELS.forEach(function (z) { // nested intervals, from the widest to the narrowest
                    ctx.beginPath(); for (i = 0; i <= N; i++) ctx.lineTo(mids[i][0], mids[i][1] - z * sd[i]); for (i = N; i >= 0; i--) ctx.lineTo(mids[i][0], mids[i][1] + z * sd[i]);
                    ctx.closePath(); ctx.fillStyle = 'rgba(' + C[r] + ',0.13)'; ctx.fill();
                });
                ctx.globalCompositeOperation = 'source-over';
                path(ctx, mids, 'rgba(255,255,255,0.55)', 0.9 * u);
                path(ctx, past, 'rgba(' + C[r] + ',0.35)', 4.5 * u); path(ctx, past, '#fff', 1.5 * u);
                dot(ctx, now, past[N][1], 5.5 * u, 'rgba(' + C[r] + ',0.45)'); dot(ctx, now, past[N][1], 2.4 * u, '#fff');
            }
        };
    });

    A.tensors = art(140, function () {
        var W = [[0.45, 0.42, 1, 0.16, 0.0], [1.1, 0.6, -0.9, 0.18, 2.1], [0.8, 0.2, 0.7, 0.12, 4.0], [1.5, 0.3, 0.8, 0.15, 1.2]];
        var col = ramp(['#b9d3f0', '#1b76d2', '#483e8c', '#dc8969', '#f3b394']);
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, w, h);
            var rows = 10, c = h / rows, cols = Math.round(w / c), asp = w / h, V = W.map(function (v) { return [v[0] / 1.6 * asp + 0.14 * Math.cos(t / 90 + v[4]), v[1] + 0.12 * Math.sin(t / 90 + v[4]), v[2], v[3]]; });
            c = w / cols;
            function vel(x, y) { var a = 0, b = 0; V.forEach(function (v) { var dx = x - v[0], dy = y - v[1], e = v[2] * Math.exp(-(dx * dx + dy * dy) / (2 * v[3] * v[3])); a -= e * dy / v[3]; b += e * dx / v[3]; }); return [a, b]; }
            for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++) {
                var x = (i + 0.5) * c / h, y = (j + 0.5) / rows, d = 0.01, r = vel(x + d, y), l = vel(x - d, y), q = vel(x, y + d), p = vel(x, y - d);
                var sxx = (r[0] - l[0]) / (2 * d), sxy = 0.5 * ((q[0] - p[0]) + (r[1] - l[1])) / (2 * d), m = Math.hypot(sxx, sxy), an = 0.5 * Math.atan2(sxy, sxx), s = m / (m + 3);
                ctx.save(); ctx.translate((i + 0.5) * c, (j + 0.5) * h / rows); ctx.rotate(an);
                ctx.beginPath(); ctx.ellipse(0, 0, c * (0.22 + 0.3 * s), c * (0.22 - 0.15 * s), 0, 0, 7); ctx.fillStyle = col(s * 1.3); ctx.fill(); ctx.restore();
            }
        };
    });

    A.hub = art(260, function () {
        var r = rng(31), MOD = 27, bias = [], i;
        for (i = 0; i < MOD; i++) bias.push([0.9 * normal(r), 0.5 * normal(r), TAU * r()]);
        function truth(x) { return 0.45 + 0.23 * Math.sin(x / 9) + 0.13 * Math.sin(x / 4.3 + 1) + 0.05 * Math.sin(x / 2.1); }
        function hash(a, b) { var x = Math.sin(12.9898 * a + 78.233 * b) * 43758.5453; return x - Math.floor(x) - 0.5; }
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, w, h);
            var time = t / 26, SPAN = 24, left = time - 15; // weeks
            function X(k) { return (k - left) / SPAN * w; } function Y(v) { return h * (0.95 - 0.86 * v); }
            function cast(m, k, z) { var b = bias[m], s = (truth(k) - truth(k - 1)); return truth(k) + s * z * 0.8 + z * (0.016 * b[0] + 0.035 * hash(m, k)) + 0.004 * z * z * b[1]; }
            var first = Math.floor(left / 5) * 5, last = Math.floor(time / 5) * 5, k, z;
            for (k = first - 5; k <= last; k += 5) {
                var grow = Math.min(8, (time - k) * 2.2), a = k === last ? 0.55 : 0.2, med = [];
                for (var m = 0; m < MOD; m++) { var p = []; for (z = 0; z <= 8; z++) { var zz = Math.min(z, grow); p.push([X(k + zz), Y(cast(m, k, zz))]); } path(ctx, p, 'rgba(72,62,140,' + a + ')', 0.8 * u); }
                for (z = 0; z <= 8; z++) { zz = Math.min(z, grow); var all = bias.map(function (_, i) { return cast(i, k, zz); }).sort(function (a, b) { return a - b; }); med.push([X(k + zz), Y(all[13])]); }
                path(ctx, med, k === last ? '#d0683d' : 'rgba(220,137,105,0.75)', (k === last ? 2.8 : 1.8) * u);
            }
            for (k = Math.ceil(left) - 1; k <= time; k++) { var x = X(k), y = Y(truth(k)); dot(ctx, x, y, 2 * u, '#111'); }
            path(ctx, [[X(time), 0], [X(time), h]], 'rgba(17,17,17,0.25)', 0.8 * u);
        };
    });

    A.swarm = art(420, function () {
        var ROWS = 14, COLS = 22, wall = new Uint8Array(ROWS * COLS), r = rng(4), S, i, j;
        function hw(y, a, b, gap) { for (var i = a; i <= b; i++) if (gap.indexOf(i) < 0) wall[y * COLS + i] = 1; }
        function vw(x, a, b, gap) { for (var i = a; i <= b; i++) if (gap.indexOf(i) < 0) wall[i * COLS + x] = 1; }
        hw(0, 0, 21, []); hw(13, 0, 21, []); vw(0, 0, 13, []); vw(21, 0, 13, []);
        hw(5, 1, 20, [3, 4, 10, 17, 18]); hw(8, 1, 20, [4, 11, 12, 18]); vw(7, 1, 4, [2]); vw(14, 1, 4, [3]); vw(6, 9, 12, [11]); vw(13, 9, 12, [10]);
        function free(i, j) { return i >= 0 && j >= 0 && i < COLS && j < ROWS && !wall[j * COLS + i]; }
        function reset() { S = { t: 0, seen: new Float32Array(ROWS * COLS), D: [] }; for (var k = 0; k < 9; k++) S.D.push({ i: 1 + k % 3, j: 6 + (k > 4 ? 1 : 0), a: 0, pi: 1 + k % 3, pj: 6, big: k < 2, trail: [] }); }
        reset();
        var DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]], PACE = 14;
        function sense(d) { var R = d.big ? 2 : 1; for (var y = -R; y <= R; y++) for (var x = -R; x <= R; x++) if (free(d.i + x, d.j + y) && Math.abs(x) + Math.abs(y) <= R && free(d.i + Math.sign(x), d.j) | free(d.i, d.j + Math.sign(y))) S.seen[(d.j + y) * COLS + d.i + x] += 1; }
        function tick() { // each drone prefers cells that the swarm has seen least, with some chance
            S.t++;
            if (S.t > 900) { reset(); return; }
            if (S.t % PACE) return;
            S.D.forEach(function (d) {
                sense(d); d.pi = d.i; d.pj = d.j; d.trail.push([d.i, d.j]); if (d.trail.length > 9) d.trail.shift();
                var best = null, bs = 1e9;
                DIR.forEach(function (q) { if (!free(d.i + q[0], d.j + q[1])) return; var s = S.seen[(d.j + q[1]) * COLS + d.i + q[0]] + (d.big ? 1.5 : 5) * r(); if (s < bs) { bs = s; best = q; } });
                if (best) { d.i += best[0]; d.j += best[1]; }
            });
        }
        var done = 0;
        return function (ctx, w, h, t, u) {
            if (t < done) { reset(); done = 0; r = rng(4); }
            while (done < t) { tick(); done++; }
            ctx.fillStyle = '#23214f'; ctx.fillRect(0, 0, w, h);
            var cw = w / COLS, ch = h / ROWS, f = smooth((S.t % PACE) / PACE);
            for (j = 0; j < ROWS; j++) for (i = 0; i < COLS; i++) {
                var v = S.seen[j * COLS + i];
                if (wall[j * COLS + i]) { ctx.fillStyle = '#0f0e2c'; ctx.fillRect(i * cw, j * ch, cw + 0.5, ch + 0.5); } else if (v > 0) { ctx.fillStyle = v > 22 ? '#f7f3ee' : ['#dfe8f6', '#e6ebf5', '#eef0f3', '#f7f3ee'][Math.min(3, Math.floor(v / 6))]; ctx.fillRect(i * cw, j * ch, cw + 0.5, ch + 0.5); }
            }
            S.D.forEach(function (d) {
                var x = (d.pi + (d.i - d.pi) * f + 0.5) * cw, y = (d.pj + (d.j - d.pj) * f + 0.5) * ch, s = (d.big ? 5 : 3) * u, c = d.big ? '#d0683d' : BLUE;
                path(ctx, d.trail.map(function (q) { return [(q[0] + 0.5) * cw, (q[1] + 0.5) * ch]; }).concat([[x, y]]), d.big ? 'rgba(220,137,105,0.65)' : 'rgba(27,118,210,0.3)', (d.big ? 1.8 : 1.1) * u);
                path(ctx, [[x - s, y - s], [x + s, y + s]], c, 1.3 * u); path(ctx, [[x - s, y + s], [x + s, y - s]], c, 1.3 * u); // a quadcopter
                [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { dot(ctx, x + q[0] * s, y + q[1] * s, 0.62 * s, '#fff', c, 1.1 * u); });
            });
        };
    });

    // Shared by the rotation covers: a pixel digit 3, and how well a network reads an angle away from its own.
    var THREE = (function () {
        var P = [], i, a;
        for (i = 0; i <= 14; i++) { a = -2.5 + 3.95 * i / 14; P.push([0.29 * Math.cos(a), -0.27 + 0.27 * Math.sin(a)]); }
        for (i = 0; i <= 14; i++) { a = -1.45 + 4.05 * i / 14; P.push([0.02 + 0.33 * Math.cos(a), 0.29 + 0.31 * Math.sin(a)]); }
        return P;
    })();
    function threeInk(x, y) { // soft stroke: the distance to the nearest segment
        var d = 9;
        for (var k = 1; k < THREE.length; k++) {
            var q = THREE[k - 1], dx = THREE[k][0] - q[0], dy = THREE[k][1] - q[1], f = clamp(((x - q[0]) * dx + (y - q[1]) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1);
            d = Math.min(d, Math.hypot(x - q[0] - f * dx, y - q[1] - f * dy));
        }
        return 1 - smooth((d - 0.05) / 0.09);
    }
    function pixelThree(ctx, cx, cy, side, N, th, color, empty, round) {
        var c = side / N, co = Math.cos(th), si = Math.sin(th);
        for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
            var X = ((i + 0.5) / N - 0.5) * 2, Y = ((j + 0.5) / N - 0.5) * 2;
            if (round && X * X + Y * Y > 1) continue;
            var v = threeInk((X * co + Y * si) / 1.12, (-X * si + Y * co) / 1.12);
            ctx.fillStyle = v > 0.02 ? 'rgba(' + color + ',' + (0.06 + 0.94 * v).toFixed(3) + ')' : empty;
            ctx.fillRect(cx - side / 2 + (i + 0.06) * c, cy - side / 2 + (j + 0.06) * c, 0.88 * c, 0.88 * c);
        }
    }
    function apart(p, q) { var d = (p - q) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; }
    var EIGHT = [[72, 62, 140], [27, 118, 210], [220, 137, 105], [122, 112, 192]];

    A.ensemble = art(60, function () { // the full turn unrolled: hills, one per network, over a row of turned digits
        // Each network responds in its own way: [height, half width in steps, flatness], from a spike (1.3) to a slab (7).
        var FORM = [[0.43, 0.34, 1.35], [0.2, 0.74, 7], [0.32, 0.55, 2], [0.45, 0.27, 1.5], [0.25, 0.68, 4.5], [0.37, 0.42, 1.7], [0.16, 0.8, 7], [0.3, 0.5, 2.6]];
        return function (ctx, w, h, t, u) {
            ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, w, h);
            var th = t / 95, step = w / 4.4, y0 = 0.6 * h, x0 = w / 2, k, first = Math.floor(th / (TAU / 8)) - 4;
            ctx.globalCompositeOperation = 'multiply';
            for (k = first; k < first + 10; k++) {
                var x = x0 + (k - th / (TAU / 8)) * step, on = Math.exp(-Math.pow((x - x0) / step, 2) / 0.28), F = FORM[((k % 8) + 8) % 8], top = h * F[0] * (1 + 0.24 * on);
                ctx.beginPath(); ctx.moveTo(x - 1.5 * step, y0);
                for (var i = -75; i <= 75; i++) { var d = i / 50; ctx.lineTo(x + d * step, y0 - top * Math.exp(-Math.pow(Math.abs(d) / F[1], F[2]))); }
                ctx.lineTo(x + 1.5 * step, y0);
                ctx.closePath(); ctx.fillStyle = 'rgba(' + EIGHT[((k % 4) + 4) % 4] + ',' + (0.2 + 0.62 * on).toFixed(3) + ')'; ctx.fill();
            }
            ctx.globalCompositeOperation = 'source-over';
            for (k = first; k < first + 10; k++) { x = x0 + (k - th / (TAU / 8)) * step; on = Math.exp(-Math.pow((x - x0) / step, 2) / 0.28); pixelThree(ctx, x, 0.81 * h, (0.25 + 0.06 * on) * h, 18, k * TAU / 8, on > 0.5 ? '35,28,82' : '140,132,190', 'rgba(72,62,140,0.05)'); }
        };
    });

    A.quake = art(760, function () { // a swarm climbs from its base; its P and S waves reach the stations and write their traces
        var T = 1500, LAST = 1290, VP = 0.0135, VS = VP / 1.75, UP = 0.0036, GROUND = 0.4, r = rng(16), E = [], BIG = [], i;
        var SEG = [[-0.03, 0.5, -0.1, 0.95], [0.09, 0.25, 0.0, 0.72], [0.22, 0.0, 0.1, 0.42]]; // steep segments: x and height at the bottom, then at the top
        var HEAT = ramp(['#fff0b8', '#fbc56d', '#ee8a56', '#d9534a']), ROCK = ['#5b51a3', '#4a4090', '#3a317a', '#2b2463', '#1f1a4d', '#17153f'];
        for (i = 0; i < 330; i++) {
            var a = i / 330, front = 0.1 + 0.9 * Math.pow(a, 0.75), z = front * (1 - 0.55 * r() * r()), x, big = i % 11 === 5;
            if (z < 0.14 || r() < 0.1) { z = 0.07 * r(); x = -0.12 + 0.44 * r(); } // the flat base
            else {
                var fit = SEG.filter(function (g) { return z >= g[1] && z <= g[3]; }), g = fit[Math.floor(r() * fit.length)] || SEG[0];
                x = g[0] + (g[2] - g[0]) * (z - g[1]) / (g[3] - g[1]) + 0.014 * normal(r);
            }
            var e = { t: 20 + a * (LAST - 20) + 4 * r(), x: x, z: z, a: a, m: big ? 0.75 + 0.5 * r() : 0.25 + 0.35 * r() };
            E.push(e); if (big) BIG.push(e);
        }
        function ground(x) { return GROUND + 0.012 * Math.sin(3.1 * x + 0.6) + 0.007 * Math.sin(8.3 * x + 2); } // in heights, x too
        function wave(s) { return Math.abs(s) > 16 ? 0 : Math.exp(-s * s / 50) * Math.cos(0.72 * s); }
        return function (ctx, w, h, t, u) {
            t = ((t % T) + T) % T;
            var W = w / h, fade = 1 - smooth((t - T + 110) / 90), i, k, x, y;
            function px(e) { return (W / 2 - 0.05 + 1.15 * e.x) * h; }
            function py(e) { return (0.93 - 0.42 * e.z) * h; }
            ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
            // The ground: layers that darken with depth.
            ctx.save(); ctx.beginPath(); ctx.moveTo(0, h);
            for (i = 0; i <= 60; i++) ctx.lineTo(w * i / 60, h * ground(W * i / 60));
            ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = ROCK[0]; ctx.fill(); ctx.clip();
            for (k = 1; k < ROCK.length; k++) {
                ctx.beginPath(); ctx.moveTo(0, h);
                for (i = 0; i <= 60; i++) { x = W * i / 60; ctx.lineTo(w * i / 60, h * (GROUND + 0.095 * k + 0.02 * Math.sin(2.2 * x + 0.9 * k) + 0.008 * Math.sin(6 * x - 1.7 * k))); }
                ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = ROCK[k]; ctx.fill();
            }
            // Wavefronts of the larger events: P in blue, S in orange behind it.
            BIG.forEach(function (e) {
                var s = t - e.t; if (s < 0) return;
                [[VP, '120,180,245', 0.6], [VS, '240,165,125', 0.95]].forEach(function (v) {
                    var R = v[0] * s, o = v[2] * e.m * Math.pow(Math.max(0, 1 - R / (0.6 + 0.45 * W)), 1.4);
                    if (o > 0.01) dot(ctx, px(e), py(e), R * h, null, 'rgba(' + v[1] + ',' + Math.min(1, o) + ')', 1.2 * u);
                });
            });
            // The catalog so far, coloured by date from yellow to red. New events flash.
            ctx.globalAlpha = fade;
            E.forEach(function (e) {
                var s = t - e.t; if (s < 0) return;
                var glow = Math.exp(-s / 22), c = HEAT(e.a), q = (0.7 + 1.5 * e.m) * u;
                if (glow > 0.03) { ctx.globalAlpha = fade * 0.4 * glow; dot(ctx, px(e), py(e), q * (2 + 3 * e.m), c); ctx.globalAlpha = fade; }
                dot(ctx, px(e), py(e), q * (1 + 0.6 * glow), c, e.m > 0.7 ? 'rgba(23,21,63,0.6)' : null, 0.6 * u);
            });
            ctx.globalAlpha = 1; ctx.restore();
            // The stations: each trace runs upward from now to the past, so one event writes a curved arrival across them.
            var n = Math.max(8, Math.round(W / 0.075)), near = BIG.filter(function (e) { return t > e.t && t - e.t < 420; });
            for (k = 0; k < n; k++) {
                x = (k + 0.5) / n * W; y = ground(x) - 0.03;
                var pts = [], now = 0, d = near.map(function (e) { return Math.hypot(x - px(e) / h, y - py(e) / h); });
                for (i = 0; y - i * 0.0055 > -0.01; i++) {
                    var past = t - i * 0.0055 / UP, v = 0;
                    for (var j = 0; j < near.length; j++) {
                        var s0 = past - near[j].t, g0 = near[j].m / (0.55 + d[j]);
                        v += g0 * (0.45 * wave(s0 - d[j] / VP) + wave(s0 - d[j] / VS));
                    }
                    if (!i) now = Math.abs(v);
                    pts.push([(x + 0.034 * clamp(v, -1.5, 1.5)) * h, (y - i * 0.0055) * h]);
                }
                path(ctx, pts, 'rgba(35,28,82,0.85)', 0.75 * u);
                var X = x * h, Y = ground(x) * h, z = 3.1 * u;
                ctx.beginPath(); ctx.moveTo(X, Y - 1.7 * z); ctx.lineTo(X + z, Y); ctx.lineTo(X - z, Y); ctx.closePath(); ctx.fillStyle = now > 0.22 ? ORANGE : PURPLE; ctx.fill();
            }
        };
    });

    window.PostArts = A;
})();
