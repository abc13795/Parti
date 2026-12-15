/* 厨房大乱 · 客户端 */
(function () {
  'use strict';
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');
  let W = 0, H = 0, state = null, myId = null, toast = '', toastAt = 0, shake = 0;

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
    const o = state.order;
    hud.innerHTML = `<div class="row">
      <span class="gold">${state.served} / 12</span>
      <span class="wave">${seat() === 0 ? '你切菜' : '你炒菜'}</span>
      <span class="next">${'❤'.repeat(Math.max(0, state.hp))}</span></div>
      <div class="door"><div class="hpbar"><i style="width:${o ? Math.max(0, (o.timeLeft / o.max) * 100) : 0}%;background:${o && o.timeLeft < 5 ? '#ff6b6b' : '#ffd166'}"></i></div></div>`;
  }

  function renderBar() {
    if (!state || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    const mine = seat() === 0 ? 'chop' : 'cook';
    bar.innerHTML = `<button id="act" style="flex:1;height:58px;font-size:18px">${seat() === 0 ? '切！' : '炒！'}</button>`;
    const b = document.getElementById('act');
    b.onclick = () => part(mine);
  }

  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    g.save();
    if (shake > 0) { g.translate((Math.random() - 0.5) * shake, 0); shake *= 0.9; if (shake < 0.4) shake = 0; }
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#120d10'); bg.addColorStop(1, '#1a1016');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    // 台面
    g.fillStyle = '#241820';
    g.fillRect(0, H * 0.56, W, H * 0.44);
    g.strokeStyle = 'rgba(255,220,180,0.12)';
    g.beginPath(); g.moveTo(0, H * 0.56); g.lineTo(W, H * 0.56); g.stroke();

    // 订单卡
    const o = state.order;
    if (o) {
      const cw = W - 40;
      g.fillStyle = '#f4ead2';
      rr(g, 20, 20, cw, 84, 12); g.fill();
      g.fillStyle = '#2a1f18';
      g.font = '800 22px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(o.dish, 36, 56);
      g.font = '600 13px system-ui, sans-serif';
      g.fillStyle = '#7a5f48';
      g.fillText(`切 ${o.needChop} · 炒 ${o.needCook}`, 36, 82);
      g.fillStyle = '#7a5f48';
      g.font = '700 20px system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText(Math.max(0, o.timeLeft).toFixed(0) + 's', W - 36, 66);
      // 进度条
      const p1 = Math.min(1, o.chopP / o.needChop);
      const p2 = Math.min(1, o.cookP / o.needCook);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      rr(g, 36, 94, cw - 30, 6, 3); g.fill();
      g.fillStyle = '#59c3ff';
      rr(g, 36, 94, (cw - 30) * p1, 6, 3); g.fill();
      g.fillStyle = '#ff8f6b';
      rr(g, 36, 102, (cw - 30) * p2, 4, 2); g.fill();
    } else {
      g.fillStyle = '#6f7f9e';
      g.font = '14px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('等下一张单…', W / 2, 60);
    }

    // 砧板
    const by = H * 0.66;
    g.fillStyle = '#7a5a3c';
    rr(g, 26, by, 130, 86, 12); g.fill();
    g.fillStyle = '#5e442d';
    rr(g, 36, by + 10, 110, 66, 8); g.fill();
    g.fillStyle = '#e8e2d4';
    g.beginPath(); g.arc(90, by + 44, 20, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c9a06a';
    g.fillRect(70, by + 40, 40, 8);

    // 锅
    const px = W - 100, py = H * 0.3 + 70;
    g.fillStyle = '#2b2f3a';
    g.beginPath(); g.ellipse(px, py, 58, 26, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1a1e26';
    g.beginPath(); g.ellipse(px, py - 4, 48, 20, 0, 0, Math.PI * 2); g.fill();
    if (o && o.chopP >= o.needChop) {
      const t = (ts / 180) % 1;
      g.fillStyle = 'rgba(255,238,200,' + (1 - t) * 0.5 + ')';
      g.beginPath(); g.arc(px - 20 + t * 40, py - 30 - t * 26, 8 + t * 12, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#8b6a4a';
    rr(g, px + 48, py + 2, 62, 12, 6); g.fill();

    // 客人图标
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = i < state.hp ? 1 : 0.18;
      g.fillStyle = '#ffd166';
      g.beginPath(); g.arc(W - 34 - i * 26, H - 26, 8, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;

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
    g.restore();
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
        <h1>厨房大乱</h1>
        <p class="sub">一个人切菜，一个人炒菜。<br>切够了才能下锅，下早了就糊。</p>
        <div class="people">${humans.map((h) => `<i style="background:${['#59c3ff', '#ff8fc7'][h.seat % 2]}"></i>${h.name}（${h.seat === 0 ? '切' : '炒'}）`).join(' ')}</div>
        <button id="startBtn" class="primary">开火（${humans.length}/2 人）</button>
        <p class="tip">一个人也能试：你会被分到切菜，搭档自动炒</p>
      </div>`;
      overlay.querySelector('#startBtn').onclick = () => part('start');
      overlay.classList.add('show'); return;
    }
    if (state.phase === 'over') {
      const win = state.result === 'win';
      overlay.innerHTML = `<div class="panel">
        <h1>${win ? '打烊啦' : '厨房炸了'}</h1>
        <p class="sub">出了 ${state.served} 张单</p>
        <button id="again" class="primary">再开火</button></div>`;
      overlay.querySelector('#again').onclick = () => { part('restart'); setTimeout(() => part('start'), 150); };
      overlay.classList.add('show'); return;
    }
    overlay.classList.remove('show'); overlay.innerHTML = '';
  }

  window.addEventListener('resize', resize);
  resize(); requestAnimationFrame(draw);
  if (window.parti) {
    window.parti.onState(onState);
    window.parti.onEvent('burn', () => { toast = '糊了！'; toastAt = performance.now(); shake = 8; });
    window.parti.onEvent('angry', () => { toast = '客人走了…'; toastAt = performance.now(); });
    window.parti.onEvent('serve', (p) => { toast = `${p.dish} 出锅！`; toastAt = performance.now(); });
    window.parti.ready();
  }
})();
