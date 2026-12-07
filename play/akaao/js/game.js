// 赤青 — HTML5 Port (round 5)
// Full scene transitions: TITLE → RULES / CHAR_SELECT → COUNTDOWN → GAME → RESULT
// Faithful to MP4 reference of original Flash playback.

(() => {
  'use strict';

  // ---------- constants ----------
  const RED = 0, BLUE = 1;

  const NATIVE_W = 251;
  const NATIVE_H = 176;
  const SCALE    = 2;
  const STAGE_W  = NATIVE_W * SCALE;
  const STAGE_H  = NATIVE_H * SCALE;

  const TIME_LIMIT_SEC = 30;
  const COUNTDOWN_SEC  = 3;

  // Logical character box = the VISIBLE non-transparent body of the GIF.
  // Measured from char GIFs (11..47): non-transparent pixels span roughly
  // (0..22, 0..26) inside the 46x54 sprite — so the character lives in the
  // TOP-LEFT of the sprite, NOT the centre. Sprite is positioned at
  // (actor.x, actor.y) (no centering) so the body aligns with the hit box.
  const CHAR_W = 22, CHAR_H = 27;
  const CHAR_DRAW_W = 46, CHAR_DRAW_H = 54;     // GIF native size

  // Flip is now driven by mousedown/mouseup:
  //   mousedown → frame1 (looking down) — player frozen
  //   mouseup   → frame2 (banzai)       — board flips, brief hold
  // After BANZAI_HOLD_MS the player resumes movement.
  const BANZAI_HOLD_MS = 220;
  const BOARD_ANIM_MS  = 400;

  const PLAYER_FOLLOW_SPEED = 0.85; // slightly slower follow even at full stamina

  const DIR_DOWN = 1, DIR_UP = 2, DIR_RIGHT = 3, DIR_LEFT = 4;

  // ---------- DOM ----------
  const wrap = document.getElementById('stage-wrap');
  const canvas = document.getElementById('stage');
  canvas.width  = STAGE_W;
  canvas.height = STAGE_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Animated sprites layered over canvas (so animated GIFs play)
  function makeSprite(w, h) {
    const img = document.createElement('img');
    img.className = 'sprite';
    img.style.width  = (w * SCALE) + 'px';
    img.style.height = (h * SCALE) + 'px';
    img.style.display = 'none';
    wrap.appendChild(img);
    return img;
  }
  const playerImg   = makeSprite(CHAR_DRAW_W, CHAR_DRAW_H);
  const comImg      = makeSprite(CHAR_DRAW_W, CHAR_DRAW_H);
  const okashiImg   = makeSprite(20, 20);
  const playerAseImg= makeSprite(21, 8);
  // Result-scene effects
  const presentImg  = makeSprite(110, 50);
  const pikariImg   = makeSprite(13, 18);

  // ---------- assets ----------
  const BOARD_SPRITES = [
    'aka_a', 'aka_b', 'aka_aa', 'aka_bb', 'aka_bb2', 'aka_c', 'aka_cc',
    'ao_a',  'ao_b',  'ao_aa',  'ao_bb',  'ao_bb2',  'ao_c',  'ao_cc',
  ];
  const FLIP_R2B = ['aka_a', 'aka_bb', 'aka_aa', 'ao_bb2', 'ao_a'];
  const FLIP_B2R = ['ao_a',  'ao_bb',  'ao_aa',  'aka_bb2','aka_a'];

  const ASSET_LIST = {
    bg:        'assets/haikei.gif',
    // Title / Menu / UI bits
    akaaoLogo: 'assets/akaao.gif',
    startBtn:  'assets/start.gif',
    ruleBtn:   'assets/rule.gif',
    okBtn:     'assets/ok.gif',
    backBtn:   'assets/back.gif',
    setsumei:  'assets/setsumei.gif',
    sentaku:   'assets/sentaku.gif',
    gamen:     'assets/gamen.gif',
    presented: 'assets/presented.gif',
    copy:      'assets/copy.gif',
    maru:      'assets/maru.gif',
    kachi:     'assets/kachi.gif',
    make:      'assets/make.gif',
    onpu:      'assets/onpu.gif',
    onpuN:     'assets/onpu_n.gif',
    // Stamina meter (sp 0=a, 1=b, 2=c, 3+=d)
    genki_a:   'assets/genki_a.gif',
    genki_b:   'assets/genki_b.gif',
    genki_c:   'assets/genki_c.gif',
    genki_d:   'assets/genki_d.gif',
  };
  for (const k of BOARD_SPRITES) ASSET_LIST[k] = `assets/${k}.gif`;
  // Character icon (pose 1 = facing down) — for the character-select preview.
  // Note: these load the FIRST frame only since we draw them via canvas;
  // animated playback is via the dedicated player/com img elements.
  for (let i = 1; i <= 4; i++) ASSET_LIST['charIcon' + i] = `assets/${i}1.gif`;

  const assets = {};
  function loadAssets() {
    return Promise.all(Object.entries(ASSET_LIST).map(([k, src]) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload  = () => { assets[k] = img; resolve(); };
        img.onerror = () => { console.warn('asset missing: ' + src); resolve(); };
        img.src = src;
      })
    ));
  }
  okashiImg.src   = 'assets/ame.gif';
  presentImg.src  = 'assets/present.gif';
  pikariImg.src   = 'assets/pikari.gif';

  // ---------- audio (Web Audio for gapless BGM loop) ----------
  // 2.mp3=BGM1 (sd1), 4.mp3=BGM2 (sd2),
  // 6/8/10/12/14.mp3 = SE1..SE5; per AS: se3=おかし, se4=board flip
  const audioCtx = (() => {
    try { return new (window.AudioContext || window.webkitAudioContext)(); }
    catch (_) { return null; }
  })();
  const audioBuffers = {};      // key → AudioBuffer
  const seGains = {};           // shared GainNode per SE for volume
  let currentBgmSource = null;  // AudioBufferSourceNode of currently-playing BGM
  let currentBgmKey = null;
  let soundMuted = false;

  async function loadBuffer(url, key, volume = 1.0) {
    if (!audioCtx) return;
    try {
      const res = await fetch(url);
      const data = await res.arrayBuffer();
      const buf = await audioCtx.decodeAudioData(data);
      audioBuffers[key] = { buffer: buf, volume };
    } catch (e) {
      console.warn('audio load failed: ' + url, e);
    }
  }
  async function loadSounds() {
    if (!audioCtx) return;
    await Promise.all([
      loadBuffer('assets/sounds/2.mp3',  'bgmMenu',  0.45),
      loadBuffer('assets/sounds/4.mp3',  'bgmGame',  0.45),
      loadBuffer('assets/sounds/6.mp3',  'sePop',    0.6),
      loadBuffer('assets/sounds/8.mp3',  'seUp',     0.6),
      loadBuffer('assets/sounds/10.mp3', 'seOkashi', 0.7),
      loadBuffer('assets/sounds/12.mp3', 'seFlip',   0.6),
      loadBuffer('assets/sounds/14.mp3', 'seBuzz',   0.5),
    ]);
  }
  function playSE(key) {
    if (!audioCtx || soundMuted) return;
    const b = audioBuffers[key];
    if (!b) return;
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const src = audioCtx.createBufferSource();
      src.buffer = b.buffer;
      const gain = audioCtx.createGain();
      gain.gain.value = b.volume;
      src.connect(gain).connect(audioCtx.destination);
      src.start(0);
    } catch (_) {}
  }
  function playBGM(key) {
    if (!audioCtx) return;
    if (currentBgmKey === key && currentBgmSource) return;
    stopAllBGM();
    if (soundMuted) { currentBgmKey = key; return; }
    const b = audioBuffers[key];
    if (!b) { currentBgmKey = key; return; }
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const src = audioCtx.createBufferSource();
      src.buffer = b.buffer;
      src.loop = true;              // gapless loop via Web Audio
      const gain = audioCtx.createGain();
      gain.gain.value = b.volume;
      src.connect(gain).connect(audioCtx.destination);
      src.start(0);
      currentBgmSource = src;
      currentBgmKey = key;
    } catch (_) {}
  }
  function stopAllBGM() {
    if (currentBgmSource) {
      try { currentBgmSource.stop(0); } catch (_) {}
      currentBgmSource = null;
    }
  }

  // ---------- character & difficulty choices ----------
  // Per AS frame_80: piro=0 for p=1,3 and piro=1 for p=2,4.
  // Per AS DefineSprite_320 frame_62: when itaNiro=0 the board plays "ao"
  // (blue), so iro=0 = BLUE and iro=1 = RED.
  // Visual confirmation from GIFs: 11/31 wear blue, 21/41 wear pink/red.
  const CHARS = [
    { id: 1, color: BLUE },   // 11.gif — blue clothes
    { id: 2, color: RED  },   // 21.gif — pink girl
    { id: 3, color: BLUE },   // 31.gif — blue character
    { id: 4, color: RED  },   // 41.gif — pink girl
  ];

  // ---------- state ----------
  let state;
  function initState() {
    state = {
      scene: 'TITLE',
      transitionAt: 0,             // timestamp marker for current scene
      // selections
      playerCharId: 1,             // p (1..4) — also determines color
      difficulty: 2,               // muzui (1..3) default ふつう
      // game state (populated when entering GAME)
      gameStartMs: 0,
      tm: TIME_LIMIT_SEC,
      countdownLeft: 0,
      player: null,
      com: null,
      cursor: { x: NATIVE_W / 2, y: NATIVE_H / 2, hasMoved: false },
      boards: [],
      okashi: null,
      result: null,
      countAka: 0,
      countAo: 0,
      lastStaminaDecay: 0,
    };
    window.__game = state;
    enterScene('TITLE');
  }

  function pickComCharId(playerCharId) {
    // Player and COM must be different colors. Pick a random char from the OTHER color group.
    const playerColor = CHARS[playerCharId - 1].color;
    const opps = CHARS.filter(c => c.color !== playerColor);
    return opps[Math.floor(Math.random() * opps.length)].id;
  }

  function buildBoards() {
    const cols = 7, rows = 3;
    const padX = 18, padY = 24, padBottom = 38;
    const cellW = (NATIVE_W - padX * 2) / cols;
    const cellH = (NATIVE_H - padY - padBottom) / rows;
    const boards = [];
    // Per AS frame_80 ita1iro..ita21iro = [0,0,1,0,1,0,1, 0,1,0,1,0,1,0, 1,0,1,0,1,0,1]
    // where 0=BLUE, 1=RED → 11 BLUE + 10 RED initial.
    const initialColors = [BLUE, BLUE, RED, BLUE, RED, BLUE, RED,
                           BLUE, RED, BLUE, RED, BLUE, RED, BLUE,
                           RED, BLUE, RED, BLUE, RED, BLUE, RED];
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = padX + cellW * (c + 0.5) + (Math.random() - 0.5) * cellW * 0.5;
        const cy = padY + cellH * (r + 0.5) + (Math.random() - 0.5) * cellH * 0.4;
        boards.push({
          x: cx - 7, y: cy - 7,
          color: initialColors[i],
          rot: (Math.random() - 0.5) * 0.5,
          animMs: 0,
          animFrom: initialColors[i],
          animTo: initialColors[i],
        });
        i++;
      }
    }
    return boards;
  }

  function enterScene(scene) {
    state.scene = scene;
    state.transitionAt = performance.now();
    state.cursor.hasMoved = false;

    // Reset sprite visibility
    playerImg.style.display = 'none';
    comImg.style.display = 'none';
    okashiImg.style.display = 'none';
    playerAseImg.style.display = 'none';
    presentImg.style.display = 'none';
    pikariImg.style.display = 'none';

    if (scene === 'TITLE') {
      playBGM('bgmMenu');
    } else if (scene === 'RULES') {
      // keep BGM
    } else if (scene === 'CHAR_SELECT') {
      // keep BGM
    } else if (scene === 'COUNTDOWN') {
      // Set up the game state at start of countdown
      const player = {
        x: 60, y: 65,
        color: CHARS[state.playerCharId - 1].color,
        charId: state.playerCharId,
        sp: 3,
        dir: DIR_DOWN,
        flipPhase: 'idle',           // 'idle' | 'pressed' | 'banzai'
        flipBanzaiMs: 0,
        currentSpriteName: '',
      };
      const comCharId = pickComCharId(state.playerCharId);
      const com = {
        x: 180, y: 65,
        color: CHARS[comCharId - 1].color,
        charId: comCharId,
        sp: 3,
        dir: DIR_DOWN,
        target: -1,
        flipPhase: 'idle',
        flipBanzaiMs: 0,
        flipPressedMs: 0,
        nextFlipMs: 0,
        currentSpriteName: '',
      };
      state.player = player;
      state.com = com;
      state.cursor = { x: player.x, y: player.y, hasMoved: false };
      state.boards = buildBoards();
      state.okashi = null;
      state.tm = TIME_LIMIT_SEC;
      state.countdownLeft = COUNTDOWN_SEC + 1;
      recountBoards();
      playBGM('bgmGame');
    } else if (scene === 'GAME') {
      state.gameStartMs = performance.now();
    } else if (scene === 'RESULT') {
      // Teleport characters to bottom corners for the result tableau
      state.player.x = 36;  state.player.y = NATIVE_H - 60;
      state.com.x    = NATIVE_W - 60; state.com.y = NATIVE_H - 60;
      state.player.flipPhase = 'idle'; state.player.flipBanzaiMs = 0;
      state.com.flipPhase    = 'idle'; state.com.flipBanzaiMs    = 0;
      // BGM stays
    }
  }

  function recountBoards() {
    let red = 0, blue = 0;
    for (const b of state.boards) (b.color === RED ? red++ : blue++);
    state.countAka = red;
    state.countAo = blue;
  }

  // ---------- input ----------
  function pointerToNative(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * (STAGE_W / r.width))  / SCALE,
      y: ((e.clientY - r.top)  * (STAGE_H / r.height)) / SCALE,
    };
  }

  // Mouse move: update cursor target during GAME
  wrap.addEventListener('mousemove', (e) => {
    if (!state) return;
    const n = pointerToNative(e);
    state.cursor.x = Math.max(2, Math.min(NATIVE_W - 2, n.x));
    state.cursor.y = Math.max(2, Math.min(NATIVE_H - 32, n.y));
    state.cursor.hasMoved = true;
  });

  // mousedown / mouseup
  // - In menu scenes: mousedown triggers the action.
  // - In GAME: mousedown freezes the player and shows the "looking down" frame.
  //   mouseup releases banzai, performs the flip, then resumes movement.
  wrap.addEventListener('mousedown', (e) => {
    if (!state) return;
    const n = pointerToNative(e);
    handleMouseDown(n.x, n.y);
  });
  wrap.addEventListener('mouseup', (e) => {
    if (!state) return;
    handleMouseUp();
  });
  wrap.addEventListener('mouseleave', () => {
    if (!state) return;
    handleMouseUp();   // release if pointer leaves wrap
  });
  wrap.addEventListener('touchstart', (e) => {
    if (!state) return;
    const t = e.touches[0];
    const n = pointerToNative(t);
    state.cursor.x = n.x; state.cursor.y = n.y;
    state.cursor.hasMoved = true;
    handleMouseDown(n.x, n.y);
    e.preventDefault();
  }, { passive: false });
  wrap.addEventListener('touchmove', (e) => {
    if (!state) return;
    const t = e.touches[0];
    const n = pointerToNative(t);
    state.cursor.x = Math.max(2, Math.min(NATIVE_W - 2, n.x));
    state.cursor.y = Math.max(2, Math.min(NATIVE_H - 32, n.y));
    state.cursor.hasMoved = true;
    e.preventDefault();
  }, { passive: false });
  wrap.addEventListener('touchend', (e) => {
    if (!state) return;
    handleMouseUp();
    e.preventDefault();
  }, { passive: false });
  wrap.addEventListener('touchcancel', (e) => {
    if (!state) return;
    handleMouseUp();
    e.preventDefault();
  }, { passive: false });

  // Define hit boxes (NATIVE coords) for clickable UI
  // Original layout (sc_050): top row = blue team (chars 1,3), bottom row =
  // red team (chars 2,4). 3 difficulty options stacked right of characters.
  const HITBOXES = {
    title: {
      start: { x: 86,  y: 110, w: 78, h: 21 },
      rule:  { x: 86,  y: 140, w: 78, h: 21 },
      sound: { x: NATIVE_W - 18, y: NATIVE_H - 16, w: 14, h: 13 },
    },
    rules: {
      back:  { x: 215, y: 6, w: 28, h: 24 },
    },
    charSelect: {
      // Hitboxes are sized to the VISIBLE character body (22×27).
      // Top row (BLUE team) — char 1 (top-left), char 3 (top-right)
      char1: { x: 36,  y: 36, w: 22, h: 27 },
      char3: { x: 80,  y: 36, w: 22, h: 27 },
      // Bottom row (RED team) — char 2 (bottom-left), char 4 (bottom-right)
      char2: { x: 36,  y: 84, w: 22, h: 27 },
      char4: { x: 80,  y: 84, w: 22, h: 27 },
      // 3 difficulties (vertical stack on right)
      diff1: { x: 142, y: 40, w: 80, h: 22 }, // かんたん
      diff2: { x: 142, y: 76, w: 80, h: 22 }, // ふつう
      diff3: { x: 142, y: 112,w: 80, h: 22 }, // むずかしい
      // OK button sits above the bottom instruction bar
      ok:    { x: 109, y: 138, w: 33, h: 14 },
      back:  { x: 215, y: 6,  w: 28, h: 24 },
    },
  };
  function inBox(x, y, b) {
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  function handleMouseDown(nx, ny) {
    if (state.scene === 'TITLE') {
      if (inBox(nx, ny, HITBOXES.title.start)) {
        playSE('sePop');
        enterScene('CHAR_SELECT');
      } else if (inBox(nx, ny, HITBOXES.title.rule)) {
        playSE('sePop');
        enterScene('RULES');
      } else if (inBox(nx, ny, HITBOXES.title.sound)) {
        soundMuted = !soundMuted;
        if (soundMuted) stopAllBGM();
        else playBGM('bgmMenu');
      }
    } else if (state.scene === 'RULES') {
      if (inBox(nx, ny, HITBOXES.rules.back)) {
        playSE('sePop');
        enterScene('TITLE');
      }
    } else if (state.scene === 'CHAR_SELECT') {
      const hb = HITBOXES.charSelect;
      if (inBox(nx, ny, hb.char1)) { state.playerCharId = 1; playSE('sePop'); }
      else if (inBox(nx, ny, hb.char2)) { state.playerCharId = 2; playSE('sePop'); }
      else if (inBox(nx, ny, hb.char3)) { state.playerCharId = 3; playSE('sePop'); }
      else if (inBox(nx, ny, hb.char4)) { state.playerCharId = 4; playSE('sePop'); }
      else if (inBox(nx, ny, hb.diff1)) { state.difficulty = 1; playSE('sePop'); }
      else if (inBox(nx, ny, hb.diff2)) { state.difficulty = 2; playSE('sePop'); }
      else if (inBox(nx, ny, hb.diff3)) { state.difficulty = 3; playSE('sePop'); }
      else if (inBox(nx, ny, hb.ok))    { playSE('seUp'); enterScene('COUNTDOWN'); }
      else if (inBox(nx, ny, hb.back))  { playSE('sePop'); enterScene('TITLE'); }
    } else if (state.scene === 'GAME') {
      const p = state.player;
      if (p.flipPhase !== 'idle') return;
      // Enter "pressed" phase — frozen, looking down (frame 5_a)
      p.flipPhase = 'pressed';
    } else if (state.scene === 'RESULT') {
      enterScene('TITLE');
    }
  }

  function handleMouseUp() {
    if (state.scene !== 'GAME') return;
    const p = state.player;
    if (p.flipPhase !== 'pressed') return;
    // Release: banzai pose, perform the flip, hold briefly, then resume movement
    p.flipPhase = 'banzai';
    p.flipBanzaiMs = BANZAI_HOLD_MS;
    if (flipNearestEnemyBoard(p)) {
      playSE('seFlip');
    }
  }

  document.getElementById('restart').addEventListener('click', initState);

  // ---------- helpers ----------
  function actorBoardOverlap(actor, b) {
    return !(actor.x + CHAR_W < b.x ||
             actor.x > b.x + 14 ||
             actor.y + CHAR_H < b.y ||
             actor.y > b.y + 14);
  }
  function flipNearestEnemyBoard(actor) {
    const acx = actor.x + CHAR_W / 2, acy = actor.y + CHAR_H / 2;
    let nearest = -1, nearestD = Infinity;
    for (let i = 0; i < state.boards.length; i++) {
      const b = state.boards[i];
      if (b.color === actor.color) continue;
      if (b.animMs > 0) continue;
      if (!actorBoardOverlap(actor, b)) continue;
      const bcx = b.x + 7, bcy = b.y + 7;
      const d = Math.hypot(bcx - acx, bcy - acy);
      if (d < nearestD) { nearestD = d; nearest = i; }
    }
    if (nearest < 0) return false;
    const b = state.boards[nearest];
    b.animFrom = b.color;
    b.animTo = actor.color;
    b.animMs = BOARD_ANIM_MS;
    const dx = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 8));
    const dy = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 8));
    b.x = Math.max(2, Math.min(NATIVE_W - 17, b.x + dx));
    b.y = Math.max(2, Math.min(NATIVE_H - 47, b.y + dy));
    b.rot += (Math.random() - 0.5) * 0.3;
    return true;
  }
  function moveToward(actor, tx, ty, speed) {
    const dx = tx - (actor.x + CHAR_W / 2);
    const dy = ty - (actor.y + CHAR_H / 2);
    const d = Math.hypot(dx, dy);
    if (d < 1) return true;
    const s = Math.min(speed, d);
    actor.x += (dx / d) * s;
    actor.y += (dy / d) * s;
    if (Math.abs(dx) > Math.abs(dy)) actor.dir = dx > 0 ? DIR_RIGHT : DIR_LEFT;
    else                              actor.dir = dy > 0 ? DIR_DOWN  : DIR_UP;
    return false;
  }
  function clampToStage(actor) {
    actor.x = Math.max(2, Math.min(NATIVE_W - CHAR_W - 2, actor.x));
    actor.y = Math.max(2, Math.min(NATIVE_H - CHAR_H - 30, actor.y));
  }

  // ---------- update ----------
  function update(dtMs) {
    if (state.scene === 'COUNTDOWN') {
      const elapsed = (performance.now() - state.transitionAt) / 1000;
      state.countdownLeft = Math.max(0, COUNTDOWN_SEC + 1 - Math.floor(elapsed));
      if (elapsed >= COUNTDOWN_SEC + 1) enterScene('GAME');
      return;
    }
    if (state.scene !== 'GAME') return;

    const elapsed = (performance.now() - state.gameStartMs) / 1000;
    state.tm = Math.max(0, TIME_LIMIT_SEC - Math.floor(elapsed));
    if (state.tm <= 0) { endGame(); return; }

    for (const b of state.boards) {
      if (b.animMs > 0) {
        b.animMs -= dtMs;
        if (b.animMs <= 0) { b.animMs = 0; b.color = b.animTo; }
      }
    }
    recountBoards();

    // --- Player ---
    const p = state.player;
    // Banzai hold countdown
    if (p.flipBanzaiMs > 0) {
      p.flipBanzaiMs = Math.max(0, p.flipBanzaiMs - dtMs);
      if (p.flipBanzaiMs === 0 && p.flipPhase === 'banzai') {
        p.flipPhase = 'idle';
      }
    }
    // Movement only when fully idle (not pressed, not in banzai hold)
    if (p.flipPhase === 'idle') {
      const speed = (p.sp + 1) * PLAYER_FOLLOW_SPEED;
      moveToward(p, state.cursor.x, state.cursor.y, speed);
      clampToStage(p);
    }

    // --- COM AI ---
    // COM gets the same press → banzai animation by waiting on flipPressedMs
    // before committing the flip.
    const c = state.com;
    if (c.nextFlipMs > 0) c.nextFlipMs = Math.max(0, c.nextFlipMs - dtMs);
    if (c.flipBanzaiMs > 0) {
      c.flipBanzaiMs = Math.max(0, c.flipBanzaiMs - dtMs);
      if (c.flipBanzaiMs === 0 && c.flipPhase === 'banzai') c.flipPhase = 'idle';
    }
    if (c.flipPressedMs > 0) {
      c.flipPressedMs = Math.max(0, c.flipPressedMs - dtMs);
      if (c.flipPressedMs === 0 && c.flipPhase === 'pressed') {
        // "release" — go to banzai + actually flip
        c.flipPhase = 'banzai';
        c.flipBanzaiMs = BANZAI_HOLD_MS;
        if (flipNearestEnemyBoard(c)) {
          playSE('seFlip');
        }
        c.target = -1;
        c.nextFlipMs = BANZAI_HOLD_MS + 120;
      }
    }

    if (c.target < 0 || state.boards[c.target].color === c.color || state.boards[c.target].animMs > 0) {
      c.target = Math.floor(Math.random() * state.boards.length);
    }
    if (c.flipPhase === 'idle' && c.nextFlipMs === 0) {
      const tb = state.boards[c.target];
      const csp = state.difficulty + 1;
      moveToward(c, tb.x + 7, tb.y + 7, csp);
      clampToStage(c);
      if (actorBoardOverlap(c, tb) && tb.color !== c.color) {
        // "press" — start the down pose, will release after a short delay
        c.flipPhase = 'pressed';
        c.flipPressedMs = 120;
      }
    }

    // おかし
    if (!state.okashi) {
      if (Math.random() < 0.022) {
        state.okashi = {
          x: 14 + Math.random() * (NATIVE_W - 36),
          y: 14 + Math.random() * (NATIVE_H - 60),
          ttl: 5500,
        };
      }
    } else {
      state.okashi.ttl -= dtMs;
      if (state.okashi.ttl <= 0) state.okashi = null;
      else {
        const o = state.okashi;
        if (!(p.x + CHAR_W < o.x || p.x > o.x + 20 ||
              p.y + CHAR_H < o.y || p.y > o.y + 20)) {
          state.okashi = null;
          p.sp = Math.min(5, p.sp + 2);
          playSE('seOkashi');
        }
      }
    }

    // Stamina drain — drops by 1 every ~3.5s so player has reason to chase おかし
    state.lastStaminaDecay += dtMs;
    if (state.lastStaminaDecay > 3500) {
      state.lastStaminaDecay = 0;
      if (p.sp > 0) p.sp -= 1;
    }
  }

  function endGame() {
    let red = 0, blue = 0;
    for (const b of state.boards) (b.color === RED ? red++ : blue++);
    const playerIsRed = state.player.color === RED;
    const playerWon =
      (playerIsRed && red > blue) || (!playerIsRed && blue > red);
    const isDraw = red === blue;
    state.result = { red, blue,
      winner: isDraw ? 'draw' : (playerWon ? 'player' : 'com'),
      kachi: isDraw ? 0 : (playerWon ? 1 : 0),
    };
    playSE('seBuzz');
    enterScene('RESULT');
  }

  // ---------- character sprite management ----------
  function setSpriteIfChanged(actor, img, name) {
    if (actor.currentSpriteName === name) return;
    actor.currentSpriteName = name;
    // Static flip frames (N5_a / N5_b) are PNGs; everything else is animated GIF.
    const ext = /5_[ab]$/.test(name) ? '.png' : '.gif';
    img.src = 'assets/' + name + ext;
  }
  function poseSpriteName(actor, isResult, won) {
    if (isResult) return `${actor.charId}${won ? 6 : 7}`;
    if (actor.flipPhase === 'pressed') return `${actor.charId}5_a`;
    if (actor.flipPhase === 'banzai')  return `${actor.charId}5_b`;
    return `${actor.charId}${actor.dir}`;
  }
  function positionCharImg(actor, img) {
    // Sprite TOP-LEFT aligns with actor's logical box TOP-LEFT, since the
    // visible character body sits in the top-left of the 46x54 sprite.
    img.style.left = (actor.x * SCALE) + 'px';
    img.style.top  = (actor.y * SCALE) + 'px';
  }

  function updateOverlaySprites() {
    if (state.scene === 'GAME' || state.scene === 'COUNTDOWN' || state.scene === 'RESULT') {
      const isResult = state.scene === 'RESULT';
      const r = state.result || {};
      const playerWon = isResult && r.winner === 'player';
      const comWon    = isResult && r.winner === 'com';

      playerImg.style.display = '';
      comImg.style.display    = '';
      setSpriteIfChanged(state.player, playerImg, poseSpriteName(state.player, isResult, playerWon));
      setSpriteIfChanged(state.com,    comImg,    poseSpriteName(state.com,    isResult, comWon));
      positionCharImg(state.player, playerImg);
      positionCharImg(state.com,    comImg);

      // Sweat overlay when low stamina (gameplay only)
      if (state.scene === 'GAME' && state.player.sp <= 1) {
        playerAseImg.style.display = '';
        // Show sweat just above the character's head
        const cx = (state.player.x + CHAR_W / 2) * SCALE;
        const cy = (state.player.y - 4) * SCALE;
        playerAseImg.src = state.player.sp === 0 ? 'assets/ase_c.gif'
                          : 'assets/ase_b.gif';
        playerAseImg.style.left = (cx - 21 * SCALE / 2) + 'px';
        playerAseImg.style.top  = (cy - 8  * SCALE)     + 'px';
      } else {
        playerAseImg.style.display = 'none';
      }

      // Candy
      if (state.scene === 'GAME' && state.okashi) {
        okashiImg.style.display = '';
        okashiImg.style.left = (state.okashi.x * SCALE) + 'px';
        okashiImg.style.top  = (state.okashi.y * SCALE) + 'px';
      } else {
        okashiImg.style.display = 'none';
      }

      // Result effects: pikari (sparkle) only. The present.gif is hidden
      // per user request — it cluttered the layout.
      presentImg.style.display = 'none';
      if (isResult) {
        pikariImg.style.display = '';
        const cx = STAGE_W / 2;
        const cy = 80;
        pikariImg.style.left = (cx - 13 * SCALE / 2) + 'px';
        pikariImg.style.top  = (cy - 18 * SCALE / 2) + 'px';
      } else {
        pikariImg.style.display = 'none';
      }
    } else {
      // TITLE / RULES / CHAR_SELECT: hide gameplay sprites
      playerImg.style.display = 'none';
      comImg.style.display = 'none';
      okashiImg.style.display = 'none';
      playerAseImg.style.display = 'none';
      presentImg.style.display = 'none';
      pikariImg.style.display = 'none';
    }
  }

  // ---------- canvas drawing helpers ----------
  function drawBackground() {
    if (assets.bg) ctx.drawImage(assets.bg, 0, 0, STAGE_W, STAGE_H);
    else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, STAGE_W, STAGE_H); }
  }
  function drawCentered(key, cx, cy) {
    const img = assets[key]; if (!img) return;
    const w = img.width * SCALE, h = img.height * SCALE;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }
  function drawAtNative(key, nx, ny) {
    const img = assets[key]; if (!img) return;
    ctx.drawImage(img, nx * SCALE, ny * SCALE, img.width * SCALE, img.height * SCALE);
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y,     x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x,     y + h, r);
    ctx.arcTo(x,     y + h, x,     y,     r);
    ctx.arcTo(x,     y,     x + w, y,     r);
    ctx.closePath();
  }

  function drawBoardSpriteCentered(key, cx, cy, rot) {
    const img = assets[key]; if (!img) return;
    const w = img.width * SCALE, h = img.height * SCALE;
    ctx.save();
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowOffsetY = 2;
    ctx.shadowBlur = 1;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function pickFlipSprite(b) {
    const seq = (b.animFrom === RED && b.animTo === BLUE) ? FLIP_R2B
              : (b.animFrom === BLUE && b.animTo === RED) ? FLIP_B2R : null;
    if (!seq) return b.color === RED ? 'aka_a' : 'ao_a';
    const t = 1 - (b.animMs / BOARD_ANIM_MS);
    const idx = Math.min(seq.length - 1, Math.floor(t * seq.length));
    return seq[idx];
  }

  // Speech bubble — small rounded label sitting just above the character.
  // No triangle tail (per user feedback — it never looked right).
  function drawSpeechBubble(text, anchorX, anchorY, side) {
    ctx.font = 'bold 12px sans-serif';
    const padX = 5;
    const w = ctx.measureText(text).width + padX * 2;
    const h = 14;
    let x;
    if (side > 0) {
      x = anchorX + 4 * SCALE;
    } else {
      x = anchorX + (CHAR_W * SCALE) - 4 * SCALE - w;
    }
    // Lower than before so it sits just above the head, not floating
    const y = anchorY - 10 * SCALE;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.2;
    roundRect(ctx, x, y, w, h, 3);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  }

  // ---------- scene renderers ----------
  function renderTitle() {
    drawBackground();
    // Logo
    if (assets.akaaoLogo) {
      const w = assets.akaaoLogo.width * SCALE;
      const h = assets.akaaoLogo.height * SCALE;
      ctx.drawImage(assets.akaaoLogo, (STAGE_W - w) / 2, 30, w, h);
    }
    // Buttons
    drawCentered('startBtn', STAGE_W / 2, HITBOXES.title.start.y * SCALE + 21);
    drawCentered('ruleBtn',  STAGE_W / 2, HITBOXES.title.rule.y  * SCALE + 21);
    // (copyright text removed per user request)
    // Music note bottom-right — toggleable sound on/off button
    drawAtNative(soundMuted ? 'onpuN' : 'onpu',
                 HITBOXES.title.sound.x, HITBOXES.title.sound.y);
  }

  function renderRules() {
    drawBackground();
    if (assets.setsumei) {
      ctx.drawImage(assets.setsumei, 0, 0, STAGE_W, STAGE_H);
    }
    // Back button (overlaid on top-right of the frame)
    drawAtNative('backBtn', 222, 12);
  }

  function renderCharSelect() {
    drawBackground();
    if (assets.sentaku) {
      ctx.drawImage(assets.sentaku, 0, 0, STAGE_W, STAGE_H);
    }

    // Bottom instruction text — sit inside the sentaku frame's bottom bar
    ctx.fillStyle = '#444';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('キャラクターとむずかしさをえらんでね', STAGE_W / 2, (NATIVE_H - 13) * SCALE);

    // Character icons — show the actual char facing-down sprite.
    // The 46×54 GIF has its visible body in the (0..22, 0..27) top-left.
    // Draw the FULL sprite anchored so its visible body fills the hitbox.
    const hb = HITBOXES.charSelect;
    function drawCharIcon(charId, box) {
      const x = box.x * SCALE, y = box.y * SCALE;
      const w = box.w * SCALE, h = box.h * SCALE;
      // Subtle backing card slightly larger than the body
      const pad = 3 * SCALE;
      ctx.fillStyle = CHARS[charId - 1].color === RED ? '#ffe0e0' : '#dde8ff';
      roundRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, 4);
      ctx.fill();
      const img = assets['charIcon' + charId];
      if (img) {
        // Draw full 46×54 sprite anchored so visible body (0..22, 0..27) aligns with hitbox
        const sw = 46 * SCALE, sh = 54 * SCALE;
        ctx.drawImage(img, x, y, sw, sh);
      }
    }
    drawCharIcon(1, hb.char1);
    drawCharIcon(2, hb.char2);
    drawCharIcon(3, hb.char3);
    drawCharIcon(4, hb.char4);
    // Color marker beside the LEFT character of each row (matches original).
    const markers = [
      { box: hb.char1, color: '#3a8be0' },  // top row, blue team
      { box: hb.char2, color: '#e84040' },  // bottom row, red team
    ];
    for (const m of markers) {
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc((m.box.x - 10) * SCALE, (m.box.y + m.box.h / 2) * SCALE, 3 * SCALE, 0, Math.PI * 2);
      ctx.fill();
    }

    // Difficulty labels — drawn centered so the maru can centre on them.
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 18px sans-serif';
    const diffLabels = [
      { label: 'かんたん',   color: '#7cc457', box: hb.diff1, mw: 50, mh: 28 },
      { label: 'ふつう',     color: '#3a8be0', box: hb.diff2, mw: 36, mh: 28 },
      { label: 'むずかしい', color: '#d54f9f', box: hb.diff3, mw: 64, mh: 28 },
    ];
    for (const d of diffLabels) {
      const cx = d.box.x * SCALE + ctx.measureText(d.label).width / 2 + 4;
      const cy = (d.box.y + 11) * SCALE;
      d._cx = cx; d._cy = cy;   // remember for maru placement
    }
    for (const d of diffLabels) {
      ctx.fillStyle = d.color;
      ctx.fillText(d.label, d._cx, d._cy);
    }

    // Selection circle (maru) — centred on the visible text/character
    const charBox = hb['char' + state.playerCharId];
    if (charBox && assets.maru) {
      const cx = (charBox.x + charBox.w / 2) * SCALE;
      const cy = (charBox.y + charBox.h / 2) * SCALE;
      const mw = 32 * SCALE, mh = 32 * SCALE;
      ctx.drawImage(assets.maru, cx - mw / 2, cy - mh / 2, mw, mh);
    }
    const sel = diffLabels[state.difficulty - 1];
    if (sel && assets.maru) {
      const mw = sel.mw * SCALE, mh = sel.mh * SCALE;
      ctx.drawImage(assets.maru, sel._cx - mw / 2, sel._cy - mh / 2, mw, mh);
    }

    // OK button
    drawAtNative('okBtn', hb.ok.x, hb.ok.y);
    // Back button
    drawAtNative('backBtn', 222, 12);
  }

  function renderGameWorld() {
    drawBackground();
    // Boards
    const sorted = state.boards.slice().sort((a, b) => a.y - b.y);
    for (const b of sorted) {
      const cx = (b.x + 7) * SCALE, cy = (b.y + 7) * SCALE;
      const key = b.animMs > 0 ? pickFlipSprite(b) : (b.color === RED ? 'aka_a' : 'ao_a');
      drawBoardSpriteCentered(key, cx, cy, b.rot);
    }
    // Speech bubbles — bubble goes away from screen edge
    {
      const pSide = state.player.x < NATIVE_W * 0.5 ? +1 : -1;
      const cSide = state.com.x    < NATIVE_W * 0.5 ? +1 : -1;
      drawSpeechBubble('you', state.player.x * SCALE, state.player.y * SCALE, pSide);
      drawSpeechBubble('com', state.com.x * SCALE,    state.com.y * SCALE,    cSide);
    }
    // Cursor marker
    if (state.scene === 'GAME' && state.cursor.hasMoved) {
      ctx.strokeStyle = 'rgba(220,40,40,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(state.cursor.x * SCALE, state.cursor.y * SCALE, 5 * SCALE, 0, Math.PI * 2);
      ctx.stroke();
    }
    // HUD bar
    drawHUDBar();
  }

  function drawHUDBar() {
    const barH = 38;
    const barY = STAGE_H - barH - 6;
    const barX = 10;
    const barW = STAGE_W - 20;
    ctx.fillStyle = '#fce6a3';
    ctx.strokeStyle = '#d6a55a';
    ctx.lineWidth = 2;
    roundRect(ctx, barX, barY, barW, barH, 18);
    ctx.fill(); ctx.stroke();
    ctx.textBaseline = 'middle';
    const cy = barY + barH / 2;
    // Red counter
    ctx.fillStyle = '#e84040';
    ctx.beginPath(); ctx.arc(barX + 22, cy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(state.countAka, barX + 38, cy);
    // Blue counter
    ctx.fillStyle = '#3a8be0';
    ctx.beginPath(); ctx.arc(barX + 110, cy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(state.countAo, barX + 126, cy);
    // Timer — left of meter to avoid overlap
    ctx.fillStyle = '#e84040';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.tm, barX + barW * 0.38, cy);
    // Stamina meter — genki_a/b/c/d.gif. The 118×24 sprite has its visible
    // body only in the (0,0)-(58,11) top-left = 59×12. We crop and scale that
    // visible body so it sits flush right inside the bar with its bottom edge
    // aligned with the bottom of the text.
    const sp = state.player.sp;
    const genkiKey = sp <= 0 ? 'genki_a'
                   : sp === 1 ? 'genki_b'
                   : sp === 2 ? 'genki_c'
                              : 'genki_d';
    const genkiImg = assets[genkiKey];
    if (genkiImg) {
      const VIS_W = 59, VIS_H = 12;
      const meterScale = 2.4;
      const dw = VIS_W * meterScale;
      const dh = VIS_H * meterScale;
      // Bottom-align with bar text baseline (text bottom ≈ cy + 10 for 26px font)
      const dx = barX + barW - dw - 8;
      const dy = cy + 10 - dh;
      ctx.drawImage(genkiImg, 0, 0, VIS_W, VIS_H, dx, dy, dw, dh);
    }
  }

  function drawCountdown() {
    if (state.scene !== 'COUNTDOWN') return;
    const n = state.countdownLeft;
    if (n <= 0) return;
    const text = n === 1 ? 'GO!' : (n === 2 ? '1' : (n === 3 ? '2' : '3'));
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = '#3a8be0';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.font = 'bold 120px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText(text, STAGE_W / 2, STAGE_H / 2);
    ctx.fillText(text, STAGE_W / 2, STAGE_H / 2);
  }

  function drawResult() {
    if (state.scene !== 'RESULT') return;
    const r = state.result;
    // Yellow rounded frame background (same style as char-select / rules)
    if (assets.sentaku) {
      ctx.drawImage(assets.sentaku, 0, 0, STAGE_W, STAGE_H);
    } else {
      ctx.fillStyle = '#fff5c4';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
    // Score at top: ●(red dot) + count, ○(blue dot) + count
    ctx.textBaseline = 'middle';
    const topY = 38;
    const cxCenter = STAGE_W / 2;
    // Red dot + count
    ctx.fillStyle = '#e84040';
    ctx.beginPath(); ctx.arc(cxCenter - 60, topY, 6 * SCALE / 2, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(r.red, cxCenter - 40, topY);
    // Blue dot + count
    ctx.fillStyle = '#3a8be0';
    ctx.beginPath(); ctx.arc(cxCenter - 60, topY + 38, 6 * SCALE / 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(r.blue, cxCenter - 40, topY + 38);

    // Winner banner — kachi.gif / make.gif scaled to a readable size
    const bannerScale = 2.6;
    if (r.winner === 'player' && assets.kachi) {
      const w = assets.kachi.width * bannerScale, h = assets.kachi.height * bannerScale;
      ctx.drawImage(assets.kachi, (STAGE_W - w) / 2, STAGE_H / 2 - h / 2 - 10, w, h);
    } else if (r.winner === 'com' && assets.make) {
      const w = assets.make.width * bannerScale, h = assets.make.height * bannerScale;
      ctx.drawImage(assets.make, (STAGE_W - w) / 2, STAGE_H / 2 - h / 2 - 10, w, h);
    } else {
      ctx.fillStyle = '#666';
      ctx.font = 'bold 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('引き分け', STAGE_W / 2, STAGE_H / 2);
    }

    // Hint — sit higher inside the bottom yellow bar
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#666';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('クリックでタイトルに戻る', STAGE_W / 2, (NATIVE_H - 14) * SCALE);
  }

  function render() {
    if (state.scene === 'TITLE') {
      renderTitle();
    } else if (state.scene === 'RULES') {
      renderRules();
    } else if (state.scene === 'CHAR_SELECT') {
      renderCharSelect();
    } else if (state.scene === 'RESULT') {
      drawResult();
      // bubbles over the characters
      const pSide = state.player.x < NATIVE_W * 0.5 ? +1 : -1;
      const cSide = state.com.x    < NATIVE_W * 0.5 ? +1 : -1;
      drawSpeechBubble('you', state.player.x * SCALE, state.player.y * SCALE, pSide);
      drawSpeechBubble('com', state.com.x * SCALE,    state.com.y * SCALE,    cSide);
    } else {
      // COUNTDOWN / GAME
      renderGameWorld();
      drawCountdown();
    }
    updateOverlaySprites();
  }

  // ---------- main loop ----------
  // We use BOTH requestAnimationFrame (for foreground smoothness) AND
  // setInterval (so the game keeps progressing when the tab is hidden, which
  // matters for preview tooling and screenshot capture).
  let lastMs = 0;
  function tick() {
    const now = performance.now();
    const dt = lastMs ? Math.min(50, now - lastMs) : 16;
    lastMs = now;
    update(dt);
    render();
  }
  function rafLoop() { tick(); requestAnimationFrame(rafLoop); }

  loadAssets().then(() => {
    loadSounds();
    initState();
    requestAnimationFrame(rafLoop);
    setInterval(tick, 33);   // ~30fps fallback for hidden tabs
  });
})();
