/* 夜半宿舍 · 客户端界面（可被 Parti 房间或本地预览页复用） */
(function () {
  'use strict';

  const W = 11.5, H = 17;
  const COLORS = ['#59c3ff', '#ff8fc7', '#9adf7a', '#ffd166'];
  const ROOMS = [
    { id: 'A', x: 0, y: 0, col: 0 }, { id: 'B', x: 6.5, y: 0, col: 1 },
    { id: 'C', x: 0, y: 6, col: 0 }, { id: 'D', x: 6.5, y: 6, col: 1 },
    { id: 'E', x: 0, y: 12, col: 0 }, { id: 'F', x: 6.5, y: 12, col: 1 },
  ];
  const DOOR_LV_NAME = ['', '木门', '铁门', '钢门', '合金门', '镇魂门', '冥河闸'];
  const BED_COST = [0, 20, 45, 90, 170, 300, 520, 880];
  const BED_RATE = [0, 2, 4, 7, 11, 16, 22, 30, 40];
  const TUR_COST = [0, 25, 60, 130, 250, 450];
  const TUR_DPS = [0, 10, 20, 38, 70, 120];
  const DOOR_COST = [0, 35, 85, 180, 380, 780];

  const canvas = document.getElementById('c');
  const ctx2d = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const bar = document.getElementById('bar');
  const overlay = document.getElementById('overlay');

  let state = null;
  let myId = null;
  let scale = 1, ox = 0, oy = 0;
  let tool = 'bed';
  let prevGhosts = new Map();
  let curGhosts = new Map();
  let lastStateAt = 0;
  let toast = '', toastAt = 0;
  let shake = 0;
  let mode = 'duo';

  function me() { return state && state.players ? state.players[myId] : null; }
  function myColor() { const p = me(); return p ? COLORS[p.seat % 4] : '#fff'; }

  /* ---------- 尺寸 ---------- */
  function resize() {
    const wrap = document.getElementById('stage');
    const r = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(r.width * dpr);
    canvas.height = Math.floor(r.height * dpr);
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(r.width / W, r.height / H) * 0.96;
    ox = (r.width - W * scale) / 2;
    oy = (r.height - H * scale) / 2;
  }

  function toWorld(px, py) {
    const r = canvas.getBoundingClientRect();
    return { x: (px - r.left - ox) / scale, y: (py - r.top - oy) / scale };
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* ---------- 绘制 ---------- */
  function draw(ts) {
    if (!state) { requestAnimationFrame(draw); return; }
    const r = canvas.getBoundingClientRect();
    const w = r.width, h = r.height;

    const k = Math.min(1, (ts - lastStateAt) / 120);
    ctx2d.save();
    if (shake > 0) {
      ctx2d.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake *= 0.92;
      if (shake < 0.3) shake = 0;
    }

    const bg = ctx2d.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0a0b12');
    bg.addColorStop(1, '#12101a');
    ctx2d.fillStyle = bg;
    ctx2d.fillRect(0, 0, w, h);

    ctx2d.save();
    ctx2d.translate(ox, oy);
    ctx2d.scale(scale, scale);

    // 走廊
    ctx2d.fillStyle = '#0d0e16';
    ctx2d.fillRect(5, 0, 1.5, H);
    ctx2d.strokeStyle = 'rgba(120,140,200,0.08)';
    ctx2d.lineWidth = 0.03;
    for (let y = 0; y < H; y += 0.5) {
      ctx2d.beginPath(); ctx2d.moveTo(5, y); ctx2d.lineTo(6.5, y); ctx2d.stroke();
    }

    for (const R of ROOMS) drawRoom(R, k);

    // 鬼（裁剪在世界范围内）
    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.rect(0, 0, W, H);
    ctx2d.clip();
    for (const g of state.ghosts) {
      const pv = prevGhosts.get(g.id);
      const x = pv ? pv.x + (g.x - pv.x) * k : g.x;
      const y = pv ? pv.y + (g.y - pv.y) * k : g.y;
      drawGhost(g, x, y, ts);
    }
    ctx2d.restore();

    ctx2d.restore();

    // 暗角
    const vg = ctx2d.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx2d.fillStyle = vg;
    ctx2d.fillRect(0, 0, w, h);
    ctx2d.restore();

    if (toast && ts - toastAt < 2200) {
      const a = Math.min(1, (2200 - (ts - toastAt)) / 400);
      ctx2d.globalAlpha = a;
      ctx2d.fillStyle = 'rgba(0,0,0,0.72)';
      ctx2d.font = '600 14px system-ui, sans-serif';
      const tw = ctx2d.measureText(toast).width;
      roundRect(ctx2d, w / 2 - tw / 2 - 14, h - 96, tw + 28, 34, 10);
      ctx2d.fill();
      ctx2d.fillStyle = '#ffe9c7';
      ctx2d.textAlign = 'center';
      ctx2d.fillText(toast, w / 2, h - 74);
      ctx2d.globalAlpha = 1;
    }

    requestAnimationFrame(draw);
  }

  function drawRoom(R, k) {
    const st = state.rooms[R.id];
    const owner = st && st.owner ? state.players[st.owner] : null;
    const alive = owner && owner.alive;
    const oc = owner ? COLORS[owner.seat % 4] : '#3a3f55';

    ctx2d.fillStyle = st && st.cleared ? '#1a0f12' : '#161824';
    roundRect(ctx2d, R.x + 0.08, R.y + 0.08, 4.84, 4.84, 0.25);
    ctx2d.fill();

    // 地板木纹
    ctx2d.save();
    roundRect(ctx2d, R.x + 0.08, R.y + 0.08, 4.84, 4.84, 0.25);
    ctx2d.clip();
    ctx2d.strokeStyle = 'rgba(255,255,255,0.028)';
    ctx2d.lineWidth = 0.02;
    for (let i = 0; i < 5; i++) {
      ctx2d.beginPath();
      ctx2d.moveTo(R.x + 0.1, R.y + 0.6 + i);
      ctx2d.lineTo(R.x + 4.9, R.y + 0.6 + i);
      ctx2d.stroke();
    }
    // 窗户的月光
    const wx = R.col === 0 ? R.x + 0.16 : R.x + 4.84;
    const gl = ctx2d.createLinearGradient(wx, R.y + 1, wx, R.y + 4);
    gl.addColorStop(0, 'rgba(120,160,255,0.10)');
    gl.addColorStop(1, 'rgba(120,160,255,0)');
    ctx2d.fillStyle = gl;
    ctx2d.fillRect(wx - 0.1, R.y + 1, 0.35, 3);
    ctx2d.restore();

    // 墙
    ctx2d.strokeStyle = alive && owner && !owner.isNpc ? oc + 'cc' : 'rgba(90,100,140,0.35)';
    ctx2d.lineWidth = alive && owner && !owner.isNpc ? 0.09 : 0.05;
    roundRect(ctx2d, R.x + 0.08, R.y + 0.08, 4.84, 4.84, 0.25);
    ctx2d.stroke();

    // 房号
    ctx2d.fillStyle = 'rgba(190,205,235,0.22)';
    ctx2d.font = '700 0.42px system-ui, sans-serif';
    ctx2d.textAlign = 'left';
    ctx2d.fillText(R.id, R.x + 0.28, R.y + 0.62);

    if (!st) return;

    for (const key of Object.keys(st.cells)) {
      const c = st.cells[key];
      const idx = Number(key);
      const cx = R.x + (idx % 5) + 0.5, cy = R.y + Math.floor(idx / 5) + 0.5;
      if (c.type === 'bed') drawBed(cx, cy, c, COLORS[(state.players[c.owner]?.seat ?? 0) % 4]);
      else if (c.type === 'turret') drawTurret(cx, cy, c, k);
    }

    // 门
    drawDoor(R, st);
  }

  function drawBed(x, y, c, color) {
    ctx2d.save();
    ctx2d.translate(x, y);
    // 床架
    ctx2d.fillStyle = '#241a20';
    roundRect(ctx2d, -0.44, -0.5, 0.88, 1.02, 0.1);
    ctx2d.fill();
    // 床头
    ctx2d.fillStyle = '#3a2a30';
    roundRect(ctx2d, -0.44, -0.5, 0.88, 0.16, 0.06);
    ctx2d.fill();
    // 枕头
    ctx2d.fillStyle = '#efe7d8';
    roundRect(ctx2d, -0.3, -0.38, 0.6, 0.18, 0.08);
    ctx2d.fill();
    // 被子
    ctx2d.fillStyle = color + '88';
    roundRect(ctx2d, -0.38, -0.16, 0.76, 0.62, 0.12);
    ctx2d.fill();
    ctx2d.fillStyle = color + 'cc';
    roundRect(ctx2d, -0.38, -0.16, 0.76, 0.14, 0.08);
    ctx2d.fill();
    // 露在外面的脑袋
    ctx2d.fillStyle = '#f0cfae';
    ctx2d.beginPath();
    ctx2d.arc(0.02, -0.27, 0.1, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.fillStyle = '#2a2028';
    ctx2d.beginPath();
    ctx2d.arc(0.02, -0.3, 0.1, Math.PI, 0);
    ctx2d.fill();
    // 等级
    ctx2d.fillStyle = 'rgba(255,255,255,0.8)';
    ctx2d.font = '700 0.2px system-ui, sans-serif';
    ctx2d.textAlign = 'center';
    ctx2d.fillText(String(c.lv), 0, 0.66);
    ctx2d.restore();
  }

  function drawTurret(x, y, c, k) {
    let target = null, bd = 99;
    for (const g of state.ghosts) {
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < bd) { bd = d; target = g; }
    }
    ctx2d.save();
    ctx2d.translate(x, y);
    ctx2d.fillStyle = 'rgba(0,0,0,0.35)';
    ctx2d.beginPath(); ctx2d.ellipse(0, 0.2, 0.36, 0.15, 0, 0, Math.PI * 2); ctx2d.fill();
    // 三脚架
    ctx2d.strokeStyle = '#333b52';
    ctx2d.lineWidth = 0.07;
    for (const a of [0.6, 2.5, 4.4]) {
      ctx2d.beginPath();
      ctx2d.moveTo(0, 0.2);
      ctx2d.lineTo(Math.cos(a) * 0.26, 0.2 + Math.sin(a) * 0.12);
      ctx2d.stroke();
    }
    // 灯罩
    ctx2d.fillStyle = '#394159';
    ctx2d.beginPath(); ctx2d.arc(0, -0.04, 0.28, 0, Math.PI * 2); ctx2d.fill();
    ctx2d.fillStyle = c.lv >= 4 ? '#ffd166' : '#9ec1ff';
    ctx2d.beginPath(); ctx2d.arc(0, -0.04, 0.16, 0, Math.PI * 2); ctx2d.fill();
    ctx2d.fillStyle = '#fff';
    ctx2d.globalAlpha = 0.5;
    ctx2d.beginPath(); ctx2d.arc(-0.04, -0.09, 0.05, 0, Math.PI * 2); ctx2d.fill();
    ctx2d.globalAlpha = 1;
    if (target && bd < 4.2) {
      ctx2d.strokeStyle = 'rgba(170,205,255,0.28)';
      ctx2d.lineWidth = 0.035;
      ctx2d.beginPath();
      ctx2d.moveTo(0.12, -0.04);
      ctx2d.lineTo(target.x - x, target.y - y);
      ctx2d.stroke();
      ctx2d.fillStyle = 'rgba(220,235,255,0.9)';
      ctx2d.beginPath();
      ctx2d.arc(target.x - x, target.y - y, 0.07, 0, Math.PI * 2);
      ctx2d.fill();
    }
    ctx2d.fillStyle = 'rgba(223,232,255,0.75)';
    ctx2d.font = '700 0.18px system-ui, sans-serif';
    ctx2d.textAlign = 'center';
    ctx2d.fillText(String(c.lv), 0, 0.5);
    ctx2d.restore();
  }

  function drawDoor(R, st) {
    const d = st.door;
    const dx = R.col === 0 ? R.x + 4.82 : R.x - 0.12;
    const broken = d.hp <= 0;
    ctx2d.fillStyle = broken ? '#3a1015' : ['', '#8b5a2b', '#8d99ad', '#c3cedd', '#8fd0e8', '#c9a0ff', '#ff9ad5'][d.lv];
    roundRect(ctx2d, dx, R.y + 1.55, 0.3, 1.9, 0.06);
    ctx2d.fill();

    const ratio = Math.max(0, d.hp / d.max);
    ctx2d.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx2d, dx - 0.05, R.y + 1.2, 0.4, 0.16, 0.05);
    ctx2d.fill();
    ctx2d.fillStyle = ratio > 0.5 ? '#5bd98a' : ratio > 0.22 ? '#ffd166' : '#ff6b6b';
    roundRect(ctx2d, dx - 0.05, R.y + 1.2, 0.4 * ratio, 0.16, 0.05);
    ctx2d.fill();
  }

  function drawGhost(g, x, y, ts) {
    const c = { wander: '#9de3ff', fierce: '#ffb0c8', brute: '#ffc46b', boss: '#ff6b6b' }[g.kind] || '#fff';
    const bob = Math.sin(ts / 260 + g.id) * 0.06;
    ctx2d.save();
    ctx2d.translate(x, y + bob);
    ctx2d.fillStyle = 'rgba(0,0,0,0.4)';
    ctx2d.beginPath(); ctx2d.ellipse(0, 0.4, 0.36, 0.14, 0, 0, Math.PI * 2); ctx2d.fill();
    ctx2d.globalAlpha = 0.85;
    ctx2d.fillStyle = c;
    ctx2d.beginPath();
    ctx2d.moveTo(-0.3, 0.3);
    ctx2d.quadraticCurveTo(-0.34, -0.35, 0, -0.42);
    ctx2d.quadraticCurveTo(0.34, -0.35, 0.3, 0.3);
    ctx2d.quadraticCurveTo(0.15, 0.15, 0, 0.3);
    ctx2d.quadraticCurveTo(-0.15, 0.15, -0.3, 0.3);
    ctx2d.fill();
    ctx2d.globalAlpha = 1;
    ctx2d.fillStyle = '#101018';
    ctx2d.beginPath(); ctx2d.arc(-0.11, -0.06, 0.07, 0, Math.PI * 2); ctx2d.fill();
    ctx2d.beginPath(); ctx2d.arc(0.11, -0.06, 0.07, 0, Math.PI * 2); ctx2d.fill();
    if (g.hp < g.max) {
      ctx2d.fillStyle = 'rgba(0,0,0,0.6)';
      roundRect(ctx2d, -0.28, -0.62, 0.56, 0.08, 0.03); ctx2d.fill();
      ctx2d.fillStyle = '#ff7b7b';
      roundRect(ctx2d, -0.28, -0.62, 0.56 * (g.hp / g.max), 0.08, 0.03); ctx2d.fill();
    }
    ctx2d.restore();
  }

  /* ---------- HUD ---------- */
  function renderHud() {
    const p = me();
    if (!p || !state.rooms[p.room]) { hud.innerHTML = ''; return; }
    const R = state.rooms[p.room];
    const ratio = Math.max(0, R.door.hp / R.door.max);
    hud.innerHTML =
      `<div class="row">
        <span class="gold">🪙 ${Math.floor(p.gold)}</span>
        <span class="wave">第 ${state.wave} 波</span>
        <span class="next">${state.phase === 'playing' ? Math.ceil(Math.max(0, state.nextIn)) + 's' : ''}</span>
      </div>
      <div class="door">
        <span>${DOOR_LV_NAME[R.door.lv]} Lv${R.door.lv}</span>
        <div class="hpbar"><i style="width:${(ratio * 100).toFixed(0)}%;background:${ratio > 0.5 ? '#5bd98a' : ratio > 0.22 ? '#ffd166' : '#ff6b6b'}"></i></div>
        <span>${Math.max(0, Math.round(R.door.hp))}</span>
      </div>`;
  }

  function renderBar() {
    const p = me();
    if (!p || state.phase !== 'playing') { bar.innerHTML = ''; return; }
    const R = state.rooms[p.room];
    const bed = Object.entries(R.cells).find(([, c]) => c.type === 'bed' && c.owner === p.id);
    const bedLv = bed ? bed[1].lv : 0;
    const turrets = Object.values(R.cells).filter((c) => c.type === 'turret' && c.owner === p.id).length;
    const cap = 3 + Math.floor(R.door.lv / 2);
    const missing = R.door.max - R.door.hp;
    const repairCost = Math.max(5, Math.ceil(missing * 0.2));
    const btns = [
      ['bed', `床位 ${bed ? 'Lv' + bedLv + ' → ' + BED_COST[bedLv + 1] : BED_COST[1]}`],
      ['turret', `炮台 ${TUR_COST[1]} (${turrets}/${cap})`],
      ['repair', `修门 ${repairCost}`],
      ['door', `升门 ${DOOR_COST[R.door.lv + 1] || '—'}`],
    ];
    bar.innerHTML = btns.map(([k, label]) =>
      `<button data-tool="${k}" class="${tool === k ? 'on' : ''}">${label}</button>`
    ).join('');
    bar.querySelectorAll('button').forEach((b) => {
      b.onclick = () => { tool = b.dataset.tool; renderBar(); };
    });
  }

  /* ---------- 交互 ---------- */
  canvas.addEventListener('pointerdown', (e) => {
    if (!state || state.phase !== 'playing') return;
    const p = me();
    if (!p || !p.alive) return;
    const w = toWorld(e.clientX, e.clientY);
    const R = state.rooms[p.room];
    const Rdef = ROOMS.find((r) => r.id === p.room);
    if (!R || !Rdef) return;
    const cx = Math.floor(w.x - Rdef.x), cy = Math.floor(w.y - Rdef.y);
    if (cx < 0 || cx > 4 || cy < 0 || cy > 4) return;
    const idx = cy * 5 + cx;
    const cell = R.cells[idx];

    if (tool === 'repair') { part('repair'); return; }
    if (tool === 'door') { part('door'); return; }
    if (cell) {
      if (cell.owner === myId) part('upgrade', { idx });
      else say('这是别人的东西');
      return;
    }
    part('build', { idx, type: tool === 'bed' ? 'bed' : 'turret' });
  });

  function part(name, payload) {
    if (!window.parti) return;
    window.parti.action(name, payload || null);
  }

  function say(msg) { toast = msg; toastAt = performance.now(); }

  /* ---------- 状态 ---------- */
  function onState(s) {
    prevGhosts = curGhosts;
    curGhosts = new Map(s.ghosts.map((g) => [g.id, { x: g.x, y: g.y }]));
    lastStateAt = performance.now();
    state = s;
    if (window.parti && window.parti.playerId) myId = window.parti.playerId;
    renderHud();
    renderBar();
    renderOverlay();
  }

  function renderOverlay() {
    if (!state) return;
    const p = me();
    if (state.phase === 'lobby') {
      const humans = Object.values(state.players).filter((x) => !x.isNpc);
      overlay.innerHTML = `
        <div class="panel">
          <h1>夜半宿舍</h1>
          <p class="sub">熄灯后的旧宿舍楼。两个人，一扇门，撑过一波又一波。</p>
          <div class="modes">
            <button data-mode="duo" class="${mode === 'duo' ? 'on' : ''}">
              <b>两人一间</b><span>共用一扇门，各睡各的床</span>
            </button>
            <button data-mode="two" class="${mode === 'two' ? 'on' : ''}">
              <b>一人一间</b><span>各守各的门，鬼会挑软柿子</span>
            </button>
          </div>
          <div class="people">${humans.map((h) => `<i style="background:${COLORS[h.seat % 4]}"></i>${h.name}`).join(' ')}</div>
          <button id="startBtn" class="primary">开始（${humans.length}/2 人）</button>
          <p class="tip">人没到齐也能开，空位会补一个人机队友</p>
        </div>`;
      overlay.querySelectorAll('[data-mode]').forEach((b) => {
        b.onclick = () => { mode = b.dataset.mode; renderOverlay(); };
      });
      overlay.querySelector('#startBtn').onclick = () => part('start', { mode });
      overlay.classList.add('show');
      return;
    }
    if (state.phase === 'over') {
      overlay.innerHTML = `
        <div class="panel">
          <h1>天亮了…</h1>
          <p class="sub">撑到第 <b>${state.wave}</b> 波，活了 <b>${Math.round(state.t)}</b> 秒</p>
          <button id="again" class="primary">再来一局</button>
        </div>`;
      overlay.querySelector('#again').onclick = () => part('restart');
      overlay.classList.add('show');
      return;
    }
    if (p && !p.alive) {
      overlay.innerHTML = `<div class="panel small"><h1>你凉了</h1><p class="sub">看队友还能撑多久…</p></div>`;
      overlay.classList.add('show');
      return;
    }
    overlay.classList.remove('show');
    overlay.innerHTML = '';
  }

  /* ---------- 启动 ---------- */
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(draw);

  if (window.parti) {
    window.parti.onState(onState);
    window.parti.onEvent('doorBreak', () => { shake = 8; say('门被破了！'); });
    window.parti.onEvent('death', (p) => say(`${p.name} 没了`));
    window.parti.onEvent('over', () => {});
    window.parti.ready();
  } else {
    document.getElementById('hud').textContent = '需要在 Parti 房间中运行';
  }
})();
