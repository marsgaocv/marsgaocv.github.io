/*
 * Generative science art for the site.
 *
 * 1. Page background: Lagrangian tracers advected by the time-periodic
 *    double-gyre flow (Shadden, Lekien & Marsden 2005), the standard benchmark
 *    for Lagrangian coherent structures. Tracers born in the left gyre are
 *    blue and tracers born in the right gyre are cardinal, so the lobes that
 *    carry fluid across the moving separatrix show up as interleaved filaments.
 *
 * 2. Home page (if #lorenz-art exists): a strange attractor (Lorenz '63 or
 *    Rossler), integrated with RK4 in the browser and slowly rotated. Click to
 *    switch; ?attractor=rossler starts on Rossler.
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

    /* ───────────── 2. Strange attractors (click to switch) ───────────── */
    var SYSTEMS = [
        {
            name: 'Lorenz attractor',
            deriv: function (v) {
                return [10 * (v[1] - v[0]),
                        v[0] * (28 - v[2]) - v[1],
                        v[0] * v[1] - 8 / 3 * v[2]];
            },
            dt: 0.006, max: 5200, burn: 2000, warm: 3000,
            center: [0, 0, 25], half: [25, 26],   // half-width, half-height in model units
            tilt: 0,
            // Sway around the classic x-z view rather than spinning edge-on.
            angle: function (ph) { return 0.55 * Math.sin(ph); }
        },
        {
            // Rössler (1976): a single spiral band that stretches outward,
            // folds up into a z-spike, and is reinjected near the center.
            name: 'R\u00f6ssler attractor',
            deriv: function (v) {
                return [-v[1] - v[2],
                        v[0] + 0.2 * v[1],
                        0.2 + v[2] * (v[0] - 5.7)];
            },
            dt: 0.02, max: 6000, burn: 3000, warm: 4500,
            center: [0, 0, 4], half: [13, 12],
            tilt: 1.05,   // look down on the spiral, with the fold rising toward us
            angle: function (ph) { return 0.4 * Math.sin(ph); }
        }
    ];

    function attractor(canvas) {
        var ctx = canvas.getContext('2d');
        var sys, pts, s, phase = 0, angle = 0, W = 0, H = 0, idx = 0;

        function rk4() {
            var f = sys.deriv, h = sys.dt;
            var k1 = f(s);
            var k2 = f([s[0] + h / 2 * k1[0], s[1] + h / 2 * k1[1], s[2] + h / 2 * k1[2]]);
            var k3 = f([s[0] + h / 2 * k2[0], s[1] + h / 2 * k2[1], s[2] + h / 2 * k2[2]]);
            var k4 = f([s[0] + h * k3[0], s[1] + h * k3[1], s[2] + h * k3[2]]);
            for (var i = 0; i < 3; i++) s[i] += h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
            pts.push([s[0], s[1], s[2]]);
            if (pts.length > sys.max) pts.shift();
        }

        function resize() {
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var r = canvas.getBoundingClientRect();
            W = r.width; H = r.height;
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function project(p, ca, sa, ct, st, scale) {
            var x = p[0] - sys.center[0], y = p[1] - sys.center[1], z = p[2] - sys.center[2];
            var xr = x * ca - y * sa;          // rotate about the vertical axis
            var yr = x * sa + y * ca;
            var zr = z * ct - yr * st;         // tilt toward the viewer
            return [W / 2 + xr * scale, H / 2 - zr * scale];
        }

        function draw() {
            ctx.clearRect(0, 0, W, H);
            var ca = Math.cos(angle), sa = Math.sin(angle);
            var ct = Math.cos(sys.tilt), st = Math.sin(sys.tilt);
            var scale = Math.min(W / (2 * sys.half[0]), H / (2 * sys.half[1]));
            var n = pts.length, CHUNK = 120;
            ctx.lineWidth = 0.8;
            for (var start = 0; start < n - 1; start += CHUNK) {
                var frac = start / sys.max;
                // Older ink is blue and faint; fresh ink is cardinal.
                var r = Math.round(46 + (140 - 46) * frac);
                var g = Math.round(80 + (21 - 80) * frac);
                var b = Math.round(144 + (21 - 144) * frac);
                ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (0.2 + 0.55 * frac) + ')';
                ctx.beginPath();
                var end = Math.min(start + CHUNK + 1, n);
                for (var i = start; i < end; i++) {
                    var q = project(pts[i], ca, sa, ct, st, scale);
                    if (i === start) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
                }
                ctx.stroke();
            }
            if (n) {
                var l = project(pts[n - 1], ca, sa, ct, st, scale);
                ctx.fillStyle = '#8c1515';
                ctx.beginPath();
                ctx.arc(l[0], l[1], 2.2, 0, 2 * Math.PI);
                ctx.fill();
            }
        }

        function load(i) {
            idx = i;
            sys = SYSTEMS[i];
            s = [0.1, 0, 0];
            pts = [];
            phase = 0;
            angle = sys.angle(phase);
            // Discard the start-up transient so only the attractor is drawn.
            for (var b = 0; b < sys.burn; b++) rk4();
            pts = [];
            var warm = reduceMotion || paused ? sys.max : sys.warm;
            for (var k = 0; k < warm; k++) rk4();
            canvas.title = sys.name + ' (click for another)';
            draw();
        }

        function step() {
            for (var i = 0; i < 3; i++) rk4();
            phase += 0.0025;
            angle = sys.angle(phase);
            draw();
        }

        var start = 0;
        try {
            var q = new URLSearchParams(location.search).get('attractor');
            if (q === 'rossler') start = 1;
        } catch (e) {}

        resize();
        canvas.style.cursor = 'pointer';
        canvas.addEventListener('click', function () { load((idx + 1) % SYSTEMS.length); });
        window.addEventListener('resize', function () { resize(); draw(); });
        load(start);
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
        if (lc) attractor(lc);
        footer();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
