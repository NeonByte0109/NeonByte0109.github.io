/*!
 * live2d-lite.js — 单图网格变形（Live2D 风格）
 * 无需建模文件：对一张立绘做网格形变，实现呼吸、头部微摆、发丝飘动、
 * 眨眼、视线跟随与鼠标视差。适合博客挂件。
 *
 * 用法：
 *   const l2d = Live2DLite.create(document.querySelector('#stage'), {
 *     src: 'character.png', params: 'params.json'
 *   });
 */
(function (global) {
  'use strict';

  const VS = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_uv;
    void main() {
      v_uv = a_uv;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }`;

  const FS = `
    precision mediump float;
    varying vec2 v_uv;
    uniform sampler2D u_tex;
    uniform float u_alpha;
    void main() {
      vec4 c = texture2D(u_tex, v_uv);
      if (c.a < 0.02) discard;
      gl_FragColor = vec4(c.rgb, c.a * u_alpha);
    }`;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  const gauss = (x, mu, sigma) => Math.exp(-((x - mu) * (x - mu)) / (2 * sigma * sigma));

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  const DEFAULTS = {
    // 归一化坐标（相对裁切后的立绘，0..1，y 向下）
    neckY: 0.40,
    headTopY: 0.02,
    hairTopY: 0.28,
    eyeY: 0.295,
    eyeBand: 0.030,
    eyeGap: 0.115,
    eyeCx: 0.470,
    chestY: 0.58,
    swayGain: 1.0,
    ampHead: 0.030,
    ampHair: 0.016,
    ampBreath: 0.007,
    cols: 44,
    rows: 56,
    margin: 0.04
  };

  function create(host, opts) {
    const P = Object.assign({}, DEFAULTS, opts.params || {});
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    host.appendChild(canvas);

    const gl = canvas.getContext('webgl', {
      alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false
    });
    if (!gl) {
      host.textContent = '当前浏览器不支持 WebGL';
      return null;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const a_pos = gl.getAttribLocation(prog, 'a_pos');
    const a_uv = gl.getAttribLocation(prog, 'a_uv');
    const u_alpha = gl.getUniformLocation(prog, 'u_alpha');
    const u_tex = gl.getUniformLocation(prog, 'u_tex');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    const COLS = P.cols, ROWS = P.rows;
    const vCount = (COLS + 1) * (ROWS + 1);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vCount * 2), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(a_pos);
    gl.vertexAttribPointer(a_pos, 2, gl.FLOAT, false, 0, 0);

    // 静态 UV
    const uvs = new Float32Array(vCount * 2);
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const i = (r * (COLS + 1) + c) * 2;
        uvs[i] = c / COLS;
        uvs[i + 1] = r / ROWS;
      }
    }
    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(a_uv);
    gl.vertexAttribPointer(a_uv, 2, gl.FLOAT, false, 0, 0);

    // 索引
    const idx = new Uint16Array(COLS * ROWS * 6);
    let k = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const a = r * (COLS + 1) + c;
        const b = a + 1;
        const d = a + COLS + 1;
        const e = d + 1;
        idx[k++] = a; idx[k++] = d; idx[k++] = b;
        idx[k++] = b; idx[k++] = d; idx[k++] = e;
      }
    }
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    let imgW = 1, imgH = 1, ready = false;
    let mouse = { x: 0, y: 0 };
    let target = 0;              // 头部朝向目标
    let blink = { next: 1.2, t: -1 };
    let pulse = { t: 9, kind: '' };   // 互动表情：t 为触发后经过的秒数
    let sleeping = false;             // 打盹：闭眼 + 呼吸放缓 + 头部摆幅变小
    let raf = 0, t0 = 0, last = 0;

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    function resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(host.clientWidth * dpr));
      const h = Math.max(1, Math.round(host.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function deform(t, buf) {
      const aspect = imgW / imgH;
      const pivotX = P.eyeCx;
      const headAmp = P.ampHead * P.swayGain * (sleeping ? 0.35 : 1);
      const nod = pulse.kind === 'blink' ? 0 :
        Math.sin(pulse.t * 13) * P.ampHead * 1.15 * Math.exp(-pulse.t * 2.8);
      const theta = Math.sin(t * 0.75) * headAmp + target * headAmp * 1.4 + nod;
      const cosT = Math.cos(theta), sinT = Math.sin(theta);
      const bobY = Math.sin(t * 1.65) * P.ampBreath * 0.55;

      // 呼吸相位（打盹时明显放慢）
      const br = Math.sin(t * (sleeping ? 0.8 : 1.75));

      // 毫秒级的“视线”
      const gaze = target * 0.9 + Math.sin(t * 0.31) * 0.18;

      // 互动跳跃：整体做一次弹跳
      let hop = 0;
      if (pulse.kind === 'jump' && pulse.t < 0.62) {
        hop = -Math.sin(Math.PI * (pulse.t / 0.62)) * 0.07;
      }

      // 眨眼曲线（打盹时保持闭眼，只留极轻微的颤动）
      let ba = 0;
      if (sleeping) {
        ba = 0.95 + 0.03 * Math.sin(t * 0.9);
      } else if (blink.t >= 0) {
        const p = clamp01(blink.t / 0.16);
        ba = Math.sin(Math.PI * p);
      }

      let i = 0;
      for (let r = 0; r <= ROWS; r++) {
        const v = r / ROWS;
        for (let c = 0; c <= COLS; c++) {
          const u = c / COLS;
          let x = u, y = v;

          // 1. 头部绕颈部旋转
          const wHead = smooth(P.neckY - 0.06, P.neckY + 0.06, v);
          if (wHead > 0.001) {
            const dx0 = (u - pivotX) * aspect;
            const dy0 = v - P.neckY;
            const rx = dx0 * cosT - dy0 * sinT;
            const ry = dx0 * sinT + dy0 * cosT;
            x = lerp(x, pivotX + rx / aspect, wHead);
            y = lerp(y, P.neckY + ry, wHead);
          }

          // 2. 发丝飘动（远离中线、越往下越自由）
          const side = u < 0.5 ? -1 : 1;
          const wHair = smooth(P.hairTopY, P.hairTopY + 0.22, v) *
                        smooth(0.14, 0.42, Math.abs(u - 0.5) * 2);
          if (wHair > 0.001) {
            const ph = t * 1.35 + v * 7.0 + (side > 0 ? 1.6 : 0);
            x += Math.sin(ph) * P.ampHair * wHair * aspect;
            x += Math.sin(t * 0.6 + v * 3.1) * P.ampHair * 0.45 * wHair * aspect * side;
            y += Math.cos(ph) * P.ampHair * 0.45 * wHair;
          }

          // 3. 呼吸：胸腔轻微起伏 + 横向微扩
          const wC = gauss(v, P.chestY, 0.11);
          if (wC > 0.001) {
            y -= br * P.ampBreath * wC;
            x += (u - 0.5) * P.ampBreath * 0.55 * wC;
          }

          // 4. 眨眼：眼部横带向中心压缩
          const wE = gauss(v, P.eyeY, P.eyeBand);
          if (wE > 0.001) {
            y = lerp(y, P.eyeY, ba * 0.88 * wE);
            x += gaze * 0.006 * wE;
          }

          // 5. 鼠标视差
          x += mouse.x * 0.010 * (0.35 + 0.65 * wHead);
          y += mouse.y * 0.007 + bobY + hop;

          buf[i++] = x;
          buf[i++] = y;
        }
      }
    }

    const posArray = new Float32Array(vCount * 2);

    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!ready) return;
      if (!t0) { t0 = ts; last = ts; }
      const dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      const t = (ts - t0) / 1000;

      // 眨眼调度
      pulse.t += dt;
      if (blink.t < 0) {
        blink.next -= dt;
        if (blink.next <= 0) { blink.t = 0; blink.next = 2.4 + Math.random() * 3.2; }
      } else {
        blink.t += dt;
        if (blink.t > 0.16) blink.t = -1;
      }

      resize();
      deform(t, posArray);

      const imgAspect = imgW / imgH;
      const cw = canvas.width, ch = canvas.height;
      const m = P.margin;
      const availW = cw * (1 - m * 2), availH = ch * (1 - m * 2);
      let dw = availW, dh = availW / imgAspect;
      if (dh > availH) { dh = availH; dw = availH * imgAspect; }
      const ox = (cw - dw) / 2, oy = (ch - dh) / 2;

      // 归一化 → 像素 → 裁剪空间
      for (let i = 0; i < vCount; i++) {
        const nx = posArray[i * 2], ny = posArray[i * 2 + 1];
        const px = ox + nx * dw;
        const py = oy + ny * dh;
        posArray[i * 2] = (px / cw) * 2 - 1;
        posArray[i * 2 + 1] = 1 - (py / ch) * 2;
      }

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, posArray);
      gl.enableVertexAttribArray(a_pos);
      gl.vertexAttribPointer(a_pos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.enableVertexAttribArray(a_uv);
      gl.vertexAttribPointer(a_uv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(u_tex, 0);
      gl.uniform1f(u_alpha, 1);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      imgW = img.naturalWidth;
      imgH = img.naturalHeight;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      ready = true;
      host.dispatchEvent(new CustomEvent('live2d-ready'));
    };
    img.onerror = function () {
      host.textContent = '立绘加载失败：' + opts.src;
    };
    img.src = opts.src;

    function onMove(e) {
      const r = host.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      mouse.x = Math.max(-1, Math.min(1, nx));
      mouse.y = Math.max(-1, Math.min(1, ny));
      target = mouse.x * 0.55;
    }
    function onLeave() { mouse.x = 0; mouse.y = 0; target = 0; }

    global.addEventListener('mousemove', onMove, { passive: true });
    global.addEventListener('touchmove', function (e) {
      if (e.touches[0]) onMove(e.touches[0]);
    }, { passive: true });
    host.addEventListener('mouseleave', onLeave);

    raf = requestAnimationFrame(frame);
    resize();

    return {
      destroy() {
        cancelAnimationFrame(raf);
        global.removeEventListener('mousemove', onMove);
        host.removeEventListener('mouseleave', onLeave);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      },
      // kind: 'nod' 点头 | 'blink' 眨眼 | 'jump' 跳一下
      poke(kind) {
        if (blink.t < 0) blink.t = 0;
        pulse = { t: 0, kind: kind || 'nod' };
      },
      // 打盹开关：true 闭眼并放缓呼吸
      sleep(on) {
        sleeping = !!on;
        if (sleeping) blink.t = -1;
      },
      params: P
    };
  }

  global.Live2DLite = { create: create, DEFAULTS: DEFAULTS };
})(window);
