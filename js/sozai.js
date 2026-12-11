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
