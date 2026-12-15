/* 背靠背 · 客户端 */
(function () {
  'use strict';
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');
  let W = 0, H = 0, state = null, myId = null, toast = '', toastAt = 0, flash = 0, flashAt = 0;
  const hot = [];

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
      <span class="gold">${state.kills}</span>
      <span class="wave">${seat() === 0 ? '你守上面' : '你守下面'}</span>
      <span class="next">${Math.round(state.hp)} HP</span></div>
      <div class="door"><div class="hpbar"><i style="width:${state.hp}%;background:${state.hp > 40 ? '#5bd98a' : '#ff6b6b'}"></i></div></div>`;
  }

  function renderBar() {
    if (!state || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    bar.innerHTML = [0, 1, 2].map((i) => `<button data-lane="${i}" style="flex:1;height:56px;font-size:15px">打 ${i + 1} 道</button>`).join('');
    bar.querySelectorAll('button').forEach((b) => {
      b.onclick = () => part('shoot', { lane: Number(b.dataset.lane) });
    });
  }

  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a0b12'); bg.addColorStop(1, '#0c0a12');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const my = seat();
    const cx = W / 2, cy = H / 2;
    const top = 24, bottom = H - 24;
    const laneH = (cy - top - 10);
    const laneW = (W - 40) / 3;

    hot.length = 0;
    for (let side = 0; side < 2; side++) {
      const mine = side === my;
      if (!mine) {
        // 看不到的那一面：一片黑
        g.fillStyle = 'rgba(0,0,0,0.55)';
        if (side === 0) g.fillRect(0, 0, W, cy);
        else g.fillRect(0, cy, W, H - cy);
        g.fillStyle = 'rgba(120,130,170,0.25)';
        g.font = '600 13px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText('他守的那面（你看不见）', cx, side === 0 ? 30 : H - 24);
        continue;
      }

      // 三条道
      for (let i = 0; i < 3; i++) {
        const x = 20 + i * (laneW + 10);
        const y0 = side === 0 ? top : cy + 10;
        const hgt = laneH;
        g.fillStyle = 'rgba(255,255,255,0.035)';
        rr(g, x, y0, laneW, hgt, 12); g.fill();
        g.strokeStyle = 'rgba(120,140,190,0.18)';
        g.lineWidth = 1; g.stroke();
        hot.push({ x, y: y0, w: laneW, h: hgt, lane: i });
        g.fillStyle = 'rgba(180,200,240,0.4)';
        g.font = '700 12px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(String(i + 1), x + laneW / 2, side === 0 ? y0 + hgt - 10 : y0 + 20);
      }

      // 敌人
      for (const e of state.enemies) {
        if (e.side !== side) continue;
        const x = 20 + e.lane * (laneW + 10) + laneW / 2;
        const t = side === 0 ? e.y : 1 - e.y;      // 0 远 → 1 近（中间）
        const y = side === 0
          ? top + t * laneH
          : cy + 10 + t * laneH;
        g.fillStyle = '#ff5c7a';
        g.beginPath(); g.arc(x, y, 15, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#101018';
        g.beginPath(); g.arc(x - 5, y - 3, 2.8, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(x + 5, y - 3, 2.8, 0, Math.PI * 2); g.fill();
      }
    }

    // 中线：背靠背的人
    g.strokeStyle = 'rgba(255,209,102,0.5)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, cy); g.lineTo(W, cy); g.stroke();
    g.fillStyle = '#ffd166';
    g.beginPath(); g.arc(cx - 16, cy, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ff8fc7';
    g.beginPath(); g.arc(cx + 16, cy, 12, 0, Math.PI * 2); g.fill();

    // 受击闪
    if (flash > 0) {
      g.globalAlpha = flash * 0.3;
      g.fillStyle = '#ff3b3b';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
      flash = Math.max(0, flash - 0.06);
    }

    if (toast && ts - toastAt < 1200) {
      g.globalAlpha = Math.min(1, (1200 - (ts - toastAt)) / 250);
      g.fillStyle = 'rgba(0,0,0,0.72)';
      g.font = '700 15px system-ui, sans-serif';
      const tw = g.measureText(toast).width;
      rr(g, W / 2 - tw / 2 - 16, H * 0.44, tw + 32, 38, 12); g.fill();
      g.fillStyle = '#ffe9c7'; g.textAlign = 'center';
      g.fillText(toast, W / 2, H * 0.44 + 25);
      g.globalAlpha = 1;
    }
    requestAnimationFrame(draw);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!state || state.phase !== 'playing') return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    for (const h of hot) {
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        part('shoot', { lane: h.lane });
        return;
      }
    }
  });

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
        <h1>背靠背</h1>
        <p class="sub">两个人背靠背，各守一面。<br>你看不见他那面，只能喊。</p>
        <div class="people">${humans.map((h) => `<i style="background:${['#ffd166', '#ff8fc7'][h.seat % 2]}"></i>${h.name}（${h.seat === 0 ? '上' : '下'}）`).join(' ')}</div>
        <button id="startBtn" class="primary">贴上去（${humans.length}/2 人）</button>
        <p class="tip">一个人试的话，另一面由搭档顶住</p>
      </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show'); return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `<div class="panel">
        <h1>${win ? '顶住了' : '被摸到了'}</h1>
        <p class="sub">撑了 ${Math.round(state.t)} 秒，打掉 ${state.kills} 只</p>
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
    window.parti.onEvent('hurt', () => { flash = 1; toast = '被摸到了！'; toastAt = performance.now(); });
    window.parti.ready();
  }
})();
