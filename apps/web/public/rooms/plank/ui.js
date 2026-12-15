/* 抬杠 · 客户端 */
(function () {
  'use strict';
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');
  let W = 0, H = 0, state = null, myId = null, shake = 0, toast = '', toastAt = 0;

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
    c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function part(n, p) { if (window.parti) window.parti.action(n, p || null); }
  function mySeat() { return state && state.players[myId] ? state.players[myId].seat : 0; }

  function renderHud() {
    if (!state) return;
    hud.innerHTML = `<div class="row">
      <span class="gold">${Math.round(state.dist)} m</span>
      <span class="wave">${mySeat() === 0 ? '你抬左端' : '你抬右端'}</span>
      <span class="next">${state.hp} HP</span></div>
      <div class="door"><div class="hpbar"><i style="width:${state.hp}%;background:${state.hp > 40 ? '#5bd98a' : '#ff6b6b'}"></i></div></div>`;
  }

  function renderBar() {
    if (!state || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    bar.innerHTML = `<button id="lift" style="flex:1;height:56px;font-size:17px">按住 抬</button>`;
    const b = document.getElementById('lift');
    const down = (e) => { e.preventDefault(); part('lift', { on: true }); b.style.background = '#2b3b55'; };
    const up = (e) => { e.preventDefault(); part('lift', { on: false }); b.style.background = ''; };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
  }

  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    g.save();
    if (shake > 0) { g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.9; if (shake < 0.4) shake = 0; }
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a0c13'); bg.addColorStop(1, '#100d18');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.4;
    const halfLen = Math.min(W * 0.42, 190);
    const tilt = (state.hR - state.hL) * 0.22;  // 弧度
    const L = { x: cx - halfLen * Math.cos(tilt), y: cy + halfLen * Math.sin(tilt) };
    const R = { x: cx + halfLen * Math.cos(tilt), y: cy - halfLen * Math.sin(tilt) };

    // 远处的路
    g.strokeStyle = 'rgba(120,140,190,0.12)';
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const y = H * 0.4 + 70 + i * 26;
      g.beginPath(); g.moveTo(20, y); g.lineTo(W - 20, y); g.stroke();
    }

    // 板
    g.strokeStyle = '#c8a06a';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(L.x, L.y); g.lineTo(R.x, R.y); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(L.x, L.y - 2); g.lineTo(R.x, R.y - 2); g.stroke();

    // 板上的洞（把板局部擦掉）
    state.holes.forEach((h) => {
      const pos = h.at - state.dist;
      if (pos < -1 || pos > 11) return;
      const t0 = Math.max(0, (pos - h.w / 2) / 10);
      const t1 = Math.min(1, (pos + h.w / 2) / 10);
      const x0 = L.x + (R.x - L.x) * t0, y0 = L.y + (R.y - L.y) * t0;
      const x1 = L.x + (R.x - L.x) * t1, y1 = L.y + (R.y - L.y) * t1;
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const len = Math.hypot(x1 - x0, y1 - y0);
      g.save();
      g.translate((x0 + x1) / 2, (y0 + y1) / 2);
      g.rotate(ang);
      g.fillStyle = '#04050a';
      rr(g, -len / 2, -9, len, 18, 5); g.fill();
      g.strokeStyle = 'rgba(255,90,90,0.65)';
      g.lineWidth = 1.5;
      rr(g, -len / 2, -9, len, 18, 5); g.stroke();
      g.restore();
    });

    // 两端的把手
    drawHand(L.x, L.y, state.hL, '#59c3ff');
    drawHand(R.x, R.y, state.hR, '#ff8fc7');

    // 球
    const t = Math.max(0, Math.min(1, state.ball / 10));
    const bx = L.x + (R.x - L.x) * t;
    const by = L.y + (R.y - L.y) * t - 13;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(bx, by + 18, 11, 4, 0, 0, Math.PI * 2); g.fill();
    const bg2 = g.createRadialGradient(bx - 5, by - 6, 2, bx, by, 14);
    bg2.addColorStop(0, '#fff8e0'); bg2.addColorStop(1, '#ffcf6b');
    g.fillStyle = bg2;
    g.beginPath(); g.arc(bx, by, 13, 0, Math.PI * 2); g.fill();

    // 距离刻度
    g.fillStyle = 'rgba(160,180,220,0.25)';
    g.font = '600 12px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('→ ' + Math.round(state.dist) + ' m', cx, H - 20);

    if (toast && ts - toastAt < 1500) {
      g.globalAlpha = Math.min(1, (1500 - (ts - toastAt)) / 300);
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.font = '700 15px system-ui, sans-serif';
      const tw = g.measureText(toast).width;
      rr(g, cx - tw / 2 - 16, H * 0.24, tw + 32, 38, 12); g.fill();
      g.fillStyle = '#ffe9c7'; g.textAlign = 'center';
      g.fillText(toast, cx, H * 0.24 + 25);
      g.globalAlpha = 1;
    }
    g.restore();
    requestAnimationFrame(draw);
  }

  function drawHand(x, y, lift, color) {
    g.strokeStyle = color;
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y + 46); g.lineTo(x, y - 2); g.stroke();
    g.fillStyle = color;
    g.beginPath(); g.arc(x, y - 6, 8, 0, Math.PI * 2); g.fill();
    if (lift > 0.1) {
      g.globalAlpha = lift * 0.5;
      g.fillStyle = color;
      g.beginPath(); g.arc(x, y - 6, 16, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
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
        <h1>抬杠</h1>
        <p class="sub">一块板两个人抬，球在板上滚。<br>谁抬高了，球就往另一边滑。</p>
        <div class="people">${humans.map((h) => `<i style="background:${['#59c3ff', '#ff8fc7'][h.seat % 2]}"></i>${h.name}`).join('')}</div>
        <button id="startBtn" class="primary">抬起（${humans.length}/2 人）</button>
        <p class="tip">按住"抬"让球往回滚；两个人一起抖，球就飞了</p>
      </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show'); return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `<div class="panel">
        <h1>${win ? '稳稳抬到了' : '翻了'}</h1>
        <p class="sub">${state.feed[0] || ''} · 走了 ${Math.round(state.dist)} 米</p>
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
    window.parti.onEvent('hole', () => { toast = '前面有洞！'; toastAt = performance.now(); });
    window.parti.onEvent('fall', () => { shake = 16; toast = '掉进去了'; toastAt = performance.now(); });
    window.parti.ready();
  }
})();
