// 素材の引き出し：壁紙を押すと見本の背景が変わる／カウンターはこの端末で開いた回数（localStorage のみ）
(function () {
  var demo = document.getElementById("sz-demo");
  document.querySelectorAll(".sz-tile").forEach(function (b) {
    b.addEventListener("click", function () {
      if (!demo) return;
      demo.style.backgroundImage = "url(" + b.dataset.f + ")";
      demo.style.backgroundSize = b.dataset.w + "px " + b.dataset.h + "px";
      document.querySelectorAll(".sz-tile.on").forEach(function (x) { x.classList.remove("on"); });
      b.classList.add("on");
    });
  });
  var box = document.getElementById("sz-hits");
  if (box) {
    var n = 1;
    try { n = (parseInt(localStorage.getItem("kn-sozai-count") || "0", 10) || 0) + 1; localStorage.setItem("kn-sozai-count", String(n)); } catch (e) {}
    var digs = box.dataset.d.split(","), s = String(n).padStart(7, "0");
    box.querySelectorAll(".sz-d").forEach(function (img, i) { img.src = digs[+s[i]]; });
  }
})();
// 絵を押すと大きく見る（点のまま・整数倍で拡大）
(function () {
  var box = document.createElement("div");
  box.className = "sz-zoom"; box.hidden = true;
  box.innerHTML = '<img alt=""><button type="button" aria-label="閉じる">×</button>';
  document.body.appendChild(box);
  var big = box.querySelector("img");
  function close() { box.hidden = true; big.removeAttribute("src"); }
  box.addEventListener("click", close);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  document.querySelectorAll(".sozai img.px").forEach(function (im) {
    im.style.cursor = "zoom-in";
    im.addEventListener("click", function () {
      var w = im.naturalWidth, h = im.naturalHeight; if (!w) return;
      var k = Math.max(1, Math.floor(Math.min(window.innerWidth * 0.86 / w, window.innerHeight * 0.7 / h, 24)));
      big.src = im.src; big.width = w * k; big.height = h * k;
      box.hidden = false;
    });
  });
})();
