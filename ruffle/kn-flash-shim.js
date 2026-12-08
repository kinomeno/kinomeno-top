/* むかしのFlash作品用：当時のサーバー（もう無い）への通信を、このブラウザの中で受ける。
   - 文章ファイル（メニューなど）は、このサイトに置いた写しを返す
   - ランキング用CGIは、当時のPerlと同じ並べ方・同じ返し方を、localStorage で再現する（自分の記録だけが並ぶ）
   設定は window.KN_FLASH = { key, host, files: {当時のパス: 置き場所}, boards: [...] } で、このファイルより先に書く。 */
(function () {
  var C = window.KN_FLASH;
  if (!C) return;
  var origFetch = window.fetch.bind(window);

  function parse(s) {
    var o = {};
    (s || "").split("&").forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf("=");
      // CGIと同じく、値は届いた形（エスケープされたまま）で持つ
      if (i < 0) o[kv] = ""; else o[kv.slice(0, i)] = kv.slice(i + 1);
    });
    return o;
  }
  function load(k) { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch (e) { return []; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function num(v) { var n = parseFloat(decodeURIComponent(String(v || "").replace(/\+/g, " "))); return isNaN(n) ? 0 : n; }

  function board(b, m, data) {
    var id = "kn-flash-" + C.key + "-" + (m[1] || "0");
    var rows = load(id);
    // 当時のCGIと同じく b.add の欄が空でなければ記録。ただし点数が0（ランキングを見ただけの時など）は記録しない
    if (data[b.add] !== undefined && data[b.add] !== "" && num(data[b.fields[0]]) > 0) {
      rows.push(b.fields.map(function (f) { return data[f] || ""; }));
      // Perl の sort と同じく安定ソート（同点は先に入った方が上）
      rows = rows.map(function (r, i) { return [r, i]; }).sort(function (a, c) {
        var d = b.sort === "asc" ? num(a[0][0]) - num(c[0][0]) : num(c[0][0]) - num(a[0][0]);
        return d || a[1] - c[1];
      }).map(function (x) { return x[0]; }).slice(0, b.keep);
      save(id, rows);
    }
    var out = (b.prefix || "").replace("{n}", m[1] || "");  // {n}＝何番目のランキングか（当時のCGIごとに違う値を返していた）
    for (var i = 0; i < b.keep; i++) {
      var r = rows[i] || [];
      // 空き行：b.empty で決めた値を入れる（ゲーム側が「10位の点」と比べて登録ボタンを出すため）
      b.out.forEach(function (f, j) { out += f + i + "=" + (r[j] || (r.length ? "" : (b.empty && b.empty[f]) || "")) + "&"; });
    }
    return out;
  }

  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || String(input);
    if (url.indexOf(C.host) < 0) return origFetch(input, init);
    var path = url.split(C.host + "/")[1] || "";
    var file = path.split("?")[0];
    if (C.files && C.files[file]) return origFetch(C.files[file]);
    var get = Promise.resolve("");
    if (input instanceof Request) get = input.clone().text();
    else if (init && init.body) get = Promise.resolve(typeof init.body === "string" ? init.body : new Response(init.body).text());
    return Promise.resolve(get).then(function (body) {
      var data = parse(path.split("?")[1] || "");
      var extra = parse(body);
      for (var k in extra) data[k] = extra[k];
      for (var i = 0; i < (C.boards || []).length; i++) {
        var b = C.boards[i], m = file.match(new RegExp("^" + b.match + "$"));
        if (m) return new Response(board(b, m, data), { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
      }
      return new Response("", { status: 404 });
    });
  };
})();
