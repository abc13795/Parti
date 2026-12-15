/* 连线成双 · 客户端 */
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

  // 世界坐标（x 0..7，y 0..10）→ 屏幕
  function proj() {
    const padX = 26, padY = 40;
    const sx = (W - padX * 2) / 7;
    const sy = (H - padY * 2) / 10;
    const sc = Math.min(sx, sy);
    const ox = (W - 7 * sc) / 2, oy = (H - 10 * sc) / 2;
    return { sc, ox, oy };
  }

  function renderHud() {
    if (!state) return;
    hud.innerHTML = `<div class="row">
      <span class="gold">${Math.round(state.dist)} m</span>
      <span class="wave">${seat() === 0 ? '你拉左边' : '你拉右边'}</span>
      <span class="next">${state.hp} HP</span></div>
      <div class="door"><div class="hpbar"><i style="width:${state.hp}%;background:${state.hp > 40 ? '#5bd98a' : '#ff6b6b'}"></i></div></div>`;
  }

  function renderBar() {
    if (!state || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    bar.innerHTML = `<button id="lift" style="flex:1;height:56px;font-size:17px">按住 往上拉</button>`;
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
    bg.addColorStop(0, '#0b0d14'); bg.addColorStop(1, '#0f0d16');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const { sc, ox, oy } = proj();
    const X = (x) => ox + x * sc;
    const Y = (y) => oy + y * sc;

    // 墙上的刻度
    g.strokeStyle = 'rgba(130,150,200,0.12)';
    g.lineWidth = 1;
    for (let y = 0; y <= 10; y += 2) {
      g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(7), Y(y)); g.stroke();
    }

    // 线
    const ax = X(1), ay = Y(state.a), bx = X(6), by = Y(state.b);
    g.strokeStyle = '#ffd166';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();

    // 两端的手
    drawHand(ax, ay, '#59c3ff', seat() === 0);
    drawHand(bx, by, '#ff8fc7', seat() === 1);

    // 针眼
    state.holes.forEach((h) => {
      const x = h.at - state.dist;
      if (x < 0.6 || x > 7.2) return;
      const px = X(x), py = Y(h.y), pr = h.r * sc;
      g.strokeStyle = 'rgba(160,220,255,0.9)';
      g.lineWidth = 4;
      g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(160,220,255,0.12)';
      g.fill();
      g.strokeStyle = 'rgba(160,220,255,0.35)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(px, py - pr - 8); g.lineTo(px, py + pr + 8); g.stroke();
    });

    if (toast && ts - toastAt < 1200) {
      g.globalAlpha = Math.min(1, (1200 - (ts - toastAt)) / 250);
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.font = '700 15px system-ui, sans-serif';
      const tw = g.measureText(toast).width;
      rr(g, W / 2 - tw / 2 - 16, H * 0.2, tw + 32, 38, 12); g.fill();
      g.fillStyle = '#ffe9c7'; g.textAlign = 'center';
      g.fillText(toast, W / 2, H * 0.2 + 25);
      g.globalAlpha = 1;
    }
    g.restore();
    requestAnimationFrame(draw);
  }

  function drawHand(x, y, color, mine) {
    g.fillStyle = color;
    g.beginPath(); g.arc(x, y, mine ? 10 : 8, 0, Math.PI * 2); g.fill();
    if (mine) {
      g.strokeStyle = color + '88';
      g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 16, 0, Math.PI * 2); g.stroke();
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
        <h1>连线成双</h1>
        <p class="sub">一根线两头各由一个人拉着。<br>针眼从右边滑过来，线得从中间穿过去。</p>
        <div class="people">${humans.map((h) => `<i style="background:${['#59c3ff', '#ff8fc7'][h.seat % 2]}"></i>${h.name}`).join('')}</div>
        <button id="startBtn" class="primary">拉紧（${humans.length}/2 人）</button>
        <p class="tip">你只拉你那一端，线中间多高是两个人一起决定的</p>
      </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show'); return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `<div class="panel">
        <h1>${win ? '穿过去了' : '线断了'}</h1>
        <p class="sub">撑了 ${Math.round(state.t)} 秒，走了 ${Math.round(state.dist)} 米</p>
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
    window.parti.onEvent('snag', () => { shake = 14; toast = '勾住了！'; toastAt = performance.now(); });
    window.parti.ready();
  }
})();
