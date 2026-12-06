/* Live2D 风格挂件：右下角固定、可拖动、位置跨页面记忆、悬空飘落；
   互动：点击对话、摸头/戳戳、连击爱心与跳跃、拖拽/落地吐槽、闲置碎碎念 */
(function () {
  'use strict';

  var POS_KEY = 'live2d-widget-pos';
  var GREET_KEY = 'live2d-widget-greeted';
  var REST_BOTTOM = 16;
  var FALL_ACCEL = 220;
  var FALL_VMAX = 130;
  var TAP_MOVE = 6;       // 按下到抬起位移不超过该值视为点击
  var TAP_TIME = 500;     // 按压不超过该毫秒数视为点击
  var COMBO_GAP = 1600;   // 连击重置窗口
  var HEAD_RATIO = 0.42;  // 挂件高度上部 42% 视为头部

  var LINES = {
    greet: {
      morning: ['早上好呀，今天也要元气满满！', '早安~伸个懒腰再开始吧。', '早上好！先喝杯温水吧。'],
      noon: ['中午好，吃饭了没有呀？', '午安~让眼睛也休息一下吧。', '吃饱了才有力气逛博客哦。'],
      afternoon: ['下午好~要不要来杯茶？', '下午的阳光软绵绵的，好想睡觉…', '忙里偷闲一会儿吧。'],
      evening: ['晚上好呀，辛苦一天啦。', '傍晚的风好舒服~', '今天的你也很棒哦。'],
      night: ['这么晚还不睡吗？', '夜深了哦，早点休息吧。', '熬夜会变秃的！你看我的头发，就是睡出来的。']
    },
    pat: ['嘿嘿…被你发现啦。', '摸头会长不高的啦…不过这次就算了。', '嗯…这个力道刚刚好。', '头顶的蝴蝶结不许弄乱哦。'],
    pet: [
      ['唔…有点痒痒的。', '再摸下去头发要乱啦！'],
      ['喂！再摸要咬你哦！', '好啦好啦…最喜欢你了，可以了吧？']
    ],
    poke: ['呀！别戳啦~', '干嘛戳我呀？', '想知道什么秘密吗？不告诉你~', '这里可是我的地盘哦。'],
    drag: ['哇啊——轻点轻点！', '要带我去哪里呀？', '我会飞，不用拎着我啦~'],
    land: ['安全着陆！', '呼——吓死我了。', '下次要温柔一点嘛。'],
    jump: ['嘿咻！', '看我跳得高不高？', '别连点啦，头晕~', '蝴蝶结都要飞掉了！'],
    idle: ['好无聊呀…有人陪我玩吗？', '戳戳我嘛~', '今天的文章读完了吗？', '要不要听听我的秘密？…才没有秘密啦。', '我站在这里会不会挡到你呀？'],
    post: ['这篇《%s》写得真不错呢。', '《%s》你看完了吗？', '字好多…我替你读完啦！'],
    home: ['欢迎来到%s！随便逛逛吧~', '这里有好多文章呢，从哪篇开始看？', '要不要先看看最近的文章？']
  };

  var STYLE = [
    '@keyframes l2d-puff{from{transform:scale(.4);opacity:.55}to{transform:scale(1.7);opacity:0}}',
    '@keyframes l2d-heart{0%{transform:translate(0,0) scale(.4);opacity:0}12%{opacity:1}100%{transform:translate(var(--dx,0px),-74px) scale(1.15);opacity:0}}',
    '.l2d-bubble{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%) scale(.55);transform-origin:50% 100%;box-sizing:border-box;max-width:220px;min-width:64px;padding:9px 12px;border-radius:14px;background:rgba(255,255,255,.97);color:#2b3440;font-size:13px;line-height:1.55;letter-spacing:.2px;box-shadow:0 8px 24px rgba(0,0,0,.16);border:1px solid rgba(0,0,0,.05);opacity:0;pointer-events:none;transition:opacity .18s ease,transform .24s cubic-bezier(.34,1.56,.64,1);z-index:6;word-break:break-word;text-align:center;}',
    '.l2d-bubble::after{content:"";position:absolute;left:50%;top:100%;margin-left:-7px;border:7px solid transparent;border-top-color:rgba(255,255,255,.97);}',
    '.l2d-bubble.show{opacity:1;transform:translateX(-50%) scale(1);}',
    '.l2d-bubble.below{bottom:auto;top:calc(100% + 8px);transform-origin:50% 0;}',
    '.l2d-bubble.below::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:rgba(255,255,255,.97);}',
    '[data-theme="dark"] .l2d-bubble{background:rgba(32,38,51,.96);color:#e8eaf2;border-color:rgba(255,255,255,.08);}',
    '[data-theme="dark"] .l2d-bubble::after{border-top-color:rgba(32,38,51,.96);}',
    '[data-theme="dark"] .l2d-bubble.below::after{border-top-color:transparent;border-bottom-color:rgba(32,38,51,.96);}',
    '@media (max-width:767px){.l2d-bubble{max-width:170px;font-size:12px;}}'
  ].join('\n');

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function chance(p) { return Math.random() < p; }
  function cut(s, n) { return s.length > n ? s.slice(0, n) + '…' : s; }

  function greetLine() {
    var h = new Date().getHours();
    var key = h < 5 ? 'night' : h < 11 ? 'morning' : h < 13 ? 'noon' : h < 18 ? 'afternoon' : h < 23 ? 'evening' : 'night';
    return pick(LINES.greet[key]);
  }

  function pageLine() {
    var t = document.querySelector('.post-title');
    if (t && t.textContent.trim()) return pick(LINES.post).replace('%s', cut(t.textContent.trim(), 14));
    var s = document.querySelector('.nav-site-title .site-name');
    var name = ((s ? s.textContent : document.title) || '这里').trim();
    return pick(LINES.home).replace('%s', cut(name, 16));
  }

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
      st.textContent = STYLE;
      document.head.appendChild(st);
    }

    var l2d = window.Live2DLite.create(host, {
      src: '/live2d/character.png',
      params: window.LIVE2D_PARAMS || {}
    });
    if (!l2d) return;
    var baseHair = l2d.params.ampHair;
    var baseHead = l2d.params.ampHead;

    // ---- 对话气泡 ----
    var bubble = document.createElement('div');
    bubble.className = 'l2d-bubble';
    var bubbleText = document.createElement('span');
    bubble.appendChild(bubbleText);
    host.appendChild(bubble);

    var typeTimer = 0, hideTimer = 0;

    var idleAt = Date.now() + 50000 + Math.random() * 40000;
    function touch() { idleAt = Date.now() + 50000 + Math.random() * 40000; }

    function updateBubble() {
      var hr = host.getBoundingClientRect();
      bubble.classList.toggle('below', hr.top < 130);
      var cx = hr.left + hr.width / 2;
      var half = bubble.offsetWidth / 2;
      var shift = 0;
      if (cx + half > window.innerWidth - 8) shift = window.innerWidth - 8 - (cx + half);
      else if (cx - half < 8) shift = 8 - (cx - half);
      bubble.style.marginLeft = shift.toFixed(1) + 'px';
    }

    function say(text) {
      if (!text) return;
      touch();
      clearInterval(typeTimer);
      clearTimeout(hideTimer);
      bubble.style.width = '';
      bubbleText.textContent = text;
      updateBubble();
      bubble.style.width = bubble.offsetWidth + 'px';
      bubbleText.textContent = '';
      bubble.classList.add('show');
      var i = 0;
      typeTimer = setInterval(function () {
        i += 1;
        bubbleText.textContent = text.slice(0, i);
        if (i >= text.length) clearInterval(typeTimer);
      }, 26);
      hideTimer = setTimeout(function () {
        bubble.classList.remove('show');
        bubble.style.width = '';
      }, Math.max(2400, text.length * 55 + 1600));
    }

    function hideBubble() {
      clearInterval(typeTimer);
      clearTimeout(hideTimer);
      bubble.classList.remove('show');
      bubble.style.width = '';
    }

    function hearts(n) {
      var r = host.getBoundingClientRect();
      for (var i = 0; i < n; i++) {
        (function () {
          var h = document.createElement('span');
          h.textContent = '♥';
          h.style.cssText = 'position:fixed;z-index:98;pointer-events:none;' +
            'left:' + (r.left + r.width * (0.25 + Math.random() * 0.5)).toFixed(1) + 'px;' +
            'top:' + (r.top + r.height * (0.16 + Math.random() * 0.28)).toFixed(1) + 'px;' +
            'font-size:' + (12 + Math.random() * 8).toFixed(1) + 'px;color:#ff7bac;' +
            'text-shadow:0 2px 6px rgba(255,80,140,.35);' +
            '--dx:' + ((Math.random() * 2 - 1) * 34).toFixed(1) + 'px;' +
            'animation:l2d-heart 1s ease-out forwards;';
          document.body.appendChild(h);
          setTimeout(function () { if (h.parentNode) h.parentNode.removeChild(h); }, 1100);
        })();
      }
    }

    function react(kind) { if (l2d.poke) l2d.poke(kind); }

    // ---- 点击与连击 ----
    var combo = 0, comboTimer = 0;

    function singleTap(onHead) {
      combo += 1;
      clearTimeout(comboTimer);
      comboTimer = setTimeout(function () { combo = 0; }, COMBO_GAP);
      if (combo >= 6) {
        combo = 0;
        react('jump');
        hearts(6);
        say(pick(LINES.jump));
        return;
      }
      if (combo >= 4) {
        react(onHead ? 'nod' : 'blink');
        hearts(4);
        say(pick(LINES.pet[1]));
        return;
      }
      if (combo >= 2) {
        react(onHead ? 'nod' : 'blink');
        hearts(2);
        say(pick(LINES.pet[0]));
        return;
      }
      react(onHead ? 'nod' : 'blink');
      say(chance(0.3) ? pageLine() : (onHead ? pick(LINES.pat) : pick(LINES.poke)));
    }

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
      if (!document.hidden && !drag && !fall && Date.now() > idleAt &&
        !bubble.classList.contains('show')) {
        idleAt = Date.now() + 45000 + Math.random() * 45000;
        say(chance(0.4) ? pageLine() : pick(LINES.idle));
      }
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
          var from = fall.from, silent = fall.silent;
          fall = null;
          save();
          if (!silent && from - restTop() > 110 && chance(0.7)) say(pick(LINES.land));
        }
      }
    }
    requestAnimationFrame(tick);

    function startFall(silent) {
      var r = host.getBoundingClientRect();
      if (r.top >= restTop() - 1) {
        host.style.top = restTop() + 'px';
        save();
        return;
      }
      host.style.left = r.left + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
      fall = { y: r.top, v: 0, t: 0, phase: 'fall', st: 0, from: r.top, silent: !!silent };
    }

    function stopFall() {
      if (!fall) return;
      fall = null;
      host.style.transform = '';
      fallFx(0);
    }

    var drag = null;
    var tap = null;

    host.addEventListener('pointerdown', function (e) {
      stopFall();
      touch();
      var r = host.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      tap = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false };
      try { host.setPointerCapture(e.pointerId); } catch (err) { }
      host.style.cursor = 'grabbing';
      e.preventDefault();
    });
    host.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (tap && !tap.moved &&
        Math.abs(e.clientX - tap.x) + Math.abs(e.clientY - tap.y) > TAP_MOVE) {
        tap.moved = true;
        hideBubble();
        if (chance(0.4)) say(pick(LINES.drag));
      }
      place(e.clientX - drag.dx, e.clientY - drag.dy);
    });
    function endPointer() {
      if (!drag) return;
      var isTap = tap && !tap.moved && Date.now() - tap.t < TAP_TIME;
      var ty = tap ? tap.y : 0;
      drag = null;
      tap = null;
      host.style.cursor = 'grab';
      save();
      startFall();
      if (isTap) {
        var r = host.getBoundingClientRect();
        singleTap(ty < r.top + r.height * HEAD_RATIO);
      }
    }
    host.addEventListener('pointerup', endPointer);
    host.addEventListener('pointercancel', endPointer);

    window.addEventListener('resize', function () {
      if (bubble.classList.contains('show')) updateBubble();
      if (drag || fall) return;
      var r = host.getBoundingClientRect();
      place(r.left, restTop());
    });

    try {
      var saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (saved && isFinite(saved.x) && isFinite(saved.y)) {
        place(saved.x, saved.y);
        startFall(true);
      }
    } catch (e) { }

    // 首次进站问候（每个会话一次）
    setTimeout(function () {
      var seen = false;
      try {
        seen = !!sessionStorage.getItem(GREET_KEY);
        sessionStorage.setItem(GREET_KEY, '1');
      } catch (e) { }
      if (!seen && !bubble.classList.contains('show')) say(greetLine());
    }, 2200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();