/* 旅程の計算だけを担当するファイル。画面には触らないので、スマホ版でもそのまま使える。 */
(function () {
  'use strict';
  const rad = Math.PI / 180;
  // 平面近似の距離(km)。数百kmまでなら旅程づくりには十分な精度。
  function km(aLat, aLon, bLat, bLon) {
    const k = Math.cos((aLat + bLat) / 2 * rad);
    return 111.2 * Math.hypot(aLat - bLat, (aLon - bLon) * k);
  }

  function decodePolyline(s, unit = 1e5) {
    const out = []; let i = 0, lat = 0, lon = 0;
    const next = () => { let b, sh = 0, r = 0; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < s.length) { lat += next(); lon += next(); out.push([lat / unit, lon / unit]); }
    return out;
  }

  /* 有料道路の料金の目安（普通車、ETC、割引なし）。走る道の名前とマス目の両方が data/tolls.js に合う所を有料とみなす。
     N: 1km 24.6円、100〜200kmは25%引き、200km超は30%引き、1回150円、税10%（国土交通省・NEXCO）
     S: 首都高速 32.472円/km+150円、300〜2,130円（2026年10月から）  H: 阪神高速 29.52円/km+150円、300〜1,950円
     A・D・M: 本四高速。全線の平日料金（3,340円・2,310円・2,950円）と距離からの単価  U・L: ほかの都市高速と地方の有料道路は目安の単価 */
  const FARE = {
    N: k => ((Math.min(k, 100) + Math.max(0, Math.min(k, 200) - 100) * .75 + Math.max(0, k - 200) * .7) * 24.6 + 150) * 1.1,
    S: k => Math.min(2130, Math.max(300, (k * 32.472 + 150) * 1.1)), H: k => Math.min(1950, Math.max(300, (k * 29.52 + 150) * 1.1)), U: k => (k * 29.52 + 150) * 1.1,
    A: k => k * 40, D: k => k * 61.9, M: k => k * 49.7, L: k => Math.max(200, k * 30)
  };
  let tollMap = null;
  function tollOf() {
    if (tollMap) return tollMap; const T = window.TOLLS || { names: {}, cells: '' }, names = new Map(), cells = new Set(); let c = 0;
    Object.entries(T.names).forEach(([k, l]) => l.forEach(n => names.set(n, k))); if (T.cells) T.cells.split(' ').forEach(d => cells.add(c += parseInt(d, 36)));
    return tollMap = { names, cells };
  }
  const tollAt = (cells, lat, lon) => { const a = Math.floor(lat / .002), b = Math.floor((lon - 120) / .002); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (cells.has((a + i) * 20000 + b + j)) return true; return false; };
  // 続けて走る有料道路を1回の利用にまとめる。間の道が3km未満なら、乗り継ぎとみる
  function tolls(steps) {
    const { names, cells } = tollOf(), out = []; let gap = 99, now = 0;
    steps.forEach(s => {
      const t0 = now; if (s.mode !== 'ferry') now += s.duration / 60;
      const k = s.mode === 'ferry' ? '' : names.get(s.name) || (!s.name && /^(E|C)\d/.test(s.ref || '') ? 'N' : ''), all = s.distance / 1000; if (!k) { gap += all; return; }
      let on = 0, sum = 0, at = null; for (let i = 1; i < s.c.length; i++) { const a = s.c[i - 1], b = s.c[i], d = km(...a, ...b); sum += d; if (tollAt(cells, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { at = at || { d: sum - d, p: a }; on += d; } }
      const got = sum ? all * on / sum : 0; if (got < .2) { gap += all; return; }
      const n = s.name.split(';')[0], l = out[out.length - 1]; if (l && l.k === k && gap < 3) { l.km += got; l.by[n] = (l.by[n] || 0) + got; } else out.push({ k, km: got, by: { [n]: got }, t: t0 + s.duration / 60 * at.d / sum, lat: at.p[0], lon: at.p[1] }); // t: 区間の出発から有料道路に入るまでの運転時間（分）
      gap = all - got;
    });
    out.splice(0, out.length, ...out.filter(x => !/[SHU]/.test(x.k) || x.km >= 1)); // 都市高速をかすめるだけの所は数えない
    out.forEach(x => { const b = Object.entries(x.by).filter(e => e[0]).sort((p, q) => q[1] - p[1]); x.name = b.length ? b[0][0] + (b.length > 1 ? 'など' : '') : ''; x.yen = Math.round(FARE[x.k](x.km) / 10) * 10; }); return out;
  }

  // 船の時間の見積もり。車を載せる船は時速32kmほど、乗り降りに30分とみる（経路サービスの値は実際と大きく違うため使わない）
  const shipMin = d => d / 32 * 60 + 30;
  // 高速道路を走り続ける範囲 [始まり, 終わり]（区間の出発からのkm）。分岐や料金所のつなぎ（3km未満）は続いているとみる
  function fastRuns(steps) {
    const out = []; let d = 0;
    steps.forEach(s => {
      if (s.mode === 'ferry') return; const a = d; d += s.distance / 1000; if (!(s.fast || tollOf().names.has(s.name) || /自動車道|高速/.test(s.name || ''))) return;
      const l = out[out.length - 1]; if (l && a - l[1] < 3) l[1] = d; else out.push([a, d]);
    });
    return out.filter(x => x[1] - x[0] > 3);
  }
  /* 1区間の道のり。min と km は車で走る分だけ。船は sea に分け、運転の上限にも電池にも数えない。
     船の上の点には sea の印を付け、その近くの宿や名所を拾わないようにする。 */
  function makeLeg(steps) {
    const runs = [], pts = [], sea = []; let d0 = 0, t0 = 0; steps.forEach(s => { s.c = s.c || decodePolyline(s.geometry); });
    steps.forEach(s => { const f = s.mode === 'ferry', c = s.c, l = runs[runs.length - 1]; if (l && l.f === f) { c.forEach(x => l.c.push(x)); l.km += s.distance / 1000; l.min += s.duration / 60; } else runs.push({ f, c: c.slice(), km: s.distance / 1000, min: s.duration / 60, name: s.name || '' }); });
    runs.forEach(r => {
      if (!r.c.length) return;
      const same = sea[sea.length - 1]; // 島に寄りながら進む船は、長い船どうしで間の道が短ければ1本にまとめる
      if (r.f) { if (same && t0 - same.end < (same.km > 50 && r.km > 50 ? 60 : 15)) { same.end = t0; same.km += r.km; same.min = shipMin(same.km); } else sea.push({ t: t0, end: t0, km: r.km, min: shipMin(r.km), name: r.name, lat: r.c[0][0], lon: r.c[0][1] }); const z = r.c[r.c.length - 1], w = sea[sea.length - 1]; w.lat2 = z[0]; w.lon2 = z[1]; legPoints(r.c, 0, 0).forEach(p => pts.push({ lat: p.lat, lon: p.lon, d: d0, t: t0, sea: true })); }
      else { legPoints(r.c, r.km, r.min).forEach(p => pts.push({ lat: p.lat, lon: p.lon, d: d0 + p.d, t: t0 + p.t })); d0 += r.km; t0 += r.min; }
    });
    return { km: d0, min: t0, pts, path: runs.flatMap(r => r.c), sea, toll: tolls(steps), fast: fastRuns(steps) }; // path は間引かない道の形。地図の線に使う
  }
  // 乗っているうちに夜を越す回数。着くのが朝4時より前なら、着いてから寝るとみて数えない
  const shipNights = m => Math.max(0, Math.floor((m - 240) / 1440));

  // 1区間ぶんの座標を約0.5km間隔に間引き、距離と時間を割り当てる
  function legPoints(coords, distKm, min) {
    const cum = [0];
    for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + km(...coords[i - 1], ...coords[i]));
    const total = cum[cum.length - 1] || 1, pts = [];
    let last = -1;
    coords.forEach((c, i) => {
      if (i && i < coords.length - 1 && cum[i] - last < 0.5) return;
      last = cum[i];
      pts.push({ lat: c[0], lon: c[1], d: cum[i] / total * distKm, t: cum[i] / total * min });
    });
    return pts;
  }

  /* 坂道で増減する電池（kWh）。標高は道のりと一緒に Valhalla から約500m間隔で届く（トンネルと橋は、その道の高さ）。
     50mに満たない細かい上下は、ふだんの燃費に入っているとみて数えない。上りは重さ2.2トンを持ち上げる分の1.1倍、下りは回生で65%が戻るとみる（仮の値） */
  const LIFT = 2200 * 9.81 / 3.6e6;
  function hillOf(el) {
    if (!Array.isArray(el) || el.length < 2 || !el.every(Number.isFinite)) return null;
    const turn = [0]; let hi = 0, lo = 0, dir = 0;
    el.forEach((h, i) => {
      if (h > el[hi]) hi = i; if (h < el[lo]) lo = i;
      if (dir >= 0 && el[hi] - h >= 50) { if (hi !== turn[turn.length - 1]) turn.push(hi); dir = -1; lo = i; hi = i; }
      else if (dir <= 0 && h - el[lo] >= 50) { if (lo !== turn[turn.length - 1]) turn.push(lo); dir = 1; hi = i; lo = i; }
    });
    const end = dir > 0 ? hi : dir < 0 ? lo : 0; if (end > turn[turn.length - 1]) turn.push(end);
    const k = new Array(el.length).fill(0); let up = 0, down = 0, sum = 0;
    for (let j = 1; j < turn.length; j++) { const a = turn[j - 1], b = turn[j], h = el[b] - el[a], e = h * LIFT * (h > 0 ? 1.1 : .65); if (h > 0) up += h; else down -= h; for (let i = a + 1; i <= b; i++) k[i] = sum + e * (i - a) / (b - a); sum += e; }
    for (let i = turn[turn.length - 1] + 1; i < el.length; i++) k[i] = sum;
    return { k, up, down };
  }
  // 区間の始まりから d km までの、坂道の分（kWh）
  const hillAt = (l, d) => { const k = l.hill && l.hill.k; if (!k || !(l.km > 0)) return 0; const x = Math.max(0, Math.min(1, d / l.km)) * (k.length - 1), i = Math.floor(x); return k[i] + ((k[i + 1] ?? k[i]) - k[i]) * (x - i); };

  function straightLeg(a, b) {
    const d = km(a.lat, a.lon, b.lat, b.lon), n = Math.max(2, Math.ceil(d / 2)), c = [];
    for (let i = 0; i <= n; i++) c.push([a.lat + (b.lat - a.lat) * i / n, a.lon + (b.lon - a.lon) * i / n]);
    return { km: d * 1.3, min: d * 1.3 / 45 * 60, pts: legPoints(c, d * 1.3, d * 1.3 / 45 * 60), sea: [], toll: [] };
  }

  /* 道のり（Valhalla。信号や曲がり角の遅れを見込むので、時間が実際に近い。FOSSGISの公開サーバー）。一度に10地点・直線の合計1,500kmまでなので、分けて問い合わせる */
  // mode: 'free' は有料道路を使わない道、'soft' は有料の船など有料の所を通るしかない場合の道、'any' はふだんの道
  /* 調べた道のりの控え。この端末の中（IndexedDB）にだけ残し、同じ道のりを開き直すときは、通信せずに使う。圏外でも同じ旅程になる。
     30日を過ぎたら調べ直し、つながらないときだけ古い控えを使う。routes: 問い合わせごとの答え  pins: 保存した旅ごとに、消さずに残す控え */
  const LIFE = 30 * 864e5, KEEP = 300; let dbOpen = null;
  const openDb = () => dbOpen = dbOpen || new Promise(ok => {
    try { const r = indexedDB.open('carcam', 1); setTimeout(() => ok(null), 3000); r.onupgradeneeded = () => { r.result.createObjectStore('routes').createIndex('at', 'at'); r.result.createObjectStore('pins'); }; r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch (e) { ok(null); }
  });
  // 控えを使えない端末では undefined を返し、いつもどおり通信で調べる
  async function dbRun(name, mode, fn) {
    const db = await openDb(); if (!db) return undefined;
    try { return await new Promise((ok, no) => { const t = db.transaction(name, mode), r = fn(t.objectStore(name)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { console.warn('道のりの控え', e); return undefined; }
  }
  async function prune() {
    const n = await dbRun('routes', 'readonly', s => s.count()); if (!(n > KEEP)) return; const pin = new Set((await dbRun('pins', 'readonly', s => s.getAll()) || []).flat()); let left = n - KEEP;
    await dbRun('routes', 'readwrite', s => { const c = s.index('at').openCursor(); c.onsuccess = () => { const x = c.result; if (!x || left <= 0) return; if (!pin.has(x.primaryKey)) { x.delete(); left--; } x.continue(); }; });
  }
  // slim: 控えに残す形にする。残さない答えなら null。log: この旅程に使った控えの名前
  async function ask(url, ms, slim, life, log) {
    const old = await dbRun('routes', 'readonly', s => s.get(url)), now = Date.now(), use = () => { log.push(url); if (now - old.at > 864e5) dbRun('routes', 'readwrite', s => s.put({ ...old, at: now }, url)); return old.j; };
    if (old && now - old.got < life) return use();
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms); let j, k = null;
    try { const r = await fetch(url, { signal: ctl.signal }); j = await r.json(); k = slim(j); } catch (e) { if (old) return use(); throw e; } finally { clearTimeout(timer); }
    if (!k) return old ? use() : j; log.push(url); await dbRun('routes', 'readwrite', s => s.put({ j: k, got: now, at: now }, url)); prune(); return k;
  }
  const slimT = t => ({ legs: t.legs.map(l => ({ shape: l.shape, elevation: l.elevation, maneuvers: l.maneuvers.map(m => ({ length: m.length, time: m.time, travel_mode: m.travel_mode, ferry: m.ferry, highway: m.highway, street_names: m.street_names, begin_shape_index: m.begin_shape_index, end_shape_index: m.end_shape_index })) })) });
  const noWay = j => j.error_code === 442 || j.error_code === 171, slimV = j => noWay(j) ? { error_code: j.error_code } : j.trip ? { trip: slimT(j.trip) } : null, slimA = j => noWay(j) ? { trips: [] } : j.trip ? { trips: [j.trip, ...(j.alternates || []).map(a => a.trip)].map(slimT) } : null;
  const slimO = j => j.code !== 'Ok' ? null : { code: 'Ok', waypoints: j.waypoints.map(w => ({ distance: w.distance })), routes: [{ legs: j.routes[0].legs.map(l => ({ steps: l.steps.map(s => ({ geometry: s.geometry, mode: s.mode, distance: s.distance, duration: s.duration, name: s.name, ref: s.ref })) })) }] };
  // 保存した旅の控えを、消さずに残す。kept は、控えがそろっている旅の番号
  const keep = (id, p) => p.approx ? Promise.resolve() : dbRun('pins', 'readwrite', s => s.put([...new Set([...(p.baseRoutes || []), ...(p.routes || [])])], id)), drop = id => dbRun('pins', 'readwrite', s => s.delete(id));
  async function kept() {
    const ids = await dbRun('pins', 'readonly', s => s.getAllKeys()) || [], l = await dbRun('pins', 'readonly', s => s.getAll()) || [], have = new Set(await dbRun('routes', 'readonly', s => s.getAllKeys()) || []);
    return new Set(ids.filter((_, i) => l[i].length && l[i].every(k => have.has(k))));
  }

  const COST = { free: { exclude_tolls: true, use_ferry: 0, ferry_cost: 14400 }, soft: { use_tolls: 0, toll_booth_cost: 3600, toll_booth_penalty: 3600, use_ferry: 0 }, any: {} };
  const BUSY = 1.25; // 一般道の混みぐあい。本人の実感（大和郡山〜橿原の約18kmで30〜40分）に合わせた
  let avoid = []; // 冬などに閉まっている峠の位置（data.avoid）。道を探すときに避ける
  async function freeRoute(stops, mode, log) {
    const legs = [], ends = [];
    for (let i = 0, e; i < stops.length - 1; i = e) {
      let far = 0; e = i; while (e < stops.length - 1 && e - i < 9) { far += km(stops[e].lat, stops[e].lon, stops[e + 1].lat, stops[e + 1].lon); if (far > 1400 && e > i) break; e++; }
      const q = { locations: stops.slice(i, e + 1).map(s => ({ lat: s.lat, lon: s.lon })), costing: 'auto', costing_options: { auto: COST[mode] }, units: 'kilometers', ...(mode === 'any' || mode === 'free' ? { elevation_interval: 500 } : {}), ...(avoid.length ? { exclude_locations: avoid } : {}) };
      const j = await ask('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)), mode === 'any' ? 12000 : 25000, slimV, LIFE, log);
      if (j.error_code === 442 || j.error_code === 171) { const e = new Error('none'); e.none = true; throw e; }
      if (!j.trip) throw new Error(j.error || '道のりがない');
      j.trip.legs.forEach(l => { const c = decodePolyline(l.shape, 1e6); ends.push([c[0], c[c.length - 1]]); legs.push(legOf(l, c, mode)); });
    }
    return { approx: false, ferry: legs.some(l => l.sea.length), snap: stops.map((s, i) => { const p = i ? ends[i - 1][1] : ends[0][0]; return km(s.lat, s.lon, p[0], p[1]); }), legs };
  }
  function legOf(l, c, mode) {
    const z = makeLeg(l.maneuvers.filter(m => m.length > 0).map(m => ({ mode: m.travel_mode === 'drive' && m.ferry ? 'ferry' : 'driving', fast: !!m.highway, c: c.slice(m.begin_shape_index, m.end_shape_index + 1), distance: m.length * 1000, duration: m.time * (m.ferry || m.highway ? 1 : BUSY), ...roadName(m.street_names || [], mode) }))); z.hill = z.sea.length ? null : hillOf(l.elevation); z.el = z.sea.length ? null : l.elevation; return z; // 船に乗る区間は、標高の並びと走る距離が合わないので数えない
  }

  /* ほかのルート（旅程の「ほかのルート」）。2地点の間だけ、Valhalla の alternates で最大3つまで調べる。
     戻り値は [{ leg, name（通る道の名前）, p（ほかのルートからいちばん離れた点） }]。先頭はふだんの道。
     選んだルートは、番号でなく p で覚える。調べ直して並びが変わっても、p を通るものを選び直せる */
  const wayKey = (a, b) => [a.lat, a.lon, b.lat, b.lon].map(x => (+x).toFixed(4)).join(',');
  const NUMROAD = { E1: '東名・名神', E1A: '新東名・新名神', E2: '山陽自動車道', E2A: '中国自動車道', E3: '九州自動車道', E4: '東北自動車道', E8: '北陸自動車道', E19: '中央自動車道', E20: '中央自動車道', E23: '伊勢自動車道', E24: '京奈和自動車道', E25: '名阪国道', E27: '舞鶴若狭自動車道', E41: '東海北陸自動車道' };
  function roadTag(l, c) {
    const n = l.find(x => /自動車道|高速道路|高速\d+号|有料道路|ライン$/.test(x)) || l.find(x => /^国道\d+号$/.test(x)); if (n) return n;
    const e = l.find(x => /^(E|C)\d/.test(x)); if (e) return e === 'E42' ? c[1] > 135.8 ? '紀勢自動車道' : '阪和自動車道' : NUMROAD[e] || '高速' + e;
    const j = l.find(x => /[ぁ-ん一-龠]/.test(x)); if (j) return j; const k = l.find(x => /^\d+$/.test(x) && +x <= 507); return k ? `国道${k}号` : '';
  }
  async function altRoutes(a, b, noToll, log = []) {
    const mode = noToll ? 'free' : 'any', q = { locations: [a, b].map(s => ({ lat: s.lat, lon: s.lon })), costing: 'auto', costing_options: { auto: COST[mode] }, units: 'kilometers', alternates: 2, elevation_interval: 500, ...(avoid.length ? { exclude_locations: avoid } : {}) };
    const j = await ask('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)), 25000, slimA, LIFE, log); if (!j.trips) throw new Error(j.error || '道のりがない');
    let all = j.trips.map(t => { const l = t.legs[0], c = decodePolyline(l.shape, 1e6), tags = new Map(); l.maneuvers.forEach(m => { const n = m.travel_mode === 'drive' && !m.ferry ? roadTag(m.street_names || [], c[m.begin_shape_index]) : ''; if (n) tags.set(n, (tags.get(n) || 0) + m.length); }); return { leg: legOf(l, c, mode), tags }; }).filter((x, i) => !i || !x.leg.sea.length);
    // ほかのルートからいちばん離れた点。1kmも離れないものは、同じ道とみて外す
    const near = (p, l) => { const w = Math.cos(p.lat * Math.PI / 180); let m = 1e9; for (const o of l) { const y = p.lat - o.lat, x = (p.lon - o.lon) * w, d = y * y + x * x; if (d < m) m = d; } return Math.sqrt(m) * 111; };
    const apart = (x, others) => { const n = Math.max(1, Math.floor(x.leg.pts.length / 250)); const best = { d: -1, p: null }, all = []; x.leg.pts.forEach((p, i) => { if (i % n) return; const d = Math.min(...others.map(o => near(p, o.leg.pts))); all.push({ p, d }); if (d > best.d) { best.d = d; best.p = p; } }); best.room = all.filter(a => a.d > best.d * .4).map(a => [a.p.lat, a.p.lon]); return best; }; // room: 時間の札を置いてよい所
    all = all.reduce((l, x) => { if (!l.length || apart(x, l).d >= 1) l.push(x); return l; }, []);
    all = all.slice(0, 1).concat(all.slice(1).sort((x, y) => x.leg.min - y.leg.min));
    // 名前は、そのルートだけが長く通る道を2つまで。通る順に並べる
    return all.map(x => {
      const o = all.filter(y => y !== x), own = [...x.tags].map(([n, d], i) => ({ n, i, d, s: d - Math.max(0, ...o.map(y => y.tags.get(n) || 0)) })), top = own.filter(t => t.s > .5).sort((p, r) => r.s - p.s), use = top.length ? top : own.sort((p, r) => r.d - p.d).slice(0, 1);
      const far = o.length ? apart(x, o) : { p: x.leg.pts[x.leg.pts.length >> 1], room: [] }, at = far.p;
      return { leg: x.leg, name: use.slice(0, 2).filter((t, i) => !i || t.s > use[0].s * .4).sort((p, r) => p.i - r.i).map(t => t.n).join('・') || 'ほかの道', p: [at.lat, at.lon], room: far.room };
    });
  }
  const wayAt = (list, p) => { let n = -1, m = 1.5; list.forEach((x, i) => x.leg.pts.forEach(q => { const d = km(q.lat, q.lon, p[0], p[1]); if (d < m) { m = d; n = i; } })); return n; };
  // 本人がルートを選んだ区間を、そのルートに差し替える。調べられないときは、ふだんの道のまま
  let ways = () => null; // 区間の名前（wayKey）から、選んだルートの p を返す（app.js の data.way）
  async function useWays(r, stops, noToll, log) {
    for (let i = 0; i < r.legs.length; i++) {
      const p = ways(wayKey(stops[i], stops[i + 1])); if (!p) continue;
      try { const l = await altRoutes(stops[i], stops[i + 1], noToll, log), k = wayAt(l, p); if (k > 0) r.legs[i] = { ...l[k].leg, way: l[k].name }; } catch (e) { console.warn('選んだルート', e); }
    }
    r.ferry = r.legs.some(l => l.sea.length); return r;
  }

  /* stops を順に通る道のりを返す。Valhalla、OSRMの順に試し、どちらもつながらないときは直線距離からの概算にする。 */
  const roadName = (l, mode) => { const n = mode === 'free' ? '' : l.find(x => tollOf().names.has(x)) || ''; return { name: n || (mode === 'any' && l.find(x => !/^[A-Z]{0,2}\d+[A-Z]?$/.test(x))) || '', ref: mode === 'any' && !n ? l.find(x => /^(E|C)\d/.test(x)) || '' : '' }; };
  // OSRMの時間は信号や混雑を見ないので短すぎる。Valhallaと比べて決めた割合で延ばす（自動車道は1.1倍、ほかは1.65倍）
  const slower = s => s.mode === 'ferry' ? s : { ...s, duration: s.duration * (/自動車道|高速|有料/.test(s.name || '') || /^(E|C)\d/.test(s.ref || '') ? 1.1 : 1.65) };
  async function route(stops, noToll, log = []) {
    if (!noToll) try { return await useWays(await freeRoute(stops, 'any', log), stops, false, log); } catch (e) { console.warn('Valhallaで道のりを調べられないため、OSRMを使います', e); }
    try {
      if (noToll) return await freeRoute(stops, 'free', log).then(r => useWays(r, stops, true, log)).catch(e => { if (e.none) return freeRoute(stops, 'soft', log); throw e; });
      const path = stops.map(s => s.lon.toFixed(5) + ',' + s.lat.toFixed(5)).join(';');
      const j = await ask('https://router.project-osrm.org/route/v1/driving/' + path + '?steps=true&overview=false&geometries=polyline', 20000, slimO, 0, log); // 精度が落ちるので、控えは通信できないときだけ使う
      if (j.code !== 'Ok') throw new Error(j.code);
      return {
        approx: false,
        ferry: j.routes[0].legs.some(l => l.steps.some(s => s.mode === 'ferry')),
        snap: j.waypoints.map(w => w.distance / 1000), // 指定した点から、いちばん近い道路までの距離
        legs: j.routes[0].legs.map(l => makeLeg(l.steps.map(slower)))
      };
    } catch (e) {
      return { none: !!e.none, approx: true, ferry: false, snap: stops.map(() => 0), legs: stops.slice(1).map((s, i) => straightLeg(stops[i], s)) };
    }
  }

  // ルート沿いのスポットを、区間ごとに「どの時点で一番近いか」つきで集める
  function along(legs, spots, maxKm) {
    const cell = 0.2, out = [];
    let t0 = 0;
    legs.forEach((leg, li) => {
      const grid = new Map(), reach = Math.ceil(maxKm / 111 / cell * 1.35);
      leg.pts.forEach(p => {
        if (p.sea) return; const k = Math.floor(p.lat / cell) + ',' + Math.floor(p.lon / cell);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(p);
      });
      spots.forEach(s => {
        const a = Math.floor(s.lat / cell), b = Math.floor(s.lon / cell);
        let best = null, bd = maxKm;
        for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
          const g = grid.get((a + i) + ',' + (b + j));
          if (g) for (const p of g) { const d = km(p.lat, p.lon, s.lat, s.lon); if (d < bd) { bd = d; best = p; } }
        }
        if (best) out.push({ spot: s, leg: li, t: t0 + best.t, off: bd });
      });
      t0 += leg.min;
    });
    return out;
  }

  // キャンプ場がその月に開いているか。ok: 確認済み、closed: 休み、ask: 冬なのに営業が分からない、'': 冬以外
  const SNOW = new Set('北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 栃木県 群馬県 新潟県 富山県 石川県 福井県 長野県 岐阜県 滋賀県 鳥取県 島根県'.split(' '));
  const DEEP = new Set('北海道 青森県 岩手県 秋田県 山形県 福島県 新潟県 富山県 長野県'.split(' ')); // RVパークも冬に閉めることが多い県
  function season(s, m) {
    if (s.open) return s.open.includes(m) ? 'ok' : 'closed';
    return (s.kind === 'auto' || s.kind === 'camp' || (s.kind.startsWith('rv') && DEEP.has(s.pref))) && !s.custom && (m === 12 || m <= 3) ? 'ask' : '';
  }
  // 定休日。wk は休みの曜日（0が日曜）。off は出発日から数えた日数
  const dayOf = (date, off) => { const [y, m, d] = String(date).split('-').map(Number); return new Date(y, m - 1, d + off).getDay(); };
  const shut = (s, date, off) => !!s.wk && s.wk.includes(dayOf(date, off));
  // 泊まる夜がかかる月
  function nightMonths(date, nights) { const [y, m, d] = String(date).split('-').map(Number), out = new Set(); for (let i = 0; i < nights; i++) out.add(new Date(y, m - 1, d + i).getMonth() + 1); return [...out]; }

  const KIND_COST = { rv1: 0, rv2: 1, rv0: 2, rv3: 3, conv: 3, other: 3, parking: 4, auto: 6, camp: 16, michi: 34, hotel: 60 }; // ホテルは高いので、ほかの種類も選んでいるときは後回し
  function baseCost(c, o) {
    return KIND_COST[c.spot.kind] + c.off * 1.6 - (c.spot.url ? 3 : 0) - (o.favs.has(c.spot.id) ? 18 : 0)
      - (o.onsen && c.onsen ? 9 : 0) + (c.beforeDest ? 5 : 0)
      + (o.cold && c.spot.kind !== 'hotel' ? (h => Math.min(h, 400) * .25 + Math.max(0, h - 400) * .05)(Math.max(0, (c.high || 0) - 200)) : 0) // 冷え込みを避ける: 標高200mを超えた分だけ、高い所ほど後にする
      + (c.spot.nc && !o.favs.has(c.spot.id) ? 45 : 0) // 公式サイトも電話も分からないキャンプ場は、予約できる所より後にする
      + (c.ask ? (SNOW.has(c.spot.pref) ? 70 : 25) : 0) // 冬の営業が分からない所は後回し。雪の多い県ではさらに
      + (/自然の家|少年|野外活動|学校|教育/.test(c.spot.name) ? 18 : 0); // 団体・研修向けが多い
  }

  function nightsFor(totalMin, maxMin) { return Math.min(14, Math.max(1, Math.ceil(totalMin / maxMin) - 1)); }

  /* 1日の運転時間がなるべく均等で、寄り道が少なく、希望に合う宿の並びを動的計画法で選ぶ */
  // fixed の付いた宿（目的地での宿泊）は必ず入れる
  function chooseNights(cands, total, nights, o) {
    const ideal = total / (nights + 1), load = (t, s) => t * 1.12 + s, even = load(total, o.end.stay) / (nights + 1), bins = new Map();
    const must = cands.filter(c => c.fixed); must.forEach(c => { c.cost = -1e5; });
    cands.forEach(c => {
      if (c.fixed) return; c.cost = baseCost(c, o);
      const k = Math.floor(c.t / 10) + '/' + c.leg;
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(c);
    });
    const pool = must.slice();
    bins.forEach(b => { b.sort((x, y) => x.cost - y.cost); pool.push(...b.slice(0, 6)); });
    pool.sort((x, y) => x.leg - y.leg || x.t - y.t);
    // 運転だけでなく、見学の時間も足した忙しさを、どの日も同じくらいにする。船をはさむ日は、運転の時間だけで比べる
    const drive = (dt, ds, sea) => (sea ? Math.abs(dt - ideal) * .6 : Math.abs(dt - ideal) * .25 + Math.abs(load(dt, ds) - even) * .35) + Math.max(0, dt - o.maxMin) * 3, part = (c, p) => drive(c.t - (p ? p.t : 0), c.stay - (p ? p.stay : 0), c.sea !== (p ? p.sea : 0));
    // 宿に着く時刻の見込み。14時半より早い、19時より遅い並びは後回しにする。休憩と充電の分として運転時間を1割増しで、長く走る日はさらに多めに見る。船をはさむ日は見込めないので数えない
    const eat = k => k + (o.departMin < NOON && k > NOON ? LUNCH : 0); // 正午をまたぐ日は昼食の分を足す
    const at = (dt, ds) => eat(o.departMin + dt * 1.12 + Math.max(0, dt - 180) * .13 + ds);
    // 目的地に、開いている時間に着いて見学を終えられるか。n: 何日目か。sees: 時間の決まっている目的地
    const open = (p, c, n) => { let v = 0; for (const x of o.sees || []) { if (x.i < (p ? p.leg : 0) || x.i >= (c ? c.leg : 1e9)) continue; const w = x.on(n + (p ? p.ship || 0 : 0)); if (!w) continue; if (w[0] < 0) { v += 60; continue; } const k = at(x.t - (p ? p.t : 0), x.stay - (p ? p.stay : 0)); v += Math.min(150, Math.max(0, k + x.len - w[1])) + (k > w[1] - 30 ? 90 : 0) + Math.min(60, Math.max(0, w[0] - k)) * .3; } return v; };
    const time = (c, p, n) => { const t = p ? p.t : 0, s = p ? p.stay : 0; if (c.sea !== (p ? p.sea : 0)) return 0; const k = at(c.t - t, c.stay - s); return (c.fixed ? 0 : Math.max(0, 870 - k) * .5) + Math.max(0, k - 1110) * .5 + Math.max(0, k - 1170) * 1.5 + open(p, c, n); };
    // 本人が決めた「宿に着く時刻」。late: 組んでみて遅れた分だけ、見込みを早める
    const by = o.arrive ? o.arrive - (o.late || 0) : 0, due = (c, p) => !by || c.fixed || c.sea !== (p ? p.sea : 0) ? 0 : Math.max(0, at(c.t - (p ? p.t : 0), c.stay - (p ? p.stay : 0)) - by) * 2.5;
    const home = p => p.sea !== o.end.sea ? 0 : Math.max(0, at(total - p.t, o.end.stay - p.stay) - 1260) * .3 + open(p, null, nights); // 最後の日は21時を過ぎる分だけ
    const used = (n, id) => { for (; n; n = n.prev) if (n.c.spot.id === id) return true; return false; };
    const off = (c, n) => o.date && shut(c.spot, o.date, n + (c.ship || 0)) ? 300 : 0; // 定休日に当たる宿は、ほかにないときだけ
    let row = pool.map(c => ({ c, prev: null, cost: c.cost + part(c) + time(c, null, 0) + due(c, null) + off(c, 0) }));
    for (let n = 1; n < nights; n++) {
      row = pool.map((c, i) => {
        let best = null;
        for (let j = 0; j < i; j++) {
          const p = row[j]; if (!p) continue;
          const v = p.cost + c.cost + part(c, p.c) + time(c, p.c, n) + due(c, p.c) + off(c, n);
          if ((!best || v < best.cost) && (c.fixed || !used(p, c.spot.id))) best = { c, prev: p, cost: v };
        }
        return best;
      });
    }
    let end = null;
    row.forEach(p => { if (p) { const v = p.cost + drive(total - p.c.t, o.end.stay - p.c.stay, p.c.sea !== o.end.sea) + home(p.c); if (!end || v < end.v) end = { p, v }; } });
    if (!end) return null;
    const res = []; for (let p = end.p; p; p = p.prev) res.unshift(p.c);
    return res;
  }

  function alternatives(cands, chosen, i, total, date, off) {
    if (chosen[i].fixed) return []; const c = chosen[i], win = Math.max(45, total / (chosen.length + 1) * 0.4), seen = new Set(chosen.map(x => x.spot.id));
    const lo = i ? chosen[i - 1].t : 0, hi = i < chosen.length - 1 ? chosen[i + 1].t : total;
    return cands.filter(x => !(date && shut(x.spot, date, off)) && Math.abs(x.t - c.t) <= win && x.t >= lo && x.t <= hi)
      .sort((a, b) => a.cost + Math.abs(a.t - c.t) * 0.4 - b.cost - Math.abs(b.t - c.t) * 0.4)
      .filter(x => !seen.has(x.spot.id) && seen.add(x.spot.id)).slice(0, 6);
  }

  /* 1日ぶんの電池残量(%)を追い、足りなくなる前に充電を入れる。
     走行中は reserve を下回らず、宿に着く時点で「夜のエアコン分+翌朝の余裕」を残すのが条件。
     急速充電器は1回30分までのことが多いので、30分で入る分（80%まで）を上限にし、足りなければ先の充電器でもう一度入れる。
     入れるのは、その日の終わりと、泊まる日は翌日からの分（later は残りの日のkm）に要る量だけ。
     when(t) は運転時間 t の地点の時刻（充電の分を除く）。閉まっている時間の充電器は選ばない。
     高速道路を走っている途中では、高速を降りずに寄れるSA・PAの充電器を先に選ぶ（本人の希望）。降りるのは、電池がもつ範囲にそれがないときだけ。
     登録済みの充電器がなければ、設置されていることの多いSA・道の駅を「要確認」の候補にする。 */
  // 夜の気温（℃）に合わせた、エアコンの消費の倍率。設定の「平均消費」は0℃の夜の値とみる。実測ではなく仮の式
  const acRate = t => (.15 + (t < 18 ? (18 - t) * .0306 : t > 24 ? (t - 24) * .04 : 0)) / .7;
  const SESSION = 30;
  // clock は出発日の0時からの分。その時刻から min 分使えるか。利用時間が分からない所は使えるとみなす
  function openAt(hours, clock, min) {
    const m = /^(\d+):(\d+)〜(\d+):(\d+)$/.exec(hours || ''); if (!m) return true;
    const a = m[1] * 60 + +m[2]; let b = m[3] * 60 + +m[4]; if (b <= a) b += 1440; if (b - a >= 1440) return true;
    const c = clock % 1440; return [c, c + 1440].some(x => x >= a && x + min <= b);
  }
  /* meal があるときは、昼どき（11時〜13時半ごろ）に、食事のとれる充電器（meal(s) が true）へ着くようにし、充電の間に昼食をとる。later は翌日からの分（%） */
  function simulateDay(legs, soc0, night, car, evs, maybe, when = null, later = 0, meal = null) {
    const perKm = car.whPerKm / 10 / car.batteryKwh, acPct = night ? car.acKw * car.acHours / car.batteryKwh * 100 : 0;
    const endFloor = night ? Math.min(75, car.reserve + acPct + 12) : car.reserve, total = legs.reduce((a, l) => a + l.km, 0);
    const goal = night ? Math.max(endFloor, Math.min(80, car.reserve + acPct + later)) : endFloor; // 充電するなら、着くときにここまで残す
    let t0 = 0, d0 = 0;
    const legInfo = legs.map(l => { const r = { t0, d0, k: l.min ? l.km / l.min : 0 }; t0 += l.min; d0 += l.km; return r; });
    // 出発から x km までに使う電池（%）。平らな道の分に、坂道の分を足す
    const pctAt = x => { let e = 0, r = x; for (const l of legs) { if (r <= l.km) { e += hillAt(l, r); break; } e += hillAt(l, l.km); r -= l.km; } return x * perKm + e / car.batteryKwh * 100; }, use = (a, b) => pctAt(b) - pctAt(a);
    const mark = (list, off, unsure) => along(legs, list, off).map(n => { const r = legInfo[n.leg]; return { ...n, unsure, d: r.d0 + (n.t - r.t0) * r.k }; });
    /* 高速道路の中の充電器は、その道を通り、進む向き（上り・下りなど）が合うときだけ使える。登録の位置は少しずれていることがあるので、
       1か所ずつではなく、同じ道のSA・PAのどれが進む方向の左側に並ぶかを数えて、走っている向きを決める */
    const WAYS = [['上り', '下り'], ['内回り', '外回り'], ['東行き', '西行き'], ['北行き', '南行き']], wayOf = n => { for (const w of WAYS) for (const k of [0, 1]) if (n.includes(w[k])) return { k, pair: w[0] }; return null; };
    const sideOf = m => { // 線からの距離（km）。左がプラス
      const leg = legs[m.leg], pts = leg.path || leg.pts.map(p => [p.lat, p.lon]), s = m.spot, c = Math.cos(s.lat * rad); let i = 0, near = Infinity;
      pts.forEach((p, j) => { const d = Math.hypot(p[0] - s.lat, (p[1] - s.lon) * c); if (d < near) { near = d; i = j; } });
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], x = (b[1] - a[1]) * c, y = b[0] - a[0];
      return (x * (s.lat - a[0]) - y * (s.lon - a[1]) * c) / (Math.hypot(x, y) || 1) * 111.2;
    };
    const ahead = list => {
      const votes = {}, l = list.filter(m => !m.spot.hw || m.off <= 1.5); // 数えるときは少し広く見る。上りと下りの片方だけを数えると、向きを取り違えるため
      l.forEach(m => { const w = m.spot.hw && wayOf(m.spot.name); if (!w) return; m.way = w; m.side = sideOf(m); m.road = m.leg + '/' + m.spot.name.split(/\s/)[0] + '/' + w.pair; if (Math.abs(m.side) > .015) votes[m.road] = (votes[m.road] || 0) + ((m.side > 0) === (w.k === 0) ? 1 : -1); });
      return l.filter(m => !m.spot.hw || m.off <= .6).filter(m => !m.way || (votes[m.road] ? (votes[m.road] > 0) === (m.way.k === 0) : m.side > -.04));
    };
    // 高速道路を降りないと寄れない充電器か。乗り降りする所のすぐ近く（1km）は、降りずに寄れるとみる
    const exits = m => { if (m.spot.hw || /(HW|ハイウェイ)オアシス/.test(m.spot.name.normalize('NFKC'))) return false; const r = legInfo[m.leg]; return (legs[m.leg].fast || []).some(x => m.d - r.d0 > x[0] + 1 && m.d - r.d0 < x[1] - 1); };
    // 上りと下りの道が離れている所では、両方が左側に見えることがある。そのときは、走る道に近い方だけを残す
    const mine = (m, _, l) => !(m.spot.hw && m.side !== undefined && l.some(o => o !== m && o.leg === m.leg && o.spot.hw && o.side !== undefined && twin(o) === twin(m) && o.spot.name !== m.spot.name && Math.abs(o.side) < Math.abs(m.side) - .01));
    const known = ahead(mark(evs, 4, false)).map(m => ({ ...m, exit: exits(m) })), guess = mark(maybe, 1.5, true), charges = [];
    const rate = s => Math.min(car.chargeKw, s && s.type === 'chademo' && s.kw || car.chargeKw), gain = s => rate(s) * SESSION / 60 / car.batteryKwh * 100; // 30分で増える%
    let used = 0; // ここまでの充電の分。休憩でずれることがあるので、閉まる30分前までに終わる所だけを使う
    const open = m => !when || openAt(m.spot.hours, when(m.t) + used, SESSION + 30);
    let fed = false; const noon = m => !!meal && !fed && !!when && meal(m.spot) && (c => c >= 660 && c <= 810)(when(m.t) + used);
    const score = m => m.d + (noon(m) ? /PA|ＰＡ|パーキングエリア/.test(m.spot.name) && !/SA|ＳＡ/.test(m.spot.name) ? 40 : 90 : 0) + /* お店の少ないPAよりSAなどを優先 */ (m.spot.type === 'chademo' ? (gain(m.spot) >= Math.min(lack, gain(null)) ? 60 : 0) + (m.spot.hours === '24時間' ? 20 : 0) : 0) + (m.spot.kind === 'sapa' ? 30 : 0) - m.off * 5;
    let d = 0, soc = soc0, lack = 0;
    for (let guard = 0; guard < 20; guard++) {
      // 峠の上で足りなくなることがあるので、1kmごとに確かめる
      let reach = d, peak = 0; for (let x = d; ; x = Math.min(total, x + 1)) { const u = use(d, x); peak = Math.max(peak, u); if (reach >= x - 1.01 && soc - u >= car.reserve - .01) reach = x; if (x >= total) break; }
      if (soc - use(d, total) >= endFloor - 0.01 && reach >= total - .01) break;
      lack = Math.max(10, goal + use(d, total) - soc + 5, car.reserve + peak - soc + 5); // 入れたい量。見込み違いに備えて5%足す
      const ok = m => m.d >= d + (charges.length ? 20 : 0) && m.d <= reach && soc - use(d, m.d) <= 72 && open(m);
      const best = list => list.filter(ok).sort((a, b) => score(b) - score(a))[0];
      // 選ぶ順番（本人の希望）: ディーラー以外の急速 → スバルのお店 → ほかのディーラー → 種類の分からない充電器。電池が多すぎて少ししか入らない所は後回し
      const rank = s => s.type !== 'chademo' ? 3 : s.sb ? 1 : s.dl ? 2 : 0, room = m => 80 - (soc - use(d, m.d)) >= Math.min(lack, 12) - .01;
      const pick = l => [0, 1, 2, 3].reduce((f, r) => f || best(l.filter(m => rank(m.spot) === r && room(m))), null), stay = known.filter(m => !m.exit);
      const fit = pick(stay) || pick(known) || best(stay) || best(known) || best(guess), at = fit ? fit.d : reach;
      const from = soc - use(d, at), to = Math.max(from, Math.min(80, from + gain(fit && fit.spot), from + lack)), kwh = (to - from) / 100 * car.batteryKwh;
      if (kwh < 1) break;
      const min = kwh / rate(fit && fit.spot) * 60, eat = !!fit && !fit.unsure && noon(fit); if (eat) fed = true;
      charges.push({ d: at, t: seek(legs, at).t, from, to, min, eat, stay: eat ? Math.max(LUNCH, min) : min, kwh, station: fit ? fit.spot : null, unsure: !!(fit && fit.unsure), exit: !!(fit && fit.exit), pos: pointAt(legs, at) });
      used += charges[charges.length - 1].stay; soc = to; d = at;
    }
    const arrive = Math.min(100, soc - use(d, total));
    return { charges, arrive, morning: arrive - acPct, acPct, hill: pctAt(total) - total * perKm };
  }
  function seek(legs, d) {
    let t = 0, last = null;
    for (const l of legs) {
      if (d <= l.km + 1e-6) { let p = l.pts[0]; for (const q of l.pts) { if (q.d > d) break; p = q; } return { t: t + p.t, p }; }
      d -= l.km; t += l.min; last = l.pts[l.pts.length - 1];
    }
    return { t, p: last };
  }
  const pointAt = (legs, d) => { const p = seek(legs, d).p; return { lat: p.lat, lon: p.lon }; };

  // 2時間前後ごとに、ルート沿いの道の駅・SA/PAで休憩を入れる
  // every: 本人が決めた間隔（分）。その時間を走る前に休めるよう、間隔の中で場所を選ぶ。なければ、その次に通る所
  function rests(legs, spots, busy, every) {
    const total = legs.reduce((a, l) => a + l.min, 0), near = along(legs, spots, 1.2), out = [];
    const marks = [0, ...busy, total].sort((a, b) => a - b);
    for (let i = 1; i < marks.length; i++) {
      let from = marks[i - 1];
      while (every && marks[i] - from > every + 15) {
        const step = (marks[i] - from) / Math.ceil((marks[i] - from - 15) / every); // 次に止まる所までを等分する。充電や昼食のすぐ前に休憩を入れない
        const ok = near.filter(n => n.t > from + every * .4 && n.t < marks[i] - 15), far = n => Math.abs(n.t - from - step) + n.off * 25 + (n.spot.kind === 'sapa' ? 12 : 0);
        const c = ok.filter(n => n.t <= from + every + 15).sort((a, b) => far(a) - far(b))[0] || ok.sort((a, b) => a.t - b.t)[0]; if (!c) break;
        out.push(c); from = c.t;
      }
      if (every) continue;
      while (marks[i] - from > 150) {
        const c = near.filter(n => n.t > from + 70 && n.t < from + 140)
          .sort((a, b) => (Math.abs(a.t - from - 110) + a.off * 25 + (a.spot.kind === 'sapa' ? 12 : 0)) - (Math.abs(b.t - from - 110) + b.off * 25 + (b.spot.kind === 'sapa' ? 12 : 0)))[0];
        if (c) out.push(c);
        from = c ? c.t : from + 120;
      }
    }
    return out;
  }

  // 入浴施設を探す範囲。12km以内に1つもない宿だけ、20kmまで広げる
  const bathKm = (s, data) => nearest(data.onsen, s, 12, 1).length ? 12 : 20;
  function nearest(list, p, maxKm, n) {
    return list.map(x => ({ x, d: km(p.lat, p.lon, x.lat, x.lon) })).filter(o => o.d <= maxKm).sort((a, b) => a.d - b.d).slice(0, n);
  }

  /* 目的地にそのまま泊まるときの宿。登録済みの施設ならその情報を、なければ目的地の名前と位置を使う */
  const LODGE = /^(rv|conv|auto|camp|other|hotel|parking|michi)/; // ホテルは街なかに多いので、ほぼ同じ位置のときだけ
  function lodge(d, spots) {
    const s = spots.filter(s => LODGE.test(s.kind) && Math.abs(s.lat - d.lat) < .003 && Math.abs(s.lon - d.lon) < .004).map(s => ({ s, d: km(s.lat, s.lon, d.lat, d.lon) })).filter(x => x.d < (x.s.kind === 'hotel' ? .03 : .25)).sort((a, b) => a.d - b.d)[0];
    return s ? s.s : { id: 'dest:' + d.lat + ',' + d.lon, dest: true, kind: 'dest', name: d.name, pref: '', lat: d.lat, lon: d.lon, f: '', cap: '' };
  }
  // 泊まる目的地。日帰りのときと、片道の最後の目的地（そこで旅が終わる）は除く
  const sleeps = req => req.nights < 0 ? [] : req.dests.map((d, i) => ({ d, i })).filter(x => x.d.sleep && (req.round || x.i < req.dests.length - 1));

  /* 昼食（1時間）を入れる所を選ぶ。11時半〜13時に着く所があればそこで、見学中に昼を迎えるなら見学のあとで、
     走行中なら正午に取る。14時を過ぎる長い滞在では、その途中の正午に取り、滞在をその分延ばす。
     正午より前に着いて終わる日、正午以降に出発する日、13時までに帰り着く日、船の中で昼を過ごす日には入れない */
  const LUNCH = 60, NOON = 720, HOP = 20; // HOP: 見学する所と昼食の場所の間の移動（分）。走りながら途中でとる昼食には足さない
  const seeable = s => s.role === 'dest' && !s.slept && !s.bath && s.shop == null;
  /* 本人がドラッグで決めた昼食の位置（pin）。m は back 見学の前、to 見学のあと、both 見学の途中、drive 走っている途中。
     k は見学地の位置か、走る区間の出発点（その日の出発地は from）。f は区間のどのあたりか（0〜1）。見つからないときは null を返し、自動で決める */
  function lunchPin(pin, ev, depart, day) {
    const on = (t, o, at) => ({ t, o, type: 'lunch', eat: LUNCH, hopMin: HOP, pin, stay: LUNCH + (at.hop ? HOP * (at.hop === 'both' ? 2 : 1) : 0), ...at });
    if (pin.m === 'drive') { let t = 0; for (let i = 0; i < day.legs.length; i++) { const s = day.stops[i - 1]; if ((i ? s.lat + ',' + s.lon : 'from') === pin.k && day.legs[i].min >= 5) return on(t + day.legs[i].min * pin.f, i * 2 + .2, {}); t += day.legs[i].min; } return null; }
    let add = 0; for (const x of ev) { if (x.type === 'dest' && seeable(x.stop) && x.stop.lat + ',' + x.stop.lon === pin.k) return on(x.t, x.o + (pin.m === 'back' ? -.3 : .3), { place: x.name, see: x.stop, hop: pin.m, ...(pin.m === 'both' ? { rest: x.stay, at: Math.round((depart + x.t + add + x.stay / 2) / 5) * 5 + HOP } : {}) }); add += x.stay; }
    return null;
  }
  function lunchAt(ev, depart, min, home, late) { // late: 当日の組み直しで、まだ昼食をとっていない
    if (depart >= (late ? 840 : NOON)) return null; let add = 0, t0 = 0, end = depart, o0 = 0;
    // hop: 昼食の場所への移動。to 見学のあと、back 昼食のあと見学へ、both 見学の途中（行きと戻り）
    const on = (t, o, at) => ({ t, o, type: 'lunch', eat: LUNCH, hopMin: HOP, stay: LUNCH + (at && at.hop ? HOP * (at.hop === 'both' ? 2 : 1) : 0), ...at }), drive = () => on(t0 + Math.max(0, NOON - end), o0 + .2);
    for (const x of ev) {
      const a = depart + x.t + add, b = a + x.stay, o = x.o || 0, see = x.type === 'dest' && seeable(x.stop);
      if (see && a >= 690 && a <= 780) return on(x.t, o - .3, { place: x.name, see: x.stop, hop: 'back' });
      if (a > NOON) return drive();
      if (x.type === 'ferry' && b > 840) return null;
      if (see && b > 840) return on(x.t, o + .3, { place: x.name, see: x.stop, hop: 'both', at: Math.max(NOON, a + HOP) });
      if ((see || x.type === 'ferry') && b >= 690) return on(x.t, o + .3, see ? { place: x.name, see: x.stop, hop: 'to' } : {});
      add += x.stay; t0 = x.t; end = b; o0 = o;
    }
    const goal = depart + min + add; return goal <= NOON || (home && goal <= 780) ? null : drive();
  }

  /* 宿が決まったあとの確定計算。実際に宿と目的地を通る道のりで日ごとに組み直す。 */
  async function finalize(req, chosen, data) {
    const p = await build(req, chosen, data, []), add = mealStops(p, data); if (!add.length) return p;
    // 昼食のお店に寄る道のりで計算し直す。行けないときや、船が増えるときは、お店までの道筋なしで返す
    try { const q = await build(req, chosen, data, add); q.routes = p.routes.concat(q.routes); return q.approx || q.shipMin > p.shipMin + 1 ? p : q; } catch (e) { console.warn('昼食の道筋', e); return p; }
  }
  /* 昼食のお店の位置が分かっている日の、寄る順番。data.meals は { 昼食の番号: { lat, lon } } を返す関数。
     昼食の番号（key）は、見学地の周辺でとるときはその位置、走りながらとるときは日。after: 立ち寄り先の並びの何番目のあとに入れるか */
  const MEALFAR = 32; // 範囲は元の場所から20kmまで動かせる（app.js の AIMFAR）。その先12kmまで
  function mealStops(p, data) {
    const all = data.meals ? data.meals() : {}, out = []; let base = 0;
    p.days.forEach(d => {
      const e = d.events.find(x => x.type === 'lunch'), n0 = base; base += d.stops.length; if (!e) return;
      const key = e.see ? e.see.lat + ',' + e.see.lon : 'day' + d.off, m = all[key]; if (!m || !Number.isFinite(m.lat) || !Number.isFinite(m.lon)) return;
      let t = 0, leg = d.legs.findIndex(l => e.t <= (t += l.min) + .01); if (leg < 0) leg = d.legs.length - 1;
      const t0 = d.legs.slice(0, leg).reduce((a, l) => a + l.min, 0), near = e.see || d.legs[leg].pts.filter(x => x.t <= e.t - t0 + .01).pop() || d.legs[leg].pts[0];
      if (!near || km(near.lat, near.lon, m.lat, m.lon) > MEALFAR) return; // 前の旅で選んだ遠いお店
      const i = e.see ? d.stops.indexOf(e.see) : -1, seen = e.see && d.events.find(x => x.type === 'dest' && x.stop === e.see); if (e.see && (i < 0 || !seen)) return;
      const first = e.hop === 'both' ? Math.round((e.at - HOP - seen.clock) / 5) * 5 : 0;
      out.push({ after: e.see ? n0 + 1 + i - (e.hop === 'back' ? 1 : 0) : n0 + leg, split: e.hop === 'both' ? { first, rest: Math.max(5, seen.stay - first), full: seen.stay } : null, stop: { lat: m.lat, lon: m.lon, name: '昼食', role: 'meal', key, place: e.place, near: { lat: near.lat, lon: near.lon } } });
    });
    return out;
  }
  async function build(req, chosen, data, add) {
    avoid = data.avoid ? data.avoid(req) : []; ways = data.way || (() => null);
    const dests = req.dests, stops = [{ ...req.start, role: 'start' }];
    const lastLeg = dests.length - (req.round ? 0 : 1);
    // 宿の前に寄る入浴場所。組み直しで宿がその手前の区間に入ったら、入浴のあとに泊まる順番へ直す
    chosen = chosen.slice();
    for (let i = chosen.length - 1; i >= 0; i--) {
      const c = chosen[i], b = dests[c.leg], n = chosen[i + 1];
      if (b && b.bath && !c.fixed && c.leg < lastLeg && km(b.lat, b.lon, c.spot.lat, c.spot.lon) < bathKm(c.spot, data) + .5 && !(dests[c.leg + 1] && dests[c.leg + 1].sleep) && !(n && n.leg <= c.leg + 1)) chosen[i] = { ...c, leg: c.leg + 1 };
    }
    for (let leg = 0; leg <= lastLeg; leg++) {
      chosen.map((c, i) => ({ c, i })).filter(o => o.c.leg === leg).sort((a, b) => a.i - b.i)
        .forEach(o => { const p = stops[stops.length - 1]; stops.push({ lat: o.c.spot.lat, lon: o.c.spot.lon, name: o.c.spot.name, role: 'night', night: o.i, same: !!o.c.fixed && p.role === 'dest' && km(p.lat, p.lon, o.c.spot.lat, o.c.spot.lon) < .3 }); if (stops[stops.length - 1].same) p.slept = true; });
      if (leg < dests.length) stops.push({ ...dests[leg], role: 'dest' });
    }
    if (req.round) stops.push({ ...(req.goal || req.start), role: 'goal' }); // goal: 当日の組み直しでは、出発地が今いる所になるので、帰る所を別に持つ
    add.slice().sort((a, b) => b.after - a.after).forEach(({ after, split, stop }) => {
      const s = stops[after]; if (split) stops[after] = { ...s, stay: split.first, full: split.full };
      stops.splice(after + 1, 0, stop, ...(split ? [{ ...s, role: 'again', stay: split.rest }] : []));
    });
    // 目的地とそこでの宿は同じ場所なので、間の道のりは0とする
    const log = [], r = await route(stops.filter(s => !s.same), req.noToll, log), days = []; { let k = 0; r.legs = stops.slice(1).map(s => s.same ? { km: 0, min: 0, pts: [{ lat: s.lat, lon: s.lon, d: 0, t: 0 }], sea: [], toll: [] } : r.legs[k++]); }
    let cur = { from: stops[0], legs: [], stops: [] };
    r.legs.forEach((l, i) => {
      const s = stops[i + 1]; cur.legs.push(l); cur.stops.push(s);
      if (s.role === 'night') { days.push(cur); cur = { from: s, legs: [], stops: [] }; }
    });
    if (cur.legs.length) days.push(cur);
    let soc = req.car.startSoc, from = 0; if (data.sky) await data.sky(days, req); // 天気の予報（app.js）。取れないときは、設定のエアコンの量のまま計算する
    const evs = data.ev.filter(e => e.type !== 'ac' && !(req.badEv || []).includes(e.name + '|' + e.lat.toFixed(3)));
    const maybe = data.restSpots.filter(s => s.kind === 'michi' || /SA|ＳＡ|サービスエリア/.test(s.name));
    const pcts = days.map(d => d.legs.reduce((a, l) => a + l.km * req.car.whPerKm / 10 / req.car.batteryKwh + hillAt(l, l.km) / req.car.batteryKwh * 100, 0));
    days.forEach((day, di) => {
      const dep = di === 0 && req.first != null ? req.first : req.departMin, ate = di === 0 && req.first != null && req.ate, late = di === 0 && req.first != null; day.depart = dep; // first: 当日の組み直しの、いまの時刻
      const last = day.stops[day.stops.length - 1], night = last.role === 'night' ? chosen[last.night] : null;
      day.km = day.legs.reduce((a, l) => a + l.km, 0); day.min = day.legs.reduce((a, l) => a + l.min, 0); day.toll = day.legs.flatMap(l => l.toll); day.yen = day.toll.reduce((a, x) => a + x.yen, 0);
      const ev = [], destT = []; let t = 0; day.shipMin = 0;
      day.legs.forEach((l, i) => { l.sea.forEach(x => { destT.push(t + x.t); day.shipMin += x.min; ev.push({ t: t + x.t, o: i * 2, type: 'ferry', stay: x.min, ship: x }); }); l.toll.forEach(x => ev.push({ t: t + x.t, o: i * 2, type: 'toll', stay: 0, toll: x })); t += l.min; if (day.stops[i].role === 'dest') { destT.push(t); ev.push({ t, o: i * 2 + 1, type: 'dest', name: day.stops[i].name, stop: day.stops[i], stay: day.stops[i].slept || day.stops[i].bath ? 0 : day.stops[i].stay || req.stayMin, full: day.stops[i].full }); } const s = day.stops[i]; if (s.role === 'meal' || s.role === 'again') { destT.push(t); ev.push({ t, o: i * 2 + 1, stay: s.role === 'meal' ? LUNCH : s.stay, ...(s.role === 'meal' ? { type: 'lunch', eat: LUNCH, place: s.place, key: s.key, near: s.near, stop: s } : { type: 'again', name: s.name, stop: s }) }); } }); const eaten = day.stops.some(s => s.role === 'meal');
      const order = l => l.sort((a, b) => a.t - b.t || (a.o || 0) - (b.o || 0)), home = last.role === 'goal'; const pin = data.lunch && data.lunch(from), eatOn = l => eaten || ate ? null : (pin && lunchPin(pin, l, dep, day)) || lunchAt(l, dep, day.min, home, late); let lunch = eatOn(order(ev.slice()));
      const nightOff = from + (day.shipMin ? shipNights(dep + day.min + ev.reduce((a, x) => a + x.stay, 0)) : 0), hotel = !!night && night.spot.kind === 'hotel';
      const warm = night && !hotel && req.car.wx !== false && data.skyNight ? data.skyNight(night.spot, req.date, nightOff, req.car.acHours) : null, acKw = warm == null ? req.car.acKw : req.car.acKw * acRate(warm);
      day.air = warm == null ? null : { t: warm, kwh: acKw * req.car.acHours };
      const run = meal => { const stops = lunch && !meal ? [...ev, lunch] : ev.slice(); return simulateDay(day.legs, soc, !!night, { ...req.car, acKw, ...(hotel ? { acHours: 0 } : {}) }, evs, maybe, t => dep + t + stops.reduce((a, x) => a + (x.t <= t ? x.stay : 0), 0), pcts.slice(di + 1).reduce((a, x) => a + x, 0), meal); }; let e = run();
      // 充電の分だけ時刻がずれるので、昼食の所を選び直す。変わったら、充電器の開いている時間も確かめ直す
      const again = eatOn(order([...ev, ...e.charges.map(c => ({ t: c.t, type: 'charge', stay: c.stay }))]));
      if ((again && again.t) !== (lunch && lunch.t) || (again && again.stay !== lunch.stay)) { lunch = again; e = run(); } else lunch = again;
      // 充電の間に昼食をとれるなら、まとめる。本人がお店や位置を選んだ昼食と、分けると決めた日（data.apart）はそのまま
      if (lunch && !lunch.pin && data.eatAt && !(data.apart && data.apart(from)) && !(data.meals && data.meals()[lunch.see ? lunch.see.lat + ',' + lunch.see.lon : 'day' + from])) { const x = run(data.eatAt), sum = q => q.charges.reduce((a, c) => a + c.stay, 0); if (x.charges.some(c => c.eat) && x.charges.length <= e.charges.length && sum(x) < sum(e) + lunch.stay) { e = x; lunch = null; } }
      if (lunch) { ev.push(lunch); destT.push(lunch.t); }
      day.socStart = soc; day.socEnd = e.arrive; day.charges = e.charges; day.acPct = e.acPct; day.morning = e.morning; day.hill = { pct: e.hill, up: day.legs.reduce((a, l) => a + (l.hill ? l.hill.up : 0), 0), down: day.legs.reduce((a, l) => a + (l.hill ? l.hill.down : 0), 0) };
      if (night) soc = e.morning;
      e.charges.forEach(c => ev.push({ t: c.t, type: 'charge', stay: c.stay, charge: c }));
      const busy = [...destT, ...e.charges.map(c => c.t)], rest = rests(day.legs, data.restSpots, busy, req.restMin); rest.forEach(c => ev.push({ t: c.t, type: 'rest', stay: 15, spot: c.spot }));
      day.restGap = [0, ...busy, ...rest.map(c => c.t), day.min].sort((a, b) => a - b).reduce((m, x, i, l) => Math.max(m, i ? x - l[i - 1] : 0), 0); // 休まずに走る、いちばん長い時間
      order(ev);
      let add = 0; const base = dep;
      ev.forEach(x => { if (x.rest) x.at = Math.round((base + x.t + add - x.rest / 2) / 5) * 5 + HOP; /* 休憩が入ったあとの時刻で、滞在を半分に分け直す */ x.clock = x.at || base + x.t + add; add += x.stay; });
      day.events = ev; day.arriveClock = base + day.min + add; day.night = night; day.last = last; day.index = di;
      day.off = from; day.ship = day.shipMin ? shipNights(day.arriveClock) : 0; from += day.ship + 1; // off: 出発日から何日目に始まるか。ship: 船で越す夜の数
      if (night) day.onsen = nearest(data.onsen, night.spot, bathKm(night.spot, data), 5);
    });
    return { req, chosen, days, routes: log, nights: from - 1, yen: days.reduce((a, d) => a + d.yen, 0), shipMin: days.reduce((a, d) => a + d.shipMin, 0), approx: r.approx, ferry: r.ferry, km: days.reduce((a, d) => a + d.km, 0), min: days.reduce((a, d) => a + d.min, 0) };
  }

  // put: 保存した旅を開き直すときの宿の並び。宿は選び直さず、そのまま使う
  async function plan(req, data, put) {
    avoid = data.avoid ? data.avoid(req) : []; ways = data.way || (() => null);
    const base = [req.start, ...req.dests, ...(req.round ? [req.goal || req.start] : [])];
    const log = [], r = await route(base, req.noToll, log); if (r.none) return { error: '有料道路を使わずに行ける道が見つかりませんでした。「条件適用」の「有料道路を使わない」を外してください。' };
    const far = r.snap.map((d, i) => ({ p: base[i], d })).filter(x => x.d > 2);
    const lost = far.find(x => x.d > 10); if (lost) return { error: `「${lost.p.name}」は、車の道路から約${Math.round(lost.d)}km離れています。車では行けないので外すか、船が出る港を目的地にしてください。` };
    const total = r.legs.reduce((a, l) => a + l.min, 0);
    const more = { far: far.map(x => ({ name: x.p.name, km: x.d })), total, baseLegs: r.legs, baseRoutes: log };
    // 日帰り（nights が -1）。おまかせ（0）でも、運転が1日の上限に収まり、20時までに着けるなら日帰りにする。泊まる場所の種類がないときは、着くのが20時を過ぎても日帰りにする
    const own = sleeps(req), day = req.nights < 0 || (!own.length && total <= req.maxMin) ? await finalize(req, [], data) : null, dayOk = !!day && total <= req.maxMin && !day.days[0].ship && day.days[0].arriveClock <= 1200;
    if (day && (req.nights < 0 || (!req.nights && (dayOk || (!req.kinds.size && !day.days[0].ship))))) return Object.assign(day, more, { cands: [], widened: 0, suggestNights: dayOk ? 0 : nightsFor(total, req.maxMin), dayOk, lack: false, fix: [] });
    const least = Math.max(req.nights || nightsFor(total, req.maxMin), own.length);
    if (!req.kinds.size && least > own.length) return { error: '泊まる場所の種類を1つ以上選んでください。日帰りにはできない道のりです。' };
    let from = least, most = req.nights ? least : least + 2; const ends = [];
    let acc = 0; r.legs.forEach(l => { acc += l.min; ends.push(acc); });
    // 船で越す夜を、だいたい昼に乗るとして見込む
    const ships = []; { let t = 0; r.legs.forEach((l, i) => { l.sea.forEach(x => ships.push({ leg: i, t: t + x.t, n: shipNights(720 + x.min) })); t += l.min; }); }
    const shipTo = c => ships.reduce((a, x) => a + (x.leg < c.leg || (x.leg === c.leg && x.t <= c.t) ? x.n : 0), 0);
    const fixed = own.map(({ d, i }) => ({ spot: lodge(d, data.spots), leg: i + 1, t: ends[i], off: 0, fixed: true })); const stayTo = leg => req.dests.slice(0, leg).reduce((a, d) => a + (d.bath || own.some(x => x.d === d) ? 0 : d.stay || req.stayMin), 0), seaTo = c => ships.filter(x => x.leg < c.leg || (x.leg === c.leg && x.t <= c.t)).length; // その宿までの滞在の合計と、乗る船の数
    fixed.forEach(c => { c.ship = shipTo(c); c.stay = stayTo(c.leg); c.sea = seaTo(c); });
    // 目的地へ行く船のほかに船が要る宿は、海の向こうにあるので外して選び直す
    const banned = new Set(), port = r.legs.flatMap(l => l.sea.flatMap(x => [[x.lat, x.lon], [x.lat2, x.lon2]])), odd = d => d.legs.some(l => l.sea.some(x => !port.some(q => km(q[0], q[1], x.lat, x.lon) < 8 || km(q[0], q[1], x.lat2, x.lon2) < 8)));
    // 開いている時間が分かる目的地（app.js の data.hoursOf）
    const sees = req.dests.map((d, i) => ({ d, i, t: ends[i], stay: stayTo(i), len: Math.min(60, d.stay || req.stayMin) })).filter(x => data.hoursOf && !x.d.bath && !own.some(y => y.d === x.d) && data.hoursOf(x.d, req.date, 0)); sees.forEach(x => { const m = new Map(); x.on = n => { if (!m.has(n)) m.set(n, data.hoursOf(x.d, req.date, n)); return m.get(n); }; });
    const months = nightMonths(req.date, most + ships.reduce((a, x) => a + x.n, 0)), onsen = new Map();
    // kinds の種類から宿を選ぶ。1日の運転が長くなりすぎるときは、探す幅を広げ、おまかせなら泊数も増やして、いちばん無理のないものを返す
    let late = 0; const highOf = c => { const e = (window.ELEV || {})[c.spot.id]; if (Number.isFinite(e)) return e; const el = r.legs[c.leg].el; if (!el || !el.length) return 0; const a = c.leg ? ends[c.leg - 1] : 0; return el[Math.round(Math.max(0, Math.min(1, (c.t - a) / (r.legs[c.leg].min || 1))) * (el.length - 1))] || 0; }; // 標高。登録がない所は、道の高さで見る
    const search = (kinds, sure) => {
      const pool = data.spots.filter(s => kinds.has(s.kind) && (!req.rvev || s.chg || !/^(rv|conv)/.test(s.kind)) && !banned.has(s.id) && !fixed.some(c => c.spot.id === s.id) && months.every(m => { const v = season(s, m); return v !== 'closed' && !(sure && v === 'ask'); })), wide = []; let best = null; // 閉まっている月の所は勧めない
      for (let n = from; n <= most; n++) for (let reach = req.detourKm, k = 0; ; reach *= 2, k++) {
        const cands = wide[k] = wide[k] || along(r.legs, pool, reach).map(c => {
          const s = c.spot; if (!onsen.has(s.id)) onsen.set(s.id, data.onsen.some(o => Math.abs(o.lat - s.lat) < 0.08 && km(o.lat, o.lon, s.lat, s.lon) < 8));
          return { ...c, ship: shipTo(c), stay: stayTo(c.leg), sea: seaTo(c), onsen: onsen.get(s.id), high: req.cold ? highOf(c) : 0, beforeDest: c.leg < req.dests.length && ends[c.leg] - c.t < 25, ask: months.some(m => season(s, m) === 'ask') };
        });
        const chosen = chooseNights(fixed.concat(cands), total, n, { favs: req.favs, onsen: req.onsen, cold: req.cold, arrive: req.arrive, late, maxMin: req.maxMin, date: req.date, departMin: req.departMin, sees, end: { stay: stayTo(req.dests.length), sea: ships.length } });
        if (chosen) {
          const marks = [0, ...chosen.map(c => c.t), total], gap = Math.max(...marks.slice(1).map((t, x) => t - marks[x])), lack = gap > Math.max(req.maxMin, total / (n + 1)) * 1.15;
          if (!best || gap < best.gap - 5) best = { chosen, cands, reach, gap, lack };
          if (!lack) return best;
        }
        if (reach >= 60) break;
      }
      return best;
    };
    // 冬は、営業が分からないキャンプ場を除いて先に組む。それで無理が出るときだけ、未確認の所も使う
    const pick = kinds => { const a = search(kinds, true); const b = search(kinds, false); if (a && !a.lack) return b ? { ...a, cands: a.cands.concat(b.cands.filter(c => c.ask)) } : a; return !a || (b && (!b.lack || b.gap < a.gap * .8)) ? b : a; };
    let got = pick(req.kinds), fix = [];
    // 宿が足りないときは、どの種類を足せば無理のない旅程になるかを調べておく
    if (!got || got.lack) {
      const more = new Set(req.kinds);
      for (const add of [['rv1', 'rv2', 'rv3', 'rv0', 'conv', 'other'], ['auto', 'camp'], ['michi']]) { add.forEach(k => more.add(k)); const g = pick(more); if (g && (!g.lack || (got && g.gap < got.gap * .6))) { fix = [...more].filter(k => !req.kinds.has(k)); if (!g.lack) break; } }
    }
    if (put) return Object.assign(await finalize(req, put.slice().sort((a, b) => a.leg - b.leg || a.t - b.t), data), more, { cands: got ? got.cands : [], dayOk, widened: got && got.reach > req.detourKm ? got.reach : 0, suggestNights: put.length, lack: !!got && got.lack, fix });
    if (!got) return { error: 'この条件ではルート沿いに泊まれる場所が足りませんでした。泊まる場所の種類を増やすか、泊数を減らしてください。', fix };
    let p = await finalize(req, got.chosen, data);
    for (let i = 0; i < 3 && !p.approx && !r.approx; i++) {
      const was = banned.size; p.days.forEach((d, k) => { if (odd(d)) [d.night, k ? p.days[k - 1].night : null].forEach(n => { if (n) banned.add(n.spot.id); }); }); if (banned.size === was) break;
      const g = pick(req.kinds); if (!g) break; got = g; p = await finalize(req, got.chosen, data);
    }
    // 泊数がおまかせのとき: 運転が上限を超える日や、20時を過ぎて着く日が残るなら、泊数を増やして組み直し、楽になるときだけ採る
    if (!req.nights && !p.approx && !p.shipMin) {
      const hard = q => q.days.reduce((a, d) => a + Math.max(0, d.min - req.maxMin * 1.08) + (d.night ? Math.max(0, d.arriveClock - (req.arrive || 1200)) * .7 : 0), 0); let h = hard(p), n0 = got.chosen.length; const idle = q => q.days.reduce((a, d) => a + (d.night ? Math.max(0, 780 - d.arriveClock) : 0), 0); // 昼前に着いてしまう日の無駄
      for (let n = got.chosen.length + 1, i = 0; h > 10 && i < 3 && n <= 14; i++, n++) { from = most = n; const g = pick(req.kinds); if (!g || g.chosen.length !== n) continue; const q = await finalize(req, g.chosen, data), k = hard(q); if (q.approx || q.shipMin) break; if (h - k - idle(q) * .5 > 40 * (n - n0) || (k <= 10 && n === n0 + 1 && idle(q) < 60)) { p = q; got = g; h = k; n0 = n; } }
      if (h <= 10) fix = [];
    }
    // 決めた時刻より遅く着く日があれば、その分だけ手前の宿で組み直し、遅れが減るときだけ採る
    if (req.arrive && !p.approx) {
      const slow = q => lateDays(q).filter(d => !d.night.fixed), sum = q => lateDays(q).reduce((a, d) => a + d.arriveClock - req.arrive, 0), over = q => q.days.reduce((a, d) => a + Math.max(0, d.min - req.maxMin), 0); from = most = got.chosen.length;
      for (let i = 0, by = p; i < 3 && slow(p).length; i++) {
        late += Math.max(...slow(by).map(d => d.arriveClock - req.arrive), 10) + 5; const g = pick(req.kinds); if (!g || g.chosen.length !== from) break; if (g.chosen.every((c, k) => c.spot.id === by.chosen[k].spot.id)) continue;
        const q = await finalize(req, g.chosen, data); if (q.approx || q.shipMin > p.shipMin + 1) break; by = q; if (sum(q) < sum(p) - 5 && over(q) <= over(p) + 20) { p = q; got = g; } if (!slow(q).length) break;
      }
    }
    return Object.assign(p, more, { cands: got.cands, dayOk, widened: got.reach > req.detourKm ? got.reach : 0, suggestNights: Math.max(own.length, nightsFor(total, req.maxMin), req.nights ? 0 : got.chosen.length), lack: got.lack, fix });
  }
  // 「宿に着く時刻」より遅く宿に着く日。船で夜を越す日は数えない
  const lateDays = p => p.req.arrive ? p.days.filter(d => d.night && !d.ship && d.arriveClock > p.req.arrive + 5) : [];
  // 宿を変えたあとも引き継ぐもの
  const rest = p => ({ far: p.far, cands: p.cands, total: p.total, widened: p.widened, baseLegs: p.baseLegs, baseRoutes: p.baseRoutes, suggestNights: p.suggestNights, dayOk: p.dayOk, lack: p.lack, fix: p.fix });

  async function swap(p, i, spot, data) {
    let c = p.chosen[i].fixed ? p.chosen[i] : p.cands.filter(x => x.spot.id === spot.id).sort((a, b) => Math.abs(a.t - p.chosen[i].t) - Math.abs(b.t - p.chosen[i].t))[0];
    if (!c) {
      const all = along(p.baseLegs, [spot], 150).sort((a, b) => Math.abs(a.t - p.chosen[i].t) - Math.abs(b.t - p.chosen[i].t));
      c = all[0] || { spot, leg: p.chosen[i].leg, t: p.chosen[i].t, off: 0 };
      c.cost = 0;
    }
    const chosen = p.chosen.slice(); chosen[i] = c;
    chosen.sort((a, b) => a.leg - b.leg || a.t - b.t);
    const q = await finalize(p.req, chosen, data);
    return Object.assign(q, rest(p));
  }

  /* 経由地を足したり外したりしたときの作り直し。選んである宿は、無理がなければそのまま使う。
     legs（宿ごとの「何番目の区間で泊まるか」）を渡すと、宿の順番を必ずその通りにする。 */
  async function revise(old, req, data, legs) {
    const same = (l, c) => l.filter(x => x.fixed && x.spot.id === c.spot.id), own = (p, c) => c.fixed && same(p.chosen, c)[same(old.chosen, c).indexOf(c)]; // 目的地での宿泊は、新しい並びの位置に合わせる
    if (legs) {
      const p = await plan({ ...req, nights: old.chosen.length || -1 }, data); if (p.error) return p;
      let end = 0; const ends = p.baseLegs.map(l => end += l.min);
      const kept = old.chosen.map((c, i) => { const o = own(p, c); if (o) return o; const f = c.t / old.total, x = along(p.baseLegs, [c.spot], 60).filter(a => a.leg === legs[i]).sort((a, b) => Math.abs(a.t / p.total - f) - Math.abs(b.t / p.total - f))[0]; return { ...(x || { spot: c.spot, leg: legs[i], t: ends[legs[i]], off: 0 }), cost: 0 }; });
      return Object.assign(await finalize(req, kept, data), rest(p), { lack: false, fix: [] });
    }
    const p = await plan(req, data);
    if (p.error || p.chosen.length !== old.chosen.length) return p;
    if (p.chosen.every((c, i) => c.spot.id === old.chosen[i].spot.id)) return p;
    const kept = old.chosen.map(c => own(p, c) || along(p.baseLegs, [c.spot], 60).sort((a, b) => Math.abs(a.t / p.total - c.t / old.total) - Math.abs(b.t / p.total - c.t / old.total))[0]);
    if (kept.some(c => !c)) return p;
    kept.forEach(c => { c.cost = 0; }); kept.sort((a, b) => a.leg - b.leg || a.t - b.t);
    const q = await finalize(req, kept, data), worst = x => Math.max(...x.days.map(d => d.min));
    if (worst(q) > req.maxMin * 1.05 && worst(q) > worst(p)) return p;
    return Object.assign(q, rest(p));
  }

  // 橋のない島。その島へ行く旅でなければ、近くを通っても勧めない [南, 北, 西, 東]
  const ISLES = [[37.78, 38.36, 138.2, 138.6], [34.42, 34.58, 133.97, 134.38], [35.98, 36.4, 132.9, 133.4], [33.7, 33.9, 129.6, 129.83], [34.05, 34.75, 129.1, 129.55], [45.05, 45.5, 140.9, 141.35], [42, 42.3, 139.3, 139.6], [32, 34.82, 139.05, 139.9], [30, 30.9, 130.3, 131.1], [32.5, 33.05, 128.55, 129.2], [34.36, 34.41, 133.74, 133.81], [33.95, 34.03, 131.68, 131.74], [38.27, 38.32, 141.54, 141.6]];
  const overSea = (s, dests) => ISLES.some(([a, b, c, d]) => { const on = p => p.lat > a && p.lat < b && p.lon > c && p.lon < d; return on(s) && !dests.some(on); });

  /* 時間の余る日に寄れる名所。宿には16時半、帰りは18時までに着くとして、寄り道の移動と見学60分が収まるものを日ごとに選ぶ。
     戻り値は [{ day, free(分), list: [{ spot, extra(分), at(目的地の並びの何番目に入れるか) }] }] */
  function spare(p, sights, max) {
    let before = 0; const out = [];
    p.days.forEach(d => {
      const n0 = before; before += d.stops.filter(s => s.role === 'dest').length;
      const free = (d.night ? 990 : 1080) - d.arriveClock - (d.arriveClock <= NOON && p.req.departMin < NOON ? LUNCH : 0); /* 正午前に着く日は、昼食の分を除く */ if ((!d.night && d.last.role !== 'goal') || free < 100 || d.min > p.req.maxMin) return;
      const room = Math.min(free - 60, 100, p.req.maxMin - d.min); if (room >= 15) out.push({ day: d.index, free, room, n0, d, list: [] });
    });
    if (!out.length) return out;
    // 自宅の近くはいつでも行けるので、遠い旅ほど広く除く（8〜40km）
    const { start, dests } = p.req, near = Math.max(8, Math.min(40, Math.max(...dests.map(d => km(start.lat, start.lon, d.lat, d.lon))) / 4)), found = new Map();
    const pool = sights.filter(s => km(start.lat, start.lon, s.lat, s.lon) > near && !dests.some(d => km(d.lat, d.lon, s.lat, s.lon) < .7) && !overSea(s, dests));
    // 寄り道の時間は、道路から離れた距離を往復で時速40km、曲がり道の分を1.35倍、乗り降りに5分とみる
    out.forEach(o => along(o.d.legs, pool, (o.room - 5) / 4.05).forEach(c => {
      const extra = 5 + c.off * 4.05, l = found.get(c.spot) || found.set(c.spot, []).get(c.spot), was = l.find(x => x.o === o), at = o.n0 + o.d.stops.slice(0, c.leg).filter(s => s.role === 'dest').length;
      if (!was) l.push({ o, spot: c.spot, extra, at }); else if (extra < was.extra) Object.assign(was, { extra, at });
    }));
    const ranked = [...found].map(([s, l]) => { const least = Math.min(...l.map(f => f.extra)); return { score: Math.log(s.fame) * 10 - least * .25, fit: l.filter(f => f.extra < least + 8) }; });
    // 有名で寄りやすいものから、候補の少ない日へ配る。同じ種類と、すぐ隣どうしは続けない
    ranked.sort((a, b) => b.score - a.score).forEach(({ fit }) => {
      const f = fit.filter(f => f.o.list.length < max && f.o.list.filter(x => x.spot.kind === f.spot.kind).length < 2 && !f.o.list.some(x => km(x.spot.lat, x.spot.lon, f.spot.lat, f.spot.lon) < 1.5)).sort((a, b) => a.o.list.length - b.o.list.length || a.extra - b.extra)[0];
      if (f) f.o.list.push({ spot: f.spot, extra: f.extra, at: f.at });
    });
    return out.filter(o => o.list.length);
  }

  window.Planner = { lateDays, keep, drop, kept, bathKm, lodge, sleeps, shut, overSea, spare, season, SNOW, km, plan, swap, revise, alternatives, nearest, route, altRoutes, wayKey, wayAt, hillAt, along, simulateDay, openAt };
})();
