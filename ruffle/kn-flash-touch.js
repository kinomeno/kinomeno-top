/* むかしのFlash作品用：スマホの指の操作を、キーボードの操作に置き換える（最低限）。
   - 指を置いてなぞると、なぞった向きの矢印キーを押したことになる（離すと離す）
   - その場で軽くたたくと、tap で決めたキー（虫3Dなら爆弾のスペース）を押したことになる
   - 指の操作はそのままゲームにも届くので、ボタンを押すなどのクリックもこれまでどおり使える
   マウスで遊ぶ作品は { hover: true }：指が乗っている間は「マウスを乗せている」扱い（下の hoverMode）。
   設定は window.KN_TOUCH = { drag: true, tap: " ", flipY: true } で、このファイルより先に書く。 */
(function () {
  var C = window.KN_TOUCH;
  if (!C) return;
  var stage = document.getElementById("stage");
  var DEAD = 14;        // これより短い動きは「なぞった」とみなさない（px）
  var TAP_MS = 300;     // これより短く離せば「たたいた」
  var down = null;      // { id, x, y, t, moved }
  var held = {};        // いま押していることにしている矢印キー

  function codeOf(k) { return k === " " ? "Space" : k; }
  function send(type, key) {
    var e = new KeyboardEvent(type, { key: key, code: codeOf(key), bubbles: true, cancelable: true });
    (stage.querySelector("ruffle-player") || window).dispatchEvent(e);
  }
  function setHeld(want) {
    for (var k in held) if (!want[k]) { send("keyup", k); delete held[k]; }
    for (var k2 in want) if (!held[k2]) { send("keydown", k2); held[k2] = true; }
  }

  if (C.hover) {
    hoverMode();
    return;
  }

  /* hover: マウスで遊ぶ作品用。指が乗っている間は「マウスを乗せている」（押していない）ことにする
     - 指を置いてすぐ動かす … ボタンを押さずにマウスを動かす（マウスオーバー）
     - 軽くたたく … クリック
     - 置いたまま少し止める（HOLD_MS） … そこでボタンを押す。そのまま動かせばドラッグ、離すとボタンを離す */
  function hoverMode() {
    var HOLD_MS = 350, MOVE = 10;
    var t = null, timer = 0;
    function canvas() {
      var pl = stage.querySelector("ruffle-player");
      return pl && pl.shadowRoot && pl.shadowRoot.querySelector("canvas");
    }
    function mouse(type, e, buttons) {
      var c = canvas();
      if (!c) return;
      c.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "mouse", isPrimary: true,
        clientX: e.clientX, clientY: e.clientY, button: type === "pointermove" ? -1 : 0, buttons: buttons
      }));
    }
    function own(e) {  // 指の信号はここで止めて、マウスの信号に置き換える
      if (e.pointerType !== "touch") return false;
      e.stopImmediatePropagation(); e.preventDefault();
      return true;
    }
    stage.addEventListener("pointerdown", function (e) {
      if (!own(e) || t) return;
      t = { id: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), moved: false, pressed: false, last: e };
      mouse("pointermove", e, 0);
      timer = setTimeout(function () {
        if (t && !t.moved) { t.pressed = true; mouse("pointerdown", t.last, 1); }
      }, HOLD_MS);
    }, true);
    stage.addEventListener("pointermove", function (e) {
      if (!own(e) || !t || e.pointerId !== t.id) return;
      t.last = e;
      if (!t.moved && Math.abs(e.clientX - t.x) + Math.abs(e.clientY - t.y) > MOVE) t.moved = true;
      mouse("pointermove", e, t.pressed ? 1 : 0);
    }, true);
    function end(e) {
      if (!own(e) || !t || e.pointerId !== t.id) return;
      clearTimeout(timer);
      if (t.pressed) mouse("pointerup", e, 0);
      else if (!t.moved && Date.now() - t.at < HOLD_MS) { mouse("pointerdown", e, 1); mouse("pointerup", e, 0); }
      t = null;
    }
    stage.addEventListener("pointerup", end, true);
    stage.addEventListener("pointercancel", end, true);
  }

  stage.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "touch" || down) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), moved: false };
  }, true);

  stage.addEventListener("pointermove", function (e) {
    if (!down || e.pointerId !== down.id || !C.drag) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y, dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < DEAD) { if (down.moved) setHeld({}); return; }
    down.moved = true;
    var want = {};
    // 斜めも出せるように、向きの成分が十分あれば両方押す
    if (Math.abs(dx) > dist * 0.38) want[dx < 0 ? "ArrowLeft" : "ArrowRight"] = true;
    if (Math.abs(dy) > dist * 0.38) want[(dy < 0) !== !!C.flipY ? "ArrowUp" : "ArrowDown"] = true;  // flipY：上下を入れ替える（虫3Dは上キーで機体が奥＝画面の下へ動くため）
    setHeld(want);
  }, true);

  function up(e) {
    if (!down || e.pointerId !== down.id) return;
    var tap = !down.moved && Date.now() - down.t < TAP_MS;
    down = null;
    setHeld({});
    if (tap && C.tap) {
      send("keydown", C.tap);
      setTimeout(function () { send("keyup", C.tap); }, 80);
    }
  }
  stage.addEventListener("pointerup", up, true);
  stage.addEventListener("pointercancel", up, true);
})();
