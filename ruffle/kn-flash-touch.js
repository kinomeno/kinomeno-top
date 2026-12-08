/* むかしのFlash作品用：スマホの指の操作を、キーボードの操作に置き換える（最低限）。
   - 指を置いてなぞると、なぞった向きの矢印キーを押したことになる（離すと離す）
   - その場で軽くたたくと、tap で決めたキー（虫3Dなら爆弾のスペース）を押したことになる
   - 指の操作はそのままゲームにも届くので、ボタンを押すなどのクリックもこれまでどおり使える
   設定は window.KN_TOUCH = { drag: true, tap: " " } で、このファイルより先に書く。 */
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
    if (Math.abs(dy) > dist * 0.38) want[dy < 0 ? "ArrowUp" : "ArrowDown"] = true;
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
