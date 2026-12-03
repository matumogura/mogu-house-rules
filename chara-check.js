/* ============================================================
   キャラシチェック 共通の計算（chara.html＝PL・chara-kp.html＝KP で共有）
   ・キャラシを読む：キャラクター保管所（JSON／JSONP）・いあきゃらのテキスト・ココフォリアの駒
   ・KP の決まり（rule）でキャラシを確かめる：能力値・派生値・技能ポイント・技能値・推奨技能・オリジナル技能・所持品
   ・決まりと提出は URL の #c=…・#r=… に入れて渡す（サーバーには何も送らない）
   いまは クトゥルフ神話TRPG 第6版 だけ
   ============================================================ */
(function () {
  var STATS = ["STR", "CON", "POW", "DEX", "APP", "SIZ", "INT", "EDU"];
  /* 能力値をダイスで決めるときの範囲（第6版：3D6／2D6+6／3D6+3） */
  var RANGE = { STR: [3, 18], CON: [3, 18], POW: [3, 18], DEX: [3, 18], APP: [3, 18], SIZ: [8, 18], INT: [8, 18], EDU: [6, 21] };
  /* 第6版の技能と初期値（キャラクター保管所の並び）。数字でないものは能力値からの式 */
  var SK = {
    TBA: [["回避", "DEX*2"], ["キック", 25], ["組み付き", 25], ["こぶし（パンチ）", 50], ["頭突き", 10], ["投擲", 25], ["マーシャルアーツ", 1], ["拳銃", 20], ["サブマシンガン", 15], ["ショットガン", 30], ["マシンガン", 15], ["ライフル", 25]],
    TFA: [["応急手当", 30], ["鍵開け", 1], ["隠す", 15], ["隠れる", 10], ["聞き耳", 25], ["忍び歩き", 10], ["写真術", 10], ["精神分析", 1], ["追跡", 10], ["登攀", 40], ["図書館", 25], ["目星", 25]],
    TAA: [["運転", 20], ["機械修理", 20], ["重機械操作", 1], ["乗馬", 5], ["水泳", 25], ["製作", 5], ["操縦", 1], ["跳躍", 25], ["電気修理", 10], ["ナビゲート", 10], ["変装", 1]],
    TCA: [["言いくるめ", 5], ["信用", 15], ["説得", 15], ["値切り", 5], ["母国語", "EDU*5"]],
    TKA: [["医学", 5], ["オカルト", 5], ["化学", 1], ["クトゥルフ神話", 0], ["芸術", 5], ["経理", 10], ["考古学", 1], ["コンピューター", 1], ["心理学", 5], ["人類学", 1], ["生物学", 1], ["地質学", 1], ["電子工学", 1], ["天文学", 1], ["博物学", 10], ["物理学", 1], ["法律", 5], ["薬学", 1], ["歴史", 20]]
  };
  var BUNYA = { "運転": "unten_bunya", "製作": "seisaku_bunya", "操縦": "main_souju_norimono", "母国語": "mylang_name", "芸術": "geijutu_bunya" };
  var BASE = {}; Object.keys(SK).forEach(function (k) { SK[k].forEach(function (s) { BASE[s[0]] = s[1]; }); });
  BASE["こぶし"] = 50; BASE["パンチ"] = 50; BASE["コンピュータ"] = 1; BASE["クトゥルフ"] = 0;

  var N = function (v) { var n = parseInt(String(v == null ? "" : v).normalize("NFKC").replace(/[^\d\-]/g, ""), 10); return isNaN(n) ? 0 : n; };
  var NN = function (v) { var s = String(v == null ? "" : v).normalize("NFKC").trim(); if (!/\d/.test(s)) return null; var n = parseInt(s.replace(/[^\d\-]/g, ""), 10); return isNaN(n) ? null : n; };
  var S = function (v) { return String(v == null ? "" : v).trim(); };
  /* 技能の名前をくらべるときの形（括弧の分野・空白・＜＞を外す） */
  var key = function (n) { return S(n).normalize("NFKC").replace(/[<>＜＞《》〈〉]/g, "").replace(/\s+/g, "").toLowerCase(); };
  var keyBase = function (n) { return key(n).replace(/[（(][^）)]*[）)]/g, ""); };

  /* 式（「EDU*20」「INT×10」「DEX*2+10」）を能力値で計算する。読めなければ null */
  function calc(f, st) {
    var s = S(f).normalize("NFKC").toUpperCase().replace(/×/g, "*").replace(/÷/g, "/");
    if (!s) return null;
    s = s.replace(/STR|CON|POW|DEX|APP|SIZ|INT|EDU/g, function (m) { return "(" + (st[m] || 0) + ")"; });
    if (!/^[\d+\-*/().\s]+$/.test(s)) return null;
    try { var v = Function("return (" + s + ")")(); return isFinite(v) ? Math.floor(v) : null; } catch (e) { return null; }
  }
  function db(n) { if (n <= 12) return "-1D6"; if (n <= 16) return "-1D4"; if (n <= 24) return "0"; if (n <= 32) return "+1D4"; if (n <= 40) return "+1D6"; var k = Math.floor((n - 41) / 16) + 2; return "+" + k + "D6"; }
  var dbKey = function (v) { var s = S(v).normalize("NFKC").toUpperCase().replace(/\s+/g, ""); if (/^[+]?0$|^なし$|^-$|^$/.test(s)) return "0"; if (!/^[+-]/.test(s)) s = "+" + s; return s; };

  /* ---- 読み込み：どれも同じ形にする ----
     {src, name, job, age, url, st:{STR..}（合計）, base:{..}（基本値）, adj:{..}（補正）, has:{base,pts}, der:{HP,MP,SAN,IDEA,LUCK,KNOW,DB,SANMAX}, derAdj:[..],
      pts:{occ,occAdd,hob,hobAdd}, sk:[{n,cat,d,s,k,a,o,p,add}], items:[名前], memo} */
  function fromHokan(j, url) {
    var c = { src: "キャラクター保管所", name: S(j.pc_name).replace(/\s*[（(][^）)]*[）)]\s*$/, ""), job: S(j.shuzoku), age: NN(j.age), url: url || (j.data_id ? "https://charasheet.vampire-blood.net/" + j.data_id : ""),
      st: {}, base: {}, adj: {}, has: { base: true, pts: true }, der: {}, derAdj: [], pts: {}, sk: [], items: [], memo: S(j.pc_making_memo) };
    STATS.forEach(function (k, i) { var b = N(j["NA" + (i + 1)]), a = N(j["NS" + (i + 1)]) + N(j["NM" + (i + 1)]), p = NN(j["NP" + (i + 1)]); c.base[k] = b; c.adj[k] = a; c.st[k] = p != null ? p : b + a; });
    ["HP", "MP", "SAN", "IDEA", "LUCK", "KNOW"].forEach(function (k, i) { var p = NN(j["NP" + (i + 9)]); c.der[k] = p != null ? p : N(j["NA" + (i + 9)]); var a = N(j["NS" + (i + 9)]) + N(j["NM" + (i + 9)]); if (a) c.derAdj.push(k); });
    c.der.DB = S(j.dmg_bonus); c.der.SANMAX = NN(j.SAN_Max);
    c.pts = { occ: NN(j.TS_Total), occAdd: N(j.TS_Add), hob: NN(j.TK_Total), hobAdd: N(j.TK_Add) };
    Object.keys(SK).forEach(function (pre) {
      var L = SK[pre], names = Array.isArray(j[pre + "Name"]) ? j[pre + "Name"] : [], tot = Array.isArray(j[pre + "P"]) ? j[pre + "P"] : [];
      var n = Math.max(tot.length, L.length + names.length);
      for (var i = 0; i < n; i++) {
        var nm, add = i >= L.length;
        if (!add) { nm = L[i][0]; var bk = BUNYA[nm]; if (bk && S(j[bk])) nm += "（" + S(j[bk]) + "）"; }
        else { nm = S(names[i - L.length]); if (!nm) continue; }
        var g = function (x) { return Array.isArray(j[pre + x]) ? N(j[pre + x][i]) : 0; };
        c.sk.push({ n: nm, cat: pre, add: add, d: g("D"), s: g("S"), k: g("K"), a: g("A"), o: g("O"), p: g("P") });
      }
    });
    (Array.isArray(j.item_name) ? j.item_name : []).forEach(function (x) { if (S(x)) c.items.push(S(x)); });
    (Array.isArray(j.arms_name) ? j.arms_name : []).forEach(function (x) { if (S(x)) c.items.push(S(x)); });
    return c;
  }
  /* いあきゃらの「テキスト出力」：能力値は「現在値 原点値 種族 職業 他」、技能は「合計 初期値 職業P 興味P 成長 その他」 */
  function fromIachara(text) {
    var c = { src: "いあきゃら", name: "", job: "", age: null, url: "", st: {}, base: {}, adj: {}, has: { base: false, pts: false }, der: {}, derAdj: [], pts: {}, sk: [], items: [], memo: "", v7: false };
    var sec = "", L = String(text).replace(/\r/g, "").split("\n");
    for (var i = 0; i < L.length; i++) {
      var l = L[i].trim().normalize("NFKC"), r;
      if (/^【基本情報】/.test(l)) { sec = "info"; continue; } if (/^【能力値】/.test(l)) { sec = "ab"; continue; } if (/^【技能値】/.test(l)) { sec = "sk"; continue; }
      if (/^【(武器|冒険の装備|所持品|装備)/.test(l)) { sec = "item"; continue; } if (/^【/.test(l)) { sec = "etc"; continue; }
      if (sec === "info") {
        if ((r = l.match(/^名前:\s*(.+)$/))) c.name = S(r[1]).replace(/\s*[（(][^）)]*[）)]\s*$/, "");
        else if ((r = l.match(/^職業:\s*(.*)$/))) c.job = S(r[1]);
        if ((r = l.match(/年齢:\s*(\d+)/))) c.age = +r[1];
      } else if (sec === "ab") {
        if ((r = l.match(/^(STR|CON|POW|DEX|APP|SIZ|INT|EDU)\s+(-?\d+)(?:\s+(-?\d+))?(?:\s+(-?\d+))?(?:\s+(-?\d+))?(?:\s+(-?\d+))?/))) {
          c.st[r[1]] = +r[2]; if (r[3] != null) { c.base[r[1]] = +r[3]; c.adj[r[1]] = (+r[4] || 0) + (+r[5] || 0) + (+r[6] || 0); c.has.base = true; } continue; }
        if (/^LUK\b|^幸運\s+\d+\s+\d+\s+\d+/.test(l)) c.v7 = true;
        if ((r = l.match(/^(HP|MP)\s+(-?\d+)/))) { c.der[r[1]] = +r[2]; continue; }
        if ((r = l.match(/^正気度\s+(-?\d+)\s*[\/\s]\s*(-?\d+)/))) { c.der.SAN = +r[1]; c.der.SANMAX = +r[2]; continue; }
        if ((r = l.match(/^(アイデア|幸運|知識)\s+(-?\d+)/))) { c.der[{ "アイデア": "IDEA", "幸運": "LUCK", "知識": "KNOW" }[r[1]]] = +r[2]; continue; }
        if ((r = l.match(/^DB\s+(\S+)/))) c.der.DB = r[1];
      } else if (sec === "sk") {
        if ((r = l.match(/^(\D+?)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s*$/))) { var nm = S(r[1]); if (!nm || nm === "技能名") continue;
          c.sk.push({ n: nm, cat: "", add: BASE[keyBase(nm)] == null && BASE[nm] == null, p: +r[2], d: +r[3], s: +r[4], k: +r[5], a: +r[6], o: +r[7] }); c.has.pts = true; }
        else if ((r = l.match(/^(\D+?)\s+(-?\d+)\s*$/))) { var nm2 = S(r[1]); if (nm2 && nm2 !== "技能名") c.sk.push({ n: nm2, cat: "", add: false, p: +r[2], d: null, s: 0, k: 0, a: 0, o: 0 }); }
      } else if (sec === "item") { var it = l.split(/\s+/)[0]; if (it && !/^(名前|武器名|品名|-+)$/.test(it)) c.items.push(it); }
    }
    if (c.sk.some(function (x) { return x.n === "回避" && c.st.DEX && x.d === Math.floor(c.st.DEX / 2); })) c.v7 = true;
    return c;
  }
  /* ココフォリアの駒（右クリック →「コピー」の JSON）：能力値と技能の合計だけ（ポイントの内訳はわからない） */
  function fromKoma(o) {
    var d = o && o.kind === "character" && o.data ? o.data : o;
    var c = { src: "ココフォリアの駒", name: S(d.name), job: "", age: null, url: S(d.externalUrl), st: {}, base: {}, adj: {}, has: { base: false, pts: false }, der: {}, derAdj: [], pts: {}, sk: [], items: [], memo: S(d.memo) };
    (d.params || []).forEach(function (x) { var k = S(x && x.label).toUpperCase(); if (STATS.indexOf(k) >= 0) c.st[k] = N(x.value); });
    (d.status || []).forEach(function (x) { var l = S(x && x.label); if (/^HP$|耐久/i.test(l)) c.der.HP = N(x.max || x.value); else if (/^MP$|マジック/i.test(l)) c.der.MP = N(x.max || x.value); else if (/^SAN$|正気/i.test(l)) c.der.SAN = N(x.value); });
    String(d.commands || "").split(/\r?\n/).forEach(function (line) {
      var r = line.normalize("NFKC").match(/^\s*(?:CCB?|CC)\s*<=\s*(\d+)\s*[【\[](.+?)[】\]]/i); if (!r) return; var nm = S(r[2]);
      if (/[×xX*]\s*\d$/.test(nm) || /ダメージ|SAN|正気度/.test(nm) || STATS.indexOf(nm.toUpperCase()) >= 0) return;
      if (/^(アイデア|幸運|知識)$/.test(nm)) { c.der[{ "アイデア": "IDEA", "幸運": "LUCK", "知識": "KNOW" }[nm]] = +r[1]; return; }
      c.sk.push({ n: nm, cat: "", add: BASE[keyBase(nm)] == null && BASE[nm] == null, p: +r[1], d: null, s: 0, k: 0, a: 0, o: 0 }); });
    return c;
  }
  /* 貼られた文字から読む（JSON なら保管所か駒、ほかはいあきゃら） */
  function parse(text) {
    var t = S(text); if (!t) return null;
    if (/^[\[{]/.test(t)) { try { var j = JSON.parse(t); if (j && (j.game === "coc" || j.TFAP || j.NA1 != null)) return fromHokan(j); if (j && (j.kind === "character" || j.params || j.commands)) return fromKoma(j); } catch (e) { } }
    var m = t.match(/^\/\*\*\/\s*\w+\(([\s\S]*)\);?\s*$/); if (m) { try { return fromHokan(JSON.parse(m[1])); } catch (e) { } }
    if (/【能力値】|【技能値】/.test(t)) return fromIachara(t);
    return null;
  }
  var hokanId = function (u) { var m = S(u).match(/charasheet\.vampire-blood\.net\/(?:m?)([0-9a-f]+)/i); return m ? m[1] : ""; };
  /* 保管所は JSONP（<id>.js?callback=）で読む（ページから直接は読めないため） */
  function loadHokan(u) {
    return new Promise(function (ok, ng) {
      var id = hokanId(u); if (!id) return ng(new Error("キャラクター保管所の URL ではありません"));
      var cb = "__chck" + Date.now(), s = document.createElement("script"), done = false;
      var fin = function () { done = true; try { delete window[cb]; } catch (e) { window[cb] = undefined; } s.remove(); };
      window[cb] = function (j) { fin(); if (!j || typeof j !== "object" || (!j.pc_name && !j.NA1)) return ng(new Error("キャラシを読めませんでした（公開されていないか、URL がちがいます）")); ok(fromHokan(j, "https://charasheet.vampire-blood.net/" + id)); };
      s.onerror = function () { if (!done) { fin(); ng(new Error("キャラクター保管所につながりませんでした")); } };
      setTimeout(function () { if (!done) { fin(); ng(new Error("キャラクター保管所から返事がありませんでした")); } }, 15000);
      s.src = "https://charasheet.vampire-blood.net/" + id + ".js?callback=" + cb; document.head.appendChild(s);
    });
  }

  /* ---- KP の決まり（rule） ----
     短い名前で持ち、URL に入れる。数字が 0・空のものは「確かめない」 */
  var DEF = {
    v: 1, sys: "coc6", t: "", m: "",
    ag: [0, 0], eduAge: 1,                 // 年齢の範囲（0 はなし）・年齢は EDU+6 以上
    sm: "dice", sp: 0,                     // 能力値の決め方：dice（ダイスの範囲）・point（基本値の合計＝sp）・free（確かめない）
    adj: 0, down: 1,                       // 能力値の補正：上げてよい合計（0＝上げない）・下げるのはよい
    aa: [0, 10, 1, "STR,CON,DEX,APP"],     // 年齢による減少：[何歳から（0＝なし）, 何歳ごと, いくつ, どの能力値の合計]
    dfix: 1,                               // 派生値（HP・MP・SAN・アイデア・幸運・知識）の補正はなし
    of: "EDU*20", oa: 0, hf: "INT*10", ha: 0,  // 職業 P・興味 P の式と、足してよい追加
    on: 0,                                 // 職業技能の数の上限（0＝なし）
    cap: 0, cx: "",                        // 技能の上限（0＝なし）・上限を超えてよい技能
    gr: 0, ot: 0,                          // 成長の欄を使ってよい・その他の欄の合計の上限（0＝使わない）
    cm: 1,                                 // クトゥルフ神話にポイントを振らない
    rec: [], rn: 0,                        // 推奨技能 [[名前（｜で区切るとどれか）, 値]]・いくつ以上
    org: [],                               // オリジナル技能 [[名前, 初期値の式]]
    ban: "", job: "",                      // 持ち込めないもの（、区切り）・職業（、区切り。空はなし）
    cf: []                                 // PL に確かめてもらうこと（チェックを付けてもらう）
  };
  function norm(r) { var o = JSON.parse(JSON.stringify(DEF)); if (r && typeof r === "object") Object.keys(DEF).forEach(function (k) { if (r[k] != null) o[k] = r[k]; }); return o; }
  var b64e = function (s) { var b = unescape(encodeURIComponent(s)); return btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  var b64d = function (s) { var b = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (b.length % 4) b += "="; return decodeURIComponent(escape(atob(b))); };
  /* 既定と同じところは入れない（URL を短くする） */
  function ruleEncode(r) { r = norm(r); var o = {}; Object.keys(r).forEach(function (k) { if (k === "v" || JSON.stringify(r[k]) !== JSON.stringify(DEF[k])) o[k] = r[k]; }); return b64e(JSON.stringify(o)); }
  function ruleDecode(h) { var m = S(h).match(/[#&?]c=([A-Za-z0-9_-]+)/); if (!m) return null; try { return norm(JSON.parse(b64d(m[1]))); } catch (e) { return null; } }

  /* ---- 確かめる ----
     返り値：[{g:グループ, lv:"ok"|"warn"|"ng"|"info", t:見出し, d:くわしく}] */
  var G = { st: "能力値", der: "派生値", pt: "技能ポイント", sk: "技能値", set: "設定・所持品" };
  function check(c, r) {
    r = norm(r); var out = [], add = function (g, lv, t, d) { out.push({ g: g, lv: lv, t: t, d: d || "" }); };
    var st = c.st, has = STATS.every(function (k) { return st[k] != null && !isNaN(st[k]); });
    if (c.v7) add("st", "ng", "第7版のキャラシのようです", "このチェックは第6版の決まりで確かめます。第6版のキャラシで出してください。");
    if (!has) add("st", "warn", "能力値が全部はそろっていません", "STR・CON・POW・DEX・APP・SIZ・INT・EDU のうち、読めないものがあります。");
    /* 年齢 */
    if (r.ag[0] || r.ag[1]) { if (c.age == null) add("set", "warn", "年齢がありません", "年齢は " + (r.ag[0] || "") + "〜" + (r.ag[1] || "") + " 歳の決まりです。");
      else if ((r.ag[0] && c.age < r.ag[0]) || (r.ag[1] && c.age > r.ag[1])) add("set", "ng", "年齢が決まりの外です（" + c.age + " 歳）", (r.ag[0] || "") + "〜" + (r.ag[1] || "") + " 歳にしてください。");
      else add("set", "ok", "年齢（" + c.age + " 歳）"); }
    if (r.eduAge && c.age != null && st.EDU) { if (c.age < st.EDU + 6) add("set", "ng", "年齢が EDU+6（" + (st.EDU + 6) + " 歳）より若いです", "第6版では、年齢は EDU+6 歳以上です。"); else add("set", "ok", "年齢は EDU+6 歳以上"); }
    /* 能力値 */
    if (has && r.sm !== "free") {
      var B = c.has.base ? c.base : st;
      if (r.sm === "dice") { var bad = STATS.filter(function (k) { return B[k] < RANGE[k][0] || B[k] > RANGE[k][1]; });
        add("st", bad.length ? "ng" : "ok", bad.length ? "ダイスでは出ない能力値があります" : "能力値はダイスの範囲の中", bad.map(function (k) { return k + " " + B[k] + "（" + RANGE[k][0] + "〜" + RANGE[k][1] + "）"; }).join("、") + (c.has.base ? "" : (bad.length ? "。" : "") + "補正のわからないキャラシなので、合計で見ています")); }
      else if (r.sm === "point" && r.sp) { var sum = STATS.reduce(function (s, k) { return s + (B[k] || 0); }, 0); add("st", sum === r.sp ? "ok" : sum > r.sp ? "ng" : "warn", "能力値の合計 " + sum + "（決まりは " + r.sp + "）", sum > r.sp ? (sum - r.sp) + " 多いです" : sum < r.sp ? (r.sp - sum) + " 残っています" : ""); }
    }
    if (has && c.has.base) {
      var up = 0, ups = []; STATS.forEach(function (k) { if (c.adj[k] > 0) { up += c.adj[k]; ups.push(k + " +" + c.adj[k]); } });
      if (up > (r.adj || 0)) add("st", "ng", r.adj ? "能力値の補正が多すぎます（+" + up + "／決まりは +" + r.adj + " まで）" : "能力値に補正（+" + up + "）があります", ups.join("、"));
      else if (up) add("st", "ok", "能力値の補正 +" + up + "（+" + r.adj + " まで）", ups.join("、"));
      var downs = STATS.filter(function (k) { return c.adj[k] < 0; }); if (downs.length && !r.down) add("st", "ng", "能力値を下げる補正があります", downs.map(function (k) { return k + " " + c.adj[k]; }).join("、"));
      if (r.aa[0] && c.age != null && c.age >= r.aa[0]) { var need = (Math.floor((c.age - r.aa[0]) / (r.aa[1] || 10)) + 1) * (r.aa[2] || 1), ks = S(r.aa[3]).toUpperCase().split(/[,、\s]+/).filter(function (k) { return STATS.indexOf(k) >= 0; });
        var got = -ks.reduce(function (s, k) { return s + Math.min(0, c.adj[k] || 0); }, 0);
        add("st", got >= need ? "ok" : "ng", "年齢による減少（" + c.age + " 歳：" + ks.join("・") + " を合わせて −" + need + "）", got >= need ? "" : "いまは −" + got + "。あと " + (need - got) + " 下げてください。"); }
    } else if (has && (r.adj || r.aa[0])) add("st", "info", "能力値の補正は確かめられません", c.src + "には基本値と補正の内訳がないため。");
    /* 派生値 */
    if (has) {
      var exp = { HP: Math.ceil((st.CON + st.SIZ) / 2), MP: st.POW, SAN: st.POW * 5, IDEA: st.INT * 5, LUCK: st.POW * 5, KNOW: Math.min(99, st.EDU * 5) }, lab = { HP: "HP", MP: "MP", SAN: "SAN（はじめ）", IDEA: "アイデア", LUCK: "幸運", KNOW: "知識" };
      var wrong = []; Object.keys(exp).forEach(function (k) { if (c.der[k] == null) return; if (k === "SAN" && c.src === "ココフォリアの駒") return; if (c.der[k] !== exp[k]) wrong.push(lab[k] + " " + c.der[k] + "（計算では " + exp[k] + "）"); });
      var dbe = db(st.STR + st.SIZ); if (c.der.DB != null && S(c.der.DB) !== "" && dbKey(c.der.DB) !== dbKey(dbe)) wrong.push("DB " + c.der.DB + "（計算では " + dbe + "）");
      add("der", wrong.length ? "ng" : "ok", wrong.length ? "計算と合わない派生値があります" : "派生値は計算どおり", wrong.join("、") || "HP " + exp.HP + "・MP " + exp.MP + "・SAN " + exp.SAN + "・アイデア " + exp.IDEA + "・幸運 " + exp.LUCK + "・知識 " + exp.KNOW + "・DB " + dbe);
      if (r.dfix && c.derAdj.length) add("der", "ng", "派生値に補正があります", c.derAdj.map(function (k) { return lab[k]; }).join("、") + "。派生値は能力値から計算した値にしてください。");
      var cm = c.sk.filter(function (x) { return keyBase(x.n) === "クトゥルフ神話"; })[0];
      if (c.der.SANMAX != null && cm) { var sm2 = 99 - (cm.p || 0); if (c.der.SANMAX !== sm2) add("der", "warn", "SAN の最大値 " + c.der.SANMAX + "（99−クトゥルフ神話 なら " + sm2 + "）"); }
    }
    /* 技能ポイント */
    var sumS = 0, sumK = 0, occN = 0; c.sk.forEach(function (x) { sumS += x.s || 0; sumK += x.k || 0; if (x.s > 0) occN++; });
    if (c.has.pts && has) {
      [["occ", "職業", r.of, r.oa, sumS, "oa"], ["hob", "興味", r.hf, r.ha, sumK, "ha"]].forEach(function (a) {
        var base = calc(a[2], st); if (base == null) return; var allow = base + (a[3] || 0), sheetTot = c.pts[a[0]], sheetAdd = c.pts[a[0] + "Add"] || 0;
        if (sheetAdd > (a[3] || 0)) add("pt", "ng", a[1] + " P に追加 +" + sheetAdd + " があります", (a[3] ? "+" + a[3] + " まで" : "追加は使えません") + "。");
        if (sheetTot != null && sheetTot - sheetAdd !== base) add("pt", "ng", a[1] + " P の合計がちがいます（" + (sheetTot - sheetAdd) + "／" + a[2] + " で " + base + "）");
        if (a[4] > allow) add("pt", "ng", a[1] + " P を使いすぎています（" + a[4] + "／" + allow + "）", (a[4] - allow) + " 多いです。");
        else add("pt", a[4] < allow ? "warn" : "ok", a[1] + " P " + a[4] + "／" + allow + (a[4] < allow ? "（" + (allow - a[4]) + " 残っています）" : ""), a[2] + (a[3] ? "＋" + a[3] : ""));
      });
      if (r.on && occN > r.on) add("pt", "ng", "職業技能が " + occN + " 個あります（" + r.on + " 個まで）");
      var wrongD = c.sk.filter(function (x) { if (x.add || x.d == null) return false; var b = BASE[keyBase(x.n)]; if (b == null) b = BASE[x.n]; if (b == null) return false; var v = typeof b === "number" ? b : calc(b, st); return v != null && x.d !== v; });
      if (wrongD.length) add("pt", "ng", "初期値がちがう技能があります", wrongD.map(function (x) { var b = BASE[keyBase(x.n)]; return x.n + " " + x.d + "（" + (typeof b === "number" ? b : b.replace("*", "×") + "＝" + calc(b, st)) + "）"; }).join("、"));
      else add("pt", "ok", "技能の初期値は第6版のとおり");
      var gr = c.sk.filter(function (x) { return x.a; }); if (gr.length && !r.gr) add("pt", "ng", "成長の欄に数があります", gr.map(function (x) { return x.n + " +" + x.a; }).join("、") + "。新しく作る探索者では使えません。");
      var ot = c.sk.reduce(function (s, x) { return s + (x.o || 0); }, 0); if (ot > (r.ot || 0)) add("pt", "ng", r.ot ? "その他の欄が多すぎます（" + ot + "／" + r.ot + " まで）" : "その他の欄に数があります（合計 " + ot + "）", c.sk.filter(function (x) { return x.o; }).map(function (x) { return x.n + " " + (x.o > 0 ? "+" : "") + x.o; }).join("、"));
      else if (ot) add("pt", "ok", "その他の欄 " + ot + "（" + r.ot + " まで）");
      if (r.cm) { var cmx = c.sk.filter(function (x) { return keyBase(x.n) === "クトゥルフ神話" && (x.s || x.k); }); if (cmx.length) add("pt", "ng", "クトゥルフ神話にポイントを振っています", "クトゥルフ神話は、技能ポイントでは上げられません。"); }
      var tot = c.sk.filter(function (x) { return x.d != null && x.p !== x.d + (x.s || 0) + (x.k || 0) + (x.a || 0) + (x.o || 0); }); if (tot.length) add("pt", "warn", "合計が内訳と合わない技能があります", tot.map(function (x) { return x.n + " " + x.p; }).join("、"));
    } else add("pt", "info", "技能ポイントの使い方は確かめられません", c.src + "には職業 P・興味 P の内訳がないため。KP にキャラシの URL も渡してください。");
    /* 技能値 */
    var pOf = function (nm) { var alts = S(nm).split(/[|｜]/).map(function (s) { return S(s); }).filter(Boolean), best = null;
      alts.forEach(function (a) { c.sk.forEach(function (x) { if (key(x.n) === key(a) || keyBase(x.n) === key(a) || keyBase(x.n) === keyBase(a)) if (!best || x.p > best.p) best = x; }); }); return best; };
    if (r.cap) { var ex = S(r.cx).split(/[、,，\s]+/).filter(Boolean); var over = c.sk.filter(function (x) { return x.p > r.cap && !ex.some(function (e) { return keyBase(x.n) === keyBase(e); }) && !(keyBase(x.n) === "母国語" && x.s === 0 && x.k === 0); });
      add("sk", over.length ? "ng" : "ok", over.length ? "上限（" + r.cap + "）を超える技能があります" : "技能は上限（" + r.cap + "）まで", over.map(function (x) { return x.n + " " + x.p; }).join("、")); }
    if (r.rec && r.rec.length) { var met = [], miss = [];
      r.rec.forEach(function (q) { var x = pOf(q[0]), v = +q[1] || 0; if (x && x.p >= v) met.push((x.n) + " " + x.p); else miss.push(S(q[0]).split(/[|｜]/).join("・") + (v ? " " + v + " 以上" : "") + (x ? "（いま " + x.p + "）" : "（なし）")); });
      var need = r.rn || r.rec.length; add("sk", met.length >= need ? "ok" : "ng", "推奨技能 " + met.length + " 個（" + need + " 個以上" + (need < r.rec.length ? "・" + r.rec.length + " 個の中から" : "") + "）", (met.length ? "足りている：" + met.join("、") : "") + (miss.length ? (met.length ? "\n" : "") + "足りない：" + miss.join("、") : "")); }
    (r.org || []).forEach(function (q) { var nm = S(q[0]); if (!nm) return; var x = pOf(nm), v = calc(q[1], st);
      if (!x) add("sk", "ng", "オリジナル技能「" + nm + "」がありません", "初期値は " + S(q[1]).replace(/\*/g, "×") + (v != null ? "＝" + v : "") + " です。キャラシに足してください。");
      else if (x.d != null && v != null && x.d !== v) add("sk", "ng", "「" + nm + "」の初期値が " + x.d + " です（" + S(q[1]).replace(/\*/g, "×") + "＝" + v + "）");
      else add("sk", x.d == null ? "info" : "ok", "オリジナル技能「" + nm + "」 " + x.p, x.d == null ? "初期値は確かめられません（" + S(q[1]).replace(/\*/g, "×") + "＝" + v + "）" : "初期値 " + x.d); });
    /* 設定・所持品 */
    if (S(r.job)) { var jobs = S(r.job).split(/[、,，\n]+/).map(S).filter(Boolean); var okj = c.job && jobs.some(function (j) { return key(c.job).indexOf(key(j)) >= 0; });
      add("set", c.job ? (okj ? "ok" : "ng") : "warn", c.job ? "職業「" + c.job + "」" + (okj ? "" : " は決まりにありません") : "職業がありません", okj ? "" : "えらべる職業：" + jobs.join("、")); }
    if (S(r.ban)) { var bans = S(r.ban).split(/[、,，\n]+/).map(S).filter(Boolean); var hit = []; c.items.forEach(function (it) { bans.forEach(function (b) { if (key(it).indexOf(key(b)) >= 0 && hit.indexOf(it) < 0) hit.push(it); }); });
      add("set", hit.length ? "ng" : "ok", hit.length ? "持ち込めないものがあります" : "持ち込めないものはありません", hit.length ? hit.join("、") + "（持ち込めないもの：" + bans.join("、") + "）" : (c.items.length ? "" : "所持品・武器の欄が空か、読めないキャラシです")); }
    return out;
  }
  var count = function (L) { var o = { ok: 0, warn: 0, ng: 0, info: 0 }; L.forEach(function (x) { o[x.lv]++; }); return o; };

  /* ---- 提出（PL → KP）：キャラシの中身を小さくして入れ、KP の画面で同じ決まりで確かめ直す ---- */
  function subEncode(c, extra) { var o = { v: 1, n: c.name, src: c.src, job: c.job, age: c.age, u: c.url, st: c.st, b: c.has.base ? c.base : null, a: c.has.base ? c.adj : null, hp: c.has.pts ? 1 : 0, d: c.der, da: c.derAdj, p: c.pts, i: c.items, v7: c.v7 ? 1 : 0,
      k: c.sk.filter(function (x) { return x.add || x.s || x.k || x.a || x.o || x.d == null || x.p !== x.d || keyBase(x.n) === "クトゥルフ神話"; }).map(function (x) { return [x.n, x.d, x.s, x.k, x.a, x.o, x.p, x.add ? 1 : 0]; }), x: extra || {} };
    return b64e(JSON.stringify(o)); }
  function subDecode(h) { var m = S(h).match(/[#&?]r=([A-Za-z0-9_-]+)/) || S(h).match(/^([A-Za-z0-9_-]{40,})$/); if (!m) return null;
    try { var o = JSON.parse(b64d(m[1])); var c = { name: o.n, src: o.src, job: o.job, age: o.age, url: o.u, st: o.st || {}, base: o.b || {}, adj: o.a || {}, has: { base: !!o.b, pts: !!o.hp }, der: o.d || {}, derAdj: o.da || [], pts: o.p || {}, items: o.i || [], v7: !!o.v7, memo: "", sk: [], x: o.x || {} };
      /* 送らなかった技能（初期値のまま）は初期値で埋める */
      var have = {}; (o.k || []).forEach(function (a) { have[a[0]] = 1; c.sk.push({ n: a[0], d: a[1], s: a[2], k: a[3], a: a[4], o: a[5], p: a[6], add: !!a[7] }); });
      if (c.has.pts) Object.keys(SK).forEach(function (pre) { SK[pre].forEach(function (s) { if (have[s[0]] || c.sk.some(function (x) { return keyBase(x.n) === keyBase(s[0]); })) return; var v = typeof s[1] === "number" ? s[1] : calc(s[1], c.st); c.sk.push({ n: s[0], d: v, s: 0, k: 0, a: 0, o: 0, p: v, add: false }); }); });
      return c; } catch (e) { return null; } }

  window.CHARA = { STATS: STATS, RANGE: RANGE, SK: SK, BASE: BASE, G: G, DEF: DEF, calc: calc, db: db, parse: parse, fromHokan: fromHokan, fromIachara: fromIachara, fromKoma: fromKoma, loadHokan: loadHokan, hokanId: hokanId,
    norm: norm, ruleEncode: ruleEncode, ruleDecode: ruleDecode, check: check, count: count, subEncode: subEncode, subDecode: subDecode, b64e: b64e, b64d: b64d };
})();
