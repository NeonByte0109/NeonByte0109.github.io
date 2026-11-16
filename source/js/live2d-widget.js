/* Live2D 风格挂件：右下角固定、可拖动、位置跨页面记忆 */
(function () {
  'use strict';

  var POS_KEY = 'live2d-widget-pos';

  function init() {
    if (window.__live2dWidget || !window.Live2DLite) return;
    window.__live2dWidget = true;

    var width = window.innerWidth < 768 ? 120 : 176;
    var host = document.createElement('div');
    host.id = 'live2d-widget';
    host.style.cssText = 'position:fixed;z-index:99;width:' + width + 'px;height:' + Math.round(width * 1.44) +
      'px;right:56px;bottom:16px;cursor:grab;touch-action:none;filter:drop-shadow(0 10px 18px rgba(0,0,0,.35));';
    document.body.appendChild(host);

    function place(x, y) {
      var r = host.getBoundingClientRect();
      x = Math.min(Math.max(0, x), window.innerWidth - r.width);
      y = Math.min(Math.max(0, y), window.innerHeight - r.height);
      host.style.left = x + 'px';
      host.style.top = y + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
    }

    try {
      var saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (saved && isFinite(saved.x) && isFinite(saved.y)) place(saved.x, saved.y);
    } catch (e) { }

    var drag = null;
    host.addEventListener('pointerdown', function (e) {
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
      var r = host.getBoundingClientRect();
      try { localStorage.setItem(POS_KEY, JSON.stringify({ x: r.left, y: r.top })); } catch (e) { }
    });
    window.addEventListener('resize', function () {
      if (host.style.left) {
        var r = host.getBoundingClientRect();
        place(r.left, r.top);
      }
    });

    window.Live2DLite.create(host, {
      src: '/live2d/character.png',
      params: window.LIVE2D_PARAMS || {}
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();