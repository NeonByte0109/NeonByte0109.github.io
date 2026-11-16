/* Live2D 风格挂件：右下角固定、可拖动、位置跨页面记忆、悬空时缓慢飘落回底部 */
(function () {
  'use strict';

  var POS_KEY = 'live2d-widget-pos';
  var REST_BOTTOM = 16;
  var FALL_ACCEL = 220;
  var FALL_VMAX = 130;

  function init() {
    if (window.__live2dWidget || !window.Live2DLite) return;
    window.__live2dWidget = true;

    var width = window.innerWidth < 768 ? 120 : 176;
    var height = Math.round(width * 1.44);
    var host = document.createElement('div');
    host.id = 'live2d-widget';
    host.style.cssText = 'position:fixed;z-index:99;width:' + width + 'px;height:' + height +
      'px;right:56px;bottom:' + REST_BOTTOM + 'px;cursor:grab;touch-action:none;' +
      'filter:drop-shadow(0 10px 18px rgba(0,0,0,.35));transform-origin:50% 100%;';
    document.body.appendChild(host);

    if (!document.getElementById('l2d-fx-style')) {
      var st = document.createElement('style');
      st.id = 'l2d-fx-style';
      st.textContent = '@keyframes l2d-puff{from{transform:scale(.4);opacity:.55}to{transform:scale(1.7);opacity:0}}';
      document.head.appendChild(st);
    }

    var l2d = window.Live2DLite.create(host, {
      src: '/live2d/character.png',
      params: window.LIVE2D_PARAMS || {}
    });
    var baseHair = l2d.params.ampHair;
    var baseHead = l2d.params.ampHead;

    function restTop() { return window.innerHeight - height - REST_BOTTOM; }

    function place(x, y) {
      var r = host.getBoundingClientRect();
      x = Math.min(Math.max(0, x), window.innerWidth - r.width);
      y = Math.min(Math.max(0, y), window.innerHeight - r.height);
      host.style.left = x + 'px';
      host.style.top = y + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
    }

    function save() {
      var r = host.getBoundingClientRect();
      try { localStorage.setItem(POS_KEY, JSON.stringify({ x: r.left, y: r.top })); } catch (e) { }
    }

    function fallFx(k) {
      l2d.params.ampHair = baseHair * (1 + 1.3 * k);
      l2d.params.ampHead = baseHead * (1 + 0.8 * k);
    }

    function puff() {
      var r = host.getBoundingClientRect();
      var w = Math.round(r.width * 0.8);
      var p = document.createElement('div');
      p.style.cssText = 'position:fixed;z-index:98;left:' + (r.left + r.width / 2 - w / 2) + 'px;top:' +
        (r.top + r.height - 8) + 'px;width:' + w + 'px;height:16px;border-radius:50%;pointer-events:none;' +
        'background:radial-gradient(closest-side,rgba(255,255,255,.4),rgba(255,255,255,0));' +
        'animation:l2d-puff .55s ease-out forwards;';
      document.body.appendChild(p);
      setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 600);
    }

    var fall = null;
    var lastTs = 0;
    function tick(ts) {
      requestAnimationFrame(tick);
      if (!fall) { lastTs = ts; return; }
      var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
      lastTs = ts;
      fall.t += dt;
      if (fall.phase === 'fall') {
        fall.v = Math.min(FALL_VMAX, fall.v + FALL_ACCEL * dt);
        fall.y += fall.v * dt;
        var k = fall.v / FALL_VMAX;
        if (fall.y >= restTop()) {
          fall.y = restTop();
          fall.phase = 'settle';
          fall.st = 0;
          host.style.top = fall.y + 'px';
          host.style.transform = '';
          fallFx(0);
          puff();
        } else {
          host.style.top = fall.y + 'px';
          host.style.transform = 'rotate(' + (Math.sin(fall.t * 5.2) * 2.2 * k).toFixed(2) +
            'deg) scaleY(' + (1 + 0.03 * k).toFixed(3) + ')';
          fallFx(k);
        }
      } else {
        fall.st += dt;
        var p = Math.min(1, fall.st / 0.3);
        var s = Math.sin(Math.PI * p);
        host.style.transform = 'scale(' + (1 + 0.07 * s).toFixed(3) + ',' + (1 - 0.09 * s).toFixed(3) + ')';
        if (p >= 1) {
          host.style.transform = '';
          fall = null;
          save();
        }
      }
    }
    requestAnimationFrame(tick);

    function startFall() {
      var r = host.getBoundingClientRect();
      if (r.top >= restTop() - 1) {
        host.style.top = restTop() + 'px';
        save();
        return;
      }
      host.style.left = r.left + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
      fall = { y: r.top, v: 0, t: 0, phase: 'fall', st: 0 };
    }

    function stopFall() {
      if (!fall) return;
      fall = null;
      host.style.transform = '';
      fallFx(0);
    }

    var drag = null;
    host.addEventListener('pointerdown', function (e) {
      stopFall();
      var r = host.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      host.setPointerCapture(e.pointerId);
      host.style.cursor = 'grabbing';
      e.preventDefault();
    });
    host.addEventListener('pointermove', function (e) {
      if (drag) place(e.clientX - drag.dx, e.clientY - drag.dy);
    });
    host.addEventListener('pointerup', function () {
      if (!drag) return;
      drag = null;
      host.style.cursor = 'grab';
      save();
      startFall();
    });
    window.addEventListener('resize', function () {
      if (drag || fall) return;
      var r = host.getBoundingClientRect();
      place(r.left, restTop());
    });

    try {
      var saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (saved && isFinite(saved.x) && isFinite(saved.y)) {
        place(saved.x, saved.y);
        startFall();
      }
    } catch (e) { }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();