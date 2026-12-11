/* 実験室・ドローイング・ラボ：絵を1枚ずつ送る（↓↑ボタン・キーボードの↓↑）、絵を押すと大きく見る */
(function () {
  var frames = [].slice.call(document.querySelectorAll(".dl-frame"));
  if (!frames.length) return;
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var how = still ? "auto" : "smooth";
  var zoom = document.querySelector(".dl-zoom");

  // 上に固定したヘッダーの高さ（枠はその下にそろえる）
  function hh() {
    var h = document.querySelector(".site-head");
    return h ? h.getBoundingClientRect().height : 0;
  }
  function go(el) {
    if (el) el.scrollIntoView({ behavior: how, block: "start" });
  }
  // いま画面に出ている枠：上の端が画面の真ん中より上にある、いちばん下の枠
  function current() {
    var mid = window.innerHeight / 2, cur = -1;
    frames.forEach(function (f, i) { if (f.getBoundingClientRect().top - hh() <= mid) cur = i; });
    return cur;
  }
  function next() {
    var i = current();
    // 今の枠の上の端がずれていたら、まずその枠にそろえる
    if (i >= 0 && frames[i].getBoundingClientRect().top - hh() > 8) return go(frames[i]);
    if (i + 1 < frames.length) go(frames[i + 1]);
    else go(document.querySelector(".dl-pager"));
  }
  function prev() {
    var i = current();
    if (i >= 0 && frames[i].getBoundingClientRect().top - hh() < -8) return go(frames[i]);
    if (i >= 1) go(frames[i - 1]);
    else window.scrollTo({ top: 0, behavior: how });
  }
  // ▽は最後の絵まで来たら消す。↑と⤒ははじめの画面では出さない
  var bNext = document.querySelector('.dl-ctl [data-go="next"]');
  var bBack = document.querySelectorAll('.dl-ctl [data-go="prev"], .dl-ctl [data-go="top"]');
  function sync() {
    var i = current();
    var last = frames[frames.length - 1].getBoundingClientRect();
    var atEnd = i === frames.length - 1 || last.bottom < window.innerHeight * 0.6;
    if (bNext) bNext.classList.toggle("dl-hide", atEnd);
    bBack.forEach(function (b) { b.classList.toggle("dl-hide", i < 0 && window.scrollY < 40); });
  }
  window.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", sync);
  sync();

  document.querySelectorAll(".dl-ctl button").forEach(function (b) {
    b.addEventListener("click", function () {
      var g = b.getAttribute("data-go");
      if (g === "next") next();
      else if (g === "prev") prev();
      else window.scrollTo({ top: 0, behavior: how });
    });
  });
  var start = document.querySelector(".dl-start");
  if (start) start.addEventListener("click", function (e) { e.preventDefault(); go(frames[0]); });

  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (zoom && zoom.open) return;
    var t = e.target && e.target.tagName;
    if (t === "INPUT" || t === "TEXTAREA" || t === "SELECT") return;
    if (e.key === "ArrowDown") { e.preventDefault(); next(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); prev(); }
  });

  // 絵を押すと大きく見る（どこを押しても閉じる）
  if (zoom && zoom.showModal) {
    var zimg = zoom.querySelector("img");
    document.querySelectorAll(".dl-pic").forEach(function (b) {
      b.addEventListener("click", function () {
        var img = b.querySelector("img");
        zimg.src = img.currentSrc || img.src;
        zimg.alt = img.alt;
        zimg.style.setProperty("--w", img.getAttribute("width"));
        zimg.style.setProperty("--h", img.getAttribute("height"));
        zoom.showModal();
      });
    });
    zoom.addEventListener("click", function () { zoom.close(); });
  }
})();
