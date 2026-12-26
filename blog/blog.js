/*
 * Shared post helpers: numbered section headings with anchors, a contents
 * list built from them, reading time, KaTeX auto-render, BibTeX copy.
 */
(function () {
    'use strict';

    function slug(s) {
        return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    function init() {
        var post = document.querySelector('.post');
        if (!post) return;

        // Sections + contents
        var toc = post.querySelector('.toc ol');
        var heads = post.querySelectorAll('h2:not(.no-toc)');
        Array.prototype.forEach.call(heads, function (h, i) {
            var text = h.textContent.trim();
            if (!h.id) h.id = slug(text);
            var num = document.createElement('span');
            num.className = 'sec-num';
            num.textContent = String(i + 1);
            h.insertBefore(num, h.firstChild);
            var a = document.createElement('a');
            a.className = 'anchor';
            a.href = '#' + h.id;
            a.setAttribute('aria-label', 'Link to this section');
            a.textContent = '#';
            h.insertBefore(a, h.firstChild);
            if (toc) {
                var li = document.createElement('li');
                var link = document.createElement('a');
                link.href = '#' + h.id;
                link.textContent = text;
                li.appendChild(link);
                toc.appendChild(li);
            }
        });

        // Reading time (~230 wpm on the prose only)
        var rt = document.querySelector('[data-reading-time]');
        if (rt) {
            var words = 0;
            post.querySelectorAll('p, li').forEach(function (el) {
                words += el.textContent.split(/\s+/).filter(Boolean).length;
            });
            rt.textContent = Math.max(1, Math.round(words / 230)) + ' min read';
        }

        // Math
        if (window.renderMathInElement) {
            window.renderMathInElement(post, {
                delimiters: [
                    { left: '$$', right: '$$', display: true },
                    { left: '\\[', right: '\\]', display: true },
                    { left: '$', right: '$', display: false }
                ],
                ignoredClasses: ['demo', 'no-math'],
                throwOnError: false
            });
        }

        // BibTeX copy
        post.querySelectorAll('.cite-copy').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var pre = btn.parentNode.querySelector('pre');
                var done = function () {
                    btn.textContent = 'Copied';
                    setTimeout(function () { btn.textContent = 'Copy'; }, 1500);
                };
                var fallback = function () {
                    // Older browsers / some file:// contexts: copy via a selection.
                    var ta = document.createElement('textarea');
                    ta.value = pre.textContent;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    try { if (document.execCommand('copy')) done(); } catch (e) {}
                    document.body.removeChild(ta);
                };
                if (navigator.clipboard && window.isSecureContext) {
                    navigator.clipboard.writeText(pre.textContent).then(done, fallback);
                } else {
                    fallback();
                }
            });
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
