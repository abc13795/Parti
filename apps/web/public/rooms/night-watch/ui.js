/* 守夜停电 · 客户端 */
(function () {
  'use strict';
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');
  let W = 0, H = 0, state = null, myId = null, toast = '', toastAt = 0;

  function resize() {
    const r = document.getElementById('stage').getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(r.width * dpr); canvas.height = Math.floor(r.height * dpr);
    canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    W = r.width; H = r.height;
  }
  function part(n, p) { if (window.parti) window.parti.action(n, p || null); }
  function seat() { return state && state.players[myId] ? state.players[myId].seat : 0; }
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function renderHud() {
    if (!state) return;
    hud.innerHTML = `<div class="row">
      <span class="gold">${state.done} / 3</span>
      <span class="wave">${seat() === 0 ? '你举手电' : '你接线'}</span>
      <span class="next">${state.ghostFrozen ? '鬼被镇住了' : '鬼在靠近'}</span></div>
      <div class="door"><div class="hpbar"><i style="width:${(state.repair / 5) * 100}%;background:#59c3ff"></i></div></div>`;
  }

  function renderBar() {
    if (!state || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    if (seat() === 0) {
      bar.innerHTML = `<button id="left" class="ctl">← 左</button><button id="right" class="ctl">右 →</button>`;
      const wrap = (id, dir) => {
        const b = document.getElementById(id);
        const on = (e) => { e.preventDefault(); part('hold', { dir, on: true }); b.style.background = '#2b3b55'; };
        const off = (e) => { e.preventDefault(); part('hold', { dir, on: false }); b.style.background = ''; };
        b.addEventListener('pointerdown', on);
        b.addEventListener('pointerup', off);
        b.addEventListener('pointercancel', off);
        b.addEventListener('pointerleave', off);
      };
      wrap('left', -1); wrap('right', 1);
    } else {
      bar.innerHTML = `<button id="wire" style="flex:1;height:58px;font-size:18px">接线！</button>`;
      document.getElementById('wire').onclick = () => part('wire');
    }
  }

  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#07080d'); bg.addColorStop(1, '#0b0a10');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const pad = 26;
    const mapX = (x) => pad + (x / 10) * (W - pad * 2);
    const floorY = H * 0.62;

    // 走廊
    g.strokeStyle = 'rgba(120,140,190,0.15)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(pad, floorY); g.lineTo(W - pad, floorY); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.03)';
    g.fillRect(0, floorY, W, H - floorY);

    // 手电光
    const lx = mapX(state.lightX);
    const grad = g.createRadialGradient(lx, floorY - 40, 6, lx, floorY - 40, 130);
    grad.addColorStop(0, 'rgba(255,236,180,0.30)');
    grad.addColorStop(1, 'rgba(255,236,180,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(lx, floorY - 40, 130, 0, Math.PI * 2); g.fill();

    // 保险盒
    const sx = mapX(state.spotX);
    const lit = Math.abs(state.lightX - state.spotX) < 1.4;
    g.fillStyle = lit ? '#3a4a6a' : '#1c2130';
    rr(g, sx - 22, floorY - 96, 44, 62, 8); g.fill();
    g.strokeStyle = lit ? '#ffd166' : '#3a4258';
    g.lineWidth = 2; g.stroke();
    g.fillStyle = lit ? '#ffd166' : '#4a5468';
    for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(sx - 10 + i * 10, floorY - 74, 3, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = lit ? '#cfe0ff' : '#6f7f9e';
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('接线 · ' + state.repair + '/5', sx, floorY - 12);

    // 鬼
    const gx = mapX(state.ghostX);
    g.save();
    g.globalAlpha = 0.9;
    g.fillStyle = state.ghostFrozen ? '#7f8fc0' : '#ff5c7a';
    g.beginPath();
    g.moveTo(gx - 26, floorY);
    g.quadraticCurveTo(gx - 32, floorY - 92, gx, floorY - 104);
    g.quadraticCurveTo(gx + 32, floorY - 92, gx + 26, floorY);
    g.quadraticCurveTo(gx + 12, floorY - 12, gx, floorY);
    g.quadraticCurveTo(gx - 12, floorY - 12, gx - 26, floorY);
    g.fill();
    g.fillStyle = '#101018';
    g.beginPath(); g.arc(gx - 9, floorY - 62, 4.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(gx + 9, floorY - 62, 4.5, 0, Math.PI * 2); g.fill();
    g.restore();

    // 手电本体
    g.fillStyle = '#c9d4ea';
    rr(g, lx - 10, floorY - 12, 20, 30, 5); g.fill();

    // 进度点
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i < state.done ? '#5bd98a' : 'rgba(255,255,255,0.12)';
      g.beginPath(); g.arc(W / 2 - 30 + i * 30, H - 30, 7, 0, Math.PI * 2); g.fill();
    }

    if (toast && ts - toastAt < 1400) {
      g.globalAlpha = Math.min(1, (1400 - (ts - toastAt)) / 300);
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.font = '700 15px system-ui, sans-serif';
      const tw = g.measureText(toast).width;
      rr(g, W / 2 - tw / 2 - 16, H * 0.2, tw + 32, 38, 12); g.fill();
      g.fillStyle = '#ffe9c7'; g.textAlign = 'center';
      g.fillText(toast, W / 2, H * 0.2 + 25);
      g.globalAlpha = 1;
    }
    requestAnimationFrame(draw);
  }

  function onState(s) {
    state = s;
    if (window.parti) myId = window.parti.playerId;
    renderHud(); renderBar(); renderOverlay();
  }

  function renderOverlay() {
    if (!state) return;
    if (state.phase === 'lobby') {
      const humans = Object.values(state.players).filter((p) => !p.isNpc);
      overlay.innerHTML = `<div class="panel">
        <h1>守夜停电</h1>
        <p class="sub">一个人打手电，一个人接线。<br>光照到鬼它就停，也得照着保险盒。</p>
        <div class="people">${humans.map((h) => `<i style="background:${['#ffd166', '#59c3ff'][h.seat % 2]}"></i>${h.name}（${h.seat === 0 ? '手电' : '接线'}）`).join(' ')}</div>
        <button id="startBtn" class="primary">关灯（${humans.length}/2 人）</button>
        <p class="tip">一个人试的话，光会自动跟着保险盒走</p>
      </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show'); return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `<div class="panel">
        <h1>${win ? '灯亮了' : '鬼摸到跟前了'}</h1>
        <p class="sub">撑了 ${Math.round(state.t)} 秒，接好 ${state.done}/3</p>
        <button id="again" class="primary">再来一次</button></div>`;
      overlay.querySelector('#again').onclick = () => { part('restart'); setTimeout(() => part('start'), 150); };
      overlay.classList.add('show'); return;
    }
    overlay.classList.remove('show'); overlay.innerHTML = '';
  }

  window.addEventListener('resize', resize);
  resize(); requestAnimationFrame(draw);
  if (window.parti) {
    window.parti.onState(onState);
    window.parti.onEvent('fixed', () => { toast = '接好一处！'; toastAt = performance.now(); });
    window.parti.ready();
  }
})();
