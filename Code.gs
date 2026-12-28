/**
 * 속이 다른 붕어빵 — 앱스크립트 서버   made by 채쌤
 *
 * 배포 방법: 오른쪽 위 [배포] > [새 배포] > 유형 [웹 앱]
 *   · 다음 사용자 인증 정보로 실행: 나
 *   · 액세스 권한이 있는 사용자: 모든 사용자
 * 배포한 뒤 나오는 '웹 앱 URL'을 게임 화면의 연결 칸에 붙여 넣으면 됩니다.
 *
 * 이름과 제시어는 시트에 남지 않고 임시 저장소에만 있다가 6시간 안에 저절로 지워집니다.
 */
var VERSION = 1;
var KEEP = 21600; // 초(6시간)

function doGet() {
  return out_({ ok: 1, app: 'bungeo', v: VERSION });
}

function doPost(e) {
  var q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return out_({ err: 'bad' }); }
  try { return out_(route_(q)); } catch (x) { return out_({ err: 'busy', msg: String(x) }); }
}

function out_(o) {
  o.now = Date.now();
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function route_(q) {
  switch (q.a) {
    case 'ping': return { ok: 1, app: 'bungeo', v: VERSION };
    case 'open': return open_(q);
    case 'tick': return tick_(q);
    case 'room': return room_(q);
    case 'join': return join_(q);
    case 'poll': return poll_(q);
    case 'close': return close_(q);
  }
  return { err: 'bad' };
}

function key_(code, k) { return 'b:' + code + ':' + k; }
function store_() { return CacheService.getScriptCache(); }

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(9000)) return { err: 'busy' };
  try { return fn(); } finally { lock.releaseLock(); }
}

/** 선생님: 방을 엽니다. 이미 쓰던 번호면 그대로 되살립니다. */
function open_(q) {
  if (!q.k || !q.st) return { err: 'bad' };
  return withLock_(function () {
    var c = store_(), code = q.code ? String(q.code) : '';
    if (code) {
      var owner = c.get(key_(code, 'k'));
      if (owner && owner !== q.k) code = '';
    }
    for (var i = 0; !code && i < 60; i++) {
      var t = String(1000 + Math.floor(Math.random() * 9000));
      if (!c.get(key_(t, 'k'))) code = t;
    }
    if (!code) return { err: 'full' };
    var put = {};
    put[key_(code, 'k')] = q.k;
    put[key_(code, 'st')] = JSON.stringify(q.st);
    put[key_(code, 'as')] = JSON.stringify(q.as || {});
    var n = 0;
    (q.pl || []).forEach(function (p) { put[key_(code, 'p' + p.i)] = JSON.stringify(p); n = Math.max(n, p.i); });
    put[key_(code, 'n')] = String(n);
    c.putAll(put, KEEP);
    return { ok: 1, code: code };
  });
}

/** 선생님: 진행 상황을 올리고 학생들이 보낸 것을 한꺼번에 받습니다. */
function tick_(q) {
  var c = store_(), g = c.getAll([key_(q.code, 'k'), key_(q.code, 'n')]);
  if (!g[key_(q.code, 'k')]) return { err: 'noroom' };
  if (g[key_(q.code, 'k')] !== q.k) return { err: 'key' };
  var put = {};
  if (q.st) put[key_(q.code, 'st')] = JSON.stringify(q.st);
  if (q.as) put[key_(q.code, 'as')] = JSON.stringify(q.as);
  if (q.st || q.as) { put[key_(q.code, 'k')] = q.k; c.putAll(put, KEEP); }
  var n = Number(g[key_(q.code, 'n')] || 0), ks = [];
  for (var i = 1; i <= n; i++) ks.push(key_(q.code, 'p' + i));
  var all = ks.length ? c.getAll(ks) : {}, pl = [];
  ks.forEach(function (k) { if (all[k]) pl.push(JSON.parse(all[k])); });
  return { ok: 1, pl: pl };
}

/** 학생: 번호가 맞는 방인지 확인합니다. */
function room_(q) {
  var st = store_().get(key_(q.code, 'st'));
  if (!st) return { err: 'noroom' };
  st = JSON.parse(st);
  return { ok: 1, unit: st.unit, G: st.G };
}

/** 학생: 들어옵니다. */
function join_(q) {
  var name = String(q.n || '').replace(/\s+/g, ' ').trim().slice(0, 8);
  if (!name) return { err: 'name' };
  return withLock_(function () {
    var c = store_(), st = c.get(key_(q.code, 'st'));
    if (!st) return { err: 'noroom' };
    st = JSON.parse(st);
    var n = Number(c.get(key_(q.code, 'n')) || 0), ks = [];
    if (n >= 60) return { err: 'many' };
    for (var i = 1; i <= n; i++) ks.push(key_(q.code, 'p' + i));
    var all = ks.length ? c.getAll(ks) : {}, gone = st.out || [], dup = false;
    ks.forEach(function (k) {
      if (!all[k]) return;
      var p = JSON.parse(all[k]);
      if (p.n === name && gone.indexOf(p.i) < 0) dup = true;
    });
    if (dup) return { err: 'dup' };
    var me = { i: n + 1, n: name, g: Number(q.g) || 0, t: Utilities.getUuid().slice(0, 8) };
    var put = {};
    put[key_(q.code, 'p' + me.i)] = JSON.stringify(me);
    put[key_(q.code, 'n')] = String(me.i);
    c.putAll(put, KEEP);
    return { ok: 1, me: me, st: st };
  });
}

/** 학생: 지금 상황과 '내 것'만 받아 갑니다. 다른 사람의 속은 보내지 않습니다. */
function poll_(q) {
  var c = store_(), kp = key_(q.code, 'p' + q.i), kst = key_(q.code, 'st'), kas = key_(q.code, 'as');
  var g = c.getAll([kp, kst, kas]);
  if (!g[kst] || !g[kp]) return { err: 'noroom' };
  var me = JSON.parse(g[kp]);
  if (me.t !== q.t) return { err: 'key' };
  if (q.up) {
    ['seen', 'v', 'w'].forEach(function (f) { if (q.up[f] !== undefined) me[f] = q.up[f]; });
    c.put(kp, JSON.stringify(me), KEEP);
  }
  var as = JSON.parse(g[kas] || '{}');
  return { ok: 1, st: JSON.parse(g[kst]), my: (as.a && as.a[q.i]) ? { r: as.r, x: as.a[q.i] } : null, me: me };
}

function close_(q) {
  var c = store_();
  if (c.get(key_(q.code, 'k')) !== q.k) return { err: 'key' };
  var n = Number(c.get(key_(q.code, 'n')) || 0), ks = ['k', 'st', 'as', 'n'].map(function (x) { return key_(q.code, x); });
  for (var i = 1; i <= n; i++) ks.push(key_(q.code, 'p' + i));
  c.removeAll(ks);
  return { ok: 1 };
}
