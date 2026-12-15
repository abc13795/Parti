/* 拆弹二人组 · 画布界面 */
(function () {
  'use strict';
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');

  let state = null, myId = null, brief = null;
  let W = 0, H = 0, hot = [];
  let flash = 0, flashColor = '#5bd98a', toast = '', toastAt = 0;

  function resize() {
    const r = document.getElementById('stage').getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(r.width * dpr);
    canvas.height = Math.floor(r.height * dpr);
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    W = r.width; H = r.height;
  }

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function part(name, payload) { if (window.parti) window.parti.action(name, payload || null); }
  function role() { return state && state.roles[myId] ? state.roles[myId] : 'defuse'; }

  function renderHud() {
    if (!state) return;
    const pct = Math.max(0, Math.min(1, state.time / 80));
    hud.innerHTML = `
      <div class="row">
        <span class="gold">${state.round + 1} / 3</span>
        <span class="wave">${role() === 'expert' ? '副手 · 说明书' : '拆弹手 · 转盘'}</span>
        <span class="next">${state.time.toFixed(1)}s</span>
      </div>
      <div class="door"><div class="hpbar"><i style="width:${pct * 100}%;background:${pct > 0.35 ? '#5bd98a' : '#ff6b6b'}"></i></div></div>`;
  }

  function renderBar() { bar.innerHTML = ''; }

  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b0d14');
    bg.addColorStop(1, '#151019');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    hot = [];
    if (state.phase === 'playing') {
      if (role() === 'expert') drawExpert();
      else drawDefuser();
    }

    if (flash > 0) {
      g.globalAlpha = flash * 0.35;
      g.fillStyle = flashColor;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
      flash = Math.max(0, flash - 0.05);
    }
    if (toast && ts - toastAt < 1200) {
      g.globalAlpha = Math.min(1, (1200 - (ts - toastAt)) / 250);
      g.fillStyle = 'rgba(0,0,0,0.72)';
      g.font = '700 15px system-ui, sans-serif';
      const tw = g.measureText(toast).width;
      rr(g, W / 2 - tw / 2 - 16, H * 0.44, tw + 32, 40, 12); g.fill();
      g.fillStyle = '#ffe9c7'; g.textAlign = 'center';
      g.fillText(toast, W / 2, H * 0.44 + 26);
      g.globalAlpha = 1;
    }
    requestAnimationFrame(draw);
  }

  function drawExpert() {
    g.fillStyle = '#8f9db8';
    g.font = '13px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText('你看不见转盘，把下面四条念给他听', 18, 28);
    const rules = brief && brief.rules ? brief.rules : ['—', '—', '—', '—'];
    const top = 50;
    const hgt = Math.min(84, (H - top - 40) / 4 - 10);
    rules.forEach((r, i) => {
      const y = top + i * (hgt + 12);
      g.fillStyle = '#151a26';
      rr(g, 16, y, W - 32, hgt, 14); g.fill();
      g.strokeStyle = '#263048'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#ffd166';
      g.font = '800 26px system-ui, sans-serif';
      g.fillText(String(i + 1), 34, y + hgt / 2 + 9);
      g.fillStyle = '#e8f0ff';
      g.font = '600 18px system-ui, sans-serif';
      g.fillText(r, 72, y + hgt / 2 + 7);
    });
    g.fillStyle = '#6f7f9e';
    g.font = '12px system-ui, sans-serif';
    g.fillText(`剪错 ${state.mistakes} 次 · 每次 -8 秒`, 18, H - 18);
  }

  function drawDefuser() {
    const solo = state.solo;
    g.fillStyle = '#8f9db8';
    g.font = '13px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(solo ? '单人测试：规则直接给你' : '读数（固定）', 18, 22);
    let y0 = 30;
    if (solo && brief && brief.rules) {
      g.fillStyle = '#a8b6d0';
      g.font = '600 12px system-ui, sans-serif';
      g.fillText(brief.rules.slice(0, 2).join(' ｜ '), 18, 38);
      g.fillText(brief.rules.slice(2).join(' ｜ '), 18, 56);
      y0 = 68;
    }

    // 初始读数
    const gap = 8, cw = (W - 36 - gap * 3) / 4;
    state.dials0.forEach((v, i) => {
      const x = 18 + i * (cw + gap);
      g.fillStyle = '#0f1420';
      rr(g, x, y0, cw, 52, 12); g.fill();
      g.strokeStyle = '#2a3550'; g.setLineDash([4, 4]); g.lineWidth = 1; g.stroke(); g.setLineDash([]);
      g.fillStyle = '#9fb6e0';
      g.font = '800 26px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(v), x + cw / 2, y0 + 36);
    });

    // 拨盘
    const top = y0 + 76;
    const rowH = (H - top - 86) / 4;
    state.dials.forEach((v, i) => {
      const y = top + i * rowH;
      g.fillStyle = '#161b28';
      rr(g, 14, y, W - 28, rowH - 10, 16); g.fill();
      g.strokeStyle = '#2a3450'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#7f8fb0';
      g.font = '600 13px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(String(i + 1), 26, y + rowH / 2);

      const by = y + (rowH - 10) / 2;
      // −
      drawBtn(26 + 18, by, 22, '−', () => part('dial', { i, d: -1 }));
      // +
      drawBtn(W - 26 - 18, by, 22, '+', () => part('dial', { i, d: 1 }));

      g.fillStyle = '#ffe9c7';
      g.font = '800 32px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(v), W / 2, by + 11);
    });

    // 确认
    const sy = H - 72;
    const grad = g.createLinearGradient(0, sy, 0, sy + 56);
    grad.addColorStop(0, '#ff8f6b'); grad.addColorStop(1, '#ff5a5a');
    g.fillStyle = grad;
    rr(g, 18, sy, W - 36, 56, 16); g.fill();
    g.fillStyle = '#fff';
    g.font = '800 17px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('确认剪断', W / 2, sy + 36);
    hot.push({ x: 18, y: sy, w: W - 36, h: 56, fn: () => part('submit') });
  }

  function drawBtn(x, y, r, label, fn) {
    g.fillStyle = '#1d2436';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#33405e'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#cfe0ff';
    g.font = '800 24px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(label, x, y + 8);
    hot.push({ x: x - r, y: y - r, w: r * 2, h: r * 2, fn });
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!state || state.phase !== 'playing') return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    for (let i = hot.length - 1; i >= 0; i--) {
      const h = hot[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { h.fn(); return; }
    }
  });

  function onState(s) {
    state = s;
    if (window.parti) myId = window.parti.playerId;
    renderHud();
    renderBar();
    renderOverlay();
  }

  function renderOverlay() {
    if (!state) return;
    if (state.phase === 'lobby') {
      const humans = Object.values(state.players);
      overlay.innerHTML = `
        <div class="panel">
          <h1>拆弹二人组</h1>
          <p class="sub">一个人拆，一个人读说明书。<br>看不到对方那半边信息，只能靠嘴说。</p>
          <div class="people">${humans.map((h) => `<i style="background:${state.roles[h.id] === 'expert' ? '#ff8fc7' : '#59c3ff'}"></i>${h.name}（${state.roles[h.id] === 'expert' ? '副手' : '拆弹手'}）`).join(' ')}</div>
          <button id="startBtn" class="primary">开始拆弹（${humans.length}/2 人）</button>
          <p class="tip">一个人也能测试，规则会直接给你看</p>
        </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show');
      return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `
        <div class="panel">
          <h1>${win ? '三颗都拆了' : '轰——'}</h1>
          <p class="sub">${win ? `用时 ${state.total} 秒，剪错 ${state.mistakes} 次` : `倒在第 ${state.round + 1} 颗`}</p>
          <button id="again" class="primary">再来一组</button>
        </div>`;
      overlay.querySelector('#again').onclick = () => { part('restart'); setTimeout(() => part('start'), 150); };
      overlay.classList.add('show');
      return;
    }
    overlay.classList.remove('show');
    overlay.innerHTML = '';
  }

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(draw);
  if (window.parti) {
    window.parti.onState(onState);
    window.parti.onEvent('brief', (p) => { brief = p; });
    window.parti.onEvent('click', (p) => {
      toast = p.ok ? '咔嚓，对了' : '剪错了！';
      toastAt = performance.now();
      flash = 1; flashColor = p.ok ? '#5bd98a' : '#ff5a5a';
    });
    window.parti.ready();
  }
})();
