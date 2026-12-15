/* 双头怪 · 客户端 */
(function () {
  'use strict';
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');

  let state = null, myId = null, W = 0, H = 0;
  let shake = 0, flash = 0, toast = '', toastAt = 0, lastT = 0;
  const parts = [];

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

  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);
    lastT = ts;
    g.save();
    g.clearRect(0, 0, W, H);

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d0f16');
    bg.addColorStop(0.55, '#12131d');
    bg.addColorStop(1, '#08080d');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    if (shake > 0) { g.translate((Math.random() - 0.5) * shake, 0); shake *= 0.9; if (shake < 0.4) shake = 0; }

    const groundY = H * 0.66;
    const PPM = 34;
    const bodyX = W * 0.4;

    // 天花板灯
    for (let i = -2; i < 8; i++) {
      const lx = ((i * 220 - state.dist * PPM) % (W + 440)) - 220;
      const gl = g.createRadialGradient(lx, 60, 2, lx, 60, 90);
      gl.addColorStop(0, 'rgba(255,220,160,0.16)');
      gl.addColorStop(1, 'rgba(255,220,160,0)');
      g.fillStyle = gl;
      g.fillRect(lx - 90, 0, 180, 180);
      g.fillStyle = '#ffe9b0';
      g.fillRect(lx - 12, 52, 24, 4);
    }

    // 墙面门
    for (let i = -1; i < 6; i++) {
      const dx = ((i * 260 - state.dist * PPM) % (W + 520)) - 260;
      g.fillStyle = '#1a1c28';
      rr(g, dx, groundY - 150, 110, 150, 6);
      g.fill();
      g.strokeStyle = 'rgba(120,140,190,0.16)';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = 'rgba(255,209,102,0.5)';
      g.beginPath(); g.arc(dx + 96, groundY - 78, 3.5, 0, Math.PI * 2); g.fill();
    }

    // 护墙板与公告栏
    g.strokeStyle = 'rgba(140,160,210,0.10)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, groundY - 118); g.lineTo(W, groundY - 118); g.stroke();
    for (let i = -1; i < 5; i++) {
      const px = ((i * 300 - state.dist * PPM * 0.9) % (W + 600)) - 300;
      g.fillStyle = 'rgba(120,150,120,0.10)';
      rr(g, px + 40, groundY - 210, 90, 62, 4); g.fill();
      g.strokeStyle = 'rgba(160,190,160,0.18)';
      g.lineWidth = 2; g.stroke();
    }

    // 地面
    g.fillStyle = '#0a0b11';
    g.fillRect(0, groundY, W, H - groundY);
    g.strokeStyle = 'rgba(140,160,210,0.12)';
    g.lineWidth = 1;
    for (let i = -1; i < 14; i++) {
      const lx = ((i * 90 - state.dist * PPM) % (W + 90)) - 90;
      g.beginPath(); g.moveTo(lx, groundY); g.lineTo(lx - 40, H); g.stroke();
    }
    g.strokeStyle = 'rgba(180,200,255,0.25)';
    g.beginPath(); g.moveTo(0, groundY); g.lineTo(W, groundY); g.stroke();

    // 坑
    if (state.hazard) {
      const pitX = bodyX + 130;
      g.fillStyle = '#02030a';
      g.beginPath();
      g.ellipse(pitX, groundY + 6, 74, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ff7b7b';
      g.setLineDash([6, 6]);
      g.lineWidth = 2;
      g.beginPath(); g.ellipse(pitX, groundY + 6, 74, 22, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    }

    drawGhost(bodyX - Math.max(38, state.ghost * PPM * 0.9), groundY, ts);
    drawBody(bodyX, groundY, ts);

    // 粒子
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      g.globalAlpha = Math.min(1, p.life * 2);
      g.fillStyle = p.c;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }

    // 顶部距离条
    const prog = Math.min(1, state.dist / 120);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    rr(g, 20, 18, W - 40, 8, 4); g.fill();
    g.fillStyle = '#ffd166';
    rr(g, 20, 18, (W - 40) * prog, 8, 4); g.fill();
    g.fillStyle = '#8ea0c0';
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText('逃脱进度 ' + Math.floor(prog * 100) + '%', 20, 44);

    // 鬼的距离警示
    if (state.ghost < 6) {
      const a = 0.12 + Math.sin(ts / 160) * 0.06;
      const vg = g.createRadialGradient(W * 0.5, H * 0.6, H * 0.2, W * 0.5, H * 0.6, H * 0.9);
      vg.addColorStop(0, 'rgba(255,40,60,0)');
      vg.addColorStop(1, `rgba(255,40,60,${a * 2.2})`);
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);
    }

    if (toast && ts - toastAt < 1600) {
      const a = Math.min(1, (1600 - (ts - toastAt)) / 300);
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.65)';
      g.font = '700 15px system-ui, sans-serif';
      const tw = g.measureText(toast).width;
      rr(g, W / 2 - tw / 2 - 16, H * 0.2, tw + 32, 38, 12); g.fill();
      g.fillStyle = '#ffe9c7';
      g.textAlign = 'center';
      g.fillText(toast, W / 2, H * 0.2 + 25);
      g.globalAlpha = 1;
    }

    g.restore();
    requestAnimationFrame(draw);
  }

  function drawBody(x, gy, ts) {
    const s = state;
    const bounce = Math.sin(ts / 90) * (s.speed > 0.3 ? 4 : 1);
    const lean = Math.min(0.35, s.speed * 0.08);
    g.save();
    g.translate(x, gy + bounce);
    g.scale(1.05, 1.05);
    g.rotate(lean);

    // 影子
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath(); g.ellipse(0, 0, 34, 8, 0, 0, Math.PI * 2); g.fill();

    // 腿
    const swing = Math.sin(ts / 150) * (s.speed > 0.3 ? 14 : 0);
    g.strokeStyle = '#8a6fa8';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(-8, -34); g.lineTo(-8 + swing, -2); g.stroke();
    g.beginPath(); g.moveTo(10, -34); g.lineTo(10 - swing, -2); g.stroke();

    // 身体
    g.fillStyle = s.hp > 40 ? '#6f5a8f' : '#8f4a5a';
    g.beginPath();
    g.moveTo(-26, -34);
    g.quadraticCurveTo(-34, -96, 0, -104);
    g.quadraticCurveTo(34, -96, 26, -34);
    g.closePath();
    g.fill();

    // 两个脑袋
    for (const [dx, col] of [[-15, '#59c3ff'], [15, '#ff8fc7']]) {
      g.fillStyle = col;
      g.beginPath(); g.arc(dx, -112, 17, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#101018';
      g.beginPath(); g.arc(dx - 5, -115, 3.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(dx + 5, -115, 3.2, 0, Math.PI * 2); g.fill();
      // 表情：摔了就皱
      g.strokeStyle = '#101018';
      g.lineWidth = 2;
      g.beginPath();
      if (state.hp > 60) g.arc(dx, -105, 5, 0.15 * Math.PI, 0.85 * Math.PI);
      else g.arc(dx, -101, 5, 1.15 * Math.PI, 1.85 * Math.PI);
      g.stroke();
    }
    g.restore();
  }

  function drawGhost(x, gy, ts) {
    if (x < -80) return;
    g.save();
    g.translate(x, gy + Math.sin(ts / 300) * 6);
    g.globalAlpha = 0.75;
    g.fillStyle = '#ff5c7a';
    g.beginPath();
    g.moveTo(-30, 0);
    g.quadraticCurveTo(-36, -90, 0, -100);
    g.quadraticCurveTo(36, -90, 30, 0);
    g.quadraticCurveTo(15, -12, 0, 0);
    g.quadraticCurveTo(-15, -12, -30, 0);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#101018';
    g.beginPath(); g.arc(-10, -58, 5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(10, -58, 5, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  /* ---------- HUD ---------- */
  function renderHud() {
    const p = state.players[myId];
    hud.innerHTML = `
      <div class="row">
        <span class="gold">${Math.max(0, Math.round(state.dist))} m</span>
        <span class="wave">离你 ${Math.max(0, state.ghost).toFixed(1)} m</span>
        <span class="next">${state.hp} HP</span>
      </div>
      <div class="door"><div class="hpbar"><i style="width:${state.hp}%;background:${state.hp > 40 ? '#5bd98a' : '#ff6b6b'}"></i></div></div>`;
  }

  function renderBar() {
    if (!state || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    bar.innerHTML = `
      <button id="stepBtn" style="flex:2;font-size:15px">迈步</button>
      <button id="jumpBtn" style="flex:1;font-size:15px">跳</button>`;
    const step = document.getElementById('stepBtn');
    const jump = document.getElementById('jumpBtn');
    step.onclick = () => { part('step'); sw(); };
    jump.onclick = () => { part('jump'); };
  }

  function sw() {
    for (let i = 0; i < 4; i++) {
      parts.push({
        x: W * 0.4 + (Math.random() - 0.5) * 40,
        y: H * 0.72 - 4,
        vx: (Math.random() - 0.5) * 120,
        vy: -Math.random() * 120,
        r: 2 + Math.random() * 3,
        life: 0.5 + Math.random() * 0.3,
        c: 'rgba(200,190,255,0.7)',
      });
    }
  }

  function part(name, payload) {
    if (window.parti) window.parti.action(name, payload || null);
  }

  function onState(s) {
    const wasPlaying = state && state.phase === 'playing';
    state = s;
    if (window.parti) myId = window.parti.playerId;
    renderHud();
    renderBar();
    renderOverlay();
  }

  function renderOverlay() {
    if (!state) return;
    if (state.phase === 'lobby') {
      const humans = Object.values(state.players).filter((p) => !p.isNpc);
      overlay.innerHTML = `
        <div class="panel">
          <h1>双头怪</h1>
          <p class="sub">一个身子两个头。你管左腿，他管右腿，<br>交替迈步才走得动，一起跳才过得去。</p>
          <div class="people">${humans.map((h) => `<i style="background:${['#59c3ff', '#ff8fc7'][h.seat % 2]}"></i>${h.name}`).join('')}</div>
          <button id="startBtn" class="primary">开跑（${humans.length}/2 人）</button>
          <p class="tip">一个人也能先跑，另一个位置会自动补搭档</p>
        </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show');
      return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `
        <div class="panel">
          <h1>${win ? '逃出来了！' : '被抓住了…'}</h1>
          <p class="sub">跑了 ${Math.round(state.dist)} 米，用了 ${Math.round(state.t)} 秒</p>
          <button id="again" class="primary">再来一次</button>
        </div>`;
      overlay.querySelector('#again').onclick = () => { part('restart'); setTimeout(() => part('start'), 120); };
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
    window.parti.onEvent('stumble', () => { shake = 14; toast = '顺拐了！'; toastAt = performance.now(); });
    window.parti.onEvent('hazard', () => { toast = '一起跳！'; toastAt = performance.now(); });
    window.parti.onEvent('fell', () => { shake = 20; toast = '摔了…'; toastAt = performance.now(); });
    window.parti.ready();
  }
})();
