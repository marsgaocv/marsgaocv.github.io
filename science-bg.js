/*
 * Generative science art for the site.
 *
 * 1. Page background: Lagrangian tracers advected by the time-periodic
 *    double-gyre flow (Shadden, Lekien & Marsden 2005), the standard benchmark
 *    for Lagrangian coherent structures. Tracers born in the left gyre are
 *    blue and tracers born in the right gyre are cardinal, so the lobes that
 *    carry fluid across the moving separatrix show up as interleaved filaments.
 *
 * 2. Home page (if #lorenz-art exists): the Lorenz '63 attractor, integrated
 *    with RK4 in the browser and slowly rotated.
 *
 * Honors prefers-reduced-motion (draws one still frame) and pauses when the
 * tab is hidden. A small toggle in the footer pauses/resumes the motion.
 */
(function () {
    'use strict';

    var reduceMotion = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var paused = false;
    try { paused = localStorage.getItem('science-bg-paused') === '1'; } catch (e) {}
    var loops = [];

    function startLoop(step) {
        var running = false;
        function frame() {
            if (paused || document.hidden) { running = false; return; }
            step();
            requestAnimationFrame(frame);
        }
        var loop = {
            kick: function () {
                if (!running && !paused && !document.hidden && !reduceMotion) {
                    running = true;
                    requestAnimationFrame(frame);
                }
            }
        };
        loops.push(loop);
        loop.kick();
        return loop;
    }

    document.addEventListener('visibilitychange', function () {
        loops.forEach(function (l) { l.kick(); });
    });

    /* ───────────── 1. Double-gyre background ───────────── */
    function doubleGyre() {
        var canvas = document.createElement('canvas');
        canvas.id = 'science-bg';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(canvas, document.body.firstChild);
        var ctx = canvas.getContext('2d');

        var A = 0.1, EPS = 0.25, OMEGA = 2 * Math.PI / 10, DT = 0.009;
        var W = 0, H = 0, dpr = 1, t = 0, X0 = 0, SX = 1;
        var particles = [];
        var BLUE = 'rgba(46, 80, 144, 0.42)';
        var RED = 'rgba(140, 21, 21, 0.40)';
        var GOLD = 'rgba(190, 140, 50, 0.55)';

        function velocity(x, y, time) {
            var s = EPS * Math.sin(OMEGA * time);
            var a = s, b = 1 - 2 * s;
            var f = a * x * x + b * x;
            var dfdx = 2 * a * x + b;
            var u = -Math.PI * A * Math.sin(Math.PI * f) * Math.cos(Math.PI * y);
            var v = Math.PI * A * Math.cos(Math.PI * f) * Math.sin(Math.PI * y) * dfdx;
            return [u, v];
        }

        function spawn(p) {
            p.x = Math.random() * 2;
            p.y = Math.random();
            p.life = 500 + Math.random() * 900;
            p.color = Math.random() < 0.04 ? GOLD : (p.x < 1 ? BLUE : RED);
            return p;
        }

        function resize() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = window.innerWidth;
            H = window.innerHeight;
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.lineCap = 'round';
            // Map the domain so each gyre core (x = 0.5, 1.5) sits in the middle
            // of a page margin on wide screens; the separatrix stays centered.
            var margin = Math.max(80, (W - 960) / 2);
            SX = W - margin;          // pixels per domain unit
            X0 = W / 2 - SX;          // pixel position of x = 0
            var n = Math.round(Math.min(1400, Math.max(300, W * H / 1100)));
            particles = [];
            for (var i = 0; i < n; i++) {
                var p = spawn({});
                p.life = Math.random() * 1400;
                particles.push(p);
            }
        }

        function step() {
            // Fade old trails toward transparent so ink filaments linger.
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = 'rgba(0,0,0,0.022)';
            ctx.fillRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'source-over';

            var sy = H;
            ctx.lineWidth = 0.9;
            var byColor = {};
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                // Midpoint (RK2) step
                var k1 = velocity(p.x, p.y, t);
                var mx = p.x + 0.5 * DT * k1[0], my = p.y + 0.5 * DT * k1[1];
                var k2 = velocity(mx, my, t + 0.5 * DT);
                var nx = p.x + DT * k2[0], ny = p.y + DT * k2[1];
                (byColor[p.color] = byColor[p.color] || []).push(
                    X0 + p.x * SX, (1 - p.y) * sy, X0 + nx * SX, (1 - ny) * sy);
                p.x = nx; p.y = ny;
                if (--p.life < 0 || nx < 0 || nx > 2 || ny < 0 || ny > 1) spawn(p);
            }
            for (var c in byColor) {
                var seg = byColor[c];
                ctx.strokeStyle = c;
                ctx.beginPath();
                for (var j = 0; j < seg.length; j += 4) {
                    ctx.moveTo(seg[j], seg[j + 1]);
                    ctx.lineTo(seg[j + 2], seg[j + 3]);
                }
                ctx.stroke();
            }
            t += DT;
        }

        resize();
        var resizeTimer;
        window.addEventListener('resize', function () {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () {
                resize();
                if (reduceMotion || paused) for (var i = 0; i < 160; i++) step();
            }, 150);
        });

        // Warm up so the first paint already shows filaments.
        for (var i = 0; i < (reduceMotion || paused ? 160 : 40); i++) step();
        return startLoop(step);
    }

    /* ───────────── 2. Lorenz attractor ───────────── */
    function lorenz(canvas) {
        var ctx = canvas.getContext('2d');
        var SIGMA = 10, RHO = 28, BETA = 8 / 3, DT = 0.006, MAX = 5200;
        var pts = [];
        var s = [0.1, 0, 0];
        var phase = 0, angle = 0, W = 0, H = 0;

        function deriv(v) {
            return [SIGMA * (v[1] - v[0]),
                    v[0] * (RHO - v[2]) - v[1],
                    v[0] * v[1] - BETA * v[2]];
        }
        function rk4() {
            var k1 = deriv(s);
            var k2 = deriv([s[0] + DT / 2 * k1[0], s[1] + DT / 2 * k1[1], s[2] + DT / 2 * k1[2]]);
            var k3 = deriv([s[0] + DT / 2 * k2[0], s[1] + DT / 2 * k2[1], s[2] + DT / 2 * k2[2]]);
            var k4 = deriv([s[0] + DT * k3[0], s[1] + DT * k3[1], s[2] + DT * k3[2]]);
            for (var i = 0; i < 3; i++) s[i] += DT / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
            pts.push([s[0], s[1], s[2]]);
            if (pts.length > MAX) pts.shift();
        }

        function resize() {
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var r = canvas.getBoundingClientRect();
            W = r.width; H = r.height;
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function draw() {
            ctx.clearRect(0, 0, W, H);
            var ca = Math.cos(angle), sa = Math.sin(angle);
            var scale = Math.min(W / 50, H / 52);
            var cx = W / 2, cy = H / 2 + 25 * scale;
            var n = pts.length, CHUNK = 120;
            ctx.lineWidth = 0.8;
            for (var start = 0; start < n - 1; start += CHUNK) {
                var frac = start / MAX;
                // Older ink is blue and faint; fresh ink is cardinal.
                var r = Math.round(46 + (140 - 46) * frac);
                var g = Math.round(80 + (21 - 80) * frac);
                var b = Math.round(144 + (21 - 144) * frac);
                ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (0.15 + 0.6 * frac) + ')';
                ctx.beginPath();
                var end = Math.min(start + CHUNK + 1, n);
                for (var i = start; i < end; i++) {
                    var p = pts[i];
                    var x = p[0] * ca - p[1] * sa;
                    var px = cx + x * scale;
                    var py = cy - p[2] * scale;
                    if (i === start) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.stroke();
            }
            if (n) {
                var last = pts[n - 1];
                var lx = cx + (last[0] * ca - last[1] * sa) * scale;
                var ly = cy - last[2] * scale;
                ctx.fillStyle = '#8c1515';
                ctx.beginPath();
                ctx.arc(lx, ly, 2.2, 0, 2 * Math.PI);
                ctx.fill();
            }
        }

        function step() {
            for (var i = 0; i < 3; i++) rk4();
            // Sway around the classic x-z view rather than spinning edge-on.
            phase += 0.0025;
            angle = 0.55 * Math.sin(phase);
            draw();
        }

        // Discard the start-up transient so only the attractor is drawn.
        for (var b = 0; b < 2000; b++) rk4();
        pts = [];

        resize();
        window.addEventListener('resize', function () { resize(); draw(); });
        var warm = reduceMotion || paused ? MAX : 3000;
        for (var i = 0; i < warm; i++) rk4();
        draw();
        return startLoop(step);
    }

    /* ───────────── Footer caption + motion toggle ───────────── */
    function footer() {
        var content = document.getElementById('layout-content');
        if (!content) return;
        var f = document.createElement('div');
        f.className = 'art-footer';
        var text = document.createElement('span');
        text.innerHTML = 'Background: tracers in a time-periodic double-gyre flow, ' +
            'integrated live in your browser.';
        f.appendChild(text);
        if (!reduceMotion) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'art-toggle';
            var label = function () { btn.textContent = paused ? 'Resume motion' : 'Pause motion'; };
            label();
            btn.addEventListener('click', function () {
                paused = !paused;
                try { localStorage.setItem('science-bg-paused', paused ? '1' : '0'); } catch (e) {}
                label();
                loops.forEach(function (l) { l.kick(); });
            });
            f.appendChild(btn);
        }
        content.appendChild(f);
    }

    function init() {
        doubleGyre();
        var lc = document.getElementById('lorenz-art');
        if (lc) lorenz(lc);
        footer();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
