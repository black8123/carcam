/* 画面と保存を担当するファイル。計算は planner.js、スポットは data/spots.js。 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), P = window.Planner;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
  const RV_RULE = '車中泊できる有料施設。予約と料金は公式で確認。';
  const KINDS = {
    // RVパークは受け入れ台数で分ける。境目を変えるときは tools/build_rv.py の tier も直す
    rv1: { n: 'RVパーク 第一規模', s: '第一（5台以上）', r: 9, rule: RV_RULE },
    rv2: { n: 'RVパーク 第二規模', s: '第二（2〜4台）', r: 7, rule: RV_RULE },
    rv3: { n: 'RVパーク 第三規模', s: '第三（1台）', r: 5, rule: RV_RULE },
    rv0: { n: 'RVパーク 規模不明', s: '規模不明', r: 6, rule: RV_RULE },
    conv: { n: 'RVパーク（コンビニ）', s: 'コンビニ', rule: 'コンビニの駐車場。1泊2,500〜3,000円。1日1台、予約必須（カード払いのみ）。チェックイン15〜22時、チェックアウト10時まで。電源でのEV充電の可否は要確認。' },
    auto: { n: 'オートキャンプ場', rule: '車を横付けできる区画があるキャンプ場。営業期間と予約を確認。' },
    camp: { n: 'キャンプ場', rule: '車の乗り入れや車中泊の可否は施設ごとに違うため、予約時に確認。' },
    other: { n: 'その他の車中泊できる場所', s: 'その他', rule: '' },
    hotel: { n: '有名・高級ホテル', s: 'ホテル', rule: '' },
    parking: { n: '駐車場（自分で追加）', rule: '自分で追加した場所。' }, // 今は選べない。以前に追加した場所があるときだけ使う
    pk: { n: '駐車場', rule: '' }, // 主要な駐車場（data/parking.js）。泊まる場所には入れない
    michi: { n: '道の駅', rule: '' },
    sapa: { n: 'SA・PA', rule: '高速道路の休憩施設。仮眠のみ。' },
    subaru: { n: 'スバルのお店', rule: '' }, // 宿の候補には入れず、地図と一覧だけに出す
    // 観光名所の区分。k は data/sights.js の種類
    v1: { n: '自然・景勝地', k: '景勝地 滝 岬 峡谷 湖 砂丘 海岸 洞窟 湿原 高原', rule: '' },
    v2: { n: '世界遺産', k: '世界遺産', rule: '' },
    v3: { n: '城・史跡・町並み', k: '城 史跡 古い町並み', rule: '' },
    v4: { n: '神社・寺', k: '神社 寺', rule: '' },
    v5: { n: '温泉地', k: '温泉', rule: '' },
    v6: { n: '美術館・博物館', k: '美術館 博物館', rule: '' },
    v7: { n: '動物園・水族館・遊園地', k: '動物園 水族館 遊園地', rule: '' },
    v8: { n: '展望塔・橋・公園', k: '展望塔 橋 公園 名所', rule: '' }
  };
  const SEES = Object.keys(KINDS).filter(k => KINDS[k].k), isSee = k => SEES.includes(k);
  const RVS = ['rv1', 'rv2', 'rv3', 'rv0'], isRv = k => RVS.includes(k);
  const color = k => getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim();
  Object.keys(KINDS).forEach(k => KINDS[k].c = color(isRv(k) ? 'rv' : isSee(k) ? 'sight' : k));
  // 規模で分ける前に保存した種類 rv を読み替える
  const newKinds = l => [...new Set(l.flatMap(k => k === 'rv' ? [...RVS, 'conv'] : KINDS[k] ? [k] : []))];
  const newKind = s => s.kind === 'rv' ? { ...s, kind: /^lw/.test(s.id) ? 'conv' : 'rv0' } : s;
  const DAYC = ['#125a43', '#b4470a', '#1b5fc1', '#8b2fa0', '#7a5d00', '#0a7285', '#a3264f', '#4a5560'];
  // WLTC航続は SUBARU 公式諸元表(2026.04)、電池の総電力量は 74.7kWh
  // 現行最上位の ET-HS（AWD）で計算する。オプションの20インチホイール装着車は 627km。
  const GRADE = { name: 'ET-HS（AWD）', range: 690 };
  const BATT = 74.7;
  // よく使う目的地。地名検索は住所中心なので、観光地はここで補う。
  const PLACES = [['知床（ウトロ）', 44.073, 144.995], ['富良野', 43.342, 142.383], ['函館', 41.769, 140.729], ['奥入瀬渓流', 40.53, 140.97], ['角館', 39.599, 140.562], ['銀山温泉', 38.570, 140.530], ['松島', 38.369, 141.063], ['会津若松', 37.495, 139.930], ['日光東照宮', 36.758, 139.599], ['草津温泉', 36.623, 138.597], ['軽井沢', 36.348, 138.635], ['上高地（沢渡駐車場）', 36.168, 137.675], ['白川郷', 36.258, 136.906], ['飛騨高山', 36.141, 137.259], ['能登（輪島）', 37.391, 136.899], ['金沢', 36.561, 136.656], ['河口湖', 35.510, 138.760], ['伊豆・下田', 34.679, 138.945], ['浜名湖', 34.72, 137.60], ['伊勢神宮', 34.455, 136.725], ['熊野本宮大社', 33.840, 135.774], ['白浜', 33.682, 135.348], ['京都', 35.011, 135.768], ['奈良公園', 34.685, 135.843], ['天橋立', 35.570, 135.192], ['城崎温泉', 35.626, 134.812], ['鳥取砂丘', 35.540, 134.229], ['出雲大社', 35.400, 132.685], ['しまなみ海道（尾道）', 34.409, 133.205], ['しまなみ海道（今治）', 34.066, 132.998], ['宮島口', 34.312, 132.303], ['角島大橋', 34.352, 130.890], ['道後温泉', 33.852, 132.786], ['四万十（中村）', 32.991, 132.934], ['高知・桂浜', 33.497, 133.575], ['祖谷のかずら橋', 33.875, 133.835], ['別府', 33.279, 131.500], ['阿蘇', 32.948, 131.120], ['高千穂峡', 32.702, 131.301], ['屋久島行きフェリー乗り場（鹿児島港）', 31.594, 130.563], ['指宿', 31.236, 130.643]].map(a => ({ name: a[0], lat: a[1], lon: a[2], sub: '観光地' }));

  /* ---- 保存 ---- */
  // 保存先の名前は旧名（泊まりみち）のまま。変えると保存した旅やキーが読めなくなる
  const KEY = 'tomarimichi.v1';
  const defaults = { butler: 'b', butlerOn: true, favs: [], custom: [], plans: [], car: { season: true, real: 75, startSoc: 100, reserve: 20, chargeKw: 50, acHours: 9, acKw: 0.7, wx: true }, road: { name: '', tel: '' }, cost: { min: 50, home: 31, yen: {} } };
  const readSaved = t => JSON.parse(String(t).replace(/"stay":90(?=[,}])/g, '"stay":120')); // 滞在の「1時間30分」はやめたので、前に選んだ所は2時間に読み替える
  const roadTel = v => { const t = String(v || '').normalize('NFKC').replace(/[ー−‐―]/g, '-').trim(); return /^[#\d][\d-]{2,18}$/.test(t) ? t : ''; };
  let store = structuredClone(defaults);
  try { const s = readSaved(localStorage.getItem(KEY)); if (s) store = clean(s); } catch (e) { console.error(e); try { const t = localStorage.getItem(KEY); if (t) localStorage.setItem(KEY + '.bad', t); } catch (x) { /* 控えも残せない */ } } // 読めないときは初期値で始め、元の中身は別の名前で残す
  function clean(s) {
    const pt = o => o && typeof o.name === 'string' && Number.isFinite(o.lat) && Number.isFinite(o.lon);
    const car = { ...defaults.car };
    if (s.car) { car.season = s.car.season !== false; car.wx = s.car.wx !== false; ['real', 'startSoc', 'reserve', 'chargeKw', 'acHours', 'acKw'].forEach(k => { if (Number.isFinite(s.car[k])) car[k] = s.car[k]; }); }
    const cost = structuredClone(defaults.cost), sc = s.cost || {}, yen = v => Number.isFinite(v) && v >= 0 && v < 1e7;
    if (yen(sc.min)) cost.min = sc.min; if (yen(sc.home)) cost.home = sc.home; Object.entries(sc.yen || {}).forEach(([k, v]) => { if (yen(v)) cost.yen[k] = v; });
    return {
      butler: s.butlerOn !== undefined && ['a', 'b', 'c'].includes(s.butler) ? s.butler : 'b', butlerOn: typeof s.butlerOn === 'boolean' ? s.butlerOn : s.butler !== 'off', // 絵を足したとき、前の版の控えは新しい絵に替える
      road: { name: s.road && typeof s.road.name === 'string' ? s.road.name.slice(0, 30) : '', tel: s.road ? roadTel(s.road.tel) : '' },
      cost,
      favs: (Array.isArray(s.favs) ? s.favs : []).filter(x => typeof x === 'string'),
      custom: (Array.isArray(s.custom) ? s.custom : []).filter(Boolean).map(newKind).filter(o => pt(o) && KINDS[o.kind] && typeof o.id === 'string'),
      plans: (Array.isArray(s.plans) ? s.plans : []).filter(o => o && o.req && pt(o.req.start) && Array.isArray(o.req.dests) && o.req.dests.every(pt) && Array.isArray(o.spots))
        .map((o, i) => ({ ...o, id: typeof o.id === 'string' ? o.id : 'p' + Date.now() + '-' + i, req: { ...o.req, kinds: newKinds(Array.isArray(o.req.kinds) ? o.req.kinds : []) }, spots: o.spots.map(x => x && x.spot ? { ...x, spot: newKind(x.spot) } : x) })),
      car
    };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); return true; } catch (e) { alert('このブラウザには保存できませんでした。空き容量やプライベートモードの設定を確認してください。'); return false; } }

  /* ---- データ ---- */
  const D = window.OSM_DATA;
  const RV = window.RVPARKS || { spots: [], old: {}, stop: [] };
  // 手で足したキャンプ場（data/camps.js）。OpenStreetMap に後から同じ名前で登録されたら、そちらを使う
  const CAMPS = window.CAMPS || { spots: [], guide: {}, rename: {} }, osmCamps = D.spots.filter(a => a[1] === 'auto' || a[1] === 'camp'), addCamps = CAMPS.spots.filter(c => !osmCamps.some(a => a[2] === c[2] && Math.abs(a[4] - c[4]) < .03 && Math.abs(a[5] - c[5]) < .03));
  const base = D.spots.filter(a => !RV.stop.includes(a[0])).map(a => { const r = CAMPS.rename[a[0]]; return r ? [a[0], r[1], r[0], ...a.slice(3)] : a; }).concat((window.LAWSON || { spots: [] }).spots, RV.spots, (window.OTHERS || { spots: [] }).spots, (window.HOTELS || { spots: [] }).spots, addCamps).map(a => ({ id: a[0], kind: a[1], name: a[2], pref: a[3], lat: a[4], lon: a[5], f: a[6], url: a[7], tel: a[8], cap: a[9] || '', about: !!a[10], open: a[11], note: a[12] })); // open: 開いている月。手で足したキャンプ場だけにある
  base.forEach(s => { const m = (CAMPS.season || {})[s.id], u = (CAMPS.site || {})[s.id]; if (m) s.open = m; if (u) { s.url = u; if (window.SITES) window.SITES[s.id] = u; } }); // 公式サイトで確かめた営業月とサイト
  // 定休日。「水曜・木曜休み」「土曜だけ」の一言から、休みの曜日を読む
  base.forEach(s => { const w = (CAMPS.week || {})[s.id]; if (w) s.cap = [s.cap, w].filter(Boolean).join('・'); const only = /([日月火水木金土])曜だけ/.exec(s.cap), m = /((?:[日月火水木金土]曜・?)+)(?:定休|休み)/.exec(s.cap), n = [...'日月火水木金土']; if (only) s.wk = n.map((x, i) => i).filter(i => n[i] !== only[1]); else if (m) s.wk = n.map((x, i) => i).filter(i => m[1].includes(n[i] + '曜')); });
  base.forEach(s => { if (s.kind === 'rv') { const o = RV.old[s.id]; s.kind = 'rv' + (o ? o[0] : 0); if (o) { s.cap = o[1]; s.url = o[2]; if (window.SITES) window.SITES[s.id] = o[2]; } } });
  base.forEach(s => { const c = (window.RVEV || {})[s.id]; if (c) s.chg = c[0]; }); // 充電器があると確かめたRVパーク（data/rvev.js）
  const data = {
    onsen: D.onsen.filter(a => !/廃業|閉店|閉館|閉鎖|休業|休館|病院|小学校/.test(a[0]) && !/^堺浜楽天温泉/.test(a[0]) && !(/福祉|老福|介護|(?<!寿)老人|高齢者|ライフケア/.test(a[0]) && !/温泉|の湯/.test(a[0]))).map(a => ({ name: a[0], lat: a[1], lon: a[2] })),
    ev: D.ev.map((a, i) => ({ id: 'e' + i, name: a[0], lat: a[1], lon: a[2], type: a[3], kw: a[4] })).filter(e => e.type !== 'tesla'), // テスラ専用は使えないので出さない
    restSpots: base.filter(s => s.kind === 'michi' || s.kind === 'sapa'), spots: base
  };
  // 充電スポットを足す（data/chargers.js）。同じ場所がすでにあれば、種類や公式の内容だけを補う
  (window.CHARGERS || []).forEach((a, i) => {
    if (a[3] === 'tesla') return;
    const e = { id: 'x' + i, name: a[0], lat: a[1], lon: a[2], type: a[3], kw: a[4], src: a[5], year: a[6], info: a[7] || '', url: a[8] || '' }, r = e.src === 'a' ? .4 : .15;
    const o = data.ev.find(o => Math.abs(o.lat - e.lat) < .005 && Math.abs(o.lon - e.lon) < .005 && P.km(o.lat, o.lon, e.lat, e.lon) < r && (o.type === e.type || o.type === 'unknown' || e.type === 'unknown'));
    if (!o) return void data.ev.push(e);
    if (/名称未登録/.test(o.name)) o.name = e.name;
    if (o.type === 'unknown' && e.type !== 'unknown') Object.assign(o, { type: e.type, kw: e.kw, src: e.src, year: e.year });
    if (e.info) Object.assign(o, { name: e.name, info: e.info, url: e.url, src: e.src });
  });
  // 充電網の公式一覧（data/emp.js）。ほかの資料の同じ場所は、こちらに置き換える
  const EMP = window.EMP || { at: '', hours: [], list: [] }, near = new Map(), cell = (a, b) => Math.floor(a * 100) + ',' + Math.floor(b * 100), mix = t => t.split(' ').map(x => x.replace('x', 'kW×')).join('・');
  const emp = EMP.list.map((a, i) => ({ id: 'p' + i, name: a[0], lat: a[1], lon: a[2], type: a[4] ? 'chademo' : 'ac', kw: a[3] || parseFloat(a[5]), quick: a[4], slow: a[5], hours: EMP.hours[a[6]] || '', rough: !!(a[7] & 1), hw: !!(a[7] & 2), dl: !!(a[7] & 4), src: 'p' }));
  // 位置がおおよその充電器は、本人が地図で直せる。直した位置はこの端末に覚える（{ 名前: [緯度, 経度] }）
  const EVFIX = 'carcam.evfix'; let evFix = {}; try { evFix = JSON.parse(localStorage.getItem(EVFIX)) || {}; } catch (e) { /* 直していない */ }
  function putFix(e) { const f = Object.hasOwn(evFix, e.name) && evFix[e.name]; if (!e.base) { if (!f || !e.rough) return; e.base = [e.lat, e.lon]; } const on = Array.isArray(f) && Number.isFinite(f[0]) && Number.isFinite(f[1]) && P.km(f[0], f[1], ...e.base) < 20; [e.lat, e.lon] = on ? f : e.base; e.fixed = on; e.rough = !on; }
  emp.forEach(putFix);
  emp.forEach(e => { const k = cell(e.lat, e.lon); if (!near.has(k)) near.set(k, []); near.get(k).push(e); });
  data.ev = data.ev.filter(o => {
    let hit = null; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) (near.get(cell(o.lat + i / 100, o.lon + j / 100)) || []).forEach(e => { if (P.km(o.lat, o.lon, e.lat, e.lon) < (o.src === 'a' || o.src === 'm' || e.rough ? .4 : .2) && !(o.type === 'chademo' && e.type === 'ac')) hit = hit && hit.type === 'chademo' ? hit : e; });
    if (hit && o.src === 'a') Object.assign(hit, { url: o.url, info: o.info }); return !hit;
  }).concat(emp);
  // スバル以外の自動車ディーラー。公式一覧は分類（dl）で、ほかの資料は名前で見分ける
  const DEALER = /日産|トヨタ|トヨペット|ネッツ|カローラ|レクサス|ホンダ|Honda|三菱自動車|スズキ|マツダ|ダイハツ|BMW|メルセデス|ベンツ|アウディ|Audi|ポルシェ|Porsche|フォルクスワーゲン|Volkswagen|ボルボ|Volvo|BYD|ヒョンデ|Hyundai|ジャガー|プジョー|Jeep/i;
  data.ev.forEach(e => { if (e.src !== 'p' && e.src !== 'm') e.dl = DEALER.test(e.name); });
  // スバルのお店（data/subaru.js）。充電器があると発表された店は、充電器としても使う
  const SUB = (window.SUBARU || { list: [] }).list.map(a => ({ id: 'sb:' + a[0] + '|' + a[2], kind: 'subaru', sub: 'スバルのお店', name: a[0], pref: a[1], lat: a[2], lon: a[3], url: a[4], qc: a[5], hours: a[6], memo2: a[7], from: a[8], rough: a[9] === 1, osm: a[9] === 2, cap: a[5] ? '急速充電' + (a[5] > 0 ? ' ' + a[5] + 'kW' : 'あり') : '' }));
  data.ev = data.ev.concat(SUB.filter(s => s.qc).map(s => ({ id: 'q' + s.id, name: s.name, lat: s.lat, lon: s.lon, type: 'chademo', sb: true, kw: Math.max(s.qc, 0), hours: s.hours, src: 'a', info: (s.hours ? '利用時間 ' + s.hours + '。' : '') + s.memo2 + (s.rough ? '位置はおおよそです。' : ''), url: s.from })));
  // 「スバル以外のディーラーを除く」の間は、地図にも旅程の充電にも出さない
  const evAll = data.ev, evMine = evAll.filter(e => !e.dl);
  Object.defineProperty(data, 'ev', { get: () => evIn('evdl').checked ? evMine : evAll });
  // 観光名所。宿の候補には混ぜず、「スポット検索」だけに出す
  const seeOf = {}; SEES.forEach(v => KINDS[v].k.split(' ').forEach(k => { seeOf[k] = v; }));
  const places = (window.SIGHTS || []).map((a, i) => ({ id: 's:' + a[0] + '|' + a[2], sight: i, kind: seeOf[a[1]] || 'v8', sub: a[1], wh: a[6] === 1, name: a[0], pref: a[5] || '', lat: a[2], lon: a[3] })).concat(SUB); // 名所の番号（sight）は並び順なので、お店は後ろに足す
  // 主要な駐車場。big 50台以上、pub 公営、by 名所から500m以内
  const PARKING = window.PARKING || { at: '', list: [] };
  const parks = PARKING.list.map(([name, lat, lon, cap, fee, m, h, top, form], i) => ({ id: 'pk:' + name + '|' + lat, pk: i, kind: 'pk', sub: '駐車場', name, lat, lon, m, fee, big: !!(m & 1), cap: [cap && cap.toLocaleString() + '台', ['', '無料', '有料'][fee]].filter(Boolean).join('・'), hours: h === 1 ? '24時間' : h || '', top, form: ['', '立体駐車場', '地下駐車場', '屋上駐車場'][form || 0] }));
  const byId = new Map();
  function refreshSpots() { data.spots = base.concat(store.custom); byId.clear(); data.spots.concat(places, parks).forEach(s => byId.set(s.id, s)); }
  refreshSpots();
  const usable = l => l.filter(k => k !== 'parking' || store.custom.some(s => s.kind === k));

  /* ---- 地図 ---- */
  const map = L.map('map', { preferCanvas: true, minZoom: 5, maxZoom: 18, zoomControl: false }).setView(window.HOME ? [HOME.lat, HOME.lon] : [36.6, 138.2], window.HOME ? 8 : 6);
  if (window.PHONE) L.control.zoom({ position: 'topright' }).addTo(map); // ＋−ボタンはスマホ版だけ（本人の希望）。PC版はホイールで拡大・縮小する
  L.control.scale({ imperial: false }).addTo(map);
  const useMap = Basemap.attach(map);
  // 地図の種類の切り替えは、いまの種類だけを出してたたむ。押すと開き、選ぶか外を押すとたたむ（本人の希望）
  { const sw = $('map').querySelector('.mapswitch'), fold = on => { sw.classList.toggle('shut', on); sw.querySelectorAll('button').forEach(b => b.getAttribute('aria-pressed') === 'true' ? b.setAttribute('aria-expanded', String(!on)) : b.removeAttribute('aria-expanded')); }; fold(true);
    sw.addEventListener('click', e => { if (sw.classList.contains('shut')) { e.stopPropagation(); fold(false); } }, true); sw.addEventListener('click', e => { if (e.target.closest('button')) fold(true); });
    document.addEventListener('pointerdown', e => { if (!sw.contains(e.target)) fold(true); }, true); sw.addEventListener('keydown', e => { if (e.key === 'Escape') fold(true); }); }
  // いまいる場所を地図に出すボタン。文字は付けない（本人の希望）。出発地は、吹き出しの「出発地にする」を押したときだけ変える
  { const me = L.control({ position: 'topleft' }); let dot = null;
    const find = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { timeout: 15000, maximumAge: 60000 }) : no(new Error('none')));
    const box = p => { const d = document.createElement('div'); d.innerHTML = dress('<h3>いまいる場所</h3><div class="actions"><button type="button">出発地にする</button></div>', { c: '#1a62c4', n: '現在地' });
      d.querySelector('.actions button').onclick = () => { const r = v => Math.round(v * 1000) / 1000; setStart({ name: '現在地', lat: r(p.lat), lon: r(p.lon), point: true, here: true }); map.closePopup(); document.dispatchEvent(new Event('carcam:here')); }; return d; };
    me.onAdd = () => { const b = L.DomUtil.create('button', 'mebtn'); b.type = 'button'; b.title = 'いまいる場所を表示'; b.setAttribute('aria-label', b.title); b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>'; L.DomEvent.disableClickPropagation(b);
      b.onclick = async () => { b.disabled = true; try { const p = await find(); if (dot) dot.remove(); dot = L.circleMarker([p.lat, p.lon], { radius: 8, weight: 3, color: '#fff', fillColor: '#1a73e8', fillOpacity: 1 }).bindTooltip('いまいる場所').bindPopup(box(p), { minWidth: 230 }).addTo(map); const go = () => map.setView([p.lat, p.lon], Math.max(map.getZoom(), 13), { animate: false }); go(); dot.openPopup(); setTimeout(go, 200); /* スマホ版は下の画面がたたまれてから、真ん中に置き直す */ }
        catch (e) { alert(e && e.code === 1 ? `現在地の利用が許可されていません。${window.PHONE ? 'スマホ' : 'ブラウザ'}の設定で許可してください。` : '現在地が分かりませんでした。もう一度お試しください。'); } finally { b.disabled = false; } }; return b; };
    me.addTo(map); }
  const spotLayer = L.layerGroup().addTo(map), evLayer = L.layerGroup(), planLayer = L.layerGroup().addTo(map);

  const kindDot = k => `<i class="dot ${k}" style="--c:${KINDS[k].c}"></i>`;
  // 開いている月を「4〜11月」の形にする。年をまたぐ営業は「5〜2月」
  const openText = l => { if (l.length === 12) return '通年営業'; const a = l.find(m => !l.includes(m === 1 ? 12 : m - 1)), b = l.find(m => !l.includes(m === 12 ? 1 : m + 1)); return a === b ? a + '月だけ' : a + '〜' + b + '月'; };
  // 一覧では、色の●で分かる種類の名前は出さない（本人の希望）。観光名所は●が同じ色なので出す
  const listText = s => isSee(s.kind) ? kindText(s) : kindText(s).slice((s.sub || KINDS[s.kind].n).length).replace(/^・/, '');
  const kindText = s => (s.sub || KINDS[s.kind].n) + (s.wh && s.sub !== '世界遺産' ? '・世界遺産' : '') + (s.cap ? '・' + s.cap : '') + (s.chg ? '・充電器あり' : '') + (s.open && s.open.length && !/月|夏/.test(s.cap) ? '・' + openText(s.open) : '');
  // 種類のチェック欄。RVパークは規模もコンビニも1つの枠にまとめる
  // 帯の右端の「すべて」。押すと全部選び、全部選んであるときは全部外す
  const ALLBTN = '<button type="button" class="fall" data-all>すべて</button>', allOf = fs => [...fs.querySelectorAll('input[type=checkbox]:not([value=evdl]):not([value=rvev])')], allOn = fs => { const l = allOf(fs); return l.length > 0 && l.every(x => x.checked); };
  // 押したボタンのある枠の中だけを、まとめて選ぶ・外す
  const pickAll = e => { const b = e.target.closest('[data-all]'); if (b) { const fs = b.closest('fieldset'), on = !allOn(fs); allOf(fs).forEach(x => { x.checked = on; }); } return !!b; };
  // 最初は何も選んでいない。on は、描き直しても残す選択
  // 線の絵。帯の頭、吹き出しのボタン、泊まる場所の種類に付ける
  const line = d => `<svg class="lead" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const KINDPIC = { rv: '<path d="M5 17H3V6h11l4 5.5h3V17h-2M9.5 17H15M3 11.5h15"/><circle cx="7.2" cy="17.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/>', conv: '<path d="M4.5 10v10h15V10M3 10l2-6h14l2 6zM9.5 20v-6h5v6"/>', auto: '<path d="M4 17v-5l2.5-6h11L20 12v5zM4 12h16M7 17v2.5M17 17v2.5M7.5 14.5h.01M16.5 14.5h.01"/>', camp: '<path d="M10.5 3L21 20H3L13.5 3M12 12l-4.5 8M12 12l4.5 8"/>', michi: '<path d="M8 4L4 20M16 4l4 16M12 4v3M12 10.5v3M12 17v3"/>', sapa: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M10 16.5V8h2.8a2.6 2.6 0 0 1 0 5.2H10"/>', other: '<path d="M20 14.5A8.2 8.2 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', hotel: '<path d="M3 19V6M3 15.5h18V19M21 15.5V13a3 3 0 0 0-3-3h-7v5.5M7 11.5h.01"/>', subaru: '<path d="M20.5 7.5a5 5 0 0 1-6.7 5.7L7 20a2.1 2.1 0 0 1-3-3l6.8-6.8a5 5 0 0 1 5.7-6.7L13.5 6.5l.5 3.5 3.5.5z"/>' };
  const kindChecks = (l, on) => {
    const one = k => `<label class="pick" style="--c:${KINDS[k].c}"><input type="checkbox" value="${k}" ${on.includes(k) ? 'checked' : ''}>${kindDot(k)}${KINDPIC[k] ? line(KINDPIC[k]) : ''}${KINDS[k].s || KINDS[k].n}</label>`;
    if (l === SEES) return l.map(one).join('');
    // RVパークの規模はつまみで選ぶ。実際の選択は隠したチェックに持たせ、ほかの種類と同じに扱う
    return `<div class="kgroup" role="group" aria-label="RVパーク"><p class="rvtop">${line(KINDPIC.rv)}<b>RVパーク</b><span aria-live="polite"></span></p><div class="rvbody"><div class="rvslide"><div class="rvticks" aria-hidden="true">${['なし', '5', '2', '1', '不明'].map((n, i) => `<span data-lv="${i}">${i ? kindDot(RVS[i - 1]) : ''}${n}</span>`).join('')}</div><input type="range" class="rvrange" min="0" max="4" step="1" value="0" aria-label="RVパークの規模"></div>${one('conv')}<label class="sw" title="同じ施設の中か、隣の道の駅に、EVの充電器があると確かめた所だけにする"><span>充電器があるRVパークだけ</span><input type="checkbox" role="switch" value="rvev" ${on.includes('rvev') ? 'checked' : ''}></label></div><details class="note rvnote"><summary>RVパークの説明</summary>規模は、公式ページで確かめた受け入れ台数で分けています。収録は近畿・東海が中心の一部です。最新の全件は<a href="https://www.kurumatabi.com/rvpark/list.php" target="_blank" rel="noopener">くるま旅の公式一覧</a>で確認できます。載っていない場所は、地図を${window.PHONE ? '長押し' : '右クリック'}して「スポットとして登録」を選ぶと加えられます。</details><div hidden>${RVS.map(one).join('')}</div></div>` + usable(l.filter(k => !isRv(k) && k !== 'conv')).map(one).join('');
  };
  const RVTEXT = ['出さない', '5台以上の所', '2台以上の所', '1台の所も含む', '規模不明も含む'];
  // 選択をつまみの位置と説明に写す。前に保存した旅程の「第二だけ」のような選び方は、区分の名前で示す
  const rvCount = () => document.querySelectorAll('.kgroup').forEach(g => { const has = RVS.map(k => g.querySelector(`[value=${k}]`).checked), lv = has.lastIndexOf(true) + 1, r = g.querySelector('.rvrange'), text = has.slice(0, lv).every(Boolean) ? RVTEXT[lv] : RVS.filter((k, i) => has[i]).map(k => KINDS[k].s.split('（')[0]).join('・') + 'だけ'; r.value = lv; r.setAttribute('aria-valuetext', text); g.querySelector('.rvtop span').textContent = text; const sl = g.querySelector('.rvslide'); sl.style.setProperty('--lv', lv); sl.title = 'RVパーク: ' + text; sl.querySelectorAll('[data-lv]').forEach((x, i) => { x.className = i === lv ? 'now' : i && i < lv && has[i - 1] ? 'in' : ''; }); });
  const rvSet = (g, lv) => { RVS.forEach((k, i) => { g.querySelector(`[value=${k}]`).checked = i < lv; }); rvCount(); };
  // 「充電器があるRVパークだけ」。RVパークを何も選んでいなければ、全部の規模を選んでから絞る
  const rvEv = () => $('kindChecks').querySelector('[value=rvev]').checked, noChg = s => !s.chg && (isRv(s.kind) || s.kind === 'conv');
  document.addEventListener('input', e => { const g = e.target.value === 'rvev' && e.target.checked && e.target.closest('.kgroup'), c = g && g.querySelector('[value=conv]'); if (g && !c.checked && !RVS.some(k => g.querySelector(`[value=${k}]`).checked)) { rvSet(g, 4); c.checked = true; } });
  document.addEventListener('input', e => { if (e.target.matches('.kgroup .rvrange')) rvSet(e.target.closest('.kgroup'), +e.target.value); });
  document.addEventListener('click', e => { const s = e.target.closest('.kgroup [data-lv]'); if (s) { const g = s.closest('.kgroup'); rvSet(g, +s.dataset.lv); g.querySelector('.rvrange').dispatchEvent(new Event('change', { bubbles: true })); } });
  // 充電器の出力もつまみで選ぶ。選択は隠したチェックに持たせるので、「すべて選ぶ」や次に開いたときの復元はほかの種類と同じに働く
  const EVS = ['ev150', 'ev90', 'ev50', 'ev30', 'ev0'], EVTEXT = ['出さない', '150kW以上', '90kW以上', '50kW以上', '出力が分かる急速の全部', '種類や出力が不明の所も含む'];
  const evKind = e => e.type === 'ac' ? 'evac' : e.type !== 'chademo' || !e.kw ? 'ev0' : e.kw >= 150 ? 'ev150' : e.kw >= 90 ? 'ev90' : e.kw >= 50 ? 'ev50' : 'ev30';
  $('evPick').innerHTML = `<div class="evrow"><p class="rvtop"><span aria-live="polite"></span></p><div class="rvslide evslide"><div class="rvticks" aria-hidden="true">${['なし', '150', '90', '50', '30', '不明'].map((n, i) => `<span data-lv="${i}">${n}${+n ? '<small>kW</small>' : ''}</span>`).join('')}</div><input type="range" class="rvrange evrange" min="0" max="5" step="1" value="0" aria-label="急速充電器の出力"></div></div><div hidden>${EVS.map(k => `<input type="checkbox" value="${k}">`).join('')}</div><div class="checks"><label class="pick" style="--c:var(--ev)"><input type="checkbox" value="evac"><i class="dot evac"></i>普通充電（6kW以下）</label></div><label class="sw evdl" title="日産やトヨタなど、スバル以外の自動車ディーラーにある充電器を、地図と旅程の充電の候補から外す"><span>スバル以外のディーラーを除く</span><input type="checkbox" role="switch" value="evdl"></label>`;
  $('evAt').textContent = EMP.at.replace(/-0?/g, '/');
  const evIn = k => $('evBox').querySelector(`[value=${k}]`);
  const evCount = () => { const lv = EVS.map(k => evIn(k).checked).lastIndexOf(true) + 1, sl = $('evBox').querySelector('.rvslide'), r = sl.querySelector('.rvrange'); r.value = lv; r.setAttribute('aria-valuetext', EVTEXT[lv]); $('evBox').querySelector('.rvtop span').textContent = EVTEXT[lv]; sl.title = '急速充電器: ' + EVTEXT[lv]; sl.style.setProperty('--lv', lv); sl.querySelectorAll('[data-lv]').forEach((x, i) => { x.className = i === lv ? 'now' : i && i < lv ? 'in' : ''; }); };
  const evSet = lv => { EVS.forEach((k, i) => { evIn(k).checked = i < lv; }); drawEv(); };
  $('evBox').addEventListener('input', e => { if (e.target.matches('.rvrange')) evSet(+e.target.value); });
  $('evBox').addEventListener('click', e => { const s = e.target.closest('[data-lv]'); if (s) evSet(+s.dataset.lv); });
  const FEAT = { p: '電源', s: 'シャワー', t: 'トイレ', w: '水道', r: '近くにRVパーク' };
  const caution = s => { const c = ((window.UPDATE || {}).check || {})[s.id]; return c ? `<p class="warn">${esc(c)}</p>` : ''; };
  const feats = s => [...(s.f || '')].map(c => FEAT[c]).filter(Boolean).join('・');
  // 名前で、その場所のまわりを探すリンク。1か所に決まれば、Googleマップの詳細（公式サイト・営業時間など）が開く。位置がおおよその所は広めに探す
  const gname = s => (s.name + ' ' + (s.pref || '')).trim(), gmap = s => Number.isFinite(s.lat) ? `https://www.google.com/maps/search/${encodeURIComponent(gname(s))}/@${s.lat.toFixed(5)},${s.lon.toFixed(5)},${s.rough ? 14 : 17}z` : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(gname(s));
  // 「タイムズ」「第1駐車場」「急速充電器」のように、名前だけでは1か所に決まらない所。位置で地図を開く
  const sameName = new Set(), nameless = s => !s.name || s.point || s.shop === 3 || /名称未登録/.test(s.name) || (s.pk >= 0 && sameName.has(s.name)) || /^(EV|電気自動車)?[\s・]*(急速|普通)?充電(器|所|スタンド|スポット|ステーション|設備)?$|^(第?[\dA-Z一二三四五六七八九十]+|東|西|南|北|中央|公共|観光|[市町村県区]営|来客用?|お客様|臨時|無料|有料|専用|\s)*(駐車場|パーキング|parking)$/i.test(s.name);
  { const seen = new Set(); parks.forEach(s => { if (seen.has(s.name)) sameName.add(s.name); seen.add(s.name); }); }
  // 星の数と口コミ（Places UI Kit）を入れる枠。キーを使っていれば、どの地図でも出す
  let googleOn = false;
  const ptUrl = p => 'https://www.google.com/maps/search/?api=1&query=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5);
  // Googleマップへのリンク。本体は埋め込みを断っているので、右側には、キーがあれば施設情報（showPlace）、なければ共有用の簡易版の地図を出す
  const gLink = (p, pt) => `<p><a href="${esc(pt ? ptUrl(p) : gmap(p))}" data-web="${esc(p.name || 'この地点')}" data-embed="${esc('https://www.google.com/maps?q=' + encodeURIComponent(pt ? p.lat.toFixed(5) + ',' + p.lon.toFixed(5) : gname(p)) + (!pt && Number.isFinite(p.lat) ? '&ll=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5) : '') + '&hl=ja&z=16&output=embed')}" target="_blank" rel="noopener">Googleマップ</a></p>`;
  // 公式サイト。data/sites.js で補ったURLを優先し、空ならつながらなかったURLなので出さない
  const SITES = window.SITES || {}, GUIDES = { ...CAMPS.guide, ...window.GUIDES }, NOFRAME = new Set(window.NOFRAME || []); // NOFRAME: 埋め込み表示を断っているサイト
  const siteOf = p => { const s = p.id && base.find(b => b.id === p.id) || base.find(b => b.name === p.name && Math.abs(b.lat - p.lat) < .001 && Math.abs(b.lon - p.lon) < .001), g = !s && sights.find(x => x.name === p.name && P.km(x.lat, x.lon, p.lat, p.lon) < 3), k = s ? s.id : p.name + '|' + (g || p).lat; const u = safeUrl(k in SITES ? SITES[k] : p.url || (s && s.url)), d = !u && GUIDES[k]; return d ? { u: safeUrl(d[0]), guide: !d[1] } : { u }; };
  // 公式サイトも案内ページも電話も分からないキャンプ場
  base.forEach(s => { s.nc = (s.kind === 'auto' || s.kind === 'camp') && !s.tel && !(s.id in SITES ? SITES[s.id] : s.url) && !GUIDES[s.id]; });
  const ncText = s => s.nc ? '<br><span class="ask">連絡先は未登録。予約の要否をGoogleマップなどで確認</span>' : '';
  const siteText = u => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + decodeURI(x.pathname + x.search).replace(/\/$/, ''); } catch (e) { return u; } };
  // 店ごとのURLが無いチェーンの公式サイト（2027年1月に、つながることと名前を1つずつ確認）。3列目: 1=右側に出すことをサイトが断っている、2=買い出しのお店だけで使う（短い名前で、ほかの施設とまぎれるため）
  const CHAINS = [
    [/^イオンタウン/i, 'https://www.aeontown.co.jp/', 1],
    [/^イオンモール/i, 'https://www.aeonmall.com/', 1],
    [/^(イオン(?!シネマ|バイク)|マックスバリュ|ザ・ビッグ)/i, 'https://www.aeon.com/store/', 1],
    [/^ファミリーマート/i, 'https://www.family.co.jp/'],
    [/^セブン[-‐ー]?イレブン/i, 'https://www.sej.co.jp/'],
    [/^ローソン/i, 'https://www.lawson.co.jp/'],
    [/^ミニストップ/i, 'https://www.ministop.co.jp/', 1],
    [/^デイリーヤマザキ/i, 'https://www.daily-yamazaki.jp/', 1],
    [/^(Dr\.?Drive|セルフDr|EneJet|ENEOS|エネオス)/i, 'https://www.eneos-ss.com/', 1],
    [/ルートイン/i, 'https://www.route-inn.co.jp/', 1],
    [/^アパホテル/i, 'https://www.apahotel.com/', 1],
    [/^東横(INN|イン)/i, 'https://www.toyoko-inn.com/', 1],
    [/^(フレンドマート|アル・?プラザ|平和堂)/i, 'https://www.heiwado.jp/', 1],
    [/^ヨークベニマル/i, 'https://yorkbenimaru.com/', 1],
    [/^ヤマダデンキ/i, 'https://www.yamada-denki.jp/'],
    [/^ケーズデンキ/i, 'https://www.ksdenki.co.jp/', 1],
    [/^(ホームセンター)?コーナン/i, 'https://www.hc-kohnan.com/'],
    [/^カインズ/i, 'https://www.cainz.com/', 1],
    [/^ゆめ(タウン|マート)/i, 'https://www.izumi.jp/', 1],
    [/^フジグラン/i, 'https://www.the-fuji.com/', 1],
    [/^(MEGA)?ドン・?キホーテ/i, 'https://www.donki.com/', 1],
    [/^(ビッグ・?エー|Big-?A)/i, 'https://www.biga.co.jp/'],
    [/^ロイヤルホームセンター/i, 'https://www.royal-hc.co.jp/', 1],
    [/^イエローハット/i, 'https://www.yellowhat.jp/'],
    [/^オートバックス/i, 'https://www.autobacs.com/', 1],
    [/^ジョイフル本田/i, 'https://www.joyfulhonda.com/', 1],
    [/^ニトリ/i, 'https://www.nitori-net.jp/'],
    [/^(三井ショッピングパーク)?\s*ららぽーと/i, 'https://mitsui-shopping-park.com/lalaport/', 1],
    [/プレミアム・?アウトレット/i, 'https://www.premiumoutlets.co.jp/', 1],
    [/^(タイムズ|Times)/i, 'https://times-info.net/', 1],
    [/^パラカ/i, 'https://www.paraca.co.jp/'],
    [/^(ウエルシア|ウェルシア)/i, 'https://www.welcia-yakkyoku.co.jp/', 1],
    [/^ツルハ/i, 'https://www.tsuruha.co.jp/'],
    [/^(マツモトキヨシ|ココカラファイン)/i, 'https://www.matsukiyococokara-online.com/store/', 1],
    [/^まいばすけっと/i, 'https://www.mybasket.co.jp/', 1],
    [/^業務スーパー/i, 'https://www.gyomusuper.jp/', 1],
    [/^サンドラッグ/i, 'https://www.sundrug.co.jp/', 1],
    [/^スギ(薬局|ドラッグ)/i, 'https://www.sugi-net.jp/', 1],
    [/^クリエイト/i, 'https://www.create-sd.co.jp/', 3],
    [/^クスリのアオキ/i, 'https://www.kusuri-aoki.co.jp/', 1],
    [/^(ドラッグ)?セイムス/i, 'https://www.seims.co.jp/', 1],
    [/^(ドラッグストア|ディスカウントドラッグ)?\s?コスモス(?!薬局|ミル)/i, 'https://www.cosmospc.co.jp/', 3],
    [/^カワチ薬品/i, 'https://www.cawachi.co.jp/', 1],
    [/トライアル/i, 'https://www.trial-net.co.jp/', 3],
    [/^ライフ(?![ァ-ヶー])/i, 'https://www.lifecorp.jp/', 3],
    [/^マルエツ/i, 'https://www.maruetsu.co.jp/'],
    [/^(オーケー|OK)/i, 'https://www.ok-corporation.jp/', 2],
    [/^キリン堂/i, 'https://www.kirindo.co.jp/'],
    [/^サツドラ/i, 'https://satudora.co.jp/', 1],
    [/^ダイコクドラッグ/i, 'https://daikokudrug.com/'],
    [/^V・?(ドラッグ|drug)/i, 'https://www.vdrug.co.jp/'],
    [/^西友/i, 'https://www.seiyu.co.jp/', 3],
    [/^サンディ(?!ー)/i, 'https://www.sundi.co.jp/', 3],
    [/^ゲンキー/i, 'https://genky.co.jp/', 3],
    [/^ヤオコー/i, 'https://www.yaoko-net.com/', 1],
    [/^薬王堂/i, 'https://www.yakuodo.co.jp/'],
    [/^イトーヨーカドー/i, 'https://www.itoyokado.co.jp/'],
    [/^カスミ/i, 'https://www.kasumi.co.jp/', 3],
    [/^ザグザグ/i, 'https://www.zagzag.co.jp/', 2],
    [/^成城石井/i, 'https://corporate.seijoishii.com/', 1],
    [/^(スーパーマーケット)?バロー/i, 'https://valor.jp/', 3],
    [/^いなげや/i, 'https://www.inageya.co.jp/', 3],
    [/^東急ストア/i, 'https://www.tokyu-store.co.jp/', 1],
    [/^サミット/i, 'https://www.summitstore.co.jp/', 2],
    [/^ベイシア/i, 'https://www.beisia.co.jp/'],
    [/^ベルク/i, 'https://www.belc.jp/', 3],
    [/^ハローズ/i, 'https://www.halows.com/', 3],
    [/^(スーパーセンター)?オークワ/i, 'https://www.okuwa.net/', 2],
    [/^ユニバース/i, 'https://www.universe.co.jp/', 3],
    [/^ダイエー/i, 'https://www.daiei.co.jp/', 1],
    [/^関西スーパー/i, 'https://www.kansaisuper.co.jp/', 1],
    [/^万代/i, 'https://www.mandai-net.co.jp/', 2],
    [/^コープこうべ/i, 'https://www.kobe.coop.or.jp/'],
    [/^トモズ/i, 'https://www.tomods.jp/', 3],
    [/^ヤックス/i, 'https://yacs.jp/']
  ];
  const chainOf = p => { const n = String(p.name || '').normalize('NFKC'); return p.shop === 2 /* ランドリーは、店名に入っているスーパーとは別の会社 */ ? null : CHAINS.find(c => (!(c[2] & 2) || p.shop >= 0) && c[0].test(n)); };
  // URLが手元にない場所の公式サイト。チェーンならその公式サイト、ほかはGoogle検索（埋め込みを断っているので別のウィンドウで開く）。Googleの施設情報にあるURLは、保存も読み出しもできない決まり
  const findUrl = p => 'https://www.google.com/search?hl=ja&q=' + encodeURIComponent([p.name, p.pref || (Number.isFinite(p.lat) && (P.nearest(base, p, 15, 1)[0] || { x: {} }).x.pref) || '', '公式サイト'].filter(Boolean).join(' '));
  // 右側に出すことをサイトが断っている所は、ふつうのリンクにして別のタブで直接開く（Googleマップでは代用しない）
  const mixed = u => location.protocol === 'https:' && /^http:/i.test(u); // https で公開したアプリの中には、http のページを出せない
  const siteHtml = (p, ask) => { const { u, guide } = siteOf(p), out = NOFRAME.has(u) || mixed(u); return u ? `<p class="site"><span>${guide ? '案内ページ' : '公式サイト'}:</span> <a href="${esc(u)}" ${out ? '' : `data-web="${esc(p.name)}" `}target="_blank" rel="noopener" title="${esc(u)}">${esc(siteText(u))}</a></p>` : ask ? siteFind(p) : ''; };
  const siteFind = p => { const c = chainOf(p), u = c ? c[1] : findUrl(p); return `<p class="site"><span>公式サイト:</span> <a href="${esc(u)}" ${c && !(c[2] & 1) ? `data-web="${esc(p.name)}" ` : ''}target="_blank" rel="noopener" title="${esc(u)}">${c ? esc(siteText(u)) : 'Googleで検索'}</a></p>`; };
  // 充電器の公式サイト。充電器そのものに無ければ、同じ施設（道の駅・SA・名所など）のものを使う
  const evSite = e => { if (siteOf(e).u) return e; const n = norm(e.name), h = base.concat(places).find(b => b.name.length > 3 && P.km(b.lat, b.lon, e.lat, e.lon) < .6 && n.includes(norm(b.name)) && siteOf(b).u); return h || e; };
  const gbox = (p, q) => googleOn && q ? `<div class="grate" data-q="${esc(q)}" data-lat="${p.lat}" data-lon="${p.lon}"></div>` : '';
  const popMax = () => Math.max(200, map.getSize().y - 130);
  // 開くときの移動の途中で呼ぶと、Leafletは移動を止めて何もしない。印を消してから位置を直す
  const popW = () => { const x = map.getSize().x, w = Math.max(200, Math.min(googleOn ? 450 : 350, x - 24)); return { maxWidth: w, minWidth: w }; };
  const settle = pop => { Object.assign(pop.options, popW()); pop.options.maxHeight = popMax(); pop._updateLayout(); pop._updatePosition(); pop._autopanning = false; pop._adjustPan(); };
  // 吹き出しのボタンと、欄の帯の頭に付ける絵
  const ACTPIC = { 目的地に追加: line('<path d="M6 21V4M6 5h12l-3 3.75L18 12.5H6"/>'), 出発地にする: line('<path d="M3 11l18-8-8 18-2-8z"/>'), 宿泊先にする: line('<path d="M3 19V5M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 12.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z"/>') };
  const FOLDPIC = { gstay: '<path d="M10.5 3L21 20H3L13.5 3M12 12l-4.5 8M12 12l4.5 8"/>', gfest: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 11h16"/>', gsee: '<path d="M2.5 4.5c6 2 13 2 19 0M5 10.5h14M7.5 6v15M16.5 6v15M12 6v4.5"/>', gpark: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M10 16.5V8h2.8a2.6 2.6 0 0 1 0 5.2H10"/>', gev: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>', glist: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>', gfav: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>' };
  /* 吹き出しの形（本人の希望のB案）。見出しを種類の色で塗り、時間や日付を枠で目立たせ、いちばん使うボタンだけを大きくする。
     top: { c: 見出しの色, n: 種類の札, sub: 札の横の小さな文字 } */
  const TIMEPIC = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', BATHPIC = '<path d="M4 13c0 4.5 3.5 7 8 7s8-2.5 8-7zM8 9.5c-1.5-2 1.5-3 0-5.5M12 9.5c-1.5-2 1.5-3 0-5.5M16 9.5c-1.5-2 1.5-3 0-5.5"/>';
  const keyBox = (pic, big, small) => `<div class="pkey">${line(pic)}<div><b>${big}</b>${small ? `<small>${small}</small>` : ''}</div></div>`;
  const fact = (n, t) => `<p class="fact"><span>${n}</span><span>${t}</span></p>`;
  // 近い順の一覧。はじめは1か所だけを出し、残りは「ほか○か所」で開く
  const nearRows = (pic, label, l) => l.length ? `<div class="near" role="group" aria-label="${label}" title="${label}">${line(pic)}<ul>${l.map(([b, x, k]) => `<li><span>${b}${x}</span><b>${k}km</b></li>`).join('')}</ul>${l.length > 1 ? `<button type="button" class="link nmore">ほか${l.length - 1}か所</button>` : ''}</div>` : '';
  const headC = k => k === 'other' ? '#9a1fce' : KINDS[k].c, subOf = (...l) => l.filter(Boolean).join('・').replace(/（直線）/g, '');
  const spotTop = s => { const n = s.kind === 'other' ? 'その他' : s.sub || KINDS[s.kind].n; return { c: headC(s.kind), n, sub: subOf(s.kind === 'other' ? listText(s) : kindText(s).slice((s.sub || KINDS[s.kind].n).length).replace(/^・/, ''), s.pref, start && away(s)) }; };
  function dress(html, top) {
    const d = document.createElement('div'), T = top || { c: '#1c2622', n: '' }; d.innerHTML = html; const h = d.querySelector('h3'), acts = d.querySelector('.actions'), fav = d.querySelector('.actions [data-act=fav]'), grate = d.querySelector('.grate'), links = [];
    d.querySelectorAll('p.site, p.plink, p:has(> a[data-embed])').forEach(p => { const a = p.querySelector('a'); if (p.matches('.site')) a.textContent = a.textContent === 'Googleで検索' ? '公式サイトを探す' : p.querySelector('span').textContent.replace(':', ''); links.push(a.outerHTML); p.remove(); });
    if (fav) { const on = fav.getAttribute('aria-pressed') === 'true'; fav.className = 'pfav'; fav.textContent = on ? '★' : '☆'; fav.setAttribute('aria-label', 'お気に入り'); fav.title = 'お気に入り'; fav.remove(); }
    if (acts) { const big = acts.querySelector('[data-act=shopVia]') || acts.querySelector('[data-act=unDest], [data-act=dest]:not([data-nap]), [data-act=geoDest]:not([data-nap]), [data-act=ptDest]:not([data-nap]), [data-act=festDest]:not([data-nap])') || acts.querySelector('button'); acts.querySelectorAll('.primary').forEach(b => b.classList.remove('primary')); if (big) { big.classList.add('go'); if (big.dataset.act === 'unDest') big.classList.add('off'); acts.prepend(big); } acts.remove(); }
    const name = h ? h.innerHTML : '', len = h ? h.textContent.length : 0; if (h) h.remove(); if (grate) grate.remove();
    return `<div class="ptop" style="--pc:${T.c}"><div><h3 class="${len > 30 ? 'xs' : len > 15 ? 'sm' : ''}">${name}</h3>${T.n || T.sub ? `<p>${T.n ? `<span class="ptag">${esc(T.n)}</span>` : ''}${T.sub ? `<span>${esc(T.sub)}</span>` : ''}</p>` : ''}</div>${fav ? fav.outerHTML : ''}</div><div class="pbody">${d.innerHTML}${grate ? grate.outerHTML : ''}${acts ? acts.outerHTML : ''}${links.length ? `<div class="plinks">${links.join('')}</div>` : ''}</div>`;
  }
  function popup(at, html, place, top) {
    // もう目的地に入っている場所では、二重に入れないよう「目的地から外す」に替える。イベントは、同じ会場でも別のものとみる
    const p0 = L.latLng(at), fm = html.match(/data-act="festDest" data-f="([^"]*)"/), inDest = html.includes('class="festlist"') ? null : dests.find(d => !d.bath && !d.via && d.lat === p0.lat && d.lon === p0.lng && (!fm || (d.fest && esc(d.fest.id) === fm[1])));
    // 「宿泊先にする」は、目的地に追加するボタンから作る。もう目的地なら、泊まるかどうかを切り替える
    if (!html.includes('class="festlist"')) html = html.replace(/(<div class="actions">[\s\S]*?)(<button data-act="(?:dest|geoDest|ptDest|festDest)"[^>]*)>目的地に追加<([\s\S]*?)<\/div>/, (m, a, b, c) => `${a}${b}>目的地に追加<${c}${inDest ? `<button data-act="napDest">${sleepIdx().includes(dests.indexOf(inDest)) ? '宿泊先から外す' : '宿泊先にする'}</button>` : b + ' data-nap="1">宿泊先にする</button>'}</div>`);
    if (inDest) html = html.replace(/<button class="primary" data-act="festAdd"[^>]*>[^<]*<\/button>/g, '');
    if (inDest) html = html.replace(/<button data-act="(?:dest|geoDest|ptDest|festDest)"[^>]*>目的地に追加</, '<button data-act="unDest">目的地から外す<');
    html = html.replace(/>(目的地に追加|出発地にする|宿泊先にする)</g, (m, t) => `>${ACTPIC[t]}${t}<`);
    showPhotos(place); // 地図の高さが変わるので、吹き出しより先に出す
    const z = map.getSize(), o = popW(), w = o.maxWidth;
    const pop = L.popup({ ...o, maxHeight: popMax(), autoPanPaddingTopLeft: [10, $('findPane').hidden ? 56 : $('findPane').offsetHeight + 20], autoPanPaddingBottomRight: [z.x > w + 150 ? 100 : 10, 24] }).setLatLng(at).setContent(dress(html, top)).openOn(map); pop.inDest = inDest;
    pop.getElement().addEventListener('click', e => { const b = e.target.closest('.nmore'); if (!b) return; const r = b.parentElement; r.classList.add('open'); const n = r.querySelector('li:nth-child(2) button'); b.hidden = true; /* 取り除くと、地図を押したことになって吹き出しが閉じる */ settle(pop); if (n) n.focus({ preventScroll: true }); });
    pop.on('remove', () => { if (pop === openPop) { openPop = null; setTimeout(() => { if (!openPop) showPhotos(null); }, 60); } }); openPop = pop;
    const el = pop.getElement().querySelector('.grate'); if (el) rate(el, pop);
  }

  /* ---- 写真（地図の下） ----
     Wikimedia Commons の自由に使える写真を並べる */
  let openPop = null, photoFor = null;
  let noPhoto = false; try { noPhoto = localStorage.getItem('tomarimichi.nophoto') === '1'; } catch (e) { /* 表示する */ }
  const plain = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.trim().replace(/\s+/g, ' ');
  const bare = n => n.normalize('NFKC').replace(/^(RVパーク|道の駅)[\s「『]*/, '').replace(/[」』]$/, '').trim() || n;
  async function commons(q) {
    const r = await fetch('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', origin: '*', prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '640', iiurlheight: '320', iiextmetadatafilter: 'Artist|LicenseShortName', ...q }));
    const j = await r.json(); if (j.error) throw new Error(j.error.info);
    return Object.values((j.query || {}).pages || {}).sort((a, b) => a.index - b.index).filter(x => x.imageinfo && /jpeg|png|webp/.test(x.imageinfo[0].mime) && !/地図|\bmap\b|logo|ロゴ|標識|route sign/i.test(x.title));
  }
  // 場所を選んでいる間は見出しの行を出しておき、写真だけをその場で出し入れする
  let photoPlace = null;
  function showPhotos(p) {
    const box = $('photos'), h = box.offsetHeight, on = !!p && !noPhoto; photoPlace = p || null; photoFor = on ? { ...p } : null; // 新しい物にして、前の読み込みと区別する
    box.hidden = !p; $('phStrip').textContent = ''; $('phStrip').hidden = !on;
    $('phOff').textContent = noPhoto ? '写真を表示' : '写真を隠す'; $('phOff').setAttribute('aria-expanded', String(!noPhoto));
    if (box.offsetHeight !== h) map.invalidateSize({ animate: false, pan: false });
    if (!p) return;
    $('phName').textContent = p.name; $('phWeb').href = 'https://www.google.com/search?udm=2&q=' + encodeURIComponent(p.name + ' ' + (p.pref || ''));
    if (on) { $('phStrip').innerHTML = '<p class="note">写真を探しています</p>'; $('phStrip').scrollLeft = 0; loadPhotos(photoFor); }
  }
  async function loadPhotos(p) {
    const la = p.lat.toFixed(3), lo = p.lon.toFixed(3), name = bare(p.name).replace(/["（(].*$/, '').trim(), s = { generator: 'search', gsrnamespace: 6, gsrlimit: 12 }, wait = ms => new Promise(r => setTimeout(r, ms)), get = async q => { for (const ms of [0, 1000, 3000]) { await wait(ms); if (photoFor !== p) return null; try { return await commons(q); } catch (e) { console.warn('写真', e.message); } } return null; }; // 混んでいるときは間をあけて取り直す
    // 自分で登録した場所は、付けた名前を外へ送らず、周辺の写真だけを探す
    const res = await Promise.all([
      p.custom ? [] : get({ ...s, gsrsearch: `nearcoord:10km,${la},${lo} "${name}"` }),
      p.famous ? get({ ...s, gsrsearch: `filetype:bitmap "${name}"` }) : [],
      get({ generator: 'geosearch', ggscoord: la + '|' + lo, ggsradius: 2000, ggsnamespace: 6, ggslimit: 12 })]);
    if (photoFor !== p) return;
    const seen = new Set(), list = []; res.forEach((l, i) => (l || []).forEach(x => { if (!seen.has(x.title)) { seen.add(x.title); list.push({ x, near: i === 2 }); } }));
    const st = $('phStrip'); st.querySelector('.note')?.remove();
    list.slice(0, 14).forEach(({ x, near }) => {
      const i = x.imageinfo[0], m = i.extmetadata || {}, by = plain((m.Artist || {}).value).slice(0, 40), title = x.title.replace(/^File:|\.\w+$/g, ''), f = document.createElement('figure');
      f.innerHTML = `<a href="${esc(safeUrl(i.descriptionurl))}" target="_blank" rel="noopener" title="${esc(title)}"><img src="${esc(safeUrl(i.thumburl || i.url))}" alt="${esc(title)}" loading="lazy" style="aspect-ratio:${+i.thumbwidth || 4} / ${+i.thumbheight || 3}"></a><figcaption>${near ? '周辺・' : ''}${esc(by || '作者不明')} / ${esc(plain((m.LicenseShortName || {}).value) || 'Commons')}</figcaption>`;
      f.querySelector('img').onerror = () => f.remove(); st.append(f);
    });
    if (!list.length) st.insertAdjacentHTML('beforeend', `<p class="note">${res.includes(null) ? '写真のサイトが混んでいるか、通信できません。少し待ってから開き直してください。' : '自由に使える写真は見つかりませんでした。「Webの画像を検索」で探せます。'}</p>`);
  }
  // Googleは、同じ場所がないと近くの別の施設を返すことがある。地図の位置から離れているときは注意書きを出す
  function doubt(p, la, lo) {
    const l = p && p.location; if (!l) return p ? '名前と場所が合っているか確認してください。別の施設のことがあります。' : '';
    const d = P.km(la, lo, typeof l.lat === 'function' ? l.lat() : +l.lat, typeof l.lng === 'function' ? l.lng() : +l.lng); return d > .4 ? `地図の位置から約${d.toFixed(1)}km離れた場所の情報です。別の施設かもしれません。名前を確認してください。` : '';
  }
  // 星の数を出す。同じ名前の別の場所を拾わないよう、周り約3kmだけを探す
  async function rate(el, pop, again) {
    // pop.update() は中身を作り直して回数を使うので、高さと位置だけ直す
    const fit = () => { if (el.isConnected) { settle(pop); } }, note = (t, wait) => { pop.gid = wait ? undefined : null; el.innerHTML = `<p class="meta">${t}</p>`; fit(); }; // pop.gid: 右側の施設情報で使う場所の番号。undefined は調べている途中、null は分からない
    const failed = () => note('星の数を表示できませんでした。「設定」の、Googleの評価の案内を確認してください。');
    note('Googleの評価を読み込んでいます', true);
    if (Basemap.rateUse.full()) return note('星の数の表示が、今日の上限（150回）に達しました。上の「Googleマップ」からGoogleマップで見られます。');
    try { await Basemap.loadPlaces(Basemap.getKey()); } catch (e) { return note(e.message === 'reload' ? 'キーが変わりました。F5で開き直すと、星の数を表示します。' : 'Googleの評価を読み込めませんでした。通信状態を確認してください。'); }
    if (!el.isConnected) return; if (Basemap.authBad()) return failed(); if (!Basemap.rateUse.take()) return note('星の数の表示が、今日の上限に達しました。');
    try {
      const s = document.createElement('gmp-place-search'), c = document.createElement('gmp-place-all-content'), q = document.createElement('gmp-place-text-search-request'), la = +el.dataset.lat, lo = +el.dataset.lon;
      q.textQuery = again || el.dataset.q; q.maxResultCount = 1; q.locationRestriction = { south: la - .03, north: la + .03, west: lo - .036, east: lo + .036 };
      const timer = setTimeout(() => { if (el.isConnected) failed(); }, 15000);
      s.addEventListener('gmp-load', () => { clearTimeout(timer); if (s.places && !s.places.length) { const b = bare(el.dataset.q); if (!again && b !== el.dataset.q) rate(el, pop, b); else note('Googleマップで、この名前の場所は見つかりませんでした。'); } else { const p = s.places && s.places[0], w = doubt(p, la, lo); pop.gid = (p && p.id) || null; pop.gwarn = w; el.querySelector('.meta')?.remove(); if (w) el.insertAdjacentHTML('afterbegin', `<p class="gwarn">${w}</p>`); setTimeout(fit, 300); } });
      s.addEventListener('gmp-error', () => { clearTimeout(timer); failed(); });
      try { s.attributionPosition = 'BOTTOM'; } catch (e) { /* 位置を変えられない版では上に出る */ }
      s.append(c, q); el.append(s);
    } catch (e) { console.error(e); failed(); }
  }
  // 距離の基準点。スマホ版ではここを現在地に替える
  const origin = () => start;
  const away = s => { const o = origin(); if (!o) return ''; const d = P.km(o.lat, o.lon, s.lat, s.lon); return '出発地から約' + (d < 10 ? d.toFixed(1) : Math.round(d)) + 'km（直線）'; };
  // 入浴施設の名前。押すと地図をその場所へ動かす。元の場所に戻れるよう、どこから来たかも渡す
  const bathBtn = (o, s) => `<button type="button" class="link" data-act="bath" data-n="${esc(o.name)}" data-la="${o.lat}" data-lo="${o.lon}" data-id="${esc(s.id)}">${esc(o.name)}</button>`;
  /* ---- 車で入れない所・冬の閉鎖（data/rules.js）と、名所の開いている時間（data/hours.js） ---- */
  const RULES = window.RULES || [], mmdd = s => +s.slice(5, 7) * 100 + +s.slice(8, 10), inSpan = (x, [a, b]) => a <= b ? x >= a && x <= b : x >= a || x <= b;
  // その場所に当たる決まり。p が車を置く所そのものなら当たらない
  const ruleOf = p => RULES.find(r => r.at.some(a => P.km(a[0], a[1], p.lat, p.lon) <= r.r) && !(r.park && P.km(r.park[1], r.park[2], p.lat, p.lon) < .3));
  const ruleNow = (r, date) => { const x = mmdd(date); return [r.no, r.shut && inSpan(x, r.shut) ? r.why : '', r.mid && inSpan(x, r.mid) ? r.mid[2] : ''].filter(Boolean); };
  // 旅の間に閉まっている峠。目的地にしているときは避けない
  data.avoid = req => { const days = Array.from({ length: Math.max(1, (req.nights || 3) + 1) }, (_, i) => mmdd(isoDay(req.date, i))); return RULES.filter(r => r.pass && days.some(x => inSpan(x, r.shut)) && !req.dests.some(d => ruleOf(d) === r)).map(r => ({ lat: r.pass[0], lon: r.pass[1] })); };
  const ruleLink = r => `<a href="${esc(r.u)}" target="_blank" rel="noopener">くわしい情報</a>`;
  const dayFor = () => $('date').value || iso(new Date());
  // 吹き出しに出す注意。冬の閉鎖は、出発日に当たらなくても時期を知らせる
  const ruleLine = p => { const r = !p.point && ruleOf(p); if (!r) return ''; const now = ruleNow(r, dayFor()), l = [...new Set([...now, r.why, r.mid && r.mid[2]])].filter(Boolean); return `<div class="warn rule"><b>${esc(r.n)}${r.no ? '（車では行けません）' : ''}</b><br>${l.map(esc).join('<br>')}<br>${ruleLink(r)}</div>`; };
  const HOURS = new Map(Object.entries(window.HOURS || {}).map(([k, v]) => { const i = k.lastIndexOf('|'); return [k.slice(0, i), { lat: +k.slice(i + 1), v }]; }).reduce((m, [n, o]) => m.set(n, (m.get(n) || []).concat(o)), new Map()));
  const timed = places.filter(s => s.sight >= 0 && HOURS.has(s.name)).map(s => ({ s, v: (HOURS.get(s.name).find(o => Math.abs(o.lat - s.lat) < .02) || {}).v })).filter(x => x.v);
  // その場所の開いている時間の表。名所そのものか、名前が同じですぐ近くの所
  const hoursFor = p => { if (p.fest || p.bath || p.shop >= 0 || p.point) return null; const n = norm(p.name || ''), x = timed.find(x => samePt(x.s, p)) || timed.find(x => P.km(x.s.lat, x.s.lon, p.lat, p.lon) < 1 && (n.includes(norm(x.s.name)) || (n.length > 2 && norm(x.s.name).includes(n)))); return x ? x.v : null; };
  // [開く分, 閉まる分]。休みの日は [-1, -1]、分からない所は null
  const hoursOn = (p, date) => { const l = hoursFor(p); if (!l) return null; const x = mmdd(date), [y, m, d] = date.split('-').map(Number), w = String(new Date(y, m - 1, d).getDay()); let r = [-1, -1]; l.forEach(h => { if (inSpan(x, h) && h[2].includes(w)) r = [h[3], h[4]]; }); return r; };
  const hm = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  const openLine = p => { const date = dayFor(), h = hoursOn(p, date); return !h ? '' : keyBox(TIMEPIC, h[0] < 0 ? '休み' : hm(h[0]) + '〜' + hm(h[1]), `${mdw(date)}の登録情報。行く前に確認`); };
  /* ---- 名所の説明 ----
     ウィキペディア日本語版の記事の書き出しを、開いたときに読む（CC BY-SA 4.0。記事と利用条件へのリンクを添える）。控えは持たない。
     記事名は data/wiki.js（1 は名所の名前と同じ、数字でなければ記事名）。ない所は、名前の合う記事の位置が10km以内のときだけ使う */
  const WIKI = window.WIKI || {}, abouts = new Map(), aboutKey = s => s.name + '|' + s.lat, CCBY = '<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ja" target="_blank" rel="noopener">CC BY-SA 4.0</a>';
  const sightAt = p => p.i >= 0 && sights[p.i] === p ? p : sights.find(s => s.name === p.name && P.km(s.lat, s.lon, p.lat, p.lon) < 1);
  // 読みがななどのかっこを除き、文の切れ目で max 字ほどに収める
  function gist(t, max) {
    let s = (t || '').replace(/\s+/g, ' '); for (let i = 0; i < 4; i++) s = s.replace(/[（(][^（）()]*[）)]/g, ''); const l = s.match(/[^。]+。/g) || []; let out = '';
    for (const x of l) { if (out && out.length + x.length > max) break; out += x.trim(); } if (out.length <= max * 1.3) return out; s = out.slice(0, Math.round(max * 1.2)); const c = s.lastIndexOf('、'); return (c > max * .6 ? s.slice(0, c) : s) + '…';
  }
  async function loadAbouts(list) {
    const todo = list.filter(s => !abouts.has(aboutKey(s))).slice(0, 20), name = s => { const w = WIKI[aboutKey(s)]; return typeof w === 'string' ? w : s.name; }; if (!todo.length) return;
    const r = await fetch('https://ja.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', origin: '*', redirects: 1, titles: [...new Set(todo.map(name))].join('|'), prop: 'extracts|coordinates|pageprops', exintro: 1, explaintext: 1, exlimit: 20, colimit: 'max', ppprop: 'disambiguation' }), { signal: AbortSignal.timeout(9000) }), j = await r.json(); if (j.error) throw new Error(j.error.info);
    const q = j.query || {}, to = new Map([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.tofragment ? '' : x.to])), pages = new Map(Object.values(q.pages || {}).map(x => [x.title, x]));
    todo.forEach(s => { let n = name(s); for (let i = 0; i < 3 && to.has(n); i++) n = to.get(n); const g = pages.get(n), c = g && g.coordinates && g.coordinates[0], sure = WIKI[aboutKey(s)] || (c && P.km(s.lat, s.lon, c.lat, c.lon) < 10), t = sure && g && !(g.pageprops && 'disambiguation' in g.pageprops) && g.extract; abouts.set(aboutKey(s), t && gist(t, 75) ? { long: gist(t, 75), short: gist(t, 45), link: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(n.replace(/ /g, '_')) } : null); });
  }
  const aboutBy = a => `<small>出典: <a href="${esc(a.link)}" target="_blank" rel="noopener">ウィキペディア</a>（${CCBY}、抜粋）</small>`, aboutHtml = a => esc(a.long) + aboutBy(a);
  const aboutLine = p => { const s = sightAt(p), a = s && abouts.get(aboutKey(s)); return !s || a === null ? '' : a ? `<p class="about">${aboutHtml(a)}</p>` : '<p class="about wait">説明を読み込んでいます。</p>'; };
  // 開いた吹き出しに説明を入れる。なければ行ごと消す
  function fillAbout(p) {
    const s = sightAt(p), pop = openPop, el = pop && pop.getElement() && pop.getElement().querySelector('.about.wait'); if (!s || !el) return;
    const done = () => { const a = abouts.get(aboutKey(s)); if (a) { el.className = 'about'; el.innerHTML = aboutHtml(a); } else el.remove(); if (pop.isOpen()) settle(pop); };
    loadAbouts([s]).then(done, e => { console.warn('説明', e.message); done(); });
  }
  // どの吹き出しにも出す、近くの入浴施設の行（近い順に3か所。範囲は P.bathKm）。その場所自身は除く
  const bathLine = s => { const far = P.bathKm(s, data), on = P.nearest(data.onsen, s, far, 4).filter(o => o.d > .05).slice(0, 3); return nearRows(BATHPIC, (far > 12 ? 'いちばん近い' : '近くの') + '入浴施設', on.map(o => [bathBtn(o.x, s), '', o.d.toFixed(1)])); };
  // 元の吹き出しに戻るための覚え書き。again は元の吹き出しを開き直す関数
  const backTo = (at, again) => { openPop.back = { name: at.name, pref: at.pref || at.area || '', lat: at.lat, lon: at.lon, again }; };
  let bathFrom = null;
  // 名所などの吹き出しに出す、近くの駐車場の行（直線500m以内で3か所まで）。大きい所と公営の所を少し優先する。その場所が駐車場なら出さない
  const parkOf = p => p.point ? null : parks.find(x => x.lat === p.lat && x.lon === p.lon && x.name === p.name);
  const parkLine = s => { if (parkOf(s)) return ''; const rank = o => o.d - (o.x.big ? .15 : 0) - (o.x.m & 2 ? .1 : 0), l = P.nearest(parks, s, .5, 40).sort((a, b) => rank(a) - rank(b)).slice(0, 3); return nearRows(FOLDPIC.gpark, '近くの駐車場', l.map(o => [`<button type="button" class="link" data-act="park" data-k="${o.x.pk}">${esc(o.x.name)}</button>`, o.x.cap ? `（${o.x.cap}）` : '', Math.max(.1, o.d).toFixed(1)])); };
  const parkFacts = s => `${s.cap || s.form ? `<p>${[s.cap, s.form].filter(Boolean).join('・')}</p>` : ''}${s.hours ? keyBox(TIMEPIC, s.hours, '利用時間') : ''}${s.top ? fact('高さ制限', s.top + 'm') : s.form && s.form !== '屋上駐車場' ? '<p class="meta">高さ制限は登録がありません。入る前に確かめてください。</p>' : ''}`;
  function openPark(s, from) {
    bathFrom = from && from.again ? from : null; if (from) map.setView([s.lat, s.lon], Math.max(map.getZoom(), 16), { animate: false });
    const fav = store.favs.includes(s.id), by = from || sights.find(x => P.km(x.lat, x.lon, s.lat, s.lon) <= .5), id = esc(s.id);
    popup([s.lat, s.lon], `<h3>${esc(s.name)}</h3>${parkFacts(s)}${bathLine(s)}${nameless(s) ? gLink(s, true) : siteHtml(s, true) + gLink(s) + gbox(s, s.name)}<div class="actions"><button data-act="dest" data-id="${id}">目的地に追加</button><button data-act="start" data-id="${id}">出発地にする</button><button data-act="fav" data-id="${id}" aria-pressed="${fav}">${fav ? '★ お気に入り' : '☆ お気に入り'}</button>${bathFrom ? `<button data-act="bathBack">${esc(from.name)}に戻る</button>` : ''}</div>`, undefined, { c: color('pk'), n: '駐車場', sub: by ? `${by.name}まで${Math.max(.1, P.km(by.lat, by.lon, s.lat, s.lon)).toFixed(1)}km` : '' });
    backTo(s, () => openPark(s, from)); if (from) { const m = parkMark(s).addTo(map); openPop.on('remove', () => m.remove()); }
  }
  // 入浴施設の吹き出しの下に目的地の札が隠れるときは、吹き出しを透かす。札に重なる枠やボタンはその間しまう。
  // マウスを動かして乗せるか、指で押すと、ふつうの濃さに戻る（離すか、もう一度押すと、また透ける）
  function seeThrough(pop) {
    const el = pop.getElement(), box = el.querySelector('.leaflet-popup-content-wrapper'), cross = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; let solid = false, went = 0;
    const test = () => { if (!el.isConnected) return; const r = box.getBoundingClientRect(), pins = [...document.querySelectorAll('.numpin')].map(x => x.getBoundingClientRect()).filter(p => cross(p, r));
      el.classList.toggle('thru', pins.length > 0 && !solid); el.querySelectorAll('.grate, .actions button').forEach(x => x.classList.toggle('gone', pins.some(p => cross(p, x.getBoundingClientRect())))); };
    el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || solid) return; went += Math.abs(e.movementX) + Math.abs(e.movementY); if (went > 12) { solid = true; test(); } });
    el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { went = 0; solid = false; test(); } });
    el.addEventListener('click', e => { if (e.pointerType !== 'mouse' && !e.target.closest('a, button, .grate:not(.gone)')) { solid = !solid; test(); } });
    const o = new ResizeObserver(test); o.observe(box); map.on('move zoomend moveend', test); pop.on('remove', () => { o.disconnect(); map.off('move zoomend moveend', test); }); test(); setTimeout(test, 350);
  }
  function openBath(o, from) {
    from = from || dests[bathNap(o)] || null; bathFrom = from && from.again ? from : null;
    map.setView([o.lat, o.lon], Math.max(map.getZoom(), 15), { animate: false });
    const g = { name: o.name, lat: o.lat, lon: o.lon, pref: from ? from.pref : '' };
    popup([o.lat, o.lon], `<h3>${esc(o.name)}</h3>${siteHtml(g, true)}${gLink(g)}${gbox(g, g.name)}<div class="actions"><button data-act="geoDest">目的地に追加</button><button data-act="soak">♨\uFE0E ${bathAt(g) < 0 ? '入浴先に指定' : '入浴先から外す'}</button>${from && from.id ? `<button data-act="open" data-id="${esc(from.id)}">${esc(from.name)}に戻る</button>` : bathFrom ? `<button data-act="bathBack">${esc(from.name)}に戻る</button>` : ''}</div>`, g, { c: '#c4221a', n: '入浴施設', sub: from ? `${from.name}から約${P.km(from.lat, from.lon, o.lat, o.lon).toFixed(1)}km` : '' });
    openPop.geo = g; const m = L.circleMarker([o.lat, o.lon], { radius: 8, weight: 3, color: '#fff', fillColor: '#d6281f', fillOpacity: 1, interactive: false }).addTo(map); openPop.on('remove', () => m.remove()); seeThrough(openPop);
  }
  // スバルのお店の充電器。分かっている店は内容と出どころ、分からない店は公式の一覧と近くの急速を出す
  function shopHtml(s) {
    const n = s.qc ? null : P.nearest(data.ev.filter(e => e.type === 'chademo'), s, 5, 1)[0], web = (u, t) => `<a href="${esc(u)}" ${NOFRAME.has(u) || mixed(u) ? '' : `data-web="${esc(s.name)}" `}target="_blank" rel="noopener">${t}</a>`;
    return (s.qc ? `<p><b>⚡ 急速充電（CHAdeMO）${s.qc > 0 ? ' ' + s.qc + 'kW' : ''}</b>${s.hours ? '<br>利用時間 ' + esc(s.hours) : ''}${s.memo2 ? '<br>' + esc(s.memo2) : ''}<br>${web(s.from, '充電器の発表を見る')}</p>`
      : `${s.memo2 ? `<p>${esc(s.memo2)}</p>` : ''}<p>この店の充電器は、確かめた情報がありません。${web('https://www.subaru.jp/bev/charging/', 'スバル公式の設置店一覧')}で確認できます。</p>${n ? `<p>近くの急速: ${esc(n.x.name)}${n.x.kw ? ' ' + n.x.kw + 'kW' : ''}（約${n.d.toFixed(1)}km）</p>` : ''}`)
      + (s.rough ? '<p class="meta">位置はおおよそです。ナビでは店名で探してください。</p>' : s.osm ? '<p class="meta">地図の登録をもとにした店です。営業しているかは、行く前に確かめてください。</p>' : '');
  }
  // 泊まる所の標高（data/elev.js）。約90m四方の平均なので、10m単位の目安で出す
  const highText = s => { const e = (window.ELEV || {})[s.id]; return Number.isFinite(e) ? e < 10 ? '標高10m未満' : `標高約${(Math.round(e / 10) * 10).toLocaleString()}m` : ''; };
  function popupHtml(s) {
    const fav = store.favs.includes(s.id);
    return `<h3>${esc(s.name)}</h3>
      ${KINDS[s.kind].rule ? `<p class="prule">${KINDS[s.kind].rule}</p>` : ''}${s.kind === 'subaru' ? shopHtml(s) : ''}${caution(s)}${s.sight >= 0 ? ruleLine(s) + openLine(s) : ''}${s.note ? `<p>${esc(s.note)}</p>` : ''}${feats(s) ? fact('設備', feats(s)) : ''}${s.chg ? fact('充電器', esc(s.chg)) : ''}${highText(s) ? fact('標高', `${highText(s).slice(2)}　${SKYBY}`) : ''}${s.memo ? fact('メモ', esc(s.memo)) : ''}${s.tel ? fact('電話', esc(s.tel)) : ''}
      ${bathLine(s)}
      ${siteHtml(s, true)}${s.nc ? '<p class="meta">公式サイトと電話は未登録です。下の「Googleマップ」で確認してください。</p>' : ''}
      ${gLink(s)}
      ${gbox(s, s.name)}
      <div class="actions"><button data-act="dest" data-id="${esc(s.id)}">目的地に追加</button><button data-act="start" data-id="${esc(s.id)}">出発地にする</button>
      <button data-act="fav" data-id="${esc(s.id)}" aria-pressed="${fav}">${fav ? '★ お気に入り' : '☆ お気に入り'}</button>
      ${plan && s.kind !== 'sapa' && s.kind !== 'subaru' && !isSee(s.kind) ? plan.days.filter(d => d.night && !d.night.fixed).map(d => `<button data-act="swap" data-night="${d.last.night}" data-id="${esc(s.id)}">${d.index + 1}泊目にする</button>`).join('') : ''}
      ${s.custom ? `<button data-act="del" data-id="${esc(s.id)}">削除</button>` : ''}</div>`;
  }
  function openSpot(s, zoom) {
    if (zoom) map.setView([s.lat, s.lon], Math.max(map.getZoom(), 12), { animate: false });
    if (s.dest) return openPlace(s);
    if (s.kind === 'pk') return openPark(s);
    if (s.sight >= 0) return openSight(sights[s.sight]);
    popup([s.lat, s.lon], popupHtml(s), s, spotTop(s));
  }
  let shownSpots = [];
  map.createPane('bigRv').style.zIndex = 620; const bigRv = L.svg({ pane: 'bigRv' });
  function drawSpots(list) {
    shownSpots = list; spotLayer.clearLayers();
    // お気に入りは、印の外側に金色の縁を付ける。まとめ表示にも入れない
    const fv = new Set(store.favs), z = map.getZoom(), groups = new Map(), one = (s, top) => s.kind === 'pk' ? parkMark(s).addTo(spotLayer) : (fv.has(s.id) && L.circleMarker([s.lat, s.lon], { radius: (KINDS[s.kind].r || 7) + 5, weight: 1.5, color: '#5c4300', fillColor: '#ffc21a', fillOpacity: 1, interactive: false, ...(top === true ? { renderer: bigRv } : {}) }).addTo(spotLayer), L.circleMarker([s.lat, s.lon], { radius: KINDS[s.kind].r || 7, weight: s.kind === 'rv0' ? 3 : 2, color: s.kind === 'rv0' ? KINDS.rv0.c : '#fff', fillColor: s.kind === 'rv0' ? '#fff' : KINDS[s.kind].c, fillOpacity: 1, ...(top === true ? { renderer: bigRv } : {}) })
      .on('click', e => { L.DomEvent.stopPropagation(e); if (!fillArmed(s)) openSpot(s); }).bindTooltip((fv.has(s.id) ? '★ ' : '') + esc(s.name)).addTo(spotLayer));
    // 充電器のあるスバルのお店は、⚡の印にして、まとめ表示にも入れない
    list.filter(s => s.kind === 'subaru' && s.qc).forEach(s => L.marker([s.lat, s.lon], { zIndexOffset: 400, icon: L.divIcon({ className: '', html: `<div class="bolt${fv.has(s.id) ? ' fav' : ''}">⚡</div>`, iconSize: [24, 24] }) }).on('click', () => { if (!fillArmed(s)) openSpot(s); }).bindTooltip(`${esc(s.name)}（${esc(s.cap)}）`).addTo(spotLayer));
    list = list.filter(s => s.kind !== 'subaru' || !s.qc);
    if (z >= 10 || list.length < 150) { list.forEach(s => one(s)); return; }
    // 引いた地図では件数にまとめる。第一規模だけは単独で上に出す
    list.forEach(s => { if (s.kind === 'rv1' || fv.has(s.id)) return void one(s, true); const p = map.project([s.lat, s.lon], z), k = Math.floor(p.x / 58) + ',' + Math.floor(p.y / 58); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
    groups.forEach(g => {
      if (g.length === 1) return one(g[0]);
      const lat = g.reduce((a, s) => a + s.lat, 0) / g.length, lon = g.reduce((a, s) => a + s.lon, 0) / g.length, d = g.length < 10 ? 28 : g.length < 50 ? 34 : 42;
      L.marker([lat, lon], { title: g.length + '件。クリックで拡大', icon: L.divIcon({ className: '', html: `<div class="cluster">${g.length}</div>`, iconSize: [d, d] }) })
        .on('click', () => map.setView([lat, lon], Math.min(z + 2, 12))).addTo(spotLayer);
    });
  }
  map.on('zoomend', () => drawSpots(shownSpots));
  // イベントなどの印に隠れないよう、その上に重ねる
  map.createPane('evTop').style.zIndex = 630; const evTop = L.svg({ pane: 'evTop' });
  // 塗りつぶしは急速（90kW以上は大きく）、白抜きは普通か種類の分からない所
  const evMark = e => L.circleMarker([e.lat, e.lon], { radius: e.type === 'chademo' && e.kw >= 90 ? 8 : 6, weight: 2, color: e.type === 'chademo' ? '#fff' : color('ev'), fillColor: e.type === 'chademo' ? color('ev') : '#fff', fillOpacity: 1, renderer: evTop }).bindTooltip('充電: ' + esc(e.name) + (e.kw ? ` ${e.kw}kW` : ''))
    .on('click', ev => { L.DomEvent.stopPropagation(ev); if (!fillArmed(e)) openEv(e); }).addTo(evLayer);
  // 数が多いので、いま見えている範囲だけを描く。引いた地図では件数にまとめる
  function drawEvMarks() {
    evLayer.clearLayers(); const on = new Set(EVS.concat('evac').filter(k => evIn(k).checked)); if (!on.size) return;
    const b = map.getBounds().pad(.2), z = map.getZoom(), l = data.ev.filter(e => on.has(evKind(e)) && b.contains([e.lat, e.lon])), groups = new Map();
    if (l.length < 150) { l.forEach(evMark); return; }
    l.forEach(e => { const p = map.project([e.lat, e.lon], z), k = Math.floor(p.x / 62) + ',' + Math.floor(p.y / 62); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
    groups.forEach(g => {
      if (g.length === 1) return void evMark(g[0]);
      const lat = g.reduce((a, e) => a + e.lat, 0) / g.length, lon = g.reduce((a, e) => a + e.lon, 0) / g.length, d = g.length < 10 ? 28 : g.length < 100 ? 34 : 42;
      L.marker([lat, lon], { pane: 'evTop', title: `充電器 ${g.length}か所。クリックで拡大`, icon: L.divIcon({ className: '', html: `<div class="cluster ev">${g.length}</div>`, iconSize: [d, d] }) }).on('click', () => map.setView([lat, lon], Math.min(z + 2, 17))).addTo(evLayer);
    });
  }
  map.on('moveend', () => { if (map.hasLayer(evLayer)) drawEvMarks(); });
  // 駐車場の印。見えている範囲だけを描き、近くに集まっている所は件数にまとめる
  map.createPane('pkTop').style.zIndex = 610; const pkLayer = L.layerGroup().addTo(map), PKS = { pkn: 4, pkb: 1, pkp: 2 };
  function parkMark(s) { const d = s.big ? 27 : 20; return L.marker([s.lat, s.lon], { pane: 'pkTop', icon: L.divIcon({ className: '', html: `<div class="pmark${s.big ? ' big' : ''}${store.favs.includes(s.id) ? ' fav' : ''}">P</div>`, iconSize: [d, d] }) }).on('click', () => { if (!fillArmed(s)) openPark(s); }).bindTooltip(esc(s.name) + (s.cap ? `（${s.cap}）` : '')); }
  function drawPark() {
    pkLayer.clearLayers(); const has = k => $('parkBox').querySelector(`[value=${k}]`).checked, mask = Object.keys(PKS).reduce((a, k) => a | (has(k) ? PKS[k] : 0), 0), free = has('pkf'); if (!mask && !free) return;
    const b = map.getBounds().pad(.1), z = map.getZoom(), groups = new Map();
    parks.forEach(s => { if (!(s.m & mask) && !(free && s.fee === 1) || !b.contains([s.lat, s.lon])) return; const p = map.project([s.lat, s.lon], z), k = z >= 17 ? s.id : Math.floor(p.x / 54) + ',' + Math.floor(p.y / 54); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
    groups.forEach(g => {
      if (g.length === 1) return void parkMark(g[0]).addTo(pkLayer);
      const lat = g.reduce((a, s) => a + s.lat, 0) / g.length, lon = g.reduce((a, s) => a + s.lon, 0) / g.length, d = g.length < 100 ? 28 : g.length < 1000 ? 34 : 42;
      L.marker([lat, lon], { pane: 'pkTop', title: `駐車場 ${g.length}か所。クリックで拡大`, icon: L.divIcon({ className: '', html: `<div class="pmark many">${g.length}</div>`, iconSize: [d, 28] }) }).on('click', () => map.setView([lat, lon], Math.min(z + 2, 17))).addTo(pkLayer);
    });
  }
  map.on('moveend', drawPark); $('parkBox').addEventListener('change', drawPark); $('parkAt').textContent = PARKING.at.replace(/-0?/g, '/') + '時点';
  /* ---- 買い出し・生活のお店 ----
     data/shops.js は地域の範囲だけを持ち、中身（data/shop番号.js）は、見ている所や宿のまわりの分だけ読み込む。tools/fetch_shops.py が作る */
  const SHOPK = [{ n: 'スーパー', c: '#a33a12', pic: '<path d="M3 4h2.5l2 11h10l2-8H6.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/>' }, { n: '薬・日用品', c: '#8a1f5c', pic: '<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M9.2 9.2l5.6 5.6"/>' }, { n: 'ランドリー', c: '#1d5fa8', pic: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13.5" r="4.5"/><path d="M7.5 6.5h.01M11 6.5h.01"/>' }, { n: '公衆トイレ', c: '#33691e', pic: '<path d="M5 3h4.5v8.5H5zM5 11.5h15a7 7 0 0 1-6 6.5l.8 3H8l.6-3.6A6 6 0 0 1 5 11.5z"/>' }, { n: 'コンビニ', c: '#00696b', pic: KINDPIC.conv }, { n: 'キャンプ用品', c: '#7d5c00', pic: '<path d="M8 8a4 4 0 0 1 8 0M6.5 8h11M8.5 8v9M15.5 8v9M6.5 17h11v3.5h-11zM12 11v3"/>' }];
  const SHOPORD = [0, 4, 5, 1, 2, 3]; // 番号は保存した旅にも入るので変えず、並べる順だけを SHOPORD で決める
  const SHOPAREA = window.SHOPAREAS || { at: '', list: [] }, shopAll = [], shopGot = new Map(), SHOPZ = 10, SHOPKM = 10, shopLayer = L.layerGroup().addTo(map);
  const shopTab = new Map(), shopMax = new Map(), shopShut = new Set(); // 日ごとの、選んだ種類・出す件数・たたんだか
  $('shopChecks').innerHTML = SHOPORD.map(i => [SHOPK[i], i]).map(([k, i]) => `<label class="pick" style="--c:${k.c}"><input type="checkbox" value="sh${i}">${line(k.pic)}${k.n}</label>`).join(''); $('shopAt').textContent = SHOPAREA.at.replace(/-0?/g, '/') + '時点';
  // 範囲 [南, 西, 北, 東] にかかる地域を読み込む。もう読んであれば true、読み込むときは Promise を返す
  function getShops(s, w, n, e) {
    const need = SHOPAREA.list.map((a, i) => i).filter(i => { const a = SHOPAREA.list[i]; return a[0] < n && a[2] > s && a[1] < e && a[3] > w; }); if (need.every(i => shopGot.get(i) === true)) return true;
    return Promise.all(need.map(i => { if (!shopGot.has(i)) shopGot.set(i, new Promise((ok, ng) => { const el = document.createElement('script'); el.src = `data/shop${i}.js`;
      el.onload = () => { (window.SHOPS[i] || []).forEach((l, k) => l.forEach(([lat, lon, name, h]) => shopAll.push({ k: shopAll.length, shop: k, lat, lon, name: name || SHOPK[k].n, hours: h === 1 ? '24時間' : (h || '').replace(/(^|-)0/g, '$1').replace('-', '〜') }))); delete window.SHOPS[i]; shopGot.set(i, true); ok(); };
      el.onerror = () => { shopGot.delete(i); el.remove(); ng(new Error('お店の情報を読み込めません')); }; document.head.append(el); })); return shopGot.get(i); }));
  }
  const around1 = (p, k, d = k / 111.2, c = d / Math.cos(p.lat * Math.PI / 180)) => [p.lat - d, p.lon - c, p.lat + d, p.lon + c];
  function shopMark(s) { const c = SHOPK[s.shop]; return L.marker([s.lat, s.lon], { pane: 'pkTop', icon: L.divIcon({ className: '', html: `<div class="pmark smark" style="--pk:${c.c}">${line(c.pic)}</div>`, iconSize: [24, 24] }) }).on('click', () => { if (!fillArmed(s)) openShop(s); }).bindTooltip(esc(s.name)); }
  let shopSeq = 0;
  async function drawShops() {
    const my = ++shopSeq, on = SHOPK.map((_, i) => $('shopChecks').querySelector(`[value=sh${i}]`).checked), z = map.getZoom(), hint = t => { $('shopHint').textContent = t; $('shopHint').hidden = !t; }; if (!on.includes(true) || z < SHOPZ) { shopLayer.clearLayers(); return hint(on.includes(true) ? '地図を拡大すると出ます。' : ''); }
    const b = map.getBounds().pad(.1), got = getShops(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    if (got !== true) { hint('読み込んでいます。'); try { await got; } catch (e) { if (my === shopSeq) hint('お店の情報を読み込めませんでした。通信状態を確認して、地図を動かしてください。'); return; } if (my !== shopSeq) return; }
    hint(''); shopLayer.clearLayers(); const groups = new Map();
    shopAll.forEach(s => { if (!on[s.shop] || !b.contains([s.lat, s.lon])) return; const p = map.project([s.lat, s.lon], z), k = z >= 17 ? s.k : Math.floor(p.x / 54) + ',' + Math.floor(p.y / 54); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
    groups.forEach(g => {
      if (g.length === 1) return void shopMark(g[0]).addTo(shopLayer);
      const lat = g.reduce((a, s) => a + s.lat, 0) / g.length, lon = g.reduce((a, s) => a + s.lon, 0) / g.length, same = g.every(s => s.shop === g[0].shop), c = same ? SHOPK[g[0].shop] : null, d = g.length < 100 ? 28 : 36;
      L.marker([lat, lon], { pane: 'pkTop', title: `${c ? c.n : '買い出し・生活'} ${g.length}か所。クリックで拡大`, icon: L.divIcon({ className: '', html: `<div class="pmark many"${c ? ` style="--pk:${c.c}"` : ''}>${g.length}</div>`, iconSize: [d, 28] }) }).on('click', () => map.setView([lat, lon], Math.min(z + 2, 17))).addTo(shopLayer);
    });
  }
  map.on('moveend', drawShops); $('parkBox').addEventListener('change', drawShops);
  // いちばん近い宿の日。10km以内になければ null
  const shopDay = s => { const l = plan ? plan.days.filter(d => d.night).map(d => ({ d, k: P.km(s.lat, s.lon, d.night.spot.lat, d.night.spot.lon) })).filter(x => x.k <= SHOPKM).sort((a, b) => a.k - b.k) : []; return l[0] || null; };
  const shopIn = s => dests.some(d => d.shop === s.shop && sameVia(d, s));
  function openShop(s) {
    const near = shopDay(s), into = plan && s.k >= 0 && (shopIn(s) || near), m = shopMark(s);
    popup([s.lat, s.lon], `<h3>${esc(s.name)}</h3>${s.hours ? keyBox(TIMEPIC, s.hours, '登録の情報。行く前に確認') : ''}${parkLine(s)}${bathLine(s)}${nameless(s) ? gLink(s, true) : siteHtml(s, true) + gLink(s) + gbox(s, s.name)}<div class="actions"><button data-act="geoDest">目的地に追加</button><button data-act="geoStart">出発地にする</button>${into ? `<button class="primary" data-act="shopVia" data-k="${s.k}">${shopIn(s) ? '旅程から外す' : '宿の前に寄る'}</button>` : ''}</div>`, undefined, { c: SHOPK[s.shop].c, n: SHOPK[s.shop].n, sub: near ? `${near.d.night.spot.name}まで約${Math.max(.1, near.k).toFixed(1)}km` : '' });
    openPop.geo = { name: s.name, lat: s.lat, lon: s.lon }; backTo(s, () => openShop(s)); if (!shopIn(s)) { m.addTo(map); openPop.on('remove', () => m.remove()); }
  }
  // 宿に着く前に寄る。入浴場所を選んである日は、その前に入れる。もう入っていれば外す
  function stopAt(s, day) {
    if (!plan || busyPlan()) return; if (!sameDests()) return say('目的地が変わっています。先に「旅程を作成」を押してください。');
    if (current !== 'plan') tab('plan'); const near = day == null ? (shopDay(s) || { d: {} }).d.index : day, hold = day == null ? undefined : 'shop' + day; if (shopIn(s)) return toggleVia(s, undefined, undefined, hold); if (near === undefined) return;
    const { cur, at } = bathSlot(near); toggleVia(s, near, cur < 0 ? at : cur, hold);
  }
  // 旅程の、宿の近くのお店の枠。day を渡すとその日だけを作り直し、focus の所へ戻る
  function fillShops(day, focus) {
    const p = plan; document.querySelectorAll('#planOut .shopslot').forEach(async box => {
      const i = +box.dataset.d, d = p.days[i]; if (day !== undefined && i !== day) return; const spot = d.night.spot, t = shopTab.get(i) || 0, max = shopMax.get(i) || 4;
      const frame = h => { box.innerHTML = `<details class="sights shopbox" data-d="${i}" data-k="shop${i}" ${shopShut.has(i) ? '' : 'open'}><summary>宿の近くの買い出し・生活</summary><div class="ktabs" role="group" aria-label="お店の種類">${SHOPORD.map(j => `<button type="button" data-act="shopTab" data-d="${i}" data-t="${j}" aria-pressed="${j === t}">${SHOPK[j].n}</button>`).join('')}</div>${h}</details>`; };
      const got = getShops(...around1(spot, SHOPKM)); if (got !== true) { frame('<p class="note">読み込んでいます。</p>'); try { await got; } catch (e) { if (box.isConnected) frame('<p class="note">お店の情報を読み込めませんでした。</p>'); return; } if (!box.isConnected) return; }
      const all = P.nearest(shopAll.filter(s => s.shop === t), spot, SHOPKM, 200), l = all.slice(0, max);
      frame(l.length ? `<ul>${l.map(({ x, d: k }) => { const on = shopIn(x); return `<li class="${on ? 'on' : ''}"><button type="button" class="pick" data-act="shop" data-k="${x.k}" data-lat="${x.lat}" data-lon="${x.lon}"><span><b>${esc(x.name)}</b><small>宿から約${Math.max(.1, k).toFixed(1)}km${x.hours ? '・' + x.hours : ''}</small></span></button><button type="button" class="add" data-act="shopVia" data-d="${i}" data-k="${x.k}" aria-pressed="${on}" aria-label="${esc(x.name)}${on ? 'を旅程から外す' : 'に寄る'}">${on ? '外す' : '寄る'}</button></li>`; }).join('')}</ul>${all.length > max ? `<button type="button" class="more" data-act="shopMore" data-d="${i}">さらに表示</button>` : ''}` : `<p class="note">${SHOPKM}km以内に登録がありません。</p>`);
      const f = focus && box.querySelector(focus); if (f) f.focus({ preventScroll: true });
    });
  }
  const GEOACTS = '<div class="actions"><button data-act="geoDest">目的地に追加</button><button data-act="geoStart">出発地にする</button></div>';
  function setFix(id, p) {
    const e = emp.find(x => x.id === id); if (!e) return; if (p) evFix[e.name] = [+p.lat.toFixed(5), +p.lon.toFixed(5)]; else delete evFix[e.name];
    if (!e.base) e.base = [e.lat, e.lon]; putFix(e); try { localStorage.setItem(EVFIX, JSON.stringify(evFix)); } catch (x) { /* この回だけ */ }
    drawEv(); if (plan && plan.days.some(d => d.charges.some(c => c.station === e))) retime(); openEv(e);
  }
  const EVPIC = FOLDPIC.gev;
  function openEv(e) { popup([e.lat, e.lon], `<h3>${esc(e.name)}</h3>${e.src === 'p' ? `${keyBox(EVPIC, [e.quick && `急速 ${mix(e.quick)}`, e.slow && `普通 ${mix(e.slow)}`].filter(Boolean).join('<br>'), [e.quick && '急速はCHAdeMO', e.hours && !e.info && `利用時間 ${esc(e.hours)}`, e.hw && '高速道路の中の充電器'].filter(Boolean).join('・'))}${e.rough ? '<p class="meta">位置はおおよそです。Googleマップなどで店名を確かめ、「位置を直す」を押してから、地図の正しい場所を押すと直せます。</p>' : e.fixed ? '<p class="meta">位置は、自分で直した場所です。</p>' : ''}` : e.kw ? keyBox(EVPIC, e.kw + 'kW', e.type === 'chademo' ? '急速充電（CHAdeMO）' : e.type === 'ac' ? '普通充電' : '') : `<p>${evLabel(e)}</p>`}${e.info ? `<p>${esc(e.info)}</p>` : ''}${e.src === 'o' && +e.year < 2024 ? `<p class="meta">${esc(e.year)}年の登録です。いまも使えるかは確認してください。</p>` : ''}${bathLine(e)}${nameless(e) ? siteHtml(evSite(e)) + gLink(e, true) : siteHtml(evSite(e), true) + gLink(e) + gbox(e, e.name)}${e.rough || e.fixed ? GEOACTS.replace(/<\/div>$/, `<button type="button" class="evfix">位置を直す</button>${e.fixed ? '<button type="button" class="evback">元の位置に戻す</button>' : ''}</div>`) : GEOACTS}`, undefined, { c: color('ev'), n: e.type === 'chademo' ? '急速充電' : e.type === 'ac' ? '普通充電' : '充電器', sub: start ? subOf(away(e)) : '' }); openPop.geo = e;
    const el = openPop.getElement(), fx = el.querySelector('.evfix'), bk = el.querySelector('.evback'); if (fx) fx.onclick = () => { map.closePopup(); arm('ev:' + e.id); showMap(); }; if (bk) bk.onclick = () => setFix(e.id, null);
    backTo(e, () => openEv(e)); }
  // 旅程の充電。候補がないときは、充電が必要になる付近を示す
  function openCharge(x) { x.station ? openEv(x.station) : popup([x.pos.lat, x.pos.lon], `<h3>この付近で充電が必要</h3>${keyBox(EVPIC, pct(x.from), '電池の残量の見込み')}${gLink(x.pos, true)}<div class="actions"><button data-act="ptDest" data-lat="${x.pos.lat}" data-lon="${x.pos.lon}">目的地に追加</button></div>`, undefined, { c: color('ev'), n: '充電' }); }
  function evLabel(e) { return e.type === 'chademo' ? '急速充電（CHAdeMO）' + (e.kw ? ' ' + e.kw + 'kW' : '') : e.type === 'ac' ? '普通充電' + (e.kw ? ' ' + e.kw + 'kW' : '') : e.src === 'm' ? '道の駅の充電設備（2018年の国の資料）。急速・普通の種類は未登録。' : '急速・普通の種類が未登録。事前に確認。'; }
  // 吹き出しが出ているときに地図の何もない所を押したら、閉じるだけにする（閉じる前に呼ばれる preclick で覚える）
  let wasOpen = false, wasAt = null; map.on('preclick', () => { wasOpen = !!openPop; wasAt = openPop && openPop.getLatLng(); });
  // 指では小さな印を正確に押せないので、印の縁から24px以内を押したら、いちばん近い印を押したことにする
  const byFinger = matchMedia('(pointer: coarse)').matches || L.Browser.mobile;
  function nearMark(e, within = 24) {
    const { x, y } = e.containerPoint, box = map.getContainer().getBoundingClientRect(); let best = null, min = within;
    map.eachLayer(l => {
      if (!l.options.interactive || !l.listens('click')) return; let d;
      if (l instanceof L.CircleMarker) { const c = map.latLngToContainerPoint(l.getLatLng()); d = Math.hypot(c.x - x, c.y - y) - l.getRadius(); }
      else if (l instanceof L.Marker && l.getElement()) { const r = l.getElement().getBoundingClientRect(), px = x + box.left, py = y + box.top; d = Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom)); }
      else return;
      if (d < min) { min = d; best = l; }
    });
    return best;
  }
  map.on('click', e => {
    const mark = byFinger && nearMark(e);
    // 開いていた吹き出しの印の近くなら、閉じるだけにする
    if (mark) { if (!(wasOpen && wasAt.distanceTo(mark.getLatLng()) < 1)) mark.fire('click', { latlng: mark.getLatLng(), originalEvent: e.originalEvent }); return; }
    fillArmed(point(e.latlng.lat, e.latlng.lng)); // 何もない所を押しても、吹き出しは出さない（本人の希望）
  });
  // 登録のない地点は、右クリック（スマホは長押し）で選ぶ。「スポットとして登録」の入口はここだけ
  map.on('contextmenu', e => {
    const mark = nearMark(e, byFinger ? 24 : 1); if (mark) return void mark.fire('click', { latlng: mark.getLatLng(), originalEvent: e.originalEvent });
    const { lat, lng } = e.latlng, p = point(lat, lng), pos = `data-lat="${lat.toFixed(5)}" data-lon="${lng.toFixed(5)}"`;
    if (fillArmed(p)) return;
    popup(e.latlng, `<h3>この地点</h3><div class="actions"><button data-act="ptDest" ${pos}>目的地に追加</button><button data-act="ptStart" ${pos}>出発地にする</button><button data-act="ptAdd" ${pos}>スポットとして登録</button></div>${gLink(p, true)}`, undefined, { c: '#1c2622', n: '地点', sub: start ? subOf(away(p)) : '' });
  });

  /* ---- 地図のクリックで出発地・目的地に入れる ----
     地図を押すと入力欄のフォーカスは外れるので、直前に選んでいた欄を armed に覚えておく */
  let armed = null;
  const point = (lat, lon) => ({ name: `地図の地点（${lat.toFixed(3)}, ${lon.toFixed(3)}）`, lat, lon, point: true });
  function arm(id) {
    armed = id; ['startInput', 'destInput'].forEach(i => $(i).classList.toggle('armed', i === id)); $('map').classList.toggle('armed', !!id);
    $('pickNote').hidden = !id; $('pickNote').textContent = /^(meal|ev):/.test(id || '') ? `${id[0] === 'm' ? 'お店' : '充電器'}の場所を地図で押してください（やめるときは${window.PHONE ? '下のタブを押す' : 'Escキー'}）` : id === 'startInput' ? '地図をクリックすると、出発地に入ります' : id ? '地図をクリックすると、目的地に追加します' : '';
  }
  function fillArmed(p) {
    if (!armed) return false; const f = armed; arm(null); map.closePopup(); spotLayer.eachLayer(l => l.closeTooltip());
    if (/^ev:/.test(f)) { setFix(f.slice(3), p); return true; }
    if (/^meal/.test(f)) { setMealAt(f.slice(5), { lat: p.lat, lon: p.lon }); return true; }
    f === 'startInput' ? setStart(p) : addDest(p); return true;
  }
  ['startInput', 'destInput'].forEach(i => $(i).addEventListener('focus', () => arm(i)));
  const disarm = e => { if (armed && (!/^(meal|ev):/.test(armed) || e.target.closest('button')) && !e.target.closest('#mapWrap') && !e.target.closest('.combo')) arm(null); };
  document.addEventListener('pointerdown', disarm, true); document.addEventListener('focusin', disarm);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && armed) arm(null); });
  // 地点の町名を調べて名前を付け直す。約100mに丸めた位置だけを国土地理院へ送る
  async function nameIt(p, redraw) {
    try {
      const r = await fetch(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}`), n = ((await r.json()).results || {}).lv01Nm;
      if (n && /[^－\-\s]/.test(n)) { p.name = p.here ? `現在地（${n}付近）` : n + '付近'; redraw(); }
    } catch (e) { /* 座標のままでも使える */ }
  }

  /* ---- 地名の候補 ---- */
  const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s・「」:]/g, '');
  data.names = base.map(s => norm(s.name));
  function localHits(q) {
    const n = norm(q), hit = PLACES.filter(p => norm(p.name).includes(n)), out = [];
    for (let i = 0; i < base.length && out.length < 5; i++) if (n.length > 1 && data.names[i].includes(n)) out.push({ name: base[i].name, lat: base[i].lat, lon: base[i].lon, sub: base[i].pref + '・' + KINDS[base[i].kind].n });
    // アプリにある観光名所。名前が同じものを先に出し、遠くの同名の場所を選んでしまわないようにする
    const see = n.length > 1 ? places.filter(s => norm(s.name).includes(n) && !hit.some(h => P.km(h.lat, h.lon, s.lat, s.lon) < 3)).sort((a, b) => (norm(b.name) === n) - (norm(a.name) === n)).slice(0, 5).map(s => ({ name: s.name, lat: s.lat, lon: s.lon, sub: s.pref + '・' + s.sub })) : [];
    return hit.concat(see, out);
  }
  // 市区町村そのもの（s が -1）は、同じ字を含む施設や、よその県の同名の小さな地名より先に出す。「松本」だけでも松本市とみなす
  const PREF = /^(北海道|東京都|京都府|大阪府|.{2,3}県)/, unpref = s => s.replace(PREF, '');
  function cityOf(t, n) {
    const a = t.match(PREF), b = n.match(PREF); if (!a || (b && a[0] !== b[0])) return '';
    const r = unpref(t), m = unpref(n), hit = x => x === m || (m && /^[市区町村]$/.test(x.startsWith(m) ? x.slice(m.length) : ''));
    return (!r && !m) || /[市区町村]$/.test(r) ? [r, r.replace(/^.+?郡(?=.)/, '')].find(hit) || (!r && !m ? t : '') : '';
  }
  async function geocode(q) {
    const r = await fetch('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(q));
    const n = norm(q), score = t => cityOf(t, n) ? -1 : t === n ? 0 : t.endsWith(n) ? 1 : t.startsWith(n) ? 2 : t.includes(n) ? 3 : 9;
    return (await r.json()).map(f => ({ name: f.properties.title, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], s: score(norm(f.properties.title)) }))
      .filter(x => x.s < 9 || /\d/.test(n)).sort((a, b) => a.s - b.s || a.name.length - b.name.length)
      .filter((x, i, l) => x.s >= 0 || !l.slice(0, i).some(y => y.s < 0 && cityOf(norm(y.name), n) === cityOf(norm(x.name), n) && P.km(x.lat, x.lon, y.lat, y.lon) < 30)).slice(0, 8) // 「岐阜県白川村」と「岐阜県大野郡白川村」は同じ村
      .map(x => { const p = P.nearest(base, x, 80, 1)[0]; return { ...x, sub: (p && !x.name.startsWith(p.x.pref) ? p.x.pref + '付近・' : '') + '地名・住所' }; });
  }
  const cityFirst = (l, g) => g.filter(x => x.s < 0).concat(l, g.filter(x => x.s >= 0)).slice(0, 12);
  function combo(input, pick) {
    const ul = input.parentElement.querySelector('.suggest'); let items = [], cur = -1, timer, seq = 0, fresh = false; // fresh: 一覧が、いまの文字に対するものか
    ul.id = input.id + 'List'; ul.setAttribute('role', 'listbox');
    Object.entries({ role: 'combobox', 'aria-controls': ul.id, 'aria-autocomplete': 'list', 'aria-expanded': 'false' }).forEach(a => input.setAttribute(...a));
    const show = () => {
      ul.innerHTML = items.map((x, i) => `<li role="option" id="${ul.id}${i}" aria-selected="${i === cur}" data-i="${i}">${esc(x.name)}<small>${esc(x.sub)}</small></li>`).join('');
      ul.hidden = !items.length; input.setAttribute('aria-expanded', String(!ul.hidden));
      cur >= 0 ? input.setAttribute('aria-activedescendant', ul.id + cur) : input.removeAttribute('aria-activedescendant');
    };
    const close = () => { seq++; clearTimeout(timer); items = []; cur = -1; show(); };
    const choose = x => { close(); pick({ name: x.name, lat: x.lat, lon: x.lon }); };
    const look = async () => {
      const q = input.value.trim(), my = ++seq; if (!q) return close();
      // 押す直前に並びが変わらないよう、地名の答えを少し待ってから一度に出す。遅いときや通信できないときは、手元の候補を先に出す
      const l = localHits(q), put = x => { if (my !== seq) return; items = x; cur = -1; fresh = true; show(); }, late = setTimeout(() => put(l), 700);
      let g = []; try { g = await geocode(q); } catch (e) { /* 通信できなくても手元の候補は使える */ }
      clearTimeout(late); put(cityFirst(l, g));
    };
    input.addEventListener('input', e => { clearTimeout(timer); seq++; fresh = false; if (!e.isComposing) timer = setTimeout(look, 300); });
    input.addEventListener('compositionend', () => { clearTimeout(timer); timer = setTimeout(look, 300); });
    input.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (items.length) { e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; show(); } }
      else if (e.key === 'Enter') { e.preventDefault(); if (items.length && (fresh || cur >= 0)) choose(items[Math.max(0, cur)]); else { clearTimeout(timer); look(); } }
      else if (e.key === 'Escape' && items.length) { e.preventDefault(); close(); }
    });
    ul.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); choose(items[+li.dataset.i]); } });
    input.addEventListener('blur', () => setTimeout(close, 150));
    return async () => { close(); const q = input.value.trim(); if (!q) return null; const l = localHits(q), ex = l.filter(x => norm(x.name) === norm(q)); if (ex.length === 1) return ex[0];
      let g = []; try { g = await geocode(q); } catch (e) { /* 手元の候補だけで判断 */ }
      // 候補が1つに決まるときだけ自動で使う。同名の地名が複数あれば選んでもらう。
      const strong = g.filter(x => x.s <= 1), all = l.concat(g); if (strong.length === 1 && !l.length) return strong[0]; if (all.length === 1) return all[0];
      if (all.length) { input.focus(); items = cityFirst(l, g); cur = -1; fresh = true; show(); return 'many'; } return null; };
  }

  /* ---- 旅程フォーム ---- */
  // 自宅。PC版は data/home.js の場所。スマホ版は公開するファイルに入れられないので、本人が登録した場所をその端末の中だけに持つ
  const HOMEKEY = 'carcam.home'; let home = window.HOME || null;
  if (!home) try { const h = JSON.parse(localStorage.getItem(HOMEKEY)); if (h && Number.isFinite(h.lat) && Number.isFinite(h.lon)) home = { name: '自宅', lat: h.lat, lon: h.lon }; } catch (e) { /* 未登録として始める */ }
  const samePt = (a, b) => !!a && !!b && a.lat === b.lat && a.lon === b.lon;
  let start = home, dests = [], plan = null, busy = 0, redo = null; // redo: 当日モードで組み直した旅の、帰る所・いまの時刻・電池
  const pickLayer = L.layerGroup().addTo(map), startLayer = L.layerGroup().addTo(map);
  // 出発地と目的地は、どの画面でも出す
  function drawPicks() {
    pickLayer.clearLayers(); startLayer.clearLayers();
    // 目的地は、左の一覧と同じ番号の札で出す。同じ場所を2度訪ねるときは1つの札にまとめ、泊まる所では「泊」の丸の上に立てる
    const mark = (p, txt, label) => { const w = Math.max(34, 16 + txt.length * 11), up = plan && plan.days.some(d => d.night && P.km(d.night.spot.lat, d.night.spot.lon, p.lat, p.lon) < .05) ? 12 : 0;
      L.marker([p.lat, p.lon], { title: label + ': ' + p.name, zIndexOffset: 6000 - parseInt(txt, 10) * 10 || 4000, icon: L.divIcon({ className: '', html: `<div class="numpin" style="--dc:${p.shop >= 0 ? SHOPK[p.shop].c : p.via ? color('sight') : '#1c2622'}">${txt}</div>`, iconSize: [w, 42], iconAnchor: [w / 2, 42 + up] }) }).on('click', () => { if (!fillArmed(p)) openPlace(p); }).addTo(pickLayer); };
    const s = start; // 出発地は文字を出さず、自宅なら家、ほかの場所なら入力欄の見出しと同じ矢印の札にする（本人の希望）
    if (s) L.marker([s.lat, s.lon], { title: '出発地: ' + s.name, zIndexOffset: 5000, icon: L.divIcon({ className: '', html: `<div class="startpin">${line(samePt(s, home) ? '<path d="M3 11.5L12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-6h4v6"/>' : '<path d="M3 11l18-8-8 18-2-8z"/>')}</div>`, iconSize: [36, 42], iconAnchor: [18, 42] }) }).on('click', () => { if (!fillArmed(s)) openPlace(s); }).addTo(startLayer);
    const l = dests.filter(d => !d.bath), nums = d => l.flatMap((x, i) => samePt(x, d) ? [i + 1] : []);
    l.forEach((d, i) => { const n = nums(d); if (n[0] === i + 1) mark(d, l.length > 1 ? n.join('・') : '目', l.length > 1 ? (d.via ? '経由地' : '目的地') + n.join('・') : '目的地'); });
  }
  function openPlace(p) {
    if (p.shop >= 0) return openShop(shopAll.find(s => samePt(s, p) && s.shop === p.shop) || p);
    const f = p.fest && festById.get(p.fest.id); if (f) return openFest(f); if (p.bath) { const n = bathNight(p), x = bathNap(p); return openBath(p, n ? n.night.spot : x >= 0 ? dests[x] : null); }
    const x = p.point ? null : data.spots.concat(places).find(s => samePt(s, p) && s.name === p.name) || parkOf(p), id = x ? x.id : '', fav = store.favs.includes(id);
    popup([p.lat, p.lon], `<h3>${esc(p.name)}</h3>${p.point ? '' : aboutLine(p)}${ruleLine(p)}${openLine(p)}${x && x.pk >= 0 ? parkFacts(x) : parkLine(p)}${p.bath ? '' : bathLine(p)}${p.point ? '' : siteHtml(p, true)}${gLink(p, p.point)}${gbox(p, p.point ? '' : p.name)}<div class="actions"><button data-act="geoDest">目的地に追加</button>${samePt(p, start) ? '' : '<button data-act="geoStart">出発地にする</button>'}${id ? `<button data-act="fav" data-id="${esc(id)}" aria-pressed="${fav}">${fav ? '★ お気に入り' : '☆ お気に入り'}</button>` : ''}</div>`, p.point ? null : { ...p, famous: true }, (() => { const first = samePt(p, start), role = first ? '出発地' : p.via ? '経由地' : dests.some(d => samePt(d, p)) ? '目的地' : '', t = x && KINDS[x.kind] ? spotTop(x) : { c: '#1c2622', n: role || '地点', sub: '' }; return { c: t.c, n: t.n, sub: subOf(t.n !== role && role, x ? x.pref : p.pref, !first && start && away(p)) }; })()); if (!p.point) fillAbout(p); openPop.geo = p; backTo(p, () => openPlace(p));
  }
  $('nights').innerHTML = '<option value="0">おまかせ</option><option value="-1">日帰り</option>' + Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">${i + 1}泊${i + 2}日</option>`).join('');
  const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  $('date').value = iso(new Date()); /* 初期設定は、今日の9:00発（本人の希望） */ $('date').min = iso(new Date()); $('planForm').noValidate = true; // 過ぎた日付の注意は、下の say で出す
  $('date').addEventListener('change', () => stale());
  // いまの時刻を出発時間に入れる。出発日は変えない
  // 出発時間の分は 00・15・30・45 だけ（本人の希望）。半端な時刻は次の15分に切り上げる。値は隠れた #depart が持つ
  const quarter = s => { const [h, m] = (/^\d\d:\d\d/.test(s) ? s : '09:00').split(':').map(Number), t = Math.min(1425, Math.ceil((h * 60 + m) / 15) * 15); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  $('departH').innerHTML = Array.from({ length: 24 }, (_, i) => `<option value="${String(i).padStart(2, '0')}">${i}</option>`).join('');
  const drawDepart = () => { const v = $('depart').value = quarter($('depart').value); [$('departH').value, $('departM').value] = v.split(':'); }; drawDepart();
  const setDepart = v => { $('depart').value = v; $('depart').dispatchEvent(new Event('change', { bubbles: true })); stale(); };
  ['departH', 'departM'].forEach(k => $(k).addEventListener('change', () => setDepart($('departH').value + ':' + $('departM').value)));
  $('nowBtn').onclick = () => { const d = new Date(); setDepart(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };
  const checkedIn = id => [...$(id).querySelectorAll(':checked')].map(x => x.value);
  const drawKinds = () => { const on = checkedIn('kindChecks'); setTimeout(rvCount); $('kindChecks').innerHTML = kindChecks(['conv', 'auto', 'camp', 'michi', 'sapa', 'other', 'hotel', 'subaru', 'parking'], on); };
  drawKinds();
  // SA・PA（仮眠だけ）とスバルのお店は、地図と一覧に出すだけで、宿の候補（planKinds）には入れない
  const planKinds = () => new Set(checkedIn('kindChecks').filter(k => k !== 'sapa' && k !== 'subaru' && k !== 'rvev')), sapaOn = () => checkedIn('kindChecks').includes('sapa');
  // 旅程作成とスポット検索は1つの画面。地図には、選んだ種類（一覧と同じもの）と、旅程の宿を出す
  function drawPlanSpots() {
    syncNear(); const ks = planKinds(), changed = plan && (ks.size !== plan.req.kinds.size || rvEv() !== !!plan.req.rvev || [...ks].some(k => !plan.req.kinds.has(k)));
    $('kindNote').textContent = changed ? '地図に反映しました。宿も選び直すには「旅程を作成」を押してください。' : '';
    drawFind(true);
  }
  $('stayBox').onclick = e => { if (pickAll(e)) $('kindChecks').onchange(); };
  $('kindChecks').onchange = () => refind();
  const copy = p => ({ name: p.name, lat: p.lat, lon: p.lon, ...(p.point ? { point: true } : {}), ...(p.here ? { here: true } : {}), ...(p.via ? { via: true } : {}), ...(p.bath ? { bath: true } : {}), ...(p.stay ? { stay: p.stay } : {}), ...(p.shop >= 0 ? { shop: p.shop } : {}), ...(p.fest ? { fest: p.fest } : {}), ...(p.sleep ? { sleep: true } : {}) });
  const drawStart = () => { $('startInput').value = start ? start.name : ''; $('homeBtn').setAttribute('aria-pressed', String(!!home && samePt(start, home))); $('homeAsk').hidden = true; drawPicks(); };
  const stale = () => { if (plan) say(''); }; // 条件を変えたら、前の知らせを消す。作り直しの案内文は出さない（本人の希望）
  function setStart(p) { redo = null; const s = start = copy(p); drawStart(); stale(); document.dispatchEvent(new Event('carcam:start')); if (s.point) nameIt(s, () => { if (start === s) drawStart(); }); idleReady(); }
  // 泊まれる施設を目的地にしたら、そこに泊まるとみる。道の駅は立ち寄りが多いので、選んだときだけ
  const dropDest = i => { const own = dests.filter(b => b.bath && bathNap(b) === i); dests.splice(i, 1); dests = dests.filter(b => !own.includes(b)); if (!shownDests().length) dests = []; drawDests(); stale(); };
  let asNap = false; // 吹き出しの「宿泊先にする」から足すとき
  const CANTNAP = '「出発地に戻る」を切っている旅では、最後の目的地には泊まれません。泊まるには「出発地に戻る」を入れてください。';
  // 同じ場所か。検索で入れた場所は、名所の登録と少しずれるので、近くて名前が同じ（「伊賀上野城」と「上野城」など）でも同じとみる。イベントは、同じ会場でも別のもの
  const festOf = x => x.ev ? x.id : x.fest ? x.fest.id : '';
  const samePlace = (d, s) => { if (festOf(d) !== festOf(s)) return false; if (samePt(d, s)) return true; if (festOf(s) || d.shop != null || s.shop != null || d.point || s.point || !d.name || !s.name) return false; const a = norm(d.name), b = norm(s.name); return Math.min(a.length, b.length) > 1 && (a.endsWith(b) || b.endsWith(a)) && P.km(d.lat, d.lon, s.lat, s.lon) < 1.5; };
  const mainAt = s => dests.find(d => !d.via && !d.bath && samePlace(d, s)); // もう目的地に入っている場所なら、その目的地
  function addDest(p) {
    const nap = asNap; asNap = false; if (nap && $('nights').value === '-1') $('nights').value = '1';
    const vi = dests.findIndex(x => x.via && !x.bath && samePlace(x, p)); if (vi >= 0) { $('destInput').value = ''; destBox(false); dests[vi] = copy({ ...dests[vi], via: false, ...(nap ? { sleep: true } : {}) }); drawDests(); stale(); if (nap && !canSleep(dests[vi], vi)) say(CANTNAP); return; } // 経由地を目的地に格上げする
    const d = copy(p); if (nap || /^(rv|conv|auto|camp|other|hotel|parking)/.test(P.lodge(d, data.spots).kind)) d.sleep = true; dests.push(d); $('destInput').value = ''; destBox(false); drawDests(); stale(); if (nap && !canSleep(d, dests.length - 1)) say(CANTNAP); if (d.point) nameIt(d, drawDests); }
  const goHome = () => { setStart(home); const n = $('hereNote'); if (n) n.hidden = true; };
  const drawHome = () => { $('homeSet').hidden = !home || !!window.HOME; $('homeSet').innerHTML = '<h3>自宅</h3><p class="note">自宅の場所を、この端末の中だけに登録しています。</p><button type="button" id="homeDrop">自宅の登録を消す</button>'; };
  $('homeBtn').onclick = () => {
    if (home) { if (!samePt(start, home) || $('startInput').value !== start.name) goHome(); return; }
    const typed = $('startInput').value.trim(), ok = start && typed === start.name; $('homeAsk').hidden = false;
    $('homeAsk').innerHTML = ok ? `<p>いまの出発地「${esc(start.name)}」を、自宅として登録しますか？登録した場所は、この端末の中だけに保存します。</p><button type="button" class="primary" data-h="1">自宅に登録</button> <button type="button" data-h="">やめる</button>` : '<p>自宅がまだ登録されていません。出発地の欄に自宅の場所を入れて候補から選び、もう一度「自宅」を押すと登録できます。</p>';
  };
  $('homeAsk').onclick = e => { const b = e.target.closest('[data-h]'); if (!b) return; $('homeAsk').hidden = true; if (!b.dataset.h || !start) return;
    home = { name: '自宅', lat: start.lat, lon: start.lon }; try { localStorage.setItem(HOMEKEY, JSON.stringify(home)); } catch (x) { say('自宅を保存できませんでした。アプリを閉じるまでは使えます。'); } goHome(); drawHome(); };
  $('homeSet').onclick = e => { if (e.target.id !== 'homeDrop') return; home = null; try { localStorage.removeItem(HOMEKEY); } catch (x) { /* 保存できない端末では残っていない */ } drawStart(); drawHome(); };
  drawHome();
  $('startInput').addEventListener('focus', () => $('startInput').select());
  $('startInput').addEventListener('blur', () => { if (!$('startInput').value.trim() && start) $('startInput').value = start.name; });
  const resolveStart = combo($('startInput'), setStart);
  // 目的地が1つでもあれば入力欄はしまい、「追加」を押したときだけ出す
  let destOpen = false;
  function destBox(open) {
    destOpen = open; const show = open || !dests.length; $('destBox').hidden = !show; $('destMore').hidden = !dests.length; $('destMore').textContent = show ? '入力をやめる' : '追加'; $('destMore').setAttribute('aria-expanded', String(show));
    if (!show) { $('destInput').value = ''; if (armed === 'destInput') arm(null); }
  }
  $('destMore').onclick = () => { const o = $('destBox').hidden; destBox(o); if (o) { $('destInput').focus(); arm('destInput'); } };
  // 滞在時間。目的地ごとに変えられる。決めていなければ「こだわり条件」の時間を使う
  const STAYS = [30, 60, 120, 180, 240, 300, 360, 480], stayText = m => (m >= 60 ? Math.floor(m / 60) + '時間' : '') + (m % 60 ? m % 60 + '分' : '');
  // こだわり条件。「適用する」を切っている間は、標準の値で計算する
  const cond = () => $('useMore').checked ? { more: true, maxMin: $('maxH').value * 60, stayMin: +$('stay').value, detourKm: +$('detour').value, onsen: $('onsen').checked, noToll: $('noToll').checked, arrive: +$('arrive').value, restMin: +$('restEvery').value, cold: $('cold').checked } : { more: false, maxMin: 300, stayMin: 120, detourKm: 15, onsen: false, noToll: false, arrive: 0, restMin: 0, cold: false };
  const canSleep = (d, i) => !d.via && ($('round').checked || i < dests.length - 1), sleepIdx = () => P.sleeps({ dests, round: $('round').checked, nights: +$('nights').value }).map(x => x.i);
  const stayBox = (d, i) => `<select data-stay="${i}" aria-label="${esc(d.name)}での滞在時間か宿泊" title="滞在時間。ここに泊まることもできます">${canSleep(d, i) ? `<option value="sleep" ${sleepIdx().includes(i) ? 'selected' : ''}>泊まる</option>` : ''}${STAYS.map(m => `<option value="${m}" ${!sleepIdx().includes(i) && m === (d.stay || cond().stayMin) ? 'selected' : ''}>${stayText(m)}</option>`).join('')}</select>`;
  $('destList').addEventListener('change', e => { const i = e.target.dataset.stay; if (i != null) setStay(+i, e.target.value); });
  ['nights', 'round'].forEach(k => $(k).addEventListener('change', () => { drawDests(); stale(); }));
  // 「条件適用」がオンの間だけ条件を開く（本人の希望）。泊数と出発の日時は、たたんでいても旅程に使うので、見出しの横に出す
  // 旅程ができている間は「条件適用」の欄を隠す（本人の希望）。目的地を変えて旅程と合わなくなったときと、作れなかったときは出す
  let condOpen = false; const drawCond = open => { if (open != null) condOpen = open; $('condBox').hidden = !!plan && !condOpen && ($('planOut').hasAttribute('aria-busy') || sameDests()); };
  const SEGS = ['arrive', 'restEvery']; SEGS.forEach(k => document.querySelectorAll(`[name=${k}Pick]`).forEach(x => x.addEventListener('change', () => { $(k).value = x.value; }))); // 横に並んだ中から1つ選ぶ条件。値は隠した欄に持つ
  const drawMore = () => { drawCond(); drawDepart(); const on = $('useMore').checked, [y, m, d] = $('date').value.split('-').map(Number), t = $('depart').value; $('moreSet').hidden = $('moreSet').disabled = !on; SEGS.forEach(k => { const l = [...document.querySelectorAll(`[name=${k}Pick]`)], x = l.find(x => x.value === $(k).value) || l[0]; x.checked = true; $(k).value = x.value; });
    $('condNote').textContent = on ? '' : [$('nights').selectedOptions[0].textContent, d && `${m}/${d}(${'日月火水木金土'[new Date(y, m - 1, d).getDay()]})`, t && t.replace(/^0/, '') + '発'].filter(Boolean).join('・'); };
  ['nights', 'date', 'depart'].forEach(k => $(k).addEventListener('change', () => drawMore()));
  $('useMore').addEventListener('change', () => { drawMore(); drawDests(); stale(); });
  $('stay').addEventListener('change', () => { drawDests(); if (!retime()) stale(); });
  // 旅程の中の滞在時間。上の目的地の一覧と同じ値を持つので、どちらで変えても両方がそろう
  const planStay = (d, k, { name, stay, full }, e = { name, stay: full || stay }) => `<select class="pstay" data-pstay="${d.index}-${k}" aria-label="${esc(e.name)}での滞在時間" title="滞在時間を変える">${[...new Set([...STAYS, e.stay])].sort((a, b) => a - b).map(m => `<option value="${m}" ${m === e.stay ? 'selected' : ''}>${stayText(m)}</option>`).join('')}</select>`;
  const destOf = key => { const [di, k] = key.split('-').map(Number), e = plan.days[di].events[k], same = plan.days.flatMap(d => d.events).filter(x => x.type === 'dest' && samePt(x.stop, e.stop)).indexOf(e); return dests.map((d, i) => i).filter(i => samePt(dests[i], e.stop))[same] ?? -1; }; // 同じ場所を2回訪ねるときは、回の順で対応させる
  $('planOut').addEventListener('change', e => { const key = e.target.dataset.pstay; if (!key || !plan) return; const i = destOf(key); if (i < 0) { showPlan(plan, false); return say('この場所は目的地から外れています。「旅程を作成」を押すと作り直せます。'); } dests[i] = { ...dests[i], stay: +e.target.value }; drawDests(); if (!retime()) makePlan(true); });
  function setStay(i, v) {
    const was = sleepIdx().includes(i), on = v === 'sleep', again = !!plan || busyPlan(); dests[i] = { ...dests[i], sleep: on, ...(on ? {} : { stay: +v }) };
    if (on && $('nights').value === '-1') $('nights').value = '1';
    if (was !== on) { drawDests(); if (again) makePlan(true); } else if (!retime()) stale();
  }
  // 旅程と目的地が同じなら、宿を変えずに時刻だけを計算し直す
  let timing = 0; // 計算中の件数。0になったら旅程の濃さを戻す
  function retime() {
    if (!plan || busyPlan() || plan.req.dests.length !== dests.length || !plan.req.dests.every((d, i) => samePt(d, dests[i]) && !!d.sleep === !!dests[i].sleep) || !samePt(plan.req.start, start)) return false;
    const my = ++busy; timing++; $('planOut').classList.add('timing'); // 計算の間は旅程をうすくする
    P.revise(plan, { ...plan.req, car: { ...carFor(plan.req.date), ...(Number.isFinite(plan.req.soc0) ? { startSoc: plan.req.soc0 } : {}) }, dests: dests.slice(), stayMin: cond().stayMin }, data, plan.chosen.map(c => c.leg)).then(p => { if (my !== busy) return; if (p.error) return say(p.error); const was = document.activeElement, key = was.dataset.pstay ? `[data-pstay="${was.dataset.pstay}"]` : was.dataset.eat ? `[data-eat="${was.dataset.eat}"]` : was.dataset.wayto ? `[data-wayto="${was.dataset.wayto}"]` : '', top = was.getBoundingClientRect().top, now = $('panel').scrollTop; showPlan(p, false); $('panel').scrollTop = now; const s = key && document.querySelector(key); if (s) { s.focus({ preventScroll: true }); $('panel').scrollTop += s.getBoundingClientRect().top - top; } }).catch(e => { console.error(e); if (my === busy) say('時刻を直せませんでした。「旅程を作成」を押すと作り直せます。'); }).finally(() => { $('planOut').classList.toggle('timing', --timing > 0); });
    return true;
  }
  const busyPlan = () => $('go').disabled;
  // 目的地のまわり10kmの入浴施設。目的地ごとに近い順で12か所まで。引いた地図では小さな点にする
  const bathLayer = L.layerGroup().addTo(map);
  function drawBaths() {
    bathLayer.clearLayers(); const near = new Map(), big = map.getZoom() >= 10;
    dests.filter(d => !d.via).forEach(d => P.nearest(data.onsen, d, Math.max(10, P.bathKm(d, data)), 12).forEach(o => { const was = near.get(o.x); if (o.d > .05 && (!was || o.d < was.d)) near.set(o.x, { d: o.d, from: d }); }));
    near.forEach(({ d, from }, o) => {
      const title = `${o.name}（入浴施設・${from.name}から約${d.toFixed(1)}km）`, m = big ? L.marker([o.lat, o.lon], { title, zIndexOffset: 300, icon: L.divIcon({ className: '', html: '<div class="bath">♨\uFE0E</div>', iconSize: [26, 26] }) }) : L.circleMarker([o.lat, o.lon], { radius: 4, weight: 1.5, color: '#fff', fillColor: '#d6281f', fillOpacity: 1 }).bindTooltip(esc(title));
      m.on('click', e => { L.DomEvent.stopPropagation(e); if (!fillArmed(o)) openBath(o, { name: from.name, lat: from.lat, lon: from.lon }); }).addTo(bathLayer);
    });
  }
  { let was = map.getZoom() >= 10; map.on('zoomend', () => { const z = map.getZoom() >= 10; if (z !== was) { was = z; drawBaths(); } }); }
  /* 入浴先。目的地の並びには bath の印を付けて持ち、近く（P.bathKm の範囲）の宿に結び付ける。旅程があればその日の宿、なければ「泊まる」目的地 */
  const bathAt = o => dests.findIndex(d => d.bath && samePt(d, o));
  const bathNap = b => { const l = sleepIdx().map(i => ({ i, d: P.km(b.lat, b.lon, dests[i].lat, dests[i].lon) })).filter(x => x.d <= P.bathKm(dests[x.i], data)).sort((a, c) => a.d - c.d); return l.length ? l[0].i : -1; };
  const hasBath = d => d.stops.some(s => s.bath);
  const bathNight = b => { if (!plan || !sameDests()) return null; const had = plan.days.find(d => d.night && d.stops.some(s => s.bath && samePt(s, b))); if (had) return had;
    const l = plan.days.filter(d => d.night).map(d => ({ d, k: P.km(b.lat, b.lon, d.night.spot.lat, d.night.spot.lon) })).filter(x => x.k <= P.bathKm(x.d.night.spot, data)).sort((a, c) => a.k - c.k || hasBath(a.d) - hasBath(c.d)); return l.length ? l[0].d : null; };
  const showAt = el => document.dispatchEvent(new CustomEvent('carcam:show', { detail: el })); // スマホ版は、閉じている下の画面を開いて見せる（phone.js）
  async function setBath(b) {
    if (busyPlan()) return; const i = bathAt(b), day = bathNight(b);
    if (day) { const on = i < 0; await pickBath(day.index, on ? b : null); const x = on && document.querySelector(`.soak [data-d="${day.index}"]`); if (x) { tab('plan'); const pn = $('panel'), rt = $('route'); pn.scrollTop += x.getBoundingClientRect().top - (getComputedStyle(rt).position === 'sticky' ? rt : $('ptabs')).getBoundingClientRect().bottom - 90; showAt(x); } return; }
    if (i >= 0) { dests.splice(i, 1); map.closePopup(); drawDests(); stale(); return; }
    const n = bathNap(b); toPlan();
    if (n < 0) { say('近くに「泊まる」場所がないため、入浴先に指定できません。先に泊まる場所を目的地に追加するか、旅程を作成してください。'); return showAt($('planMsg')); }
    const home = dests[n]; dests = dests.filter(d => !(d.bath && bathNap(d) === n)); dests.splice(dests.indexOf(home), 0, copy({ ...b, via: true, bath: true })); map.closePopup(); drawDests(); stale(); showAt($('destList'));
  }
  // 入浴場所は、宿泊先の中にぶら下がる目的地の形で見せる（目的地の一覧と旅程で同じ形）
  const soakBox = (link, name, attr) => `<div class="soak"><i role="img" aria-label="入浴場所">♨\uFE0E</i><span>${link}</span><button type="button" class="out" ${attr} aria-label="入浴場所の${esc(name)}を外す" title="外す">×</button></div>`;
  const soakRow = i => { const k = dests.findIndex(b => b.bath && bathNap(b) === i); return k < 0 ? '' : soakBox(`<button type="button" class="link" data-act="bath" data-n="${esc(dests[k].name)}" data-la="${dests[k].lat}" data-lo="${dests[k].lon}">${esc(dests[k].name)}</button>`, dests[k].name, `data-act="unsoak" data-b="${k}"`); };
  const shownDests = () => dests.map((d, i) => ({ d, i })).filter(x => !x.d.bath); // 入浴場所は旅程の中だけに出し、目的地の一覧には出さない
  const drawDests = () => { drawMore(); drawPicks(); drawBaths(); drawClear(); destBox(destOpen); const l = shownDests(), nap = sleepIdx(); $('destList').innerHTML = l.map(({ d, i }) => `<li class="${nap.includes(i) ? 'nap' : ''}">${l.length > 1 ? `<button type="button" class="grab" data-grab="${i}" aria-label="${esc(d.name)}の順番を変える。ドラッグか上下の矢印キーで動かせます" title="ドラッグで順番を変更"></button>` : ''}${d.via ? '<i class="viatag" style="font-style:normal">経由</i>' : ''}<span>${esc(d.name)}</span>${stayBox(d, i)}<button type="button" data-rm="${i}" aria-label="${esc(d.name)}を外す" title="外す">×</button>${nap.includes(i) ? soakRow(i) : ''}</li>`).join(''); };
  // 目的地・経由地と旅程をまとめて消す。次の目的地を入れるまでは、同じボタンで取り消せる
  let cleared = null;
  function drawClear() { const any = dests.length > 0 || !!plan; if (any) cleared = null; $('clearPlan').hidden = !any && !cleared; $('clearPlan').textContent = any ? '旅程をクリア' : 'クリアを取り消す'; if (plan) drawSave(); else $('saveBox').innerHTML = ''; }
  $('clearPlan').onclick = () => {
    ++busy; $('go').disabled = false; $('go').textContent = '旅程を作成'; map.closePopup(); // 計算中なら、その結果は使わない
    if (cleared) { const c = cleared; setDate(c.date); setDepart(c.depart); dests = c.dests; plan = c.plan; redo = c.redo; ways = c.ways; drawDests(); say(''); if (plan) showPlan(plan, false); else drawPlanSpots(); return; }
    cleared = { plan, dests: plan && $('planOut').hasAttribute('aria-busy') ? plan.req.dests.slice() : dests, redo, ways, date: $('date').value, depart: $('depart').value }; const c = cleared; redo = null; ways = new Map(); alt = wayDay = null;
    plan = null; dests = []; $('destInput').value = ''; $('planOut').innerHTML = ''; planLayer.clearLayers(); mealLayer.clearLayers(); sightLayer.clearLayers(); drawWays(); drawButler(); say(''); cleared = c; drawDests(); setDate(iso(new Date())); setDepart('09:00'); /* 出発の日時は初期設定に戻す。取り消すと、元の日時に戻る */ drawPlanSpots(); $('panel').scrollTop = 0; idleReady();
  };
  drawStart();
  // 目的地が多く、固定すると下の旅程がほとんど見えなくなるときは、固定を外す
  // スクロール棒は、上に固定した欄（#route）の下から出す（PC版だけ。スマホ版の棒は端末のもの）
  if (!window.PHONE) $('panel').classList.add('lowbar');
  const fitRoute = () => { const r = $('route'); r.classList.toggle('tall', r.offsetHeight > $('panel').clientHeight - 260); $('panel').style.setProperty('--bar', (getComputedStyle(r).position === 'sticky' ? r.offsetHeight : 0) + 'px'); };
  { const o = new ResizeObserver(fitRoute); o.observe($('route')); o.observe($('panel')); }
  $('destList').onclick = e => { const b = e.target.dataset; if (b.rm && dests[+b.rm].via && plan) { toggleVia(dests[+b.rm]); return; } if (b.rm) dropDest(+b.rm); };
  /* ---- 目的地の並べ替え ---- 順番が変わったら、旅程があれば自動で作り直す */
  function moveDest(from, to) {
    if (from === to || to < 0 || to >= dests.length) return;
    const again = !!plan || busyPlan(); dests.splice(to, 0, dests.splice(from, 1)[0]); drawDests(); if (again) makePlan(true);
  }
  $('destList').addEventListener('keydown', e => {
    const g = e.target.closest('.grab'), by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!g || !by) return;
    e.preventDefault(); const l = shownDests(), at = l.findIndex(x => x.i === +g.dataset.grab), to = at + by; if (to >= 0 && to < l.length) moveDest(l[at].i, l[to].i); const n = $('destList').querySelectorAll('.grab')[Math.max(0, Math.min(l.length - 1, to))]; if (n) n.focus();
  });
  // つまみは指でもマウスでも、行の名前はマウスのときだけ持てる（指では画面のスクロールになるため）
  $('destList').addEventListener('pointerdown', e => {
    const li = e.target.closest('li'), grab = e.target.closest('.grab'); if (!li || shownDests().length < 2 || e.button || !(grab || (e.pointerType === 'mouse' && !e.target.closest('button, select')))) return;
    e.preventDefault(); const ol = $('destList'), panel = $('panel'), rows = [...ol.children], from = rows.indexOf(li), top0 = ol.getBoundingClientRect().top, box = rows.map(r => { const b = r.getBoundingClientRect(); return { y: b.top, h: b.height }; });
    const step = rows.length > 1 ? (box[1].y - box[0].y - box[0].h) + box[from].h : 0; let y = e.clientY, to = from, on = false, tick = 0;
    const draw = () => {
      const dy = y - e.clientY - (ol.getBoundingClientRect().top - top0), mid = box[from].y + box[from].h / 2 + dy; // 画面が送られた分も足す
      to = from; rows.forEach((r, i) => { const m = box[i].y + box[i].h / 2; if (i < from && mid < m) to = Math.min(to, i); if (i > from && mid > m) to = i; });
      rows.forEach((r, i) => { r.style.transform = i === from ? `translateY(${dy}px)` : i > from && i <= to ? `translateY(${-step}px)` : i < from && i >= to ? `translateY(${step}px)` : ''; });
    };
    // 端まで持っていったら、画面を送る
    const roll = () => { const b = panel.getBoundingClientRect(), d = y < b.top + 30 ? -6 : y > b.bottom - 30 ? 6 : 0; if (d) { panel.scrollTop += d; draw(); } tick = requestAnimationFrame(roll); };
    const move = ev => { if (ev.pointerId !== e.pointerId) return; if (!li.isConnected) return end(false); y = ev.clientY; if (!on && Math.abs(y - e.clientY) > 4) { on = true; li.classList.add('held'); ol.classList.add('sorting'); tick = requestAnimationFrame(roll); } if (on) draw(); };
    const end = ok => { cancelAnimationFrame(tick); ['pointermove', 'pointerup', 'pointercancel'].forEach(k => window.removeEventListener(k, k === 'pointermove' ? move : up)); document.removeEventListener('keydown', esc1, true); ol.classList.remove('sorting'); li.classList.remove('held'); rows.forEach(r => { r.style.transform = ''; }); if (ok && on && li.isConnected) { const l = shownDests(); moveDest(l[from].i, l[to].i); } };
    const up = ev => { if (ev.pointerId === e.pointerId) end(ev.type === 'pointerup'); }, esc1 = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); end(false); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); document.addEventListener('keydown', esc1, true);
  });
  const resolveDest = combo($('destInput'), d => { addDest(d); map.setView([d.lat, d.lon], Math.max(map.getZoom(), 12), { animate: false }); }); // 選んだ目的地と、まわりの入浴施設を見せる

  /* ---- 目的地の周辺と、途中の名所 ---- */
  const GROUPS = { 自然: '滝 岬 峡谷 湖 砂丘 海岸 洞窟 湿原 高原 景勝地', 歴史: '世界遺産 古い町並み 城 神社 寺 史跡', 温泉: '温泉', 遊ぶ: '展望塔 橋 公園 水族館 動物園 遊園地 美術館 博物館 名所' };
  const groupOf = {}; Object.entries(GROUPS).forEach(([g, l]) => l.split(' ').forEach(k => { groupOf[k] = g; }));
  const sights = (window.SIGHTS || []).map((a, i) => ({ i, name: a[0], kind: a[1], lat: a[2], lon: a[3], fame: a[4], pref: a[5] || '' }));
  const sightLayer = L.layerGroup().addTo(map), destNames = l => (l.some(d => !d.via) ? l.filter(d => !d.via) : l).map(d => d.name).join('・');
  const AROUND = 15; // 目的地の周辺とみなす距離（km）
  const WAYFIRST = 15; // 途中の候補を最初に出す数（本人の希望で6から増やした）
  const nearShut = new Set(), nearGroup = new Map(), nearKey = d => d.lat + ',' + d.lon; // 周辺の候補は、目的地ごとに開閉と種類を覚える
  let sightMax = WAYFIRST, aroundMax = new Map(), sightGroup = '', sightOpen = true, spares = [];
  const isVia = s => dests.some(d => d.via && !d.fest && samePt(d, s));
  const inGroup = (s, g = sightGroup) => !g || groupOf[s.kind] === g, mainDests = () => plan.req.dests.filter((d, i, a) => !d.via && a.findIndex(x => samePt(x, d)) === i);
  // 目的地そのもの。検索で入れた目的地は、名所の登録と少し場所がずれることがあるので、名前でも見分ける
  const isDest = (s, d, k) => { const a = norm(s.name), b = norm(d.name); return k < .1 || (k < 1.5 && (a.includes(b) || b.includes(a))); };
  // 目的地ごとの周辺の名所。有名さと近さで選ぶ。二つの目的地に近いものは、近い方にだけ出す
  const tally = l => l.reduce((n, c) => { const g = groupOf[c.spot.kind]; n[g] = (n[g] || 0) + 1; n[''] = (n[''] || 0) + 1; return n; }, {}); // 種類ごとの件数
  const kTabs = (n, now, d) => ['', ...Object.keys(GROUPS)].map(g => `<button type="button" data-act="kind" data-g="${g}" data-n="${d}" aria-pressed="${g === now}">${g || 'すべて'}<small>${n[g] || 0}</small></button>`).join('');
  function around() {
    const ds = mainDests().map(d => ({ d, l: [] }));
    sights.forEach(s => {
      if (isVia(s) || P.overSea(s, plan.req.dests)) return;
      const near = ds.map(o => ({ o, k: P.km(o.d.lat, o.d.lon, s.lat, s.lon) })).sort((a, b) => a.k - b.k)[0];
      if (near && near.k <= AROUND && !plan.req.dests.some(d => isDest(s, d, P.km(d.lat, d.lon, s.lat, s.lon)))) near.o.l.push({ spot: s, d: near.k, score: Math.log(s.fame) * 10 - near.k * 1.2 });
    });
    return ds.map(({ d, l }) => ({ d, n: tally(l), l: l.filter(c => inGroup(c.spot, nearGroup.get(nearKey(d)) || '')) })).map(({ d, n, l }) => ({ d, n, all: l.length, list: l.sort((a, b) => b.score - a.score).slice(0, aroundMax.get(nearKey(d)) || 5) }));
  }
  // 有名なものに偏って一か所に固まらないよう、道のりを10に分けて順に選ぶ
  function suggest() {
    const r = plan.req, best = new Map();
    P.along(plan.baseLegs, sights.filter(s => !mainDests().some(d => P.km(d.lat, d.lon, s.lat, s.lon) <= AROUND)), r.detourKm).forEach(c => { const o = best.get(c.spot.i); if (!o || c.off < o.off - .5) best.set(c.spot.i, c); });
    const found = [...best.values()].filter(c => !isVia(c.spot) && !P.overSea(c.spot, r.dests) && P.km(r.start.lat, r.start.lon, c.spot.lat, c.spot.lon) > 8 && !r.dests.some(d => P.km(d.lat, d.lon, c.spot.lat, c.spot.lon) < .7));
    const n = tally(found), l = found.filter(c => inGroup(c.spot)); l.forEach(c => { c.score = Math.log(c.spot.fame) * 10 - c.off * .7; });
    const bins = Array.from({ length: 10 }, () => []); l.sort((a, b) => b.score - a.score).forEach(c => bins[Math.min(9, Math.floor(c.t / plan.total * 10))].push(c));
    const out = []; for (let k = 0; out.length < l.length; k++) out.push(...bins.map(b => b[k]).filter(Boolean).sort((a, b) => b.score - a.score));
    return { n, all: l.length, list: out.slice(0, sightMax).sort((a, b) => a.t - b.t) };
  }
  function drawSights() {
    sightLayer.clearLayers(); peek(null); const box = $('sightBox'); if (!plan || !box) return;
    const evs = festHtml(), { n: wayN, all, list } = suggest(), close = around(), vias = dests.filter(d => d.via && !d.bath && d.shop == null), row = (n, sub, attr, on) => `<li><button type="button" class="pick" data-act="${on ? 'viaSee' : 'sight'}" ${attr}><span><b>${esc(n)}</b><small>${sub}</small></span></button><button type="button" class="add ${on ? 'on' : ''}" data-act="via" ${attr} aria-label="${esc(n)}を経由地${on ? 'から外す' : 'に追加'}">${on ? '外す' : '＋ 追加'}</button></li>`;
    // 目的地の周辺の候補は、その目的地を訪ねる日の枠の中に出す（本人の希望）
    const nearHtml = ({ d, n, all, list }, i) => { const cur = nearGroup.get(nearKey(d)) || ''; return `<details class="sights nearby" data-k="${nearKey(d)}" ${nearShut.has(nearKey(d)) ? '' : 'open'}><summary>${esc(d.name)}の周辺の候補（${all}件）</summary><div class="ktabs" role="group" aria-label="${esc(d.name)}の周辺の名所の種類">${kTabs(n, cur, i)}</div>${list.length ? `<ul>${list.map(c => row(c.spot.name, `${c.spot.kind}・約${c.d < 1 ? '1km以内' : Math.round(c.d) + 'km'}`, `data-s="${c.spot.i}"`, false)).join('')}</ul>` : `<p class="note">${AROUND}km以内に候補がありません。</p>`}${all > list.length ? `<button type="button" class="more" data-act="moreAround" data-n="${i}">さらに表示（あと${all - list.length}か所）</button>` : ''}</details>`; };
    const slots = [...document.querySelectorAll('#planOut .nearBox')], dayOf = d => plan.days.findIndex(x => x.stops.some(s => s.role === 'dest' && samePt(s, d)) || (x.night && samePt(x.night.spot, d))), put = slots.map(() => '');
    close.forEach((o, i) => { const k = dayOf(o.d); put[k < 0 ? 0 : k] += nearHtml(o, i); }); slots.forEach((x, i) => { x.innerHTML = put[i]; });
    box.innerHTML = `<details class="sights" ${sightOpen ? 'open' : ''}><summary>途中の名所${evs ? '・イベント' : ''}</summary>
      ${vias.length ? '<h4 class="hvia">追加した経由地</h4><ul>' : ''}${vias.map(d => row(d.name, '経由地に追加済み', `data-lat="${d.lat}" data-lon="${d.lon}"${d.fest ? ` data-f="${esc(d.fest.id)}"` : ''}`, true)).join('')}${vias.length ? '</ul>' : ''}${evs}
      <h4 class="hway">途中（${all}件）</h4><div class="ktabs" role="group" aria-label="途中の名所の種類">${kTabs(wayN, sightGroup, '')}</div><ul>${list.map(c => row(c.spot.name, `${c.spot.kind}・ルートから約${c.off < 1 ? '1km以内' : Math.round(c.off) + 'km'}`, `data-s="${c.spot.i}"`, false)).join('')}</ul>
      ${list.length ? '' : '<p class="note">ルートの近くに候補がありません。</p>'}${all > list.length ? `<button type="button" class="more" data-act="moreSights">さらに表示（あと${all - list.length}か所）</button>` : ''}</details>`;
    box.querySelector('details').ontoggle = e => { sightOpen = e.target.open; };
    [...new Map([...list, ...close.flatMap(o => o.list), ...spares.flatMap(o => o.list)].map(c => [c.spot.i, c])).values()].forEach(c => L.marker([c.spot.lat, c.spot.lon], { title: '名所: ' + c.spot.name, zIndexOffset: 500, icon: L.divIcon({ className: '', html: `<div class="star${store.favs.includes(places[c.spot.i].id) ? ' fav' : ''}">★</div>`, iconSize: [26, 26] }) }).on('click', () => { if (!fillArmed(c.spot)) openSight(c.spot); }).addTo(sightLayer));
    festMarks(festAll.slice(0, festMax).map(o => o.e), sightLayer);
  }
  // 名所の一覧の行にマウスを合わせたら、地図は動かさずに、その場所へ小さな吹き出しと輪を出す。画面の外なら、端にその方向を示す
  const peekLayer = L.layerGroup().addTo(map); let peeked = null;
  // 旅程の行（かその中の場所のリンク）と、目的地の欄の行が指す場所。候補の一覧の行なら null
  function rowPlace(el) {
    const r = el.closest('#destList li'); if (r) { const d = dests[+(r.querySelector('[data-rm]') || { dataset: {} }).dataset.rm]; return d ? { name: d.name, lat: d.lat, lon: d.lon, sub: d.via ? '経由地' : '目的地' } : null; }
    const li = el.closest('.tl li'), b = li && (el.matches('button') ? el : li.querySelector('[data-act=goto],[data-act=open]')); if (!b || !plan) return null;
    const p = b.dataset.act === 'open' ? byId.get(b.dataset.id) : goAt(plan.days[+b.dataset.d], b.dataset.k), t = li.querySelector('time'); if (!p) return null;
    return { name: p.called || b.textContent, lat: p.lat, lon: p.lon, pid: p.pid, sub: b.closest('.soak') ? '入浴' : t ? t.innerText.trim().replace(/\s*\n\s*/g, ' ') : '有料道路に入る付近' };
  }
  function peek(li) {
    if (li === peeked) return; peeked = li; peekLayer.clearLayers(); if (!li) return; const eat = peekRange(li);
    const own = rowPlace(li) || eat, b = own ? li : li.querySelector('[data-s],[data-f],[data-lat],[data-id],[data-g]'); if (!b) return; const { s, f, lat, lon, id, g } = b.dataset, at = own ? own : s ? sights[+s] : f && festById.get(f) || (g ? found[+g] : !lat && id && byId.get(id)) || (lat ? { lat: +lat, lon: +lon } : null); if (!at || (openPop && openPop.getLatLng().distanceTo([at.lat, at.lon]) < 1)) return; // もう詳しい吹き出しが出ている
    const name = at.name || (li.querySelector('b') || li).textContent, sub = own ? own.sub : (li.querySelector('small') || {}).textContent || ((li.querySelector('.meta') || {}).innerText || '').split('\n')[0], size = map.getSize(), p = map.latLngToContainerPoint([at.lat, at.lon]), x = Math.max(16, Math.min(size.x - 16, p.x)), y = Math.max(16, Math.min(size.y - 16, p.y)), out = x !== p.x || y !== p.y;
    const pos = out ? map.containerPointToLatLng([x, y]) : L.latLng(at.lat, at.lon), left = x > size.x - 200, right = x < 200;
    if (own !== eat || out) L.circleMarker(pos, { radius: out ? 7 : 17, weight: out ? 2 : 4, color: out ? '#fff' : '#d6281f', fillColor: '#d6281f', fillOpacity: out ? 1 : 0, interactive: false, renderer: bigRv }).addTo(peekLayer);
    if (own && own.pid) return peekMeal(own, pos, x, y, out, size);
    const dir = left ? 'left' : right ? 'right' : y < 110 ? 'bottom' : 'top', o = out ? 10 : 20;
    L.tooltip({ permanent: true, direction: dir, className: 'peek', offset: { left: [-o, 0], right: [o, 0], bottom: [0, o], top: [0, -o] }[dir] }).setLatLng(pos).setContent(`<b>${esc(name)}</b><span>${esc(sub)}</span>${out ? '<span>地図の外にあります</span>' : ''}`).addTo(peekLayer);
  }
  // 昼食の行では、お店を探す範囲を地図に点線で出す。お店がまだなら、範囲の説明も出す（返したものを吹き出しにする）
  function peekRange(el) {
    const li = el.closest('.tl li'), t = li && li.querySelector('.mealttl'); if (!t || !plan) return null; const [di, k] = t.dataset.k.split('-').map(Number), d = plan.days[di], e = d && d.events[k]; if (!e || e.type !== 'lunch') return null;
    const key = mealKey(d, e); if (rangeNow && rangeNow.key === key) return null; const { at, r, word } = mealAim.get(key) || { at: mealAt(d, e), r: 5, word: '' }; rangeShape(at, r, word).addTo(peekLayer);
    return { name: '昼食のお店を探す範囲', lat: at.lat, lon: at.lon, sub: `点線の中（${word ? '縦横約' + r * 2 + 'km' : '約' + r + 'km以内'}）` };
  }
  // 昼食のお店は、名前を文字では持てないので、Googleの部品を吹き出しの中に出す
  function peekMeal(own, pos, x, y, out, size) {
    const mid = x > 165 && x < size.x - 165, right = x < size.x / 2, dir = mid ? y < size.y / 2 ? 'bottom' : 'top' : right ? 'right' : 'left', w = Math.max(180, Math.min(300, mid ? 300 : (right ? size.x - x : x) - 50)), o = out ? 10 : 20, el = document.createElement('div');
    el.style.width = w + 'px'; el.innerHTML = `<b>昼食のお店</b><span>${esc(own.sub)}</span>${out ? '<span>地図の外にあります</span>' : ''}<div class="mealcard"></div>`;
    const tip = L.tooltip({ permanent: true, direction: dir, className: 'peek meal', opacity: 1, offset: { left: [-o, 0], right: [o, 0], bottom: [0, o], top: [0, -o] }[dir] }).setLatLng(pos).setContent(el).addTo(peekLayer);
    mealInto(el.querySelector('.mealcard'), own.pid, () => { if (peekLayer.hasLayer(tip)) tip._updatePosition(); });
  }
  // 吹き出しの中の入浴施設にマウスを合わせたら、その吹き出しは開いたまま、場所を地図に示す。名前は吹き出しに重ならない側へ出す
  map.createPane('peekTop').style.zIndex = 760; map.getPane('peekTop').style.pointerEvents = 'none'; const peekTop = L.svg({ pane: 'peekTop' });
  // 吹き出しは、地図のボタン・出典の文字・案内・執事より上に出す（本人の希望）。地図の層の中では上に出せないので、外へ出した入れ物に移し、動きだけを地図に合わせる
  { const mp = map.getPane('mapPane'), top = document.createElement('div'), same = () => { top.className = mp.className; top.style.transform = mp.style.transform; top.style.left = mp.style.left; top.style.top = mp.style.top; };
    top.style.zIndex = 1100; top.append(map.getPane('popupPane'), map.getPane('peekTop')); map.getContainer().append(top); same(); new MutationObserver(same).observe(mp, { attributes: true, attributeFilter: ['style', 'class'] }); }
  function peekBath(b) {
    if (b === peeked) return; peeked = b; peekLayer.clearLayers(); document.querySelectorAll('.leaflet-popup.see').forEach(x => x.classList.remove('see')); if (!b || !openPop) return;
    const la = +b.dataset.la, lo = +b.dataset.lo, from = openPop.getLatLng(), far = P.km(from.lat, from.lng, la, lo), m = $('map').getBoundingClientRect(), r = b.closest('.leaflet-popup').getBoundingClientRect(), box = { l: r.left - m.left, r: r.right - m.left, t: r.top - m.top, b: r.bottom - m.top };
    const size = map.getSize(), p = map.latLngToContainerPoint([la, lo]), x = Math.max(16, Math.min(size.x - 16, p.x)), y = Math.max(16, Math.min(size.y - 16, p.y)), out = x !== p.x || y !== p.y, under = x > box.l - 12 && x < box.r + 12 && y > box.t - 12 && y < box.b - 4, W = 285;
    // 吹き出しの陰になるときは、吹き出しを透かして場所を見せ、あいている横へ線を引いて名前を出す
    if (under) b.closest('.leaflet-popup').classList.add('see');
    const right = under ? (size.x - box.r > W && (x - box.l > box.r - x || box.l < W)) : x > box.r ? x < size.x - W : x < W, side = under || x < box.l || x > box.r || y < 60 || y > size.y - 60, dir = side ? (right ? 'right' : 'left') : y < box.t ? 'top' : 'bottom';
    const at = map.containerPointToLatLng([x, y]), end = under ? map.containerPointToLatLng([right ? box.r + 8 : box.l - 8, y]) : at, o = under ? 0 : out ? 10 : 20, line = { pane: 'peekTop', renderer: peekTop, interactive: false };
    if (under) L.polyline([map.containerPointToLatLng([x + (right ? 17 : -17), y]), end], { ...line, color: '#d6281f', weight: 3 }).addTo(peekLayer);
    L.circleMarker(at, { ...line, radius: out ? 7 : 17, weight: out ? 2 : 4, color: out ? '#fff' : '#d6281f', fillColor: '#d6281f', fillOpacity: out ? 1 : 0 }).addTo(peekLayer);
    L.tooltip({ pane: 'peekTop', permanent: true, direction: dir, className: 'peek', offset: { left: [-o, 0], right: [o, 0], bottom: [0, o], top: [0, -o] }[dir] }).setLatLng(end).setContent(`<b>${esc(b.dataset.n)}</b><span>入浴施設・ここから約${far.toFixed(1)}km</span>${out ? '<span>地図の外にあります</span>' : ''}`).addTo(peekLayer);
  }
  map.on('popupclose', () => peekBath(null));
  if (matchMedia('(hover: hover)').matches) {
    ['mouseover', 'focusin'].forEach(t => $('map').addEventListener(t, e => { const b = e.target.closest('.leaflet-popup [data-act=bath]'); if (b) peekBath(b); }));
    ['mouseout', 'focusout'].forEach(t => $('map').addEventListener(t, e => { if (e.target.closest('.leaflet-popup [data-act=bath]')) peekBath(null); }));
    $('planOut').addEventListener('mouseover', e => peek(e.target.closest('.tl [data-act=goto],.tl [data-act=open],.sights li,.tl li.stop'))); $('planOut').addEventListener('mouseleave', () => peek(null));
    $('results').addEventListener('mouseover', e => peek(e.target.closest('#results > li'))); $('results').addEventListener('mouseleave', () => peek(null));
  $('favs').addEventListener('mouseover', e => peek(e.target.closest('#favs > li'))); $('favs').addEventListener('mouseleave', () => peek(null));
  $('hits').addEventListener('mouseover', e => peek(e.target.closest('#hits > li'))); $('hits').addEventListener('mouseleave', () => peek(null));
    $('destList').addEventListener('mouseover', e => peek(e.buttons ? null : e.target.closest('#destList li'))); ['mouseleave', 'pointerdown', 'click'].forEach(t => $('destList').addEventListener(t, () => peek(null)));
    map.on('movestart', () => peek(null));
  }
  function openSight(s) {
    const id = places[s.i].id, fav = store.favs.includes(id), act = (a, t) => `<button data-act="${a}" data-id="${esc(id)}">${t}</button>`;
    popup([s.lat, s.lon], `<h3>${esc(s.name)}</h3>${aboutLine(s)}${ruleLine(s)}${openLine(s)}${parkLine(s)}${bathLine(s)}${siteHtml(s, true)}${gLink(s)}${gbox(s, s.name)}<div class="actions">${act('dest', '目的地に追加')}${act('start', '出発地にする')}<button data-act="fav" data-id="${esc(id)}" aria-pressed="${fav}">${fav ? '★ お気に入り' : '☆ お気に入り'}</button>${plan && (isVia(s) || !mainAt(s)) ? `<button class="primary" data-act="via" data-s="${s.i}">${isVia(s) ? '経由地から外す' : '経由地に追加'}</button>` : ''}</div>`, { ...s, famous: true }, { ...spotTop(places[s.i]), sub: subOf(kindText(places[s.i]).slice((places[s.i].sub || KINDS[places[s.i].kind].n).length).replace(/^・/, ''), s.pref, start && away(s)) }); fillAbout(s); backTo(s, () => openSight(s));
  }
  // 経由地を足す・外す。足すときは、いちばん遠回りにならない順番に入れる
  // day を渡すと、その日のうちに寄る順番で入れる（at は目的地の並びの位置）
  async function toggleVia(s, day, spot, hold) {
    if (!plan) return; if (!dests.some(d => sameVia(d, s)) && mainAt(s)) { map.closePopup(); say(`「${mainAt(s).name}」は、もう目的地に入っています。`); seeMsg(); return; } // 経由地と目的地の両方には入れない
    const my = ++busy, before = dests.slice(), at = dests.findIndex(d => sameVia(d, s)), pos = $('panel').scrollTop, boxAt = () => { const x = hold ? [...document.querySelectorAll('.nearby, .spare, .shopbox')].find(x => (x.dataset.k || x.dataset.d) === hold) : $('sightBox'); return x ? x.getBoundingClientRect().top : top0; }, /* 押した枠がなくなったら、動かさない */ top0 = boxAt(), inBox = !!hold || top0 < $('panel').getBoundingClientRect().top + $('panel').clientHeight / 2; // 名所の一覧から押したときは、上の旅程が伸び縮みしても一覧の位置を保つ
    let legs = null;
    if (at >= 0) { dests.splice(at, 1); if (plan.req.dests.length === before.length) legs = plan.chosen.map(c => c.leg > at ? c.leg - 1 : c.leg); }
    else if (day != null) { dests.splice(spot, 0, copy({ ...s, via: true, stay: s.rest || (s.shop >= 0 ? 30 : 60) })); legs = plan.chosen.map((c, i) => i < day ? c.leg : c.leg + 1); }
    else {
      const pts = [start, ...dests, ...($('round').checked ? [start] : [])], d = (a, b) => P.km(a.lat, a.lon, b.lat, b.lon); let bi = 0, bv = Infinity;
      for (let i = 0; i < pts.length - 1; i++) { const v = d(pts[i], s) + d(s, pts[i + 1]) - d(pts[i], pts[i + 1]); if (v < bv - .01) { bv = v; bi = i; } }
      dests.splice(bi, 0, copy({ ...s, via: true, stay: 60 }));
    }
    if (dests.every(d => d.bath)) { dests = before; say('経由地だけが残っています。先に目的地を追加してください。'); return; }
    await reviseDests(my, before, legs, pos, boxAt, top0, inBox);
  }
  // その日の入浴場所が、目的地の並びの何番目か（なければ -1）と、入れるなら何番目か。泊まる目的地に着く前、宿の直前に入れる
  function bathSlot(day, p = plan) {
    const list = d => d.stops.filter(s => s.role === 'dest'), n0 = p.days.slice(0, day).reduce((a, d) => a + list(d).length, 0), l = list(p.days[day]), i = l.findIndex(s => s.bath);
    return { cur: i < 0 ? -1 : n0 + i, at: n0 + l.length - (l.length && l[l.length - 1].slept ? 1 : 0) };
  }
  const sameDests = () => plan.req.dests.length === dests.length && plan.req.dests.every((d, i) => samePt(d, dests[i]));
  // 宿の近くの入浴場所を選ぶ。1晩に1か所。選び直すと入れ替え、b がなければ外す
  async function pickBath(day, b) {
    if (!plan || busyPlan() || !plan.days[day]) return;
    if (!sameDests()) return say('目的地が変わっています。先に「旅程を作成」を押してください。');
    const { cur, at } = bathSlot(day), my = ++busy, before = dests.slice(), pos = $('panel').scrollTop, stop = b && copy({ ...b, via: true, bath: true }); let legs = plan.chosen.map(c => c.leg);
    if (cur >= 0) { dests.splice(cur, 1, ...(stop ? [stop] : [])); if (!stop) legs = legs.map(l => l > cur ? l - 1 : l); }
    else if (stop) { dests.splice(at, 0, stop); legs = legs.map((l, i) => i < day ? l : l + 1); } else return;
    const boxAt = () => { const x = document.querySelector(`.baths[data-d="${day}"]`); return x ? x.getBoundingClientRect().top : 0; };
    await reviseDests(my, before, legs, pos, boxAt, boxAt(), true); // 上の行が増えても、押した枠の位置を保つ
  }
  async function reviseDests(my, before, legs, pos, boxAt, top0, inBox) {
    map.closePopup(); drawDests(); $('go').disabled = true; $('go').textContent = '旅程を直しています'; say(''); $('planOut').setAttribute('aria-busy', 'true');
    const undo = t => { dests = before; drawDests(); drawSights(); say(t); };
    try {
      const p = await P.revise(plan, { ...plan.req, start, dests: dests.slice(), round: $('round').checked }, data, $('round').checked === plan.req.round ? legs : null); if (my !== busy) return;
      if (p.error) return undo(p.error);
      if (p.days.length !== plan.days.length) folded.clear();
      showPlan(p, false); $('panel').scrollTop = pos; if (inBox) $('panel').scrollTop += boxAt() - top0;
    } catch (e) { console.error(e); if (my === busy) undo('旅程を直せませんでした。もう一度お試しください。'); }
    finally { $('planOut').removeAttribute('aria-busy'); if (my === busy) { $('go').disabled = false; $('go').textContent = '旅程を作成'; } }
  }

  /* ---- 週末イベント ----
     別に作っている「週末イベント」の情報（毎週更新）を読む。約2週間先までの土日。奈良・京都・大阪と、別のファイルの滋賀・和歌山・三重。
     位置は、情報に付いていればそれを、なければ data/venues.js の表、名所の名前、市町村の中心の順で決める */
  const FEED = 'https://black8123.github.io/widget-data/weekend_events.json', MORE = FEED.replace('.json', '_more.json'), FESTS = 'carcam.events', VENUES = window.VENUES || { place: {}, city: {}, frame: [] };
  const isoDay = (s, i) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + i)); }, mdw = s => { const [y, m, d] = s.split('-').map(Number); return `${m}/${d}（${'日月火水木金土'[new Date(y, m - 1, d).getDay()]}）`; };
  let fests = [], festInfo = null, festById = new Map(), festMax = 5, festAll = [];
  const bigSights = sights.map(s => ({ s, n: norm(s.name) })).filter(x => x.n.length >= 3).sort((a, b) => b.n.length - a.n.length);
  function festPos(e, pref) {
    if (Number.isFinite(e.lat) && Number.isFinite(e.lon)) return { lat: e.lat, lon: e.lon, rough: !!e.rough };
    const v = VENUES.place[e.place + '|' + e.area]; if (v) return { lat: v[0], lon: v[1], rough: !!v[2] };
    const c = VENUES.city[pref + e.area] || VENUES.city[pref + e.area.replace(/^(.+?市).+区$/, '$1')], n = norm(e.place), x = c && bigSights.find(x => x.s.pref === pref && n.includes(x.n) && P.km(c[0], c[1], x.s.lat, x.s.lon) < 20);
    return x ? { lat: x.s.lat, lon: x.s.lon, rough: false } : c ? { lat: c[0], lon: c[1], rough: true } : null;
  }
  function takeFests(j) {
    if (!j || !Array.isArray(j.events)) return false; const txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', out = new Map();
    j.events.forEach(e => {
      if (!e || typeof e.title !== 'string' || !Array.isArray(e.dates)) return; const area = txt(e.area, 40), pref = { 奈良: '奈良県', 京都: '京都府', 大阪: '大阪府', 滋賀: '滋賀県', 和歌山: '和歌山県', 三重: '三重県' }[e.pref] || txt(e.pref, 10), dates = e.dates.filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).sort(), at = dates.length && festPos({ ...e, place: txt(e.place, 80), area }, pref); if (!at) return;
      const id = e.title.slice(0, 80) + '|' + txt(e.place, 80); out.set(id, { ev: true, id, name: e.title.slice(0, 80), place: txt(e.place, 80), area, pref, ...at, dates, time: txt(e.time, 60), tag: txt(e.tag, 12) || 'その他', note: /^[\d\/・、,〜～\-\s（）()月日土のみ]*$/.test(txt(e.note, 80)) ? '' : txt(e.note, 80), url: safeUrl(e.url) });
    });
    if (!out.size) return false; fests = [...out.values()]; festById = out; festInfo = { area: txt(j.area, 40), at: txt(j.generated, 30).slice(0, 10) }; return true;
  }
  try { takeFests(JSON.parse(localStorage.getItem(FESTS))); } catch (e) { /* ネットから読む */ }
  let festAt = 0;
  async function loadFests() {
    festAt = Date.now(); const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    try { const read = async u => { const r = await fetch(u + '?d=' + iso(new Date()), { signal: stop.signal }); if (!r.ok) throw new Error(r.status); return r.json(); }, [j, more] = await Promise.all([read(FEED), read(MORE).catch(() => null)]); // 3県の分は、読めなくてもほかを出す
      if (more && Array.isArray(more.events) && more.events.length && Array.isArray(j.events)) { j.events = j.events.concat(more.events); j.area = [j.area, more.area].filter(Boolean).join('・'); }
      if (!takeFests(j)) return; try { localStorage.setItem(FESTS, JSON.stringify(j)); } catch (e) { /* 次回もネットから読む */ } }
    catch (e) { console.warn('週末イベント', e.message); festAt = 0; return; } finally { clearTimeout(t); }
    drawFindKinds(); rvCount(); if (current === 'plan') { if (plan) drawSights(); drawButler(); drawPlanSpots(); }
  }
  // 開いたままのときは、半日たってから画面に戻ったときに読み直す
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - festAt > 432e5) loadFests(); });
  // 開始と終了（分）。時間が1組だけ書かれているときに読む
  const festHours = raw => { const t = raw.normalize('NFKC').replace(/(\d)\s*[-–—−ー]\s*(?=翌?\d)/g, '$1〜'), m = /^(\d{1,2}):(\d\d)\s*[〜～~]/.exec(t), z = /[〜～~]\s*(翌)?(\d{1,2}):(\d\d)/.exec(t.replace(/[（(].*/, '')), one = !/[／/・]/.test(t.replace(/[（(].*/, '')); return one ? { from: m ? m[1] * 60 + +m[2] : null, to: z ? z[2] * 60 + +z[3] + (z[1] ? 1440 : 0) : null } : { from: null, to: null }; };
  const sameVia = (d, s) => d.via && samePt(d, s) && (d.fest ? d.fest.id : '') === (s.ev ? s.id : s.fest ? s.fest.id : ''), roughTag = e => e.rough ? ' <i class="rough">場所はおおよそ</i>' : '';
  const festDates = e => { const l = e.dates.filter(d => d >= iso(new Date())); return (l.length ? l : e.dates).map(mdw).join('・'); };
  const festIcon = n => `<div class="fest">${n > 1 ? n : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 11h16"/></svg>'}</div>`;
  // その日に寄る順番。遠回りが少なく、開いている時間に着ける所を選ぶ
  function festSlot(d, e) {
    let n0 = 0; plan.days.slice(0, d.index).forEach(x => { n0 += x.stops.filter(s => s.role === 'dest').length; });
    const pts = [d.from, ...d.stops.filter(s => s.role !== 'meal' && s.role !== 'again')], leave = [plan.req.departMin, ...d.events.map((x, i) => ({ x, i })).filter(o => o.x.type === 'dest').map(({ x, i }) => (d.events[i + 2] || {}).type === 'again' ? d.events[i + 2].clock + d.events[i + 2].stay : x.clock + x.stay + ((d.events[i + 1] || {}).type === 'lunch' ? d.events[i + 1].stay : 0))], h = festHours(e.time), k = (a, b) => P.km(a.lat, a.lon, b.lat, b.lon); let best = null;
    for (let i = 0; i < pts.length - 1; i++) { if (pts[i].slept) continue; const more = k(pts[i], e) + k(e, pts[i + 1]) - k(pts[i], pts[i + 1]), at = leave[i] + k(pts[i], e) * 2, late = h.to != null && at > h.to - 20, early = h.from != null ? Math.max(0, h.from - at) : 0, cost = more + (late ? 60 : 0) + early / 10; if (!best || cost < best.cost - .01) best = { cost, at: n0 + i, early, late }; }
    return best;
  }
  // 旅の日に開かれ、その日に通る道か目的地の近くにあるもの
  function festPicks() {
    const r = plan.req, got = new Map();
    plan.days.forEach(d => {
      const day = isoDay(r.date, d.off), pool = fests.filter(e => e.dates.includes(day) && !dests.some(x => x.fest && x.fest.id === e.id)); if (!pool.length) return;
      const off = new Map(); P.along(d.legs, pool, r.detourKm).forEach(c => { if (!off.has(c.spot) || c.off < off.get(c.spot)) off.set(c.spot, c.off); });
      pool.forEach(e => {
        const near = d.stops.filter(s => s.role === 'dest' && !s.via).map(s => ({ s, k: P.km(s.lat, s.lon, e.lat, e.lon) })).sort((a, b) => a.k - b.k)[0], by = near && near.k <= AROUND ? near : null;
        if (!by && (!off.has(e) || P.km(r.start.lat, r.start.lon, e.lat, e.lon) <= 8)) return;
        const o = got.get(e.id) || got.set(e.id, { e, days: [], near: null, off: 99 }).get(e.id); o.days.push({ d, ...festSlot(d, e) }); if (by && (!o.near || by.k < o.near.k)) o.near = by; if (off.has(e)) o.off = Math.min(o.off, off.get(e));
      });
    });
    const l = [...got.values()], out = [], n = {};
    l.forEach(o => { o.go = o.days.slice().sort((a, b) => a.cost - b.cost)[0]; o.score = (o.e.dates.length === 1 ? 12 : o.e.dates.length === 2 ? 5 : 0) + (o.near ? 8 - o.near.k * .6 : -o.off * .8) - (o.e.rough ? 4 : 0) - (o.go.cost > 50 ? 10 : 0); });
    while (l.length) { l.sort((a, b) => b.score - (n[b.e.tag] || 0) * 4 - a.score + (n[a.e.tag] || 0) * 4); const o = l.shift(); n[o.e.tag] = (n[o.e.tag] || 0) + 1; out.push(o); } // 同じ種類ばかりにしない
    return out;
  }
  const festWhen = o => plan.days.length === 1 ? '当日' : o.days.length === plan.days.length ? (plan.days.length === 2 ? '両日' : '毎日') : o.days.map(x => x.d.off + 1).join('・') + '日目だけ';
  const festWhere = o => o.near ? `${esc(o.near.s.name)}から約${o.near.k < 1 ? '1km以内' : Math.round(o.near.k) + 'km'}` : `途中・ルートから約${o.off < 1 ? '1km以内' : Math.round(o.off) + 'km'}`;
  function festHtml() {
    festAll = festPicks(); if (!festAll.length) return ''; const a = plan.days[0], z = plan.days[plan.days.length - 1], r = plan.req.date;
    return `<h4 class="hfest">旅の日のイベント　${mdw(isoDay(r, a.off))}${z === a ? '' : '〜' + mdw(isoDay(r, z.off))}</h4><ul>${festAll.slice(0, festMax).map(o => `<li><button type="button" class="pick" data-act="fest" data-f="${esc(o.e.id)}"><span><b>${esc(o.e.name)}</b><small><i class="fwhen">${festWhen(o)}</i> ${esc([o.e.time, o.e.tag].filter(Boolean).join('・'))}</small><small>${esc(o.e.place)}${roughTag(o.e)}・${festWhere(o)}</small></span></button><button type="button" class="add" data-act="festAdd" data-f="${esc(o.e.id)}" data-d="${o.go.d.index}" aria-label="${esc(o.e.name)}を経由地に追加">＋ 追加</button></li>`).join('')}</ul>${festAll.length > festMax ? `<button type="button" class="more" data-act="moreFests">さらに表示（あと${festAll.length - festMax}件）</button>` : ''}`;
  }
  // 地図の印。同じ場所のものは1つにまとめ、件数を出す。cell を渡すと、引いた地図でも近いものをまとめる
  function festMarks(l, layer, cell) {
    const z = map.getZoom(), g = new Map(); l.forEach(e => { const p = map.project([e.lat, e.lon], z), k = cell ? Math.floor(p.x / cell) + ',' + Math.floor(p.y / cell) : e.lat.toFixed(4) + ',' + e.lon.toFixed(4); if (!g.has(k)) g.set(k, []); g.get(k).push(e); });
    g.forEach(a => {
      const one = a.every(e => P.km(e.lat, e.lon, a[0].lat, a[0].lon) < .03), at = one ? [a[0].lat, a[0].lon] : [a.reduce((s, e) => s + e.lat, 0) / a.length, a.reduce((s, e) => s + e.lon, 0) / a.length];
      L.marker(at, { title: a.length > 1 ? `イベント${a.length}件` : 'イベント: ' + a[0].name, zIndexOffset: 600, icon: L.divIcon({ className: a.some(e => store.favs.includes('e:' + e.id)) ? 'favfest' : '', html: festIcon(a.length), iconSize: [26, 26] }) }).on('click', () => { if (a.length === 1) { if (!fillArmed(festSpot(a[0]))) openFest(a[0]); } else if (one) openFests(a); else map.setView(at, Math.min(z + 2, 18)); }).addTo(layer);
    });
  }
  const festLayer = L.layerGroup().addTo(map); let festShown = [];
  const drawFests = l => { festShown = l; festLayer.clearLayers(); festMarks(l, festLayer, map.getZoom() < 13 ? 44 : 0); };
  map.on('zoomend', () => { if (festShown.length) drawFests(festShown); });
  const festSpot = e => ({ name: e.name, lat: e.lat, lon: e.lon, fest: { id: e.id, dates: e.dates, time: e.time } });
  function openFests(a) { popup([a[0].lat, a[0].lon], `<h3>この場所のイベント ${a.length}件</h3>${a[0].rough ? '<p>場所はおおよそです。会場は1件ずつ確認してください。</p>' : ''}<ul class="festlist">${a.map(e => `<li><button type="button" class="link" data-act="fest" data-f="${esc(e.id)}">${esc(e.name)}</button><small>${festDates(e)} ${esc(e.time)}</small><button type="button" class="festadd" data-act="festDest" data-f="${esc(e.id)}">目的地に追加</button></li>`).join('')}</ul>`, undefined, { c: color('fest'), n: 'イベント', sub: start ? subOf(away(a[0])) : '' }); }
  function openFest(e, zoom) {
    if (zoom) map.setView([e.lat, e.lon], Math.max(map.getZoom(), 12), { animate: false });
    const fav = store.favs.includes('e:' + e.id), on = plan && dests.some(d => d.via && d.fest && d.fest.id === e.id), days = plan && !on ? plan.days.filter(d => e.dates.includes(isoDay(plan.req.date, d.off))) : [], host = (() => { try { return new URL(e.url).hostname; } catch (x) { return ''; } })(), inside = VENUES.frame.includes(host) && !mixed(e.url), at = { name: e.place || e.name, pref: e.area, lat: e.lat, lon: e.lon };
    popup([e.lat, e.lon], `<h3>${esc(e.name)}</h3>${keyBox(FOLDPIC.gfest, festDates(e), esc(e.time))}<p>${esc(e.place)}${e.area ? `（${esc(e.area)}）` : ''}</p>${e.note ? `<p>${esc(e.note)}</p>` : ''}${e.rough ? '<p class="ask">地図の場所はおおよそです。会場は紹介ページで確認してください。</p>' : ''}${bathLine(e)}
      ${e.url ? `<p class="plink"><a href="${esc(e.url)}" ${inside ? `data-web="${esc(e.name)}" ` : ''}target="_blank" rel="noopener">紹介ページ</a></p>` : ''}${gLink(at)}<p class="meta">日時は変わることがあります。行く前に紹介ページで確認してください。</p>
      ${plan && !on && !days.length ? '<p class="meta">いまの旅程の日には開かれません。</p>' : ''}<div class="actions"><button data-act="festDest" data-f="${esc(e.id)}">目的地に追加</button><button data-act="fav" data-id="${esc('e:' + e.id)}" aria-pressed="${fav}">${fav ? '★ お気に入り' : '☆ お気に入り'}</button>${on ? `<button class="primary" data-act="via" data-f="${esc(e.id)}">経由地から外す</button>` : days.map(d => `<button class="primary" data-act="festAdd" data-f="${esc(e.id)}" data-d="${d.index}">${plan.days.length > 1 ? d.off + 1 + '日目の' : ''}経由地に追加</button>`).join('')}</div>`, e.rough ? null : { ...at, famous: true }, { c: color('fest'), n: e.tag, sub: subOf('週末イベント', start && away(e)) }); backTo(e, () => openFest(e));
  }
  // 旅程の行に出す、開催日と時間の注意
  function festNote(e, d) {
    const f = e.stop.fest; if (!f || !Array.isArray(f.dates)) return ''; const day = isoDay(plan.req.date, d.off), h = festHours(f.time || ''), bad = !f.dates.includes(day) ? `この日には開かれません（開催: ${f.dates.map(mdw).join('・')}）` : h.to != null && e.clock > h.to ? '着くのが終了の時刻より後です' : h.from != null && e.clock + 10 < h.from ? '始まる前に着きます。出発時間か順番を変えてください' : '';
    return `${f.time ? '<br>開催 ' + esc(f.time) : ''}${bad ? `<br><span class="ask">${bad}</span>` : ''}`;
  }

  // 目的地に着く時刻と、開いている時間の食い違い。bad: 見学できない、short: 途中で閉まる
  data.hoursOf = (p, date, off) => hoursOn(p, isoDay(date, off));
  function openState(e, d) {
    const h = e.stop.slept ? null : hoursOn(e.stop, isoDay(plan.req.date, d.off)); if (!h || e.clock >= 1440) return null;
    if (h[0] < 0) return { bad: true, off: true, text: 'この日は休みの登録です。行く前に公式の情報を確かめてください' };
    const [a, b] = h, left = b - e.clock, again = d.events.find(x => x.type === 'again' && samePt(x.stop, e.stop)), end = again ? again.clock + again.stay : e.clock + e.stay;
    if (left <= 0) return { bad: true, text: `着くのが、閉まる時刻（${hm(b)}）より後です` };
    if (left < 30) return { bad: true, text: `${hm(b)}に閉まるので、見学の時間がほとんどありません` };
    if (end > b + 5) return { text: `${hm(b)}に閉まります。見学できるのは約${dur(Math.floor(left / 5) * 5)}です` };
    if (e.clock + 10 < a) return { text: `開くのは${hm(a)}です` };
    return null;
  }
  const openNote = (e, d) => { const s = openState(e, d); return s ? `<br><span class="ask">${s.text}</span>` : ''; };
  // 旅程の上に出す注意。車で入れない目的地・通れない道・閉まる時刻・雪道
  function ruleBox(list) {
    const seen = new Set(); return list.map(({ p, date, day, i }) => { const r = ruleOf(p); if (!r || seen.has(r)) return ''; const l = ruleNow(r, date); if (!l.length) return ''; seen.add(r);
      return `<div class="warn over"><b>${r.shut && inSpan(mmdd(date), r.shut) ? `${esc(p.name)}へは、${day}の時期は行けません。` : `${esc(p.name)}へは、車では${r.no ? '行けません' : '行けない時期です'}。`}</b>${l.map(esc).join('')} ${ruleLink(r)}${r.no && r.park && !(r.shut && inSpan(mmdd(date), r.shut)) ? `<button type="button" data-act="rulePark" data-i="${i}">「${esc(r.park[0])}」を目的地にする</button>` : ''}</div>`; }).join('');
  }
  function roadWarn(p) {
    const at = []; p.days.forEach(d => d.stops.forEach(s => { if (s.role === 'dest' && !s.bath && s.shop == null) at.push({ p: s, date: isoDay(p.req.date, d.off), day: dateOf(p.req.date, d.off), i: dests.findIndex(x => samePt(x, s)) }); }));
    const hit = new Set(at.map(x => ruleOf(x.p))), road = []; if (!p.approx) p.days.forEach(d => RULES.forEach(r => { if (r.pass && !hit.has(r) && inSpan(mmdd(isoDay(p.req.date, d.off)), r.shut) && P.along(d.legs, [{ lat: r.pass[0], lon: r.pass[1] }], r.tol).length) { hit.add(r); road.push(`<div class="warn over"><b>${d.off + 1}日目に通る「${esc(r.n)}」は、この時期は通れません。</b>${esc(r.why)}別の道に回ると、時間と距離が増えます。${ruleLink(r)}</div>`); } }));
    return ruleBox(at) + road.join('');
  }
  function shutWarn(p) {
    const l = p.days.flatMap(d => d.events.filter(e => e.type === 'dest' && !e.stop.bath && e.stop.shop == null).map(e => ({ e, s: openState(e, d) })).filter(x => x.s && x.s.bad));
    return l.length ? `<p class="warn">開いている時間に見学できない所があります（${l.map(x => esc(x.e.name) + (x.s.off ? ': 休みの登録' : '')).join('、')}）。出発時間、目的地の順番、泊数のどれかを変えてください。</p>` : '';
  }
  // 雪道の注意。予報に雪や-3℃以下の冷え込みがある所と、12〜3月に雪の多い県の目的地・宿
  function snowWarn(p) {
    const l = [], add = (d, s, i) => { if (!s || (s.role === 'dest' && s.bath)) return; const date = isoDay(p.req.date, d.off + i), v = skyIn(p.req) ? skyDay(s, date) : null, m = month(date), x = spotAt(s), snow = v && skyText(v)[1] === '雪', cold = v && v.min <= -3, deep = (m === 12 || m <= 3) && P.SNOW.has(s.pref || (x && x.pref) || '');
      if ((snow || cold || deep) && !l.some(o => o.n === s.name)) l.push({ n: s.name, t: `${d.off + i + 1}日目 ${esc(shortName(s.name))}${snow || cold ? ': ' + [snow && '雪', `最低${deg(v.min)}`].filter(Boolean).join('・') : ''}` }); };
    p.days.forEach(d => { const s = skySpot(d, p.req); if (s && s.role === 'dest') add(d, s, 0); d.stops.filter(x => x.role === 'dest' && !samePt(x, s) && !x.via).forEach(x => add(d, x, 0)); if (d.night) add(d, d.night.spot, d.ship); });
    return l.length ? `<p class="warn snow"><b>雪や凍結のおそれがあります</b>（${l.slice(0, 4).map(x => x.t).join('、')}${l.length > 4 ? 'など' : ''}）。冬用タイヤをはき、チェーンも積んでください。通行止めは、出かける前に<a href="https://www.jartic.or.jp/" target="_blank" rel="noopener">道路交通情報</a>で確かめてください。雪道では、移動の時間と電池の減りが増えます。${l.slice(0, 4).some(x => x.t.includes('最低')) ? '　' + SKYBY : ''}</p>` : '';
  }

  const month = d => +d.slice(5, 7);
  function realRate(date) { if (!store.car.season) return store.car.real; const m = month(date); return m === 12 || m <= 2 ? 60 : m === 3 || m === 11 ? 70 : m >= 7 && m <= 9 ? 72 : 78; }
  function carFor(date) {
    const c = store.car, range = GRADE.range * realRate(date) / 100;
    return { batteryKwh: BATT, whPerKm: BATT * 1000 / range, startSoc: c.startSoc, reserve: c.reserve, chargeKw: c.chargeKw, acKw: c.acKw, acHours: c.acHours, wx: c.wx };
  }
  // ボタンは上に固定した欄にあるので、できた旅程の先頭をその欄のすぐ下まで送る（スマホ版は phone.js で送る）
  const seePlan = () => { const p = $('panel'), r = $('route'); p.scrollTop += $('planOut').getBoundingClientRect().top - p.getBoundingClientRect().top - $('ptabs').offsetHeight - (r.classList.contains('tall') ? 0 : r.offsetHeight) - 8; };
  const say = t => $('planMsg').textContent = t;
  // 作れなかった理由が画面の外にあるとき、見える所まで送る。top は、理由のすぐ下にある「泊まる場所」も一緒に見せるとき
  const seeMsg = top => { const p = $('panel').getBoundingClientRect(), m = $('planMsg').getBoundingClientRect(); if (!m.height) return; if (top && $('stayBox').getBoundingClientRect().top - m.bottom > p.height * .5) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tostay'; b.textContent = '泊まる場所を選ぶ'; b.onclick = () => seeBox($('stayBox'), true); $('planMsg').append(b); } /* 前の旅程が間にあって、欄が遠いとき */ if (m.top < p.top || m.bottom > p.bottom - 8) $('panel').scrollTop += top || m.height > p.height - 80 ? m.top - p.top - 70 : m.top < p.top ? m.top - p.top - 12 : m.bottom - p.bottom + 14; };
  $('planForm').onsubmit = e => { e.preventDefault(); return makePlan(false); };
  // auto は、目的地の順番を変えたときの自動の作り直し。見ている位置は動かさない
  async function makePlan(auto) {
    const hadWays = ways; let made = false; // 「旅程を作成」では、選んだルートを忘れて、おすすめの道から始める。作れなかったときは元に戻す
    if ($('date').value && $('date').value < iso(new Date())) { say('出発日が過ぎています。今日以降の日付にしてください。'); $('useMore').checked = true; condOpen = true; drawMore(); $('date').focus(); setTimeout(seeMsg, 350); return; }
    if (!$('depart').value) $('depart').value = '09:00';
    if (!plan || tripKey(plan.req.dests) !== tripKey(dests)) { apart.clear(); eats.clear(); ways = new Map(); } // 昼食を充電と分ける設定と、動かした昼食の位置は、別の旅に持ち越さない
    if (!auto) ways = new Map(); const my = ++busy; $('go').disabled = true; $('go').textContent = auto ? '旅程を直しています' : '道のりを調べています'; say(''); if (auto) $('planOut').setAttribute('aria-busy', 'true');
    try {
      const st = $('startInput').value.trim();
      if (st && (!start || st !== start.name)) { const s = await resolveStart(); if (s === 'many') { say('出発地の候補が複数あります。一覧から選んでください。'); return; } if (!s) { say('出発地が見つかりません。別の書き方で入れるか、入力欄を押してから、地図の場所を押してください。'); return; } setStart(s); }
      if (!start) { say('出発地を入れてください。'); return; }
      if (!auto && $('destInput').value.trim()) { const d = await resolveDest(); if (d === 'many') { say('目的地の候補が複数あります。一覧から選んでください。'); return; } if (!d) { say('目的地が見つかりません。別の書き方で入れるか、入力欄を押してから、地図の場所を押してください。'); return; } addDest(d); }
      const soaks = dests.filter(d => d.bath), bare = dests.filter(d => !d.bath), snap = dests.slice(); // 選んだ入浴場所は、宿が決まってから、その近くの宿の前に入れ直す
      if (!bare.length) { say('目的地を1つ以上追加してください。'); return; }
      const kinds = [...planKinds()];
      const own = sleepIdx().length; let note = '';
      if (+$('nights').value > 0 && own > +$('nights').value) { $('nights').value = String(Math.min(10, own)); note = `泊まる目的地が${own}か所あるので、${own}泊にしました。`; }
      const less = !kinds.length && +$('nights').value > own; // 泊まる場所の種類を選んでいなければ、泊数は「おまかせ」として扱い、日帰りできる道のりなら日帰りにする（本人の希望）
      const [h, m] = $('depart').value.split(':'), date = $('date').value || iso(new Date()); $('date').value = date;
      const req = { start, dests: bare, round: $('round').checked, nights: less ? 0 : +$('nights').value, date, departMin: h * 60 + +m, kinds: new Set(kinds), rvev: rvEv(), ...cond(), favs: new Set(store.favs), ...redo, car: { ...carFor(date), ...(redo && Number.isFinite(redo.soc0) ? { startSoc: redo.soc0 } : {}) } };
      let p = await P.plan(req, data); if (my !== busy) return; alt = wayDay = null; // 条件が変わると、比べていたルートも変わる
      if (p.error) { drawWays(); say(p.error); $('planMsg').insertAdjacentHTML('beforeend', fixBtn(p.fix)); $('planMsg').insertAdjacentHTML('afterbegin', ruleBox(dests.map((d, i) => ({ p: d, date, day: dateOf(date, 0), i })))); return; }
      if (soaks.length) {
        const left = soaks.slice(), list = bare.slice(); let legs = p.chosen.map(c => c.leg), put = 0;
        p.days.forEach((d, i) => { const k = d.night ? left.findIndex(b => P.km(b.lat, b.lon, d.night.spot.lat, d.night.spot.lon) <= P.bathKm(d.night.spot, data)) : -1; if (k < 0) return; list.splice(bathSlot(i, p).at + put++, 0, left.splice(k, 1)[0]); legs = legs.map((l, j) => j < i ? l : l + 1); });
        let q = null; if (put) { q = await P.revise(p, { ...req, dests: list }, data, legs); if (my !== busy) return; }
        const out = put && q.error ? soaks : left; if (q && !q.error) p = Object.assign(q, { lack: p.lack, fix: p.fix });
        if (snap.length === dests.length && snap.every((d, i) => d === dests[i])) { dests = p.req.dests.slice(); drawDests(); }
        if (out.length) note += `宿の近くではなくなったため、入浴の「${out.map(d => d.name).join('」「')}」を外しました。`;
      }
      if (less) { $('nights').value = String(p.nights || -1); note = (p.nights ? `泊まる場所の種類が選ばれていないので、${p.nights}泊にしました。` : '泊まる場所の種類が選ばれていないので、日帰りにしました。') + note; }
      made = true; const pos = $('panel').scrollTop; showPlan(p, true); if (note) say(note); if (auto) $('panel').scrollTop = pos; else if (!window.PHONE) seePlan();
    } catch (err) { console.error(err); if (my === busy) say('旅程を計算できませんでした。通信状態を確認して、もう一度お試しください。'); }
    finally { if (my === busy) { if (!made) { ways = hadWays; drawCond(true); } $('planOut').removeAttribute('aria-busy'); $('go').disabled = false; $('go').textContent = '旅程を作成'; if (!made && !auto) setTimeout(() => { if (my === busy) seeMsg(!planKinds().length); }, 350); /* スマホで、入力のあとに画面の高さが戻るのを待つ */ } }
  }

  const clock = m => { m = Math.round(m / 5) * 5; const o = Math.floor(m / 1440); m %= 1440; return (o > 1 ? o + '日後 ' : o ? '翌' : '') + Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  // 表示する2つの時刻の差。時刻を別々に5分単位へ丸めるので、時間のほうをその差に合わせる
  const gap = (a, b) => (Math.round(b / 5) - Math.round(a / 5)) * 5;
  const dur = m => { m = Math.round(m / 5) * 5; return (m >= 60 ? Math.floor(m / 60) + '時間' : '') + (m % 60 || m < 60 ? m % 60 + '分' : ''); };
  const dayText = (s, i) => { const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d + i); return `${t.getMonth() + 1}月${t.getDate()}日（${'日月火水木金土'[t.getDay()]}）`; };
  const dateOf = (s, i) => { const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d + i); return `${t.getMonth() + 1}/${t.getDate()}（${'日月火水木金土'[t.getDay()]}）`; };
  const pct = v => Math.round(v) + '%';
  function gdir(d) {
    const ll = p => p.lat.toFixed(5) + ',' + p.lon.toFixed(5), via = [];
    d.stops.slice(0, -1).filter(s => !s.slept).forEach(s => via.push(ll(s)));
    return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + ll(d.from) + '&destination=' + ll(d.last) + (via.length ? '&waypoints=' + encodeURIComponent(via.slice(0, 9).join('|')) : '');
  }
  const spotBtn = s => `<button class="link" data-act="open" data-id="${esc(s.id)}">${esc(s.name)}</button>`;
  // 旅程の中の場所。押すと地図をそこへ動かして吹き出しを開く。k は出発・到着、または出来事の番号
  const goBtn = (d, k, text) => `<button type="button" class="link" data-act="goto" data-d="${d.index}" data-k="${k}">${text}</button>`;
  function goAt(d, k) {
    if (!d) return null; const e = d.events[k];
    if (k === 'from') { const n = d.index && plan.days[d.index - 1].night; return n ? n.spot : d.from; }
    return k === 'last' ? d.last : !e ? null : e.type === 'dest' || e.type === 'again' ? e.stop : e.type === 'ferry' ? e.ship : e.type === 'toll' ? e.toll : e.type === 'charge' ? e.charge.station || e.charge.pos : mealOf(d, k);
  }
  function goTo(d, k) {
    const see = (p, open) => { map.setView([p.lat, p.lon], Math.max(map.getZoom(), 12), { animate: false }); open(p); }, e = d.events[k];
    if (k === 'from') { const n = d.index && plan.days[d.index - 1].night; return n ? openSpot(n.spot, true) : see(d.from, openPlace); }
    if (k === 'last') return see(d.last, openPlace);
    if (e.type === 'dest' || e.type === 'again') see(e.stop, openPlace);
    if (e.type === 'ferry') see({ name: '乗船する付近', lat: e.ship.lat, lon: e.ship.lon, point: true }, openPlace);
    if (e.type === 'toll') see({ name: '有料道路に入る付近', lat: e.toll.lat, lon: e.toll.lon, point: true }, openPlace);
    if (e.type === 'lunch') { const p = mealOf(d, k); if (p) see(p, () => openMeal(d, k)); }
    if (e.type === 'charge') see(e.charge.station || e.charge.pos, () => openCharge(e.charge));
  }
  const monthOf = i => { const [y, m, d] = plan.req.date.split('-').map(Number); return new Date(y, m - 1, d + i).getMonth() + 1; };
  const restText = (s, i) => P.shut(s, plan.req.date, i) ? '定休日（' + '日月火水木金土'[new Date(...plan.req.date.split('-').map((x, k) => +x - (k === 1)).map((x, k) => k === 2 ? x + i : x)).getDay()] + '曜）に当たります' : '';
  // i は出発日から数えた日数
  const seasonTag = (s, i) => (restText(s, i) ? `<br><span class="ask">${restText(s, i)}</span>` : '') + monthTag(s, i);
  const monthTag = (s, i) => { const v = P.season(s, monthOf(i)); return v === 'ask' ? '<br><span class="ask">冬の営業は未確認</span>' : v === 'closed' ? '<br><span class="ask">この月は休みの予定</span>' : v === 'ok' && (monthOf(i) === 12 || monthOf(i) <= 3) ? '<br>この月の営業を確認済み' : ''; };
  // 宿が足りないとき、足せばよい種類をまとめて選んで作り直すボタン
  const kindNames = l => [l.some(isRv) && 'RVパークの全規模', l.includes('conv') && 'コンビニ', l.includes('auto') && 'オートキャンプ場', l.includes('camp') && 'キャンプ場', l.includes('other') && 'その他', l.includes('hotel') && 'ホテル', l.includes('michi') && '道の駅'].filter(Boolean).join('・');
  const fixBtn = l => l && l.length ? `<button type="button" data-act="widen" data-k="${l.join(' ')}">${kindNames(l)}も含めて作り直す</button>` : '';
  const overHtml = p => {
    const bad = p.days.filter(d => d.min > p.req.maxMin * 1.2); if (!bad.length) return '';
    const w = bad.reduce((a, b) => b.min > a.min ? b : a), few = p.days.length - 1 < p.suggestNights || !p.chosen.length;
    return `<div class="warn over"><b>この旅程は無理があります。</b>${w.off + 1}日目の運転が${dur(w.min)}で、1日の上限（${p.req.maxMin / 60}時間）を大きく超えます。${few ? `泊数が足りません。${Math.max(1, p.suggestNights)}泊以上にしてください。` : p.lack ? '選んだ種類の宿が、途中に足りないためです。' + (p.fix.length ? '' : '泊まる場所の種類か、「1日の運転の上限」を見直してください。') : '宿を途中の場所に変えるか、泊数を増やしてください。'}${few ? '' : fixBtn(p.fix)}</div>`;
  };
  const spareHtml = d => { const o = spares.find(x => x.day === d.index); return !o ? '' : `<details class="sights spare" data-d="${d.index}" ${spareShut.has(d.index) ? '' : 'open'}><summary>時間に余裕があります（約${dur(Math.floor(o.free / 30) * 30)}）</summary><p>この日に寄れる名所です。見学は1か所60分で計算します。</p><ul>${o.list.map(x => `<li><button type="button" class="pick" data-act="sight" data-s="${x.spot.i}"><span><b>${esc(x.spot.name)}</b><small>${x.spot.kind}・移動が約${Math.max(5, Math.round(x.extra / 5) * 5)}分増える</small></span></button><button type="button" class="add" data-act="spare" data-s="${x.spot.i}" data-d="${d.index}" data-at="${bathSlot(d.index).cur < 0 ? x.at : Math.min(x.at, bathSlot(d.index).cur)}" aria-label="${esc(x.spot.name)}を経由地に追加">＋ 追加</button></li>`).join('')}</ul></details>`; };
  // 宿の近くの入浴施設の候補。名所の候補と同じく、カーソルを合わせると地図に名前、押すと詳しい吹き出し
  const bathsHtml = d => !d.night || !d.onsen.length || (d.night.spot.kind === 'hotel' && !d.stops.some(s => s.bath)) ? '' : `<details class="sights baths" data-d="${d.index}" ${bathShut.has(d.index) ? '' : 'open'}><summary>近くの入浴場所の候補（${d.onsen.length}件）</summary><p>${esc(d.night.spot.name)}からの直線距離です。選ぶと、その日の最後の入浴として旅程に入ります。入浴の時間は、到着時刻などの計算に含めません。</p><ul>${d.onsen.map(o => ({ ...o, on: d.stops.some(s => s.bath && samePt(s, o.x)) })).map(o => `<li class="${o.on ? 'on' : ''}"><button type="button" class="pick" data-act="bath" data-n="${esc(o.x.name)}" data-la="${o.x.lat}" data-lo="${o.x.lon}" data-lat="${o.x.lat}" data-lon="${o.x.lon}" data-id="${esc(d.night.spot.id)}"><span><b>${esc(o.x.name)}</b><small>宿から約${o.d.toFixed(1)}km</small></span></button><button type="button" class="add" data-act="bathPick" data-d="${d.index}" aria-pressed="${o.on}" aria-label="${esc(o.x.name)}を${o.on ? '旅程から外す' : '旅程に入れる'}"${o.on ? '' : ` data-n="${esc(o.x.name)}" data-la="${o.x.lat}" data-lo="${o.x.lon}"`}>${o.on ? '✓ 選択中' : '選択'}</button></li>`).join('')}</ul></details>`;
  const bathShut = new Set(), spareShut = new Set(); // 入浴場所の候補と、時間に余裕のある日の候補をたたんだ日
  $('planOut').addEventListener('toggle', e => { const x = e.target, how = x.open ? 'delete' : 'add'; if (!x.isConnected) return; if (x.matches('.baths')) bathShut[how](+x.dataset.d); if (x.matches('.spare')) spareShut[how](+x.dataset.d); if (x.matches('.shopbox')) shopShut[how](+x.dataset.d); if (x.matches('.nearby')) nearShut[how](x.dataset.k); }, true);
  const folded = new Set(); // 折りたたんだ日。宿を変えても保ち、新しい旅程では全部開く
  // 日帰りの復路の始まり。最後の目的地（途中の経由地と入浴は除く）を出てからを復路とみる。leg: 何番目の区間からか、t: そこまでの運転時間
  // 旅程の目的地・経由地・宿の名前の前に付ける絵。宿は KINDPIC、名所は種類ごと（世界遺産は名前から城・神社・寺を見分ける）
  const PLACEPIC = {
    城: '<path d="M2.5 21L5 16h14l2.5 5zM7 16v-3.5h10V16M4 12.5l3.5-2.5h9l3.5 2.5zM9 10V7.5h6V10M6.5 7.5L12 3l5.5 4.5z"/>',
    神社: FOLDPIC.gsee,
    寺: '<path d="M12 2.5V5M3.5 11C7.5 10 10 8 12 5c2 3 4.5 5 8.5 6zM6.5 11v9.5M17.5 11v9.5M3.5 20.5h17M10 20.5V15h4v5.5"/>',
    山: '<path d="M2.5 19.5L9 7l4 7 2.5-4 6 9.5z"/>',
    水: '<path d="M3 7.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 12.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 17.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
    湯: '<path d="M5.5 12.5C2 17.5 7 20.5 12 20.5s10-3 6.5-8M8 5c-2 2.5 2 4.5 0 7.5M12 3.5c-2 3 2 5.5 0 9M16 5c-2 2.5 2 4.5 0 7.5"/>',
    橋: '<path d="M2 16.5h20M6.5 5v15M17.5 5v15M2 12c2.5-1 3.5-3 4.5-6 2 7 9 7 11 0 1 3 2 5 4.5 6"/>',
    塔: '<path d="M12 2v4.5M9.5 6.5h5M10.3 6.5L6 21M13.7 6.5L18 21M8.7 12h6.6M7.3 17h9.4"/>',
    公園: '<path d="M12 21.5V12M9 21.5h6M12 3a5 5 0 0 1 4.8 6.4A3.8 3.8 0 0 1 15.5 16.5h-7A3.8 3.8 0 0 1 7.2 9.4 5 5 0 0 1 12 3z"/>',
    魚: '<path d="M2.5 12c4-6.5 10-6.5 14 0-4 6.5-10 6.5-14 0zM16.5 12l5-4.5v9zM7 11h.01"/>',
    動物: '<circle cx="5.5" cy="11" r="1.9"/><circle cx="9.5" cy="6" r="1.9"/><circle cx="14.5" cy="6" r="1.9"/><circle cx="18.5" cy="11" r="1.9"/><path d="M12 11.5c-3 0-5 3-5 5.5 0 2 2 3 5 3s5-1 5-3c0-2.5-2-5.5-5-5.5z"/>',
    遊園地: '<circle cx="12" cy="10" r="7.5"/><path d="M12 2.5v15M4.5 10h15M6.7 4.7l10.6 10.6M17.3 4.7L6.7 15.3M9 17l-2 4.5M15 17l2 4.5"/>',
    館: '<path d="M3 9.5L12 4l9 5.5zM5.5 9.5V17M10 9.5V17M14 9.5V17M18.5 9.5V17M3 20h18"/>',
    町: '<path d="M3 11.5L12 4l9 7.5M5.5 9.5v11h13v-11M10 20.5V15h4v5.5"/>',
    星: FOLDPIC.gfav, 催し: FOLDPIC.gfest, 電: FOLDPIC.gev,
    場所: '<path d="M12 21.5c5-6 7-9 7-12a7 7 0 0 0-14 0c0 3 2 6 7 12z"/><circle cx="12" cy="9.5" r="2.5"/>'
  };
  const SEEPIC = { 城: '城', 神社: '神社', 寺: '寺', 温泉: '湯', 橋: '橋', 展望塔: '塔', 公園: '公園', 水族館: '魚', 動物園: '動物', 遊園地: '遊園地', 美術館: '館', 博物館: '館', 史跡: '館', 世界遺産: '館', 古い町並み: '町', 名所: '星' }; '滝 岬 湖 海岸 湿原'.split(' ').forEach(k => { SEEPIC[k] = '水'; }); '峡谷 砂丘 洞窟 高原 景勝地'.split(' ').forEach(k => { SEEPIC[k] = '山'; });
  const seePic = s => s.sub !== '世界遺産' ? SEEPIC[s.sub] : /城跡?$/.test(s.name) ? '城' : /神社|神宮|大社|天満宮|東照宮/.test(s.name) ? '神社' : /[寺院堂]$/.test(s.name) ? '寺' : /[山島地岳]$/.test(s.name) ? '山' : '館';
  function placePic(p) {
    const out = (d, c, t) => `<span class="lead" title="${esc(t)}" style="--c:${c}">${line(d)}</span>`;
    if (p.shop >= 0) return out(SHOPK[p.shop].pic, SHOPK[p.shop].c, SHOPK[p.shop].n);
    if (p.fest) return out(PLACEPIC.催し, 'var(--fest)', '週末イベント');
    const s = spotAt(p);
    if (s) return out((isRv(s.kind) ? KINDPIC.rv : KINDPIC[s.kind]) || PLACEPIC[s.sub && seePic(s)] || PLACEPIC.場所, KINDS[s.kind].c, kindText(s));
    if (data.onsen.some(o => samePt(o, p))) return out(PLACEPIC.湯, 'var(--bath)', '入浴施設');
    if (data.ev.some(o => samePt(o, p))) return out(PLACEPIC.電, 'var(--ev)', '充電器');
    return out(PLACEPIC.場所, 'var(--sub)', '場所');
  }
  const BACKC = DAYC[1], BATHC = '#0a8fe0';
  function turnOf(d) {
    if (plan.days.length > 1 || d.last.role !== 'goal') return null;
    const on = f => { for (let i = d.stops.length - 1; i >= 0; i--) if (d.stops[i].role === 'dest' && f(d.stops[i])) return i; return -1; };
    let i = on(s => !s.via && !s.bath); if (i < 0) i = on(() => true); if (i < 0) return null; if ((d.stops[i + 2] || {}).role === 'again') i += 2; // 途中で昼食に出た見学の続き
    return { leg: i + 1, t: d.legs.slice(0, i + 1).reduce((a, l) => a + l.min, 0) };
  }
  function dayHtml(d) {
    const c = DAYC[d.index % DAYC.length], n = d.night, night = d.off + d.ship; // 宿に泊まる日
    // 乗換案内のように、場所を1本の縦線でつなぐ。場所の行（着く時刻と出る時刻）の間に、走る時間・距離・高速道路の行をはさむ
    const segKm = t => { let k = 0, s = 0; for (const l of d.legs) { if (t < s + l.min - .01) { const p = l.pts.filter(p => p.t <= t - s).pop(); return k + (p ? p.d : 0); } s += l.min; k += l.km; } return k; };
    let h = '', at = 0, tolls = [], row = null, way = ''; const turn = turnOf(d), dcOf = back => back ? ` style="--dc:${BACKC}"` : '';
    // 所要時間の〇。車の移動と、場所にいる時間（滞在・昼食・休憩・充電・船）に使う。場所の行では、着く時刻と出る時刻の間に置く
    const circ = m => `<span class="circ">${m ? dur(m).replace(/時間(?=\d)/, '時間<br>') : '5分<br>以内'}</span>`;
    // 左の列は、着・〇・発を縦線でつなぎ、出発から宿までひと続きにする
    const bar = '<span class="v"></span>', end = '<span class="v none"></span>';
    const flush = last => { if (!row) return; const { from, to, stay, bare, mute, cls, mark, html, sub, nest, back, see, eat } = row, first = !h, ship = cls === 'ship'; row = null;
      const time = mute ? '' : stay == null ? `<b>${clock(from)}${bare ? '' : first ? '発' : '着'}</b>` : `<b>${clock(from)}${ship ? '発' : '着'}</b>${bar}${circ(stay)}${bar}<b>${clock(to)}${ship ? '着' : '発'}</b>`;
      h += `<li class="stop"${see ? ` data-see="${see}"` : ''}${eat ? ' data-lunch="1"' : ''}${dcOf(back)}><time class="tm">${first ? end : bar}${time}${last ? end : bar}</time><span class="ln"><i class="${cls}">${mark}</i></span><div><p class="big">${html}</p>${sub ? `<p class="meta">${sub}</p>` : ''}${nest || ''}</div></li>`; };
    const hop = (t, m, text) => { flush(); h += `<li class="go"${dcOf(!!turn && t > turn.t + .5)}><time class="tm">${bar}${circ(m)}${bar}</time><span class="ln"></span><div><p>${text}</p><p class="meta">移動の目安</p></div></li>`; };
    const drive = (t, arr) => { const m = t - at; if (m < 1) return false; const km = segKm(t) - segKm(at); let left = km; flush(); const back = !!turn && at > turn.t - .5, t0 = at, name = turn ? back ? '復路' : '往路' : '', tag = name && name !== way ? `<span class="leg">${name}</span> ` : ''; way = name; at = t;
      h += `<li class="go" data-a="${t0}" data-b="${t}"${dcOf(back)}><time class="tm">${bar}${circ(gap(arr - m, arr))}${bar}</time><span class="ln"></span><div><p>${tag}車で約${km < 1 ? '1km以内' : Math.round(km) + 'km'}</p>${tolls.map(x => { left -= x.km; return x.html(left < -2); }).join('')}</div></li>`; tolls = []; return true; };
    const stop = (t, arr, r) => { drive(t, arr); flush(); row = { ...r, back: !!turn && t > turn.t + .5 }; };
    row = { from: d.depart, cls: '', mark: '発', html: goBtn(d, 'from', esc(d.from.name)), sub: '' };
    const eatGrab = `<button type="button" class="grab" data-eat="${d.index}" aria-label="${d.off + 1}日目の昼食を動かす。ドラッグか上下の矢印キーで動かせます" title="ドラッグで、昼食をとる所を変更"></button>`, seeKey = s => s.bath || s.shop != null ? '' : s.lat + ',' + s.lon;
    d.events.forEach((e, k) => {
      const next = d.events[k + 1], span = { from: e.clock, to: e.clock + e.stay }, range = { ...span, stay: gap(e.clock, e.clock + e.stay) };
      const eat = next && next.type === 'lunch' && next.at ? next : null; // 滞在の途中で昼食をとるときは、滞在を昼食の前と後に分けて出す
      if (e.type === 'dest' && !e.stop.slept && !(e.stop.bath && n)) stop(e.t, e.clock, { ...span, ...(e.stop.bath ? { mute: true } : eat ? { to: eat.at - eat.hopMin, stay: gap(span.from, eat.at - eat.hopMin) } : range), see: seeKey(e.stop), cls: e.stop.bath ? 'soakm' : 'o', mark: e.stop.bath ? '♨\uFE0E' : placePic(e.stop), html: e.stop.bath ? '入浴: ' + goBtn(d, k, esc(e.name)) : (e.stop.via && e.stop.shop == null ? '<small>経由</small> ' : '') + goBtn(d, k, esc(e.name)), sub: (e.stop.bath ? '' : ((eat && eat.hop === 'both') || e.full ? '滞在の合計 ' : '滞在 ') + planStay(d, k, e)) + (e.stop.via ? `　<button type="button" class="link" data-act="via" data-lat="${e.stop.lat}" data-lon="${e.stop.lon}"${e.stop.fest ? ` data-f="${esc(e.stop.fest.id)}"` : ''}>外す</button>` : '') + festNote(e, d) + (e.stop.bath ? '' : openNote(e, d)) });
      if (e.type === 'ferry') stop(e.t, e.clock, { ...range, cls: 'ship', mark: '船', html: goBtn(d, k, esc(e.ship.name || 'フェリー')), sub: `約${Math.round(e.ship.km)}km。所要時間は見積もり。時刻表と車の予約を確認。` });
      if (e.type === 'toll') tolls.push({ km: e.toll.km, html: on => `<p><span class="way">${e.toll.k === 'L' ? '有料道路' : '高速'}</span> ${goBtn(d, k, esc(e.toll.name || '高速道路'))}</p><p class="meta">約${e.toll.yen.toLocaleString()}円（${Math.round(e.toll.km)}km${on ? '、この先の区間も含む' : ''}）</p>` });
      if (e.type === 'lunch') {
        const on = e.at || e.clock + (e.hop === 'to' ? e.hopMin : 0), off = on + e.eat, was = d.events[k - 1];
        if (e.hop === 'to' || e.hop === 'both') hop(e.t, e.hopMin, '昼食場所へ移動');
        stop(e.t, on, { from: on, to: off, stay: gap(on, off), eat: true, cls: 'eat', mark: '食', html: `<span class="eatrow">${eatGrab}<span class="mealttl" data-k="${d.index}-${k}">昼食</span></span>`, sub: e.place ? `${esc(e.place)}の周辺で` : '', nest: mealHtml(d, k, e) + (eats.has(d.off) ? `<div class="mealbtns"><button type="button" data-eatauto="${d.off}">昼食を自動の位置に戻す</button></div>` : apart.has(d.off) && d.charges.length ? `<div class="mealbtns"><button type="button" data-apart="${d.off}">充電と一緒にとる</button></div>` : '') });
        if (e.hop === 'back' || e.hop === 'both') hop(e.t, e.hopMin, `${esc(e.place)}へ移動`);
        if (e.hop === 'both') { const from = off + e.hopMin, to = was.clock + was.stay + e.stay; stop(e.t, from, { from, to, stay: gap(from, to), see: seeKey(was.stop), cls: 'o', mark: placePic(was.stop), html: goBtn(d, k - 1, esc(was.name)), sub: '滞在の続き' }); }
      }
      if (e.type === 'again') stop(e.t, e.clock, { ...range, see: seeKey(e.stop), cls: 'o', mark: placePic(e.stop), html: goBtn(d, k, esc(e.name)), sub: '滞在の続き' });
      if (e.type === 'rest') stop(e.t, e.clock, { ...range, cls: 'o', mark: placePic(e.spot), html: spotBtn(e.spot), sub: `${KINDS[e.spot.kind].n}で休憩` });
      if (e.type === 'charge' && e.charge.eat) { const x = e.charge; stop(e.t, e.clock, { ...range, eat: true, cls: 'plug', mark: '電', html: `<span class="eatrow">${eatGrab}<span><small>充電と昼食</small> ${goBtn(d, k, esc(x.station.name))}</span></span>`, sub: `${evLabel(x.station)}${x.station.hours && x.station.hours !== '24時間' ? '・利用時間 ' + x.station.hours : ''} ${pct(x.from)} → ${pct(x.to)}（約${dur(x.min)}）${x.exit ? '<br>高速を降りて寄ります' : ''}`, nest: `<div class="mealbtns"><button type="button" data-apart="${d.off}">昼食を別の所でとる</button></div>` }); }
      else if (e.type === 'charge') { const x = e.charge; stop(e.t, e.clock, x.station ? { ...range, cls: 'plug', mark: '電', html: goBtn(d, k, esc(x.station.name)), sub: `${x.unsure ? '充電器の有無は未確認の候補。出発前に確認。' : evLabel(x.station) + (x.station.hours && x.station.hours !== '24時間' ? '・利用時間 ' + x.station.hours : '')} ${pct(x.from)} → ${pct(x.to)}${x.exit ? '<br>高速を降りて寄ります。この付近のSA・PAには、使える充電器の登録がありません' : ''}` } : { from: e.clock, bare: true, cls: 'plug', mark: '電', html: goBtn(d, k, '<span style="color:var(--warn)">この付近で充電が必要</span>'), sub: `残量 ${pct(x.from)}。この時刻に使える候補が、手元のデータにありません。<a href="https://www.google.com/maps/search/${encodeURIComponent('EV 急速充電 CHAdeMO')}/@${x.pos.lat.toFixed(4)},${x.pos.lon.toFixed(4)},12z" target="_blank" rel="noopener">この付近の充電器を探す</a>` }); }
    });
    if (n) {
      const s = n.spot, bk = d.events.findIndex(e => e.type === 'dest' && e.stop.bath), be = d.events[bk];
      stop(d.min, d.arriveClock, { from: d.arriveClock, cls: 'o', mark: placePic(s), html: '<small>宿泊</small> ' + (s.dest ? goBtn(d, 'last', esc(s.name)) : spotBtn(s)), sub: `${n.fixed ? '目的地に宿泊' + (s.dest ? '（泊まれるかは施設に確認）' : '') : ''}${seasonTag(s, night)}${ncText(s)}${highText(s) ? `<br>${highText(s)}${nightSky(d, night) ? '' : '　' + SKYBY}` : ''}${nightSky(d, night)}`.replace(/^<br>/, ''), nest: be ? soakBox(goBtn(d, bk, esc(be.name)), be.name, `data-act="bathPick" data-d="${d.index}"`) : '' }); // 種類は絵だけで示す（本人の希望。県や設備は吹き出しにある）
    } else if (d.last.role !== 'dest' || d.last.bath || d.min - at >= 1) stop(d.min, d.arriveClock, { from: d.arriveClock, cls: '', mark: '着', html: goBtn(d, 'last', esc(d.last.name)), sub: '' });
    flush(true);
    const R = Math.round, added = d.charges.reduce((s, x) => s + R(x.to) - R(x.from), 0), used = R(d.socStart) - R(d.socEnd) + added, ac = n && d.acPct ? R(d.socEnd) - R(d.morning) : 0; // 走って使う分。途中の充電で足した分も含め、夜のエアコンは含めない。丸めた数字どうしで計算し、画面の足し引きを合わせる
    const low = d.socEnd < plan.req.car.reserve - .5, left = n ? d.morning : d.socEnd;
    // 電池のバー。走行・エアコンに使う分と残り。途中で充電して合計が100%を超える日は、全体を縮めて収める
    const uses = [['go', '走行', used], ac > 0 && ['ac', 'エアコン', ac], [low ? 'low' : 'rest', n ? '翌朝の残り' : '残り', Math.max(0, R(left))]].filter(Boolean), full = Math.max(100, uses.reduce((s, x) => s + x[2], 0));
    const battBar = `<em class="bar">${uses.map(x => `<i class="${x[0]}" style="width:${x[2] / full * 100}%"></i>`).join('')}</em><em class="barkey">${uses.map(x => `<i class="${x[0]}">${x[1]} <b>${pct(x[2])}</b></i>`).join('')}${added >= .5 ? `<i class="add">途中の充電 <b>+${pct(added)}</b></i>` : ''}</em>`;
    const alts = n ? P.alternatives(plan.cands, plan.chosen, d.last.night, plan.total, plan.req.date, night) : [];
    return `<article class="day ${folded.has(d.index) ? 'folded' : ''}" style="--dc:${c}"><div class="dayhead" data-act="fold" data-i="${d.index}"><h3><button type="button" class="dayttl" data-act="fold" data-i="${d.index}" aria-expanded="${!folded.has(d.index)}"><b>${d.off + 1}日目：${dayText(plan.req.date, d.off)}${d.ship ? '〜' + dayText(plan.req.date, night) : ''}</b></button></h3><div class="dayfacts">${factBlock(d, [['走行距離', `${Math.round(d.km)}km`], ['運転時間', dur(d.min)], d.shipMin && ['船の時間', dur(d.shipMin)], d.yen && [d.toll.every(x => x.k === 'L') ? '有料道路' : '高速料金', `約${d.yen.toLocaleString()}円`], ['到着時刻', clock(d.arriveClock)], d.charges.length && ['充電', d.charges.every(x => x.station) ? `${d.charges.length}回・約${dur(d.charges.reduce((s, x) => s + x.min, 0))}` : '充電器の候補なし']].filter(Boolean).map(x => `<i>${x[0]}：<b>${x[1]}</b></i>`).join('') + `${d.hill && Math.abs(d.hill.pct) >= 1 ? `<i class="hillrow">坂道：<b>上り${Math.round(d.hill.up / 10) * 10}m・下り${Math.round(d.hill.down / 10) * 10}m</b></i>` : ''}<i class="hillrow">走行の電池：<b>${used}%(${Math.round(used * BATT / 100)}kWh)${d.hill && Math.abs(d.hill.pct) >= 1 ? (d.hill.pct > 0 ? `・うち坂道${pct(d.hill.pct)}` : `・坂道で${pct(-d.hill.pct)}節約`) : ''}</b></i><i class="batt">電池：<b>朝${pct(d.socStart)} → 到着${pct(d.socEnd)}${n ? ` → 翌朝${pct(d.morning)}` : ''}</b>${battBar}</i>`)}${daySky(d)}</div></div><div class="daybody">
      ${d.min > plan.req.maxMin * 1.05 ? `<p class="warn">運転が1日の上限（${plan.req.maxMin / 60}時間）を超えます。</p>` : ''}${d.arriveClock - d.ship * 1440 > 20 * 60 ? '<p class="warn">到着が20時を過ぎます。チェックイン締切に注意してください。</p>' : ''}
      <ol class="tl">${h}</ol><div class="nearBox"></div>${bathsHtml(d)}${n ? `<div class="shopslot" data-d="${d.index}"></div>` : ''}${spareHtml(d)}
      <div class="actions"><a href="${esc(gdir(d))}" target="_blank" rel="noopener">この日のルートをGoogleマップで開く</a></div>
      ${alts.length ? `<details class="alts"><summary>宿を変える（候補${alts.length}件）</summary><ul>${alts.map(a => `<li><div>${spotBtn(a.spot)}<p class="meta">${kindDot(a.spot.kind)} ${kindText(a.spot)}・ルートから約${a.off.toFixed(0)}km${highText(a.spot) ? '・' + highText(a.spot) : ''}${a.onsen ? '・近くに入浴施設' : ''}${seasonTag(a.spot, night)}${a.spot.nc ? '<br>連絡先は未登録' : ''}</p></div><button data-act="swap" data-night="${d.last.night}" data-id="${esc(a.spot.id)}">ここにする</button></li>`).join('')}</ul></details>` : ''}
      </div></article>`;
  }
  /* ---- 旅の名前と、旅程の頭の帯 ----
     名前は、目的地の名前と種類・日帰りか・船に乗るかから決まった言い回しで付ける。本人が書き換えたら、目的地が同じ間はそれを使う */
  const spotAt = p => { const near = p.id && byId.get(p.id) ? [byId.get(p.id)] : data.spots.concat(places).filter(s => samePt(s, p)); return near.find(x => x.name === p.name) || near[0]; };
  // 色、言い回し、帯の絵（右寄せで、x は 430〜720 がいつも見える）
  const HILL = 'M0 44L70 18l60 22 70-30 80 34 60-22 80 20 60-26 70 28 60-20 110 26v14H0z', TRIPS = {
    城: ['#8a2f5c', 'お城めぐりの旅', '<path d="M585 52l6-13h40l6 13zM593 39v-9h36v9zM588 30l8-6h30l8 6zM599 24v-7h24v7zM594 17l17-11 17 11z"/>'],
    参: ['#a83a2a', 'お参りの旅', '<path d="M584 12h54v5h-54zM588 22h46v4h-46zM594 17h5v35h-5zM623 17h5v35h-5z"/>'],
    寺: ['#8c4a1f', 'お参りの旅', '<g transform="translate(569 5)"><path d="M39 0h2v8h-2z"/><path d="M27 11l4.5-5h16.9l4.5 5z"/><path d="M32.9 11h14.3v4h-14.3z" opacity=".7"/><path d="M24 19l5.6-5h20.8l5.6 5z"/><path d="M31.2 19h17.6v4h-17.6z" opacity=".7"/><path d="M21 27l6.6-5h24.7l6.6 5z"/><path d="M29.5 27h20.9v4h-20.9z" opacity=".7"/><path d="M18 35l7.7-5h28.6l7.7 5z"/><path d="M27.9 35h24.2v4h-24.2z" opacity=".7"/><path d="M15 43l8.8-5h32.5l8.8 5z"/><path d="M26.2 43h27.5v4h-27.5z" opacity=".7"/></g>'],
    湯: ['#0b6fb3', '湯けむりの旅', '<path d="M580 36h62c0 10-12 16-31 16s-31-6-31-16z"/><path d="M597 31c-5-7 5-11 0-20M611 31c-5-7 5-13 0-24M625 31c-5-7 5-11 0-20" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>'],
    海: ['#14627d', '潮風の旅', '<path d="M580 42h62l-9 10h-44zM609 8v31h-22zM613 14v25h20z"/>'],
    水: ['#14627d', '水辺の旅', '<path d="M580 42h62l-9 10h-44zM609 8v31h-22zM613 14v25h20z"/>'],
    船: ['#1f3a93', '海をわたる旅', '<path d="M570 38h84l-10 14h-64zM584 26h54v10h-54zM594 16h30v8h-30zM603 6h9v8h-9z"/>'],
    山: ['#3f6a22', '絶景を見にゆく旅', '<path d="M566 52l30-42 16 22 9-11 25 31z"/>'],
    町: ['#7a4a1c', '町あるきの旅', '<path d="M574 52V32l14-11 14 11v20zM606 52V26l14-11 14 11v26z"/>'],
    史: ['#7a4a1c', '歴史をたどる旅', '<path d="M580 24l31-16 31 16zM585 28h6v18h-6zM599 28h6v18h-6zM617 28h6v18h-6zM631 28h6v18h-6zM580 47h62v5h-62z"/>'],
    館: ['#7a4a1c', '文化にふれる旅', '<path d="M580 24l31-16 31 16zM585 28h6v18h-6zM599 28h6v18h-6zM617 28h6v18h-6zM631 28h6v18h-6zM580 47h62v5h-62z"/>'],
    遊: ['#a8450c', 'わくわくの旅', '<path d="M611 29l-14 23h28z"/><circle cx="611" cy="27" r="20" fill="none" stroke="#fff" stroke-width="3"/><path d="M611 7v40M591 27h40M597 13l28 28M625 13l-28 28" stroke="#fff" stroke-width="2"/>'],
    園: ['#4d6b1a', 'のんびり散歩の旅', '<path d="M608 52V34h6v18z"/><circle cx="611" cy="21" r="15"/><path d="M640 52V40h4v12z"/><circle cx="642" cy="33" r="9"/>'],
    眺: ['#2f5f8a', '景色をながめる旅', '<path d="M609 4h4l3 20 9 28h-7l-7-20-7 20h-7l9-28z"/><path d="M600 22h22v4h-22z"/>'],
    祭: ['#6a2f8f', 'イベントを楽しむ旅', '<path d="M572 8q38 16 76 0" fill="none" stroke="#fff" stroke-width="2"/><path d="M581 13h12l-6 13zM605 17h12l-6 13zM629 13h12l-6 13z"/><path d="M590 52l21-16 21 16z"/>'],
    名: ['#3d5a50', '名所をたずねる旅', '<path d="M611 7l6 14 15 1-12 10 4 15-13-8-13 8 4-15-12-10 15-1z"/>'],
    泊: ['#1f6b4f', '', '<path d="M584 52l24-34 24 34z"/><path d="M604 52l4-15 4 15z" fill="#1f6b4f"/>'],
    野: ['#6b5200', '', '<path d="M584 52l24-34 24 34z"/><path d="M604 52l4-15 4 15z" fill="#6b5200"/><path d="M652 52V42h4v10zM642 43l12-26 12 26z"/>'],
    宿: ['#5a3210', '', '<path d="M590 52V14h42v38z"/><path d="M597 20h6v6h-6zM608 20h6v6h-6zM619 20h6v6h-6zM597 32h6v6h-6zM608 32h6v6h-6zM619 32h6v6h-6z" fill="#5a3210"/>'],
    道: ['#3d5a50', '気ままな旅', '<path d="M611 52c12-15 17-22 17-30a17 17 0 00-34 0c0 8 5 15 17 30z"/><circle cx="611" cy="22" r="6" fill="#3d5a50"/>']
  };
  const SUBTRIP = { 城: '城', 神社: '参', 寺: '寺', 湯: '湯', 魚: '遊', 動物: '遊', 遊園地: '遊', 公園: '園', 塔: '眺', 橋: '眺', 町: '町', 星: '名', 山: '山' };
  const tripKind = p => { if (p.fest) return '祭'; const s = spotAt(p); if (!s) return data.onsen.some(o => samePt(o, p)) ? '湯' : '道';
    if (!s.sub) return s.kind === 'hotel' ? '宿' : s.kind === 'auto' || s.kind === 'camp' ? '野' : isRv(s.kind) || s.kind === 'conv' || s.kind === 'other' || s.kind === 'parking' || p.sleep ? '泊' : '道';
    return /^(岬|海岸)$/.test(s.sub) ? '海' : /^(美術館|博物館)$/.test(s.sub) ? '館' : SUBTRIP[seePic(s)] || (seePic(s) === '水' ? '水' : seePic(s) === '館' ? '史' : '名'); };
  const shortName = n => n.replace(/[（(].*?[）)]/g, '').replace(/^RVパーク(ライト|スマート)?[\s　:：・]*/, '').replace(/^道の駅[\s　]*/, '').replace(/[「」]/g, '').trim() || n;
  // 宿の名前から地名を取り出す。近くの名所か道の駅と同じ漢字の並びがあれば、それを地名とみる（ロマントピア月ヶ瀬と月ヶ瀬梅林 → 月ヶ瀬）
  const PLAIN = /公園|温泉|高原|神社|大社|神宮|海岸|水浴|牧場|自然|中央|森林|文化|会館|博物|美術|資料|記念|城跡|国際|総合|健康|農園|運動|広場|駐車|野営|観光|体験|物産|会場|前店|本店|支店|駅前|市場|交流|施設|古墳|遺跡|庭園|展望|渓谷|湖畔|大橋|公民|県立|国立|市立|町立/;
  function areaOf(p) {
    const runs = n => shortName(n).replace(/店$/, '').match(/[一-龠々][一-龠々ヶケ]+/g) || [], mine = runs(p.name); let best = '';
    data.spots.filter(s => s.kind === 'michi').concat(sights).forEach(s => { if (s.name === p.name || Math.abs(s.lat - p.lat) > .14 || P.km(s.lat, s.lon, p.lat, p.lon) > 15) return;
      runs(s.name).forEach(r => mine.forEach(m => { for (let i = 0; i < m.length; i++) for (let j = m.length; j - i >= Math.max(2, best.length + 1); j--) { const c = m.slice(i, j); if ((i === 0 || j === m.length) && (r.startsWith(c) || r.endsWith(c)) && !PLAIN.test(c)) { best = c; break; } } })); });
    return best || shortName(p.name);
  }
  const tripDests = l => { const d = l.filter(x => !x.bath), m = d.filter(x => !x.via); return m.length ? m : d; };
  function tripOf(p) {
    const main = tripDests(p.req.dests), all = main.map(d => ({ d, k: tripKind(d) })), lodge = x => '泊野宿'.includes(x.k), see = all.filter(x => !lodge(x)), day = !p.nights, end = t => day ? t.replace(/旅$/, '日帰り旅') : t;
    const names = [...new Set((see.length ? see : all).map(x => lodge(x) ? areaOf(x.d) : shortName(x.d.name)))], two = (a, b) => b && (a + b).length <= 13 ? `${a}と${b}` : a;
    if (!names.length) return { kind: '道', name: end('気ままな旅') };
    if (!see.length) { const k = all[0].k, a = two(names[0], names[1]), n = p.nights; return { kind: p.shipMin ? '船' : k, name: p.shipMin ? `${a}へ、${end('海をわたる旅')}` : day ? `${a}へ、日帰り旅` : k === '宿' ? `${a}で、ごほうびの宿` : k === '野' ? `${a}で、キャンプの夜` : n > 1 ? `${a}で、のんびり${n}泊` : `${a}で、ひと晩の車中泊` }; }
    const stay = all.find(lodge), a = two(names[0], names[1] || (stay && areaOf(stay.d))), k = p.shipMin ? '船' : see[0].k, same = see.every(x => TRIPS[x.k][1] === TRIPS[see[0].k][1]);
    return { kind: k, name: p.shipMin ? `${a}へ、${end(TRIPS.船[1])}` : `${a}、${end(same ? TRIPS[k][1] : '名所めぐりの旅')}` };
  }
  let tripName = null; // 本人が付けた名前 { key, name }
  const tripKey = l => tripDests(l).map(d => d.lat + ',' + d.lon).sort().join(' '), ownName = p => tripName && tripName.key === tripKey(p.req.dests) ? tripName.name : '';
  const takeName = p => { tripName = p && p.named === true && typeof p.name === 'string' && p.name ? { key: tripKey(p.req.dests), name: p.name.slice(0, 40) } : null; };
  const factPic = { 店: '<path d="M7 3v7a2 2 0 0 1-4 0V3M5 12v9M5 3v6M17 21v-7h-3V8c0-3 1.5-5 3-5z"/>', 距離: '<path d="M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h7"/>', 時間: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 円: '<path d="M6 4l6 8 6-8M12 12v8M7 13h10M7 17h10"/>', 泊: '<path d="M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z"/>', 船: '<path d="M4 14h16l-2.5 5h-11zM7 14V9h10v5M12 9V5"/>', 着: '<path d="M6 21V4M6 5h12l-3 3.75L18 12.5H6"/>' };
  /* 見出しの絵に足す、土地の絵。幅80・高さ47の枠に白で描く（var(--tc) は地の色での抜き） */
  const MOTIF = {
    神明: '<path d="M13 3l9 12M23 3l-9 12M57 3l9 12M67 3l-9 12" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M28 7h5v4h-5zM37.500 7h5v4h-5zM47 7h5v4h-5z"/><path d="M8 25L18 12H62L72 25z"/><path d="M24 25h32v14H24z" opacity=".55"/><path d="M16 25h4v22h-4zM30 25h3v14h-3zM47 25h3v14h-3zM60 25h4v22h-4zM10 38h60v3H10zM34 41h12v2h3v2h3v2H28v-2h3v-2h3z"/>',
    五重塔: '<path d="M39 0h2v8h-2z"/><path d="M27 11l4.5-5h16.9l4.5 5z"/><path d="M32.9 11h14.3v4h-14.3z" opacity=".7"/><path d="M24 19l5.6-5h20.8l5.6 5z"/><path d="M31.2 19h17.6v4h-17.6z" opacity=".7"/><path d="M21 27l6.6-5h24.7l6.6 5z"/><path d="M29.5 27h20.9v4h-20.9z" opacity=".7"/><path d="M18 35l7.7-5h28.6l7.7 5z"/><path d="M27.9 35h24.2v4h-24.2z" opacity=".7"/><path d="M15 43l8.8-5h32.5l8.8 5z"/><path d="M26.2 43h27.5v4h-27.5z" opacity=".7"/>',
    海鳥居: '<path d="M10 6q30 5 60 0v5q-30 4-60 0zM16 17h48v4H16zM22 11h5l-2 33h-5zM53 11h5l2 33h-5zM37 11h6v7h-6z"/><path d="M2 45q6-4 12 0t12 0 12 0 12 0 12 0 12 0" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="m-wave"/>',
    夫婦岩: '<path d="M12 43C10 26 18 11 28 9c10 3 15 18 14 34zM56 43c0-10 3-17 8-18 6 1 9 9 9 18z"/><path d="M38 20q10 9 22 9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M44 25v4M50 27.500v4M55 29v4" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 45q6-4 12 0t12 0 12 0 12 0 12 0 12 0" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="m-wave"/>',
    富士: '<path d="M2 47C20 37 29 19 35 9h10c6 10 15 28 33 38z" opacity=".5"/><path d="M35 9h10c3 5 6 10 9 15l-6-2-4 6-4-6-5 6-4-5-5 1c3-5 6-10 9-15z"/>',
    金閣: '<path d="M39 1h2v6h-2z"/><path d="M24 14l16-8 16 8zM17 25l7-5h32l7 5zM11 37l8-5h42l8 5zM8 44h64v2H8z"/><path d="M30 14h20v6H30zM24 25h32v7H24zM20 37h40v7H20z" opacity=".6"/>',
    大仏: '<circle cx="40" cy="4" r="3.5"/><circle cx="40" cy="12.500" r="7.500"/><path d="M31 11h2v6h-2zM47 11h2v6h-2z"/><path d="M22 39c0-11 5-17 18-18 13 1 18 7 18 18z"/><path d="M8 43c1-6 9-7 14-7h36c5 0 13 1 14 7 0 3-3 4-8 4H16c-5 0-8-1-8-4z"/><path d="M36 11h3M41 11h3M37.500 16q2.500 1.200 5 0M32 24q3 8 15 14M34 40q6-5 12 0M26 36h28" fill="none" stroke="var(--tc)" stroke-width="1.300" stroke-linecap="round"/>',
    鹿: '<path d="M18 25q2-3 6-3h22l9-11 6-1 8 4-1 4-8 1-5 13-3 2v13h-4V36l-3-3H29l-4 4v10h-4V34q-5-4-3-9zM18 25l-5-4 1 7z"/><path d="M58 10l-3-8M57 6l-5-2M62 10l3-8M63.500 6l5-2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="27" cy="26" r="1.3" fill="var(--tc)"/><circle cx="33" cy="28" r="1.3" fill="var(--tc)"/><circle cx="39" cy="26" r="1.3" fill="var(--tc)"/><circle cx="45" cy="28" r="1.3" fill="var(--tc)"/><circle cx="36" cy="24.5" r="1.3" fill="var(--tc)"/>',
    東京タワー: '<path d="M39 0h2v8h-2zM37.500 8h5l2 11h-9zM33 19h14v4H33zM35.500 23h9l4 11h-17zM29 34h22v3H29zM31 37h18l8 10h-9q-8-11-16 0h-9z"/>',
    スカイツリー: '<path d="M39.200 0h1.600v9h-1.600zM38 9h4v6h-4zM35 15h10l-1.500 4h-7zM38 19h4v4h-4zM34 23h12l-2 5h-8zM37 28h6l4 19H33z"/>',
    合掌: '<path d="M2 36L21 8l19 28zM7 36h28v11H7zM42 39l15-21 15 21zM46 39h22v8H46z"/><path d="M15 26h12v2H15zM18 20h6v2h-6zM17 32h8v3h-8zM52 32h10v2H52zM18 40h6v7h-6zM55 41h5v6h-5z" fill="var(--tc)"/>',
    橋: '<path d="M0 33h80v3.500H0zM19 6h4v41h-4zM57 6h4v41h-4z"/><path d="M0 28Q14 24 21 7Q40 46 59 7Q66 24 80 28" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M27 20v13M33 27v6M47 27v6M53 20v13M13 22v11M67 22v11" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>',
    うどん: '<path d="M12 24h56c0 13-9 20-18 20v3H30v-3c-9 0-18-7-18-20z"/><path d="M19 23q4-7 8 0M27 23q4-9 8 0M35 23q4-7 8 0M43 23q4-9 8 0M51 23q4-7 8 0" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M46 17L72 3M51 19L75 8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M26 11q-4-4 0-9M36 11q-4-4 0-9" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="m-steam"/>',
    たこ焼き: '<circle cx="20" cy="30" r="9"/><path d="M15 26q2.500 3 5 0t5 0" fill="none" stroke="var(--tc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="30" r="9"/><path d="M35 26q2.500 3 5 0t5 0" fill="none" stroke="var(--tc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="60" cy="30" r="9"/><path d="M55 26q2.500 3 5 0t5 0" fill="none" stroke="var(--tc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 35h70l-8 12H13z"/><path d="M40 23L49 5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    らくだ: '<path d="M0 47Q18 36 40 42T80 38V47z" opacity=".5"/><path d="M18 28q4-13 10-5 5-12 11 0 6 1 9-4l3-11q2-3 5-3l7 3-1 4-6 1-2 11q-3 8-8 10v11h-3V34H29v11h-3V34q-7-1-8-6z"/>',
    灯台: '<path d="M33 47l3-29h8l3 29zM33 15h14v3H33zM35 9h10v6H35zM34 9l6-6 6 6z"/><path d="M35 25h10.500l.5 5H34.500zM34 36h12.500l.5 5H33z" fill="var(--tc)"/><path d="M47 11l28-7v16zM33 11L5 4v16z" opacity=".4" class="m-beam"/>',
    滝: '<path d="M8 47V10l8-6h12v43zM52 47V4h11l9 7v36z" opacity=".6"/><path d="M31 5v38M36 5v40M41 5v40M46 5v38M49.500 7v34" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="9 4" class="m-flow"/><path d="M4 44q36-5 72 0v3H4z"/>',
    恐竜: '<path d="M2 41q12-3 17-11 7-10 20-9 8 0 12-8l3-7q3-4 8-4l6 3-1 4-7 1q-1 13-7 21l-2 5v11h-6V37H32v10h-6V37q-10 5-24 4z"/><circle cx="61" cy="5.5" r="1.1" fill="var(--tc)"/>',
    りんご: '<path d="M40 17c-13-7-20 3-18 14 2 11 10 18 18 14 8 4 16-3 18-14 2-11-5-21-18-14z"/><path d="M40 17q0-7 4-10" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M44 11q5-8 13-6-3 8-13 6z"/>',
    みかん: '<circle cx="25" cy="34" r="13"/><circle cx="55" cy="34" r="13"/><circle cx="40" cy="24" r="13"/><path d="M31 15q9 5 18 0" fill="none" stroke="#fff" stroke-width="0" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="24" r="13.8" fill="none" stroke="var(--tc)" stroke-width="1.5"/><path d="M40 12q4-9 14-8-3 9-14 8z"/><circle cx="40" cy="14.5" r="1.3" fill="var(--tc)"/>',
    桃: '<path d="M40 45c-14-5-21-14-19-24C23 11 33 9 40 14c7-5 17-3 19 7 2 10-5 19-19 24z"/><path d="M40 15q-5 12 1 24" fill="none" stroke="var(--tc)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 12q-9 0-13-8 11-1 13 8zM41 12q9 0 13-8-11-1-13 8z"/>',
    いちご: '<path d="M40 46C27 40 20 27 24 18q5-7 16-4 11-3 16 4c4 9-3 22-16 28z"/><path d="M40 15L28 9l8 0-3-6 7 4 7-4-3 6 8 0z"/><path d="M31 20l1 2.500-1 1-1-1z" fill="var(--tc)"/><path d="M40 20l1 2.500-1 1-1-1z" fill="var(--tc)"/><path d="M49 20l1 2.500-1 1-1-1z" fill="var(--tc)"/><path d="M35 27l1 2.500-1 1-1-1z" fill="var(--tc)"/><path d="M45 27l1 2.500-1 1-1-1z" fill="var(--tc)"/><path d="M40 34l1 2.500-1 1-1-1z" fill="var(--tc)"/>',
    牛: '<path d="M10 20q0-4 5-4h34l6-7 3 2 6-1 4-3 0 5 3 7-3 6-6 1-4 5v16h-5V35H25v12h-5V33l-6-3-1 8h-2z"/><path d="M22 16h12q2 9-5 9t-7-9zM40 22q7-2 7 4t-6 5-1-9z" fill="var(--tc)"/><circle cx="63" cy="15" r="1.1" fill="var(--tc)"/>',
    茶畑: '<path d="M0 47C6 28 22 18 40 18s34 10 40 29z"/><path d="M10 42Q40 20 70 42M20 45Q40 31 60 45M6 47Q14 26 40 24T74 47" fill="none" stroke="var(--tc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 15q-9-1-11-11 11 0 11 11zM41 15q9-1 11-11-11 0-11 11z" class="m-sway"/>',
    やし: '<path d="M40 47Q36 32 42 17" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M42 17Q32 6 18 14q14-3 24 3zM42 17Q46 3 62 7q-13 1-20 10zM42 17q16-5 24 9-10-9-24-9zM42 17Q26 16 22 31q8-12 20-14zM42 17Q40 6 32 2q6 7 10 15z" class="m-sway"/><path d="M22 47q18-7 38 0z"/>',
    灯籠: '<path d="M37 4h6v5h-6zM22 20l15-11h6l15 11zM30 31h20v3H30z"/><path d="M32 20h16v11H32z" opacity=".7"/><path d="M36 23h8v5h-8z" class="m-lamp" fill="var(--tc)"/><path d="M34 34q-3 9-10 13M46 34q3 9 10 13" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
    魚: '<path d="M4 26Q18 10 38 14l8-6 3 9q7 3 11 7l14-10-4 12 5 12-15-7q-6 6-14 8l-6 6-3-5Q18 42 4 26z" class="m-swim"/><circle cx="14" cy="24" r="1.8" fill="var(--tc)"/>',
    いるか: '<g class="m-rock"><path d="M8 40C10 20 28 7 46 11l9-7-1 10c9 4 13 10 15 17l-7-3-5 7q0-8-6-12c-4 5-9 7-14 7 3-3 4-6 3-8-13 2-22 8-32 18z"/></g><path d="M2 45q6-4 12 0t12 0 12 0 12 0 12 0 12 0" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="m-wave"/>',
    手裏剣: '<g class="m-spin"><path d="M40 2l6 16 17 7-17 7-6 15-6-15-17-7 17-7z"/><circle cx="40" cy="25" r="4" fill="var(--tc)"/></g>',
    渦: '<path d="M0 42q10-6 20 0t20 0 20 0 20 0" fill="none" stroke="#fff" stroke-width="0" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 25a3 3 0 0 1 6 0 7 7 0 0 1-14 0 11 11 0 0 1 22 0 15 15 0 0 1-30 0 18 18 0 0 1 34-6" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" class="m-spin"/>',
    おにぎり: '<path d="M40 6q5 0 8 5l16 25q3 9-7 10H23q-10-1-7-10l16-25q3-5 8-5z"/><path d="M31 29h18v17H31z" fill="var(--tc)"/>',
    こけし: '<circle cx="28" cy="14" r="10"/><path d="M18 26q10-4 20 0v21H18z"/><path d="M18 12q3-9 10-9t10 9q-5-4-10-4t-10 4z" fill="var(--tc)"/><path d="M24 16h2M30 16h2M18 33h20M18 41h20" fill="none" stroke="var(--tc)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="56" cy="22" r="8"/><path d="M48 32q8-3 16 0v15H48z"/><path d="M48 20q2-7 8-7t8 7q-4-3-8-3t-8 3z" fill="var(--tc)"/><path d="M48 39h16M53 24h1.500M58 24h1.500" fill="none" stroke="var(--tc)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    だるま: '<path d="M40 5c12 0 21 10 21 23S51 47 40 47 19 41 19 28 28 5 40 5z" class="m-tilt"/><path d="M29 22q0-8 11-8t11 8q0 10-11 10T29 22z" fill="var(--tc)"/><circle cx="35" cy="21" r="2.5"/><circle cx="45" cy="21" r="2.5"/><path d="M37 27q3 2 6 0" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    雪だるま: '<circle cx="40" cy="34" r="13"/><circle cx="40" cy="14" r="9"/><path d="M32 6h16v-5H32z" opacity=".8"/><circle cx="37" cy="13" r="1.3" fill="var(--tc)"/><circle cx="43" cy="13" r="1.3" fill="var(--tc)"/><circle cx="40" cy="30" r="1.5" fill="var(--tc)"/><circle cx="40" cy="37" r="1.5" fill="var(--tc)"/><path d="M28 30l-10-7M52 30l10-7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    大社: '<path d="M6 27Q24 20 30 8h20q6 12 24 19z"/><path d="M29 9L24 1M51 9L56 1M33 9l6-8M47 9l-6-8" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 27h44v12H18z" opacity=".55"/><path d="M18 27h4v20h-4zM58 27h4v20h-4zM12 38h56v3H12z"/><path d="M28 31q6 6 12 1 6 5 12-1" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  // 目的地の名前から、その名所の絵を選ぶ
  const MARKS = [[/伊勢神宮|皇大神宮|豊受大神宮|^(内宮|外宮)|熱田神宮/, '神明'], [/出雲大社/, '大社'], [/厳島神社|宮島/, '海鳥居'], [/夫婦岩|二見興玉/, '夫婦岩'], [/富士山|河口湖|山中湖|本栖湖|精進湖|西湖|忍野八海|朝霧高原/, '富士'], [/金閣/, '金閣'], [/大仏|東大寺|高徳院/, '大仏'], [/奈良公園|春日大社|若草山/, '鹿'], [/東京タワー/, '東京タワー'], [/スカイツリー/, 'スカイツリー'], [/白川郷|五箇山|合掌/, '合掌'], [/恐竜/, '恐竜'], [/砂丘/, 'らくだ'], [/水族館|海遊館|アクアワールド|シーワールド|シーパラダイス/, 'いるか'], [/灯台/, '灯台'], [/滝($|[（(])/, '滝'], [/忍者|伊賀流/, '手裏剣'], [/渦潮|渦の道/, '渦'], [/大橋|吊橋|吊り橋|つり橋/, '橋'], [/牧場|牧歌の里/, '牛'], [/スキー|スノーパーク/, '雪だるま'], [/五重塔|東寺/, '五重塔'], [/道頓堀|通天閣|新世界/, 'たこ焼き']];
  // 近くまで行ったら出す絵 [緯度, 経度, 半径km, 絵] と、都道府県ごとの絵。上にあるものを先に使う
  const LOCAL = [[34.455, 136.725, 14, '神明'], [34.509, 136.788, 20, '夫婦岩'], [34.27, 136.87, 22, '灯台'], [34.77, 136.13, 16, '手裏剣'], [34.93, 136.17, 14, '手裏剣'], [33.67, 135.89, 16, '滝'], [34.89, 135.81, 7, '茶畑'], [34.24, 134.65, 14, '渦'], [35.36, 138.73, 32, '富士'], [35.32, 139.55, 7, '大仏'], [36.75, 139.6, 14, '灯籠'], [36.26, 136.9, 22, '合掌'], [34.3, 132.32, 14, '海鳥居'], [35.4, 132.69, 16, '大社'], [35.17, 136.9, 14, '城']];
  const LOCALPREF = { 北海道: '牛', 青森県: 'りんご', 岩手県: '牛', 宮城県: 'こけし', 秋田県: 'おにぎり', 山形県: 'こけし', 福島県: '桃', 栃木県: 'いちご', 群馬県: 'だるま', 東京都: '東京タワー', 新潟県: 'おにぎり', 富山県: '合掌', 石川県: '灯籠', 福井県: '恐竜', 山梨県: '桃', 長野県: 'りんご', 岐阜県: '合掌', 静岡県: '茶畑', 三重県: '夫婦岩', 滋賀県: '水', 京都府: '五重塔', 大阪府: 'たこ焼き', 兵庫県: '橋', 奈良県: '鹿', 和歌山県: 'みかん', 鳥取県: 'らくだ', 島根県: '大社', 岡山県: '桃', 広島県: '海鳥居', 山口県: '橋', 徳島県: '渦', 香川県: 'うどん', 愛媛県: 'みかん', 高知県: '魚', 福岡県: 'いちご', 長崎県: '灯台', 熊本県: '牛', 大分県: '湯', 宮崎県: 'やし', 鹿児島県: 'やし', 沖縄県: 'やし' };
  // 右の絵は目的地そのもの、左の絵はもう一つの目的地か、その土地の名物
  function sceneOf(p, kind) {
    const all = tripDests(p.req.dests).map(d => ({ d, k: tripKind(d) })), mark = x => '泊野宿湯祭'.includes(x.k) ? x.k : (MARKS.find(m => m[0].test(x.d.name)) || [0, x.k])[1], see = all.filter(x => !'泊野宿'.includes(x.k)), one = see[0] || all[0];
    const local = d => { const near = LOCAL.filter(l => P.km(d.lat, d.lon, l[0], l[1]) <= l[2]).map(l => l[3]), s = sights.reduce((b, s) => { const k = Math.abs(s.lat - d.lat) + Math.abs(s.lon - d.lon); return k < b.k ? { k, s } : b; }, { k: .5 }).s; return s ? near.concat(LOCALPREF[s.pref] || []) : near; };
    let main = kind === '船' || !one ? kind : mark(one); if (main === '道' || main === '名') main = local(one.d)[0] || main; // 決まった絵のない行き先は、土地の絵を主役にする
    return { main, sub: see.slice(1).map(mark).filter(k => k !== '道' && k !== '名').concat(all.flatMap(x => local(x.d))).find(k => k !== main) };
  }
  // 季節。桜と紅葉の時期、雪の多い地方の冬に、花びら・葉・雪が降る
  function fallOf(p) {
    const d = tripDests(p.req.dests)[0], t = mmdd(p.req.date), n = d ? d.lat : 0, k = (t >= 1201 || t <= 310) && n > 35.9 ? 'snow' : (n < 36.8 ? t >= 320 && t <= 415 : t >= 405 && t <= 505) ? 'petal' : (n < 36.8 ? t >= 1101 && t <= 1210 : t >= 1010 && t <= 1115) ? 'leaf' : '';
    return k && `<g class="fall ${k}">${[338, 377, 421, 456, 502, 541, 588, 627, 664, 703].map((x, i) => `<g transform="translate(${x} 0)"><path style="--i:${(i * 7) % 10}" d="${k === 'snow' ? 'M-1.600 0a1.600 1.600 0 1 0 3.200 0a1.600 1.600 0 1 0-3.200 0' : k === 'petal' ? 'M0 0q4-4 6 0-2 4-6 0z' : 'M0-3l1.500 2 3-.5-1.500 2.500 1.500 2-3-.2L0 5l-1.500-2.200-3 .2L-3 1l-1.500-2.500 3 .5z'}"/></g>`).join('')}</g>`;
  }
  // 見出しを走るトレイルシーカー。icon/icon.svg の車と同じ絵（直すときは両方）。屋根のレールだけ、濃い地の色でも見えるように明るくしてある
  const TRAIL = '<g transform="translate(481 -5.3) scale(.27)"><g class="bob"><path d="M66 108L76 98H140L154 107M97 98V107M120 98V107" fill="none" stroke="#dfe7e3" stroke-width="5" stroke-linejoin="round"/><path d="M32 186L30 158Q30 150 34 145L49 116Q53 107 63 107L146 105Q156 105 163 111L196 139L226 146Q238 149 240 160L241 184Q241 194 232 194H40Q33 194 32 186z" fill="#fff"/><path d="M58 140L48 132L57 119Q59 115 65 115H78L85 140zM85 115H116V140H92zM123 115H143Q150 115 156 120L180 140H123z" fill="#234a5c"/><path d="M31 172H45L57 160H91L103 174L108 185H164L169 174L181 160H209L222 175V195H40Q33 194 32 186z" fill="#39474d"/><path d="M30 154L52 149" stroke="#e23c2e" stroke-width="6"/><path d="M213 149L236 153.500L238 160L217 156z" fill="#ffb31a"/><path d="M220 197L227 185H241V188Q240 197 231 197z" fill="#aebbb8"/></g><g class="wheel"><circle cx="74" cy="192" r="22" fill="#0a1613"/><circle cx="74" cy="192" r="12" fill="#cfdad5"/><path d="M62 192h24M68 181.6l12 20.8M80 181.6l-12 20.8" stroke="#0a1613" stroke-width="3.5"/></g><g class="wheel"><circle cx="198" cy="192" r="22" fill="#0a1613"/><circle cx="198" cy="192" r="12" fill="#cfdad5"/><path d="M186 192h24M192 181.6l12 20.8M204 181.6l-12 20.8" stroke="#0a1613" stroke-width="3.5"/></g></g>';
  // 見出しの絵は動く（style.css の .scene）。車は走ってきて止まり、また出ていく。描き直しても続きから動くように、開いてからの時間を --t で渡す
  function tripHtml(p, rate) {
    const t = tripOf(p), own = ownName(p), [c] = TRIPS[t.kind], sc = sceneOf(p, t.kind), art = (k, x, s) => !k ? '' : TRIPS[k] ? `<g class="art" data-k="${k}" fill="#fff">${TRIPS[k][2].replaceAll(/fill="#(?!fff)\w+"/g, 'fill="var(--tc)"')}</g>` : `<g class="art" fill="#fff" transform="translate(569 5)">${MOTIF[k]}</g>`, last = p.days[p.days.length - 1], via = p.req.dests.filter(d => d.via && !d.bath && d.shop == null);
    const lodges = [...new Set(p.chosen.map(x => isRv(x.spot.kind) ? 'RVパーク' : x.spot.kind === 'conv' ? 'コンビニ' : (KINDS[x.spot.kind] || { n: '宿' }).n))], back = last.off + (last.ship || 0);
    const ab = p.approx ? '約' : '', ar = p.approx ? '（概算）' : '', facts = [['距離', `${ab}${Math.round(p.km)}km`, '走行' + ar, '#1b5fc1'], ['時間', ab + dur(p.min), '運転' + ar, '#14804f'], !p.approx && ['円', p.yen ? `約${p.yen.toLocaleString()}円` : 'なし', p.yen ? '高速・有料' : '有料道路', '#c4500a'], p.shipMin && ['船', dur(p.shipMin), '船', '#1f3a93'], p.nights ? ['泊', `${p.nights}泊`, lodges.length === 1 ? lodges[0] : '宿', '#6a3fb5'] : ['着', clock(last.arriveClock), '到着', '#6a3fb5']].filter(Boolean);
    return `<div class="trip" style="--tc:${c}"><div class="triptop"><span class="triptag">${p.nights ? `${p.nights}泊${p.nights + 1}日` : '日帰り'}${p.nights >= p.days.length ? `（うち船中${p.nights - p.days.length + 1}泊）` : ''}　${dateOf(p.req.date, 0)}${back ? '〜' + dateOf(p.req.date, back) : ''}</span>
      <div class="tripline"><h2>${esc(own || t.name)}</h2><button type="button" data-trip="edit" aria-label="旅の名前を書き換える" title="旅の名前を書き換える">${line('<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5"/>')}</button></div>
      <div class="tripedit" hidden><input type="text" maxlength="40" aria-label="旅の名前" value="${esc(own || t.name)}"><button type="button" data-trip="ok">決定</button><button type="button" data-trip="auto">自動の名前</button></div>
      <p>${esc(destNames(p.req.dests))}</p>${via.length ? `<p>経由: ${esc(via.map(d => d.name).join('・'))}</p>` : ''}
      <svg class="scene" style="--t:-${(performance.now() / 1000 % 3600).toFixed(2)}s" viewBox="0 0 720 58" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><circle class="halo" cx="690" cy="13" r="12" fill="#f6c544" opacity=".25"/><circle cx="690" cy="13" r="9" fill="#f6c544"/><g fill="#fff" opacity=".32"><path class="cloud" d="M0 17a5 5 0 0 1 5-5 8 8 0 0 1 15-2 6 6 0 0 1 9 7z"/><path class="cloud c2" d="M0 9a4 4 0 0 1 4-4 6 6 0 0 1 11-1 5 5 0 0 1 7 5z"/></g><path d="${HILL}" fill="#fff" opacity=".16"/>${sc.sub ? `<g opacity=".82" transform="translate(-69 8) scale(.85)">${art(sc.sub)}</g>` : ''}${art(sc.main)}<path d="M0 51q180-5 360 0t360 0v7H0z" fill="#000" opacity=".4"/><g class="drive">${TRAIL}</g>${fallOf(p)}</svg></div>
      <div class="facts">${facts.map(f => `<div style="--c:${f[3]}">${line(factPic[f[0]])}<b>${f[1]}</b><small>${f[2]}</small></div>`).join('')}</div>${p.approx ? '<p class="warn guessed">道のりを取得できなかったため、直線距離からの概算です。距離・時間・電池・充電は、実際と大きく違うことがあります。時間をおいて作り直してください。</p>' : ''}
      <div class="tripacts">${window.PHONE ? `<button type="button" class="primary" data-trip="today">${ACTICON.drive}旅を進める</button>` : `<button type="button" data-trip="share">${line(ACTICON.phone)}スマホに送る</button>`}</div>
      ${costHtml(p)}${skyNote(p)}<details class="how" ${howOpen ? 'open' : ''}><summary>計算のめやす</summary><label class="check"><input type="checkbox" id="skyOn" ${store.car.wx ? 'checked' : ''}> 夜の気温の予報に合わせて、エアコンの電池を計算する</label><p>天気の予報は、16日先まで出ます。夜の気温は21時から${store.car.acHours}時間の平均です。気温とエアコンの消費の関係は仮の式なので、実際の減り方に合わせて設定の「平均消費」を直してください。</p><p>${p.yen && !p.approx ? '高速・有料道路の料金は、普通車・ETC・割引なしの目安です。' : ''}${p.shipMin ? '船の運賃は含みません。' : ''}電池は実走航続 約${Math.round(GRADE.range * rate / 100)}km（カタログの${rate}%）で概算しています。坂道の分は標高から計算し、上りで多く使い、下りで一部が戻るとみています（車の重さなどは仮の値）。時刻は信号などを見込んだ目安で、渋滞は含みません。</p></details><details class="calfold"><summary>カレンダー</summary><button type="button" data-trip="cal">${line(CALPIC)}カレンダーに入れる</button></details></div>`; // カレンダーはあまり使わないので、たたんでおく（本人の希望）
  }
  /* ---- 天気 ----
     Open-Meteo の予報（16日先まで、キーなし・非営利は無料、CC BY 4.0 で、出す所の近くにリンクが要る）。
     送るのは目的地と宿の位置だけで、約1kmに丸める。出発地（自宅や現在地）は送らない */
  const SKY = 'carcam.sky', sky = new Map(); try { const t = iso(new Date()); Object.entries(JSON.parse(localStorage.getItem(SKY)) || {}).forEach(([k, s]) => { if (s && s.daily && s.hourly && s.daily.time.includes(t)) sky.set(k, s); }); } catch (e) { /* 控えなし */ } // 圏外で開いたときは、前に取った予報を使う
  const keepSky = () => { try { localStorage.setItem(SKY, JSON.stringify(Object.fromEntries([...sky].filter(([, s]) => s.daily).sort((a, b) => b[1].got - a[1].got).slice(0, 24)))); } catch (e) { /* 閉じるまで有効 */ } };
  const skyOld = p => { const s = sky.get(skyKey(p)); return s && s.got && Date.now() - s.got > 432e5 ? `・${new Date(s.got).getMonth() + 1}/${new Date(s.got).getDate()}の予報` : ''; };
  const skyKey = p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2), SKYBY = '<a class="skyby" href="https://open-meteo.com/" target="_blank" rel="noopener" title="天気の情報の提供元">Open-Meteo</a>'; // 利用条件で「天気を出す所のすぐ隣」にリンクが要る。日の帯・宿の行・雪の注意に小さく添える
  $('planOut').addEventListener('click', e => { if (e.target.closest('.dayhead .skyby')) e.stopImmediatePropagation(); }, true); // 帯の中のリンクでは、たたまない
  let howOpen = false;
  // その日の天気を出す場所。いちばん長くいる目的地、なければ経由地、宿、前の晩の宿の順
  function skySpot(d, req) {
    const l = d.stops.filter(s => s.role === 'dest' && !s.bath && s.shop == null && P.km(s.lat, s.lon, req.start.lat, req.start.lon) > .5), m = l.filter(s => !s.via), last = d.stops[d.stops.length - 1];
    return (m.length ? m : l).slice().sort((a, b) => (b.stay || 0) - (a.stay || 0))[0] || [last, d.from].find(s => s && s.role === 'night') || null;
  }
  const skyPts = (days, req) => days.flatMap(d => [skySpot(d, req), d.stops.find(s => s.role === 'night')]).filter(Boolean);
  const skyIn = req => { const t = iso(new Date()); return req.date >= t && req.date <= isoDay(t, 15); }; // 予報の範囲に出発日が入るか
  data.sky = async (days, req) => {
    if (skyIn(req)) await getSky([...new Set(skyPts(days, req).map(skyKey))]);
  };
  async function getSky(keys) {
    const now = Date.now(), need = keys.filter(k => { const s = sky.get(k); return !s || now - s.at > (s.bad ? 6e4 : 36e5); }); if (!need.length) return;
    try {
      const at = i => need.map(k => k.split(',')[i]).join(','), r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${at(0)}&longitude=${at(1)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&hourly=temperature_2m,weather_code,precipitation_probability&timezone=Asia%2FTokyo&forecast_days=16`, { signal: AbortSignal.timeout(6000), referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('天気 ' + r.status); const j = [].concat(await r.json()); need.forEach((k, i) => { if (!j[i] || !j[i].daily || !j[i].hourly) throw new Error('天気の形が違う'); sky.set(k, { at: now, got: now, daily: j[i].daily, hourly: j[i].hourly }); }); keepSky();
    } catch (e) { console.warn(e); need.forEach(k => sky.set(k, { ...sky.get(k), at: now, bad: true })); }
  }
  const skyDay = (p, date) => { const s = p && sky.get(skyKey(p)), i = s && s.daily ? s.daily.time.indexOf(date) : -1; if (i < 0 || s.daily.temperature_2m_max[i] == null || s.daily.weather_code[i] == null) return null; const v = s.daily; return { code: v.weather_code[i], max: v.temperature_2m_max[i], min: v.temperature_2m_min[i], pop: v.precipitation_probability_max[i], rise: v.sunrise[i].slice(11).replace(/^0/, ''), set: v.sunset[i].slice(11) }; };
  // 寝ている間の平均気温。21時から、エアコンを使う時間の分
  data.skyNight = (p, date, off, hours) => { const s = sky.get(skyKey(p)), n = Math.round(hours), i = s && s.hourly ? s.hourly.time.indexOf(isoDay(date, off) + 'T21:00') : -1; if (i < 0 || n < 1) return null; const l = s.hourly.temperature_2m.slice(i, i + n); return l.length === n && l.every(Number.isFinite) ? l.reduce((a, x) => a + x, 0) / n : null; };
  const deg = t => Math.round(t) + 0 + '℃', CLOUD = '<path d="M7 14h10a3.6 3.6 0 0 0 .4-7.2A5.5 5.5 0 0 0 6.8 6 4 4 0 0 0 7 14z"/>';
  const SKYPIC = { 晴: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', 半: '<path d="M8 3v1.5M3 8h1.5M4.5 4.5l1 1M11.5 4.5l-1 1M5.5 10.6A3.5 3.5 0 1 1 11 7M9 20h8.5a3.4 3.4 0 0 0 .3-6.8 5 5 0 0 0-9.4-.6A3.7 3.7 0 0 0 9 20z"/>', 雲: '<g transform="translate(0 3)">' + CLOUD + '</g>', 雨: CLOUD + '<path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>', 雪: CLOUD + '<path d="M8 18h.01M12 20.5h.01M16 18h.01"/>', 雷: CLOUD + '<path d="M12.5 13.5L10 17.5h4L11.5 21.5"/>' };
  // 天気の番号（WMO）を言葉と絵にする。雨や雪の番号でも、降水確率が2割に満たない日は「くもり」とする
  function skyText(v) {
    const c = v.code; if (c >= 51 && v.pop != null && v.pop < 20) return ['くもり', '雲'];
    return c <= 1 ? ['晴れ', '晴'] : c === 2 ? ['晴れ時々くもり', '半'] : c === 3 ? ['くもり', '雲'] : c < 50 ? ['霧', '雲'] : c < 60 ? ['小雨', '雨'] : c < 70 ? ['雨', '雨'] : c < 80 ? ['雪', '雪'] : c < 83 ? ['にわか雨', '雨'] : c < 90 ? ['にわか雪', '雪'] : ['雷雨', '雷'];
  }
  function daySky(d) {
    const s = skySpot(d, plan.req), date = isoDay(plan.req.date, d.off), v = skyDay(s, date); if (!v) return ''; const t = skyText(v);
    return `<i class="sky">${line(SKYPIC[t[1]])}<em><b>${t[0]}　${deg(v.max)} / ${deg(v.min)}</b><small>${esc(shortName(s.name))}${v.pop == null ? '' : `・降水確率${v.pop}%`}・日の入り${v.set}${date > isoDay(iso(new Date()), 7) ? '・変わることがあります' : ''}${skyOld(s)}　${SKYBY}</small></em></i>`;
  }
  function nightSky(d, off) {
    const s = d.night.spot, a = d.air, t = s.kind === 'hotel' ? null : a ? a.t : data.skyNight(s, plan.req.date, off, 9), v = skyDay(s, isoDay(plan.req.date, off + 1));
    const h = (t == null ? '' : `<br>夜の平均${deg(t)}${a ? `・${t < 18 ? '暖房' : t > 24 ? '冷房' : '送風'}で約${a.kwh.toFixed(1)}kWh` : ''}`) + (v ? `<br>翌朝 ${skyText(v)[0]}・日の出${v.rise}` : ''); return h && h + '　' + SKYBY;
  }
  const skyNote = p => { if (!skyIn(p.req)) return ''; const l = skyPts(p.days, p.req).map(s => !!(sky.get(skyKey(s)) || {}).daily), none = l.includes(false); return `${none ? `<p class="skynote">天気を取れなかった${l.includes(true) ? '所があります。その夜の' : 'ため、'}エアコンの電池は、設定の値で計算しています。</p>` : ''}`; };
  $('planOut').addEventListener('toggle', e => { if (e.target.matches('.how') && e.target.isConnected) howOpen = e.target.open; }, true);
  $('planOut').addEventListener('change', e => { if (e.target.id !== 'skyOn') return; store.car.wx = e.target.checked; save(); if (!retime()) stale(); });
  // 日帰りと1泊の切り替え（PC版）。スマホ版は出さず、「泊数」の欄で変える（本人の希望）。泊まらないと帰れない旅では出さない
  const nightBtn = p => p.chosen.length && !p.dayOk ? '' : p.chosen.length ? '<button data-act="nights" data-n="-1">日帰りにする</button>' : '<button data-act="nights" data-n="1">1泊2日にする</button>';
  const ACTICON = { phone: '<path d="M7 2.5h10v19H7zM10.5 18.5h3"/>', share: '<path d="M12 15V3M8 7l4-4 4 4M6 11H4.5v10h15V11H18"/>', today: '<path d="M3 11l18-8-8 18-2-8z"/>',
    /* 走っている車（「旅を進める」。本人の希望）。小さくても車と分かるように、横長の塗りの絵にする */
    drive: '<svg class="drive" viewBox="0 0 32 20" aria-hidden="true"><path d="M1.5 6h6M.9 10h4.6M2.5 14h3.2"/><path class="f" fill-rule="evenodd" d="M8 15V9.6L11.4 4q.6-1 1.8-1h7.4q1 0 1.7.8l4.1 4.8 3 .8q1.6.5 1.6 2.1V15h-1.8a3.4 3.4 0 0 0-6.8 0h-5.6a3.4 3.4 0 0 0-6.8 0zM13.3 5.2L11.1 8.8h5.5V5.2zM18.4 5.2v3.6h5.7l-3.1-3.6z"/><circle class="f" cx="25.8" cy="15.2" r="2.3"/><circle class="f" cx="13.4" cy="15.2" r="2.3"/></svg>' };
  function setTrip(act) {
    const box = $('planOut').querySelector('.trip'), edit = box.querySelector('.tripedit'), row = box.querySelector('.tripline'), inp = edit.querySelector('input'), auto = tripOf(plan).name;
    if (act === 'edit') { row.hidden = true; edit.hidden = false; inp.focus(); inp.select(); return; }
    if (act !== 'cancel') { const v = act === 'auto' ? '' : inp.value.trim().slice(0, 40); tripName = v && v !== auto ? { key: tripKey(plan.req.dests), name: v } : null; drawSave(); keepLast(); }
    const now = ownName(plan) || auto; row.querySelector('h2').textContent = now; inp.value = now; edit.hidden = true; row.hidden = false; row.querySelector('button').focus();
  }
  $('planOut').addEventListener('click', e => { const b = e.target.closest('[data-trip]'); if (!b || !plan) return; const t = b.dataset.trip; if (t === 'share') openShare(); else if (t === 'cal') openCal(); else if (t === 'today') openToday(); else setTrip(t); });
  $('planOut').addEventListener('keydown', e => { if (!e.target.closest('.tripedit input') || e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); setTrip('ok'); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTrip('cancel'); } });
  /* ---- 昼食のお店 ----
     Googleの部品（Places UI Kit）の一覧から選ぶ。Googleの決まりで、店名や位置は保存できないので、場所の番号（place ID）だけを持ち、名前と星は毎回Googleの部品で出す。
     本人が自分で書いた店名は、そのまま持つ。お店の位置は経路の計算に使わない */
  let meals = {}; // 昼食ごとに { id } か { name }
  // 充電と昼食をまとめる（planner.js）。食事のできることが多い所の充電器だけで、お店の有無までは分からない
  data.eatAt = s => !s.dl && !s.sb && /SA|PA|ＳＡ|ＰＡ|サービスエリア|パーキングエリア|オアシス|道の駅|イオン|モール|ショッピング|アウトレット|ららぽーと|ゆめタウン/.test(s.name);
  let apart = new Set(); data.apart = off => apart.has(off); // 本人が、充電と昼食を分けると決めた日
  $('planOut').addEventListener('click', e => { const b = e.target.closest('[data-apart]'); if (!b || !plan) return; const off = +b.dataset.apart, had = apart.has(off); had ? apart.delete(off) : apart.add(off); if (!retime()) { had ? apart.add(off) : apart.delete(off); say('目的地が変わっています。先に「旅程を作成」を押してください。'); } });
  /* ---- 昼食の位置 ---- 旅程の昼食をドラッグして、見学の前・途中・あとや、走っている途中に移す。位置は出発からの日ごとに覚える（planner.js の lunchPin） */
  let eats = new Map(); data.lunch = off => eats.get(off);
  const pinOk = p => p && typeof p.k === 'string' && p.k.length < 60 && (/^(back|to|both)$/.test(p.m) ? { m: p.m, k: p.k } : p.m === 'drive' && p.f > 0 && p.f < 1 ? { m: 'drive', k: p.k, f: p.f } : null);
  /* ---- ほかのルート ---- 区間ごとに、ルートを比べて選ぶ。ways は区間の名前（planner.js の wayKey）→ 選んだルートだけが通る点。alt は開いている比べる欄 */
  let ways = new Map(), alt = null, wayDay = null; data.way = k => ways.get(k); const wayLayer = L.layerGroup().addTo(map);
  const legEnds = (d, i) => [i ? d.stops[i - 1] : d.from, d.stops[i]], legKey = (d, i) => P.wayKey(...legEnds(d, i));
  const packWays = () => Object.fromEntries(plan.days.flatMap(d => d.legs.map((l, i) => l.way ? legKey(d, i) : '')).filter(k => ways.has(k)).map(k => [k, ways.get(k).map(x => +x.toFixed(4))]));
  const wayPct = l => (l.km * plan.req.car.whPerKm / 1000 + P.hillAt(l, l.km)) / plan.req.car.batteryKwh * 100, wayYen = l => l.toll.reduce((a, x) => a + x.yen, 0);
  let wayLines = () => {}, wayGlow = null; // wayLines(番号): そのルートを濃く描く。なしなら、いまのルートを濃くする
  const wayNow = () => { const p = ways.get(alt.key); return Math.max(0, p ? P.wayAt(alt.list, p) : 0); };
  /* ---- 線にマウスを当てると内容を出す ---- 線そのものは押せるようにせず、下にある印を押すじゃまをしない */
  const wayTip = L.tooltip({ className: 'peek waytip', direction: 'top', offset: [0, -10], opacity: 1 }), hideTip = () => { if (map.hasLayer(wayTip)) map.removeLayer(wayTip); };
  const wayFacts = l => `<span>${dur(l.min)}・${l.km < 10 ? l.km.toFixed(1) : Math.round(l.km)}km・${l.toll && wayYen(l) ? '約' + wayYen(l).toLocaleString() + '円' : '高速料金なし'}・電池${pct(wayPct(l))}</span>`;
  const altTip = (x, i) => `<b>ルート${i + 1}：${esc(x.name)}</b>${wayFacts(x.leg)}<span>${i === wayNow() ? 'いまのルート' : '押すと、このルートに変わります'}</span>`;
  const legTip = (d, i) => { const [a, b] = legEnds(d, i), l = d.legs[i]; return `<b>${plan.days.length > 1 ? `${d.off + 1}日目：` : ''}${esc(a.name)} → ${esc(b.name)}</b>${l.way ? `<span>${esc(l.way)} 経由</span>` : ''}${wayFacts(l)}`; };
  function tipAt(e) {
    const t = e.originalEvent.target, dot = map._renderer && map._renderer._hoveredLayer; // 印やふきだしの上では出さない
    if (!plan || e.originalEvent.buttons || t.closest('.leaflet-marker-icon,.leaflet-popup,.leaflet-control') || (dot && !wayLayer.hasLayer(dot))) return hideTip();
    const p = e.containerPoint, o = map.containerPointToLatLng(p), q = map.containerPointToLatLng([p.x + 100, p.y + 100]), sx = 100 / (q.lng - o.lng), sy = 100 / (o.lat - q.lat);
    const far = l => { const s = l.path || l.pts.map(x => [x.lat, x.lon]); let m = 1e9, x0, y0; for (let i = 0; i < s.length; i++) { const x = (s[i][1] - o.lng) * sx, y = (s[i][0] - o.lat) * sy; if (i && !(Math.min(x, x0) > 9 || Math.max(x, x0) < -9 || Math.min(y, y0) > 9 || Math.max(y, y0) < -9)) { const dx = x - x0, dy = y - y0, k = Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x0 + k * dx, y0 + k * dy)); } x0 = x; y0 = y; } return m; };
    const near = l => { const m = l.sort((a, b) => a.m - b.m).filter(x => x.m < 8); return m.filter(x => x.m < m[0].m + 3).slice(0, 3).sort((a, b) => a.n - b.n); }; // 重なった道は、まとめて出す
    let hit = alt && alt.list ? near(alt.list.map((x, i) => ({ n: i, m: far(x.leg), h: () => altTip(x, i) }))) : [];
    if (!hit.length) hit = near(plan.days.flatMap(d => d.legs.map((l, i) => ({ n: d.off * 100 + i, m: far(l), h: () => legTip(d, i) }))));
    if (!hit.length) return hideTip();
    const w = map.getSize().x, dir = p.x < 165 ? 'right' : p.x > w - 165 ? 'left' : p.y < 60 + 62 * hit.length ? 'bottom' : 'top'; wayTip.options.direction = dir; wayTip.options.offset = L.point({ right: [14, 0], left: [-14, 0], bottom: [0, 20], top: [0, -10] }[dir]); // 地図の端で切れない向きに出す
    wayTip.setContent(hit.map(x => `<div>${x.h()}</div>`).join('')).setLatLng(o); if (!map.hasLayer(wayTip)) wayTip.addTo(map);
  }
  if (matchMedia('(hover: hover)').matches) { let wait = 0, last; map.on('mousemove', e => { last = e; if (!wait) wait = requestAnimationFrame(() => { wait = 0; if (last) tipAt(last); }); }); map.on('mouseout movestart zoomstart', () => { last = null; hideTip(); }); }
  function drawWays() {
    wayLayer.clearLayers(); hideTip(); wayGlow = null; wayLines = () => {}; const box = alt && [...document.querySelectorAll('#planOut .waybox')].find(x => x.dataset.key === alt.key); if (alt && !box) alt = null;
    document.querySelectorAll('#planOut .wayopen').forEach(b => b.setAttribute('aria-expanded', !!alt && b.dataset.key === alt.key)); document.querySelectorAll('#planOut .waybox').forEach(x => { if (x !== box) x.innerHTML = ''; }); if (!box) return;
    if (!alt.list) { box.innerHTML = alt.bad ? '<p class="meta">ルートを調べられませんでした。電波のある所で、もう一度押してください。</p>' : '<p class="meta">ほかのルートを調べています。</p>'; return; }
    if (alt.list.length < 2) { box.innerHTML = '<p class="meta">この区間では、ほかのルートが見つかりませんでした。</p>'; return; }
    const on = wayNow(), c = getComputedStyle(box).getPropertyValue('--dc') || DAYC[0];
    // 札は、目的地や宿の印からなるべく離れた所に置く
    const pins = plan.days.flatMap(d => [d.from, ...d.stops, ...d.charges.map(x => x.station || x.pos)]), spot = x => x.room.map(p => ({ p, d: Math.min(...pins.map(q => P.km(p[0], p[1], q.lat, q.lon))) })).sort((a, b) => b.d - a.d).map(o => o.p)[0] || x.p, spots = alt.list.map(x => { const p = spot(x); pins.push({ lat: p[0], lon: p[1] }); return p; });
    box.innerHTML = alt.list.map((x, i) => `<button type="button" class="waycard" data-wayto="${i}" aria-pressed="${i === on}"><b><em>ルート${i + 1}</em>${esc(x.name).replace(/・/g, '・<wbr>')}</b><strong>${dur(x.leg.min)}</strong><span>${Math.round(x.leg.km)}km・<wbr>${wayYen(x.leg) ? '約' + wayYen(x.leg).toLocaleString() + '円' : '高速料金なし'}・<wbr>電池${pct(wayPct(x.leg))}</span></button>`).join('');
    wayLines = glow => { wayLayer.clearLayers(); hideTip(); const top = glow == null ? on : glow; [...alt.list.keys()].sort((a, b) => (a === top) - (b === top)).forEach(i => { const x = alt.list[i];
      const line = x.leg.path, pick = m => m.on('click', e => { L.DomEvent.stopPropagation(e); setWay(i); }).addTo(wayLayer);
      if (i !== top) { const l = [{ color: '#fff', weight: 8, opacity: .9 }, { color: '#7c9c8e', weight: 5 }]; if (i === on) l.forEach(o => pick(L.polyline(line, o))); else l.reverse().forEach(o => pick(L.polyline(line, o)).bringToBack()); }
      else [{ color: '#fff', weight: 9 }, { color: c, weight: 6 }].forEach(o => i === on ? L.polyline(line, { ...o, interactive: false }).addTo(wayLayer) : pick(L.polyline(line, o))); // 往路と復路が同じ道でも、選んでいる区間を上に見せる
      pick(L.marker(spots[i], { zIndexOffset: i === top ? 1700 : 1600, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="waylab ${i === top ? 'on' : ''}" style="--dc:${c}">${dur(x.leg.min)}</div>` }) })).bindTooltip(altTip(x, i), { className: 'peek waytip', direction: 'top', offset: [0, -14], opacity: 1 });
    }); }; wayLines();
  }
  async function openWays(key, di, i) {
    if (alt && alt.key === key && !alt.bad) { alt = null; return drawWays(); }
    const d = plan.days[di], [a, b] = legEnds(d, i), my = alt = { key, to: b.name }; drawWays();
    try { const l = await P.altRoutes(a, b, plan.req.noToll); if (alt !== my) return; alt.list = l; } catch (e) { console.warn('ほかのルート', e); if (alt !== my) return; alt.bad = true; }
    drawWays(); if (alt && alt.list && alt.list.length > 1) map.fitBounds(L.latLngBounds(alt.list.flatMap(x => x.leg.pts.map(p => [p.lat, p.lon]))), { padding: [40, 40] });
  }
  function setWay(i) {
    if (!alt || !alt.list || i === wayNow()) return; const key = alt.key, had = ways.get(key); i ? ways.set(key, alt.list[i].p) : ways.delete(key);
    const at = document.activeElement.dataset.wayto; if (retime()) { drawWays(); const b = at && document.querySelector(`#planOut [data-wayto="${at}"]`); if (b) b.focus({ preventScroll: true }); return; } had ? ways.set(key, had) : ways.delete(key); say('目的地が変わっています。先に「旅程を作成」を押してください。'); showAt($('planMsg'));
  }
  $('planOut').addEventListener('click', e => { const o = e.target.closest('.wayopen'), c = e.target.closest('.waycard'), k = e.target.closest('.waydist'); if (!plan) return; if (k) openMenu(+k.dataset.d); if (o) openWays(o.dataset.key, +o.dataset.d, +o.dataset.leg); if (c) { c.focus({ preventScroll: true }); setWay(+c.dataset.wayto); } }); // 焦点のあるカードは、作り直しても画面の同じ所に保たれる（retime）
  // 区間の始まりの「車で約○km」の行に置く。船に乗る区間と、ごく短い区間には出さない
  // 日ごとの枠の、天気の上の数字のまとまりを押すと、すぐ下でルートを選べる。区間が1つなら候補をそのまま、2つ以上なら区間ごとに並べる。旅の最初の区間が往路、出発地へ帰る区間が復路
  // カードにマウスかフォーカスが当たったら、押さなくても地図のそのルートを濃くする。外れたら、いまのルートに戻す
  const cardGlow = c => { const f = document.activeElement, t = c || (f && f.closest('#planOut .waycard')), i = t ? +t.dataset.wayto : null; if (i === wayGlow) return; wayGlow = i; wayLines(i); };
  ['mouseover', 'focusin'].forEach(t => $('planOut').addEventListener(t, e => { const c = e.target.closest('.waycard'); if (c && alt && alt.list) cardGlow(c); }));
  ['mouseout', 'focusout'].forEach(t => $('planOut').addEventListener(t, e => { if (e.target.closest('.waycard') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.waycard'))) setTimeout(() => { if (alt && alt.list) cardGlow(document.querySelector('#planOut .waycard:hover')); }); }));
  const wayRows = d => plan.approx ? 0 : d.legs.filter(l => l.km >= 3 && l.min >= 3 && !l.sea.length).length;
  function factBlock(d, facts) {
    const n = wayRows(d), last = plan.days[plan.days.length - 1]; if (!n) return facts; const now = [];
    const rows = d.legs.map((l, i) => {
      if (l.km < 3 || l.min < 3 || l.sea.length) return ''; const [a, b] = legEnds(d, i), key = esc(legKey(d, i)), goal = plan.req.goal || plan.req.start, home = d === last && i === d.legs.length - 1 && P.km(b.lat, b.lon, goal.lat, goal.lon) < .3, tag = home ? '復路' : d === plan.days[0] && !i ? '往路' : '';
      if (l.way) now.push(`${tag || esc(b.name) + 'まで'}：<b>${esc(l.way)} 経由</b>`);
      return `<div class="wayrow"><p>${tag ? `<em>${tag}</em>` : ''}${esc(a.name)} → ${esc(b.name)}</p><button type="button" class="wayopen" ${n < 2 ? 'hidden' : ''} data-key="${key}" data-d="${plan.days.indexOf(d)}" data-leg="${i}" aria-expanded="false" aria-label="${esc(a.name)}から${esc(b.name)}までのルートを選ぶ">ルートを選ぶ</button><div class="waybox" data-key="${key}"></div></div>`;
    }).join('');
    return `<button type="button" class="waydist" data-d="${d.index}" aria-expanded="${wayDay === d.index}">${facts}${now.map(x => `<i class="waynow">${x}</i>`).join('')}<i class="wayhint">ルートを選ぶ</i></button><div class="waymenu" data-d="${d.index}" ${wayDay === d.index ? '' : 'hidden'}>${rows}</div>`;
  }
  function openMenu(k) {
    wayDay = wayDay === k ? null : k; alt = null; document.querySelectorAll('#planOut .waymenu').forEach(x => { x.hidden = +x.dataset.d !== wayDay; }); document.querySelectorAll('#planOut .waydist').forEach(x => x.setAttribute('aria-expanded', +x.dataset.d === wayDay));
    const b = wayDay !== null && document.querySelector(`#planOut .waymenu[data-d="${k}"] .wayopen`); if (b) openWays(b.dataset.key, +b.dataset.d, +b.dataset.leg); else drawWays();
  }
  const holdMeals = () => { const was = [meals, apart, eats, ways]; return () => { [meals, apart, eats, ways] = was; }; }; // 旅を開けなかったときに戻す
  function setEat(off, pin) {
    const had = eats.get(off), key = 'day' + off, shop = meals[key]; pin ? eats.set(off, pin) : eats.delete(off);
    if (pin && pin.m === 'drive') { delete meals[key]; mealAim.delete(key); } // 走る途中で選んだお店は、別の所へ移すと合わなくなる
    if (!$('web').hidden && $('webBody').querySelector('.mealpane')) closeWeb();
    if (retime()) return; had ? eats.set(off, had) : eats.delete(off); if (shop) meals[key] = shop; say('目的地が変わっています。先に「旅程を作成」を押してください。'); showAt($('planMsg'));
  }
  // その日に昼食を入れられる所。時刻は、昼食を除いて数えた目安
  function eatSlots(d) {
    const out = [], evs = d.events.filter(x => x.type !== 'lunch' && x.type !== 'again'), len = x => x.type === 'charge' ? x.charge.min : x.full || x.stay, sum = l => l.reduce((a, x) => a + len(x), 0);
    const cur = d.events.findIndex(x => x.type === 'lunch'), e = d.events[cur], on = e && e.place ? mealKey(d, e) : '', di = on ? d.events.findIndex(x => x.type === 'dest' && x.stop.lat + ',' + x.stop.lon === on) : -1, how = !on ? '' : e.hop || (d.events[cur + 1] && d.events[cur + 1].type === 'again' ? 'both' : di < cur ? 'to' : 'back');
    const mine = eats.get(d.off) || {}; let t = 0, a = 0, k = 'from', name = d.from.name;
    d.stops.forEach((s, i) => {
      t += d.legs[i].min; if (s.role === 'again') a = t; if (s.role === 'meal' || s.role === 'again') return;
      const m = t - a, n = m < 20 ? 0 : Math.max(1, Math.min(3, Math.floor(m / 40)));
      for (let j = 1; j <= n; j++) { const at = a + m * j / (n + 1), f = +(j / (n + 1)).toFixed(3); if (mine.m === 'drive' && mine.k === k && Math.abs(mine.f - f) < .01) continue; out.push({ pin: { m: 'drive', k, f }, t: at, clock: d.depart + at + sum(evs.filter(x => x.t <= at)), text: `${name}から${s.name}へ走る途中` }); }
      const x = evs.findIndex(y => y.type === 'dest' && y.stop === s);
      if (x >= 0 && !s.slept && !s.bath && s.shop == null) { const c = d.depart + t + sum(evs.slice(0, x)), stay = len(evs[x]), key = s.lat + ',' + s.lon, put = (m, clock, text) => { if (key !== on || m !== how) out.push({ pin: { m, k: key }, clock, text: s.name + text }); }; put('back', c, 'の見学の前'); if (stay >= 120) put('both', c + stay / 2 + 20, 'の見学の途中'); put('to', c + stay + 20, 'の見学のあと'); }
      a = t; k = s.lat + ',' + s.lon; name = s.name;
    });
    return out;
  }
  // 入れられる所の、画面での高さ（.tl の上端から）。見学の前は行の上端、あとは下端、途中は真ん中、走る途中は走る行の中
  function eatMarks(d, ol) {
    const top = ol.getBoundingClientRect().top, box = li => { const b = li.getBoundingClientRect(); return { a: b.top - top, b: b.bottom - top }; }, lis = [...ol.children], now = box(lis.find(l => l.dataset.lunch)), marks = [];
    eatSlots(d).forEach(s => {
      if (s.pin.m === 'drive') { const li = lis.find(l => l.dataset.a != null && s.t >= +l.dataset.a - .01 && s.t <= +l.dataset.b + .01); if (!li) return; const b = box(li), f = (s.t - li.dataset.a) / (li.dataset.b - li.dataset.a); marks.push({ ...s, y: b.a + (b.b - b.a) * Math.min(.85, Math.max(.15, f)) }); return; }
      const l = lis.filter(x => x.dataset.see === s.pin.k).map(box); if (!l.length) return; marks.push({ ...s, y: s.pin.m === 'back' ? l[0].a : s.pin.m === 'to' ? l[l.length - 1].b : l.length > 1 ? (now.a + now.b) / 2 : (l[0].a + l[0].b) / 2 });
    });
    return { now, marks: marks.sort((p, q) => p.y - q.y) };
  }
  const eatDay = li => { const g = li && li.querySelector('[data-eat]'); return g && plan && !$('planOut').classList.contains('timing') && !busyPlan() ? plan.days[+g.dataset.eat] : null; };
  $('planOut').addEventListener('pointerdown', e => {
    const li = e.target.closest('.tl li[data-lunch]'), grab = e.target.closest('.grab'); if (!li || e.button || !(grab || (e.pointerType === 'mouse' && !e.target.closest('button, select, a, input, .mealcard, .mealpane')))) return;
    const d = eatDay(li); if (!d) return; e.preventDefault(); const ol = li.parentElement, panel = $('panel'), top0 = ol.getBoundingClientRect().top, { now, marks } = eatMarks(d, ol), line = document.createElement('div'); let y = e.clientY, on = false, tick = 0, to = null; line.className = 'eatline';
    const view = () => { const b = panel.getBoundingClientRect(), r = $('route'); return { head: getComputedStyle(r).position === 'sticky' ? Math.max(b.top, r.getBoundingClientRect().bottom) : b.top, foot: b.bottom }; };
    const draw = () => {
      const top = ol.getBoundingClientRect().top, at = y - top; li.style.transform = `translateY(${y - e.clientY - (top - top0)}px)`;
      to = at > now.a && at < now.b && !marks.some(m => m.y > now.a && m.y < now.b && Math.abs(m.y - at) < 14) ? null : marks.reduce((a, m) => !a || Math.abs(m.y - at) < Math.abs(a.y - at) ? m : a, null);
      line.style.top = (to ? to.y : (now.a + now.b) / 2) + 'px'; line.classList.toggle('stay', !to); line.innerHTML = to ? `<span><b>${clock(Math.round(to.clock / 5) * 5)}ごろ</b> ${esc(to.text)}</span>` : '<span>今の位置のまま</span>';
      const { head, foot } = view(), ly = top + parseFloat(line.style.top); line.firstChild.style.marginTop = Math.min(foot - 22, Math.max(head + 22, ly)) - ly + 'px'; // 移す先が画面の外でも、案内は見える所に出す
    };
    const roll = () => { const { head, foot } = view(), v = y < head + 40 ? -7 : y > foot - 40 ? 7 : 0; if (v) { panel.scrollTop += v; draw(); } tick = requestAnimationFrame(roll); };
    const move = ev => { if (ev.pointerId !== e.pointerId) return; if (!li.isConnected) return end(false); y = ev.clientY; if (!on && Math.abs(y - e.clientY) > 4) { on = true; peek(null); li.classList.add('held'); ol.classList.add('sorting'); ol.append(line); tick = requestAnimationFrame(roll); } if (on) draw(); };
    const end = ok => { cancelAnimationFrame(tick); ['pointermove', 'pointerup', 'pointercancel'].forEach(k => window.removeEventListener(k, k === 'pointermove' ? move : up)); document.removeEventListener('keydown', esc1, true); ol.classList.remove('sorting'); li.classList.remove('held'); li.style.transform = ''; line.remove(); if (ok && on && to && li.isConnected) setEat(d.off, to.pin); };
    const up = ev => { if (ev.pointerId === e.pointerId) end(ev.type === 'pointerup'); }, esc1 = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); end(false); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); document.addEventListener('keydown', esc1, true);
  });
  $('planOut').addEventListener('keydown', e => {
    const g = e.target.closest('[data-eat]'), up = e.key === 'ArrowUp'; if (!g || !(up || e.key === 'ArrowDown')) return; e.preventDefault(); const li = g.closest('li'), d = eatDay(li); if (!d) return;
    const { now, marks } = eatMarks(d, li.parentElement), c = (now.a + now.b) / 2, m = up ? marks.filter(m => m.y < c).pop() : marks.find(m => m.y > c); if (m) setEat(d.off, m.pin);
  });
  $('planOut').addEventListener('click', e => { const b = e.target.closest('[data-eatauto]'); if (b && plan) setEat(+b.dataset.eatauto, null); });
  data.meals = () => meals; // 旅程の計算（planner.js）が、お店に寄る道筋を作るのに使う
  const mealKey = (d, e) => { if (e.key) return e.key; const s = mealAt(d, e); return e.place && s ? s.lat + ',' + s.lon : 'day' + d.off; };
  function mealAt(d, e) { // 昼食をとる付近。見学地の周辺か、そのころ走っている所
    if (e.near) return e.near;
    if (e.place) { const x = d.events.find(x => x.type === 'dest' && x.name === e.place); if (x) return x.stop; }
    let t = 0; for (const l of d.legs) { if (e.t <= t + l.min + .01) { const p = l.pts.filter(p => p.t <= e.t - t + .01).pop() || l.pts[0]; if (p) return p; } t += l.min; } return d.last;
  }
  const mealSpot = m => Number.isFinite(m.lat) && Number.isFinite(m.lon) ? { lat: m.lat, lon: m.lon, ...(typeof m.label === 'string' && m.label ? { label: m.label.slice(0, 60) } : {}) } : {};
  const mealOk = m => m && (typeof m.id === 'string' && /^[\w-]{10,400}$/.test(m.id) ? { id: m.id, ...mealSpot(m) } : typeof m.name === 'string' && m.name.trim() ? { name: m.name.trim().slice(0, 60), ...mealSpot(m) } : null);
  const takeMeals = p => { meals = {}; ways = new Map(p && p.ways && typeof p.ways === 'object' ? Object.entries(p.ways).filter(([k, v]) => k.length < 60 && Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) : []); eats = new Map(p && p.eats && typeof p.eats === 'object' ? Object.entries(p.eats).map(([k, v]) => [+k, pinOk(v)]).filter(x => Number.isInteger(x[0]) && x[1]) : []); apart = new Set(p && Array.isArray(p.apart) ? p.apart.filter(Number.isInteger) : []); if (p && p.meals && typeof p.meals === 'object') Object.entries(p.meals).forEach(([k, m]) => { const o = mealOk(m); if (o) meals[k] = o; }); };
  const packMeals = () => Object.fromEntries(plan.days.flatMap(d => d.events.filter(e => e.type === 'lunch').map(e => mealKey(d, e))).filter(k => meals[k]).map(k => [k, meals[k]]));
  const mealUrl = m => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('飲食店') + '&query_place_id=' + encodeURIComponent(m.id);
  const nearUrl = (p, q) => `https://www.google.com/maps/search/${encodeURIComponent(q || '飲食店')}/@${p.lat.toFixed(4)},${p.lon.toFixed(4)},14z`;
  function mealHtml(d, k, e) {
    const m = meals[mealKey(d, e)], at = `data-meal="${d.index}-${k}"`;
    return m ? `${m.id ? `<div class="mealcard" data-pid="${esc(m.id)}"></div>` : `<p class="mealname">${esc(m.name)}</p>`}<p class="meta">${e.key ? m.label ? `道筋は、地図で近くにある「${esc(m.label)}」の場所まで` : '道筋は、地図で押した場所まで' : m.lat ? 'このお店に寄る道筋を計算できなかったため、移動は目安です' : 'お店までの道筋は、まだ入っていません'}</p><div class="mealbtns"><button type="button" ${at} data-aim="1">${m.lat ? '場所を直す' : '地図で場所を押して道筋を入れる'}</button><button type="button" ${at}>お店を変える</button><button type="button" ${at} data-off="1">外す</button></div>` : `<div class="mealbtns"><button type="button" ${at}>${line(factPic.店)}近くのごはん屋さんを選ぶ</button></div>`;
  }
  // 選んだお店の名前と星。旅程を描き直しても回数を使わないよう、作った部品を使い回す（旅程の行用と、地図の吹き出し用）
  const mealEls = new Map(), mealPops = new Map(), mealPos = new Map(); // mealPos: お店の位置。部品が表示のたびに教えるものを、開いている間だけ持つ（保存しない）
  const mealLayer = L.layerGroup().addTo(map), BADMEAL = 'お店の名前を表示できませんでした。'; let mealRun = 0;
  function mealCard(id, ok, ng) {
    const c = document.createElement('gmp-place-details-compact'), q = document.createElement('gmp-place-details-place-request'); q.place = id; c.setAttribute('orientation', 'horizontal'); c.append(q, document.createElement('gmp-place-standard-content'));
    const t = setTimeout(ng, 15000); c.addEventListener('gmp-load', () => { clearTimeout(t); ok(c); }); c.addEventListener('gmp-error', () => { clearTimeout(t); ng(); }); return c;
  }
  async function fillMeals() {
    const my = ++mealRun, seen = {}; drawMeals();
    for (const box of $('planOut').querySelectorAll('.mealcard')) {
      const id = box.dataset.pid, key = id + '#' + (seen[id] = (seen[id] || 0) + 1), old = mealEls.get(key); if (old && googleOn) { box.replaceChildren(old); continue; }
      const plain = why => { mealEls.delete(key); const b = [...$('planOut').querySelectorAll('.mealcard')].filter(x => x.dataset.pid === id)[+key.split('#')[1] - 1]; if (b) b.innerHTML = `<p><a href="${esc(mealUrl({ id }))}" target="_blank" rel="noopener">選んだお店をGoogleマップで見る</a></p>${why ? `<p class="meta">${why}</p>` : ''}`; };
      if (!googleOn) { plain(''); continue; } if (Basemap.rateUse.full()) { plain('Googleの表示が今日の上限（150回）に達したため、名前を出せません。'); continue; }
      box.innerHTML = '<p class="meta">お店の名前を読み込んでいます</p>';
      try { await Basemap.loadPlaces(Basemap.getKey()); } catch (x) { if (my !== mealRun) return; plain('お店の名前を読み込めませんでした。'); continue; }
      if (my !== mealRun || !box.isConnected) return; if (Basemap.authBad() || !Basemap.rateUse.take()) { plain(BADMEAL); continue; }
      const c = mealCard(id, c => {
        c.parentElement?.querySelector('.meta')?.remove(); const l = c.place && c.place.location, v = x => typeof x === 'function' ? x.call(l) : +x;
        if (l && Number.isFinite(v(l.lat)) && Number.isFinite(v(l.lng))) { mealPos.set(id, { lat: v(l.lat), lon: v(l.lng) }); drawMeals(); }
      }, () => plain(BADMEAL)); mealEls.set(key, c); box.append(c);
    }
  }
  // 位置が分かったお店を、地図に「食」の印で出し、旅程の「昼食」を、押すと地図で開くボタンにする
  function drawMeals() {
    mealLayer.clearLayers(); if (!plan) return;
    plan.days.forEach(d => d.events.forEach((e, k) => {
      const p = mealOf(d, k); if (!p) return; const t = $('planOut').querySelector(`.mealttl[data-k="${d.index}-${k}"]`); if (t && !t.querySelector('button')) t.innerHTML = goBtn(d, k, '昼食');
      L.marker([p.lat, p.lon], { title: `${d.off + 1}日目の昼食のお店`, zIndexOffset: 900, icon: L.divIcon({ className: '', html: '<div class="daylabel mealpin">食</div>', iconSize: [30, 30], iconAnchor: [15, -7] }) }).on('click', () => { if (armed) { $('pickNote').textContent = '「食」の印ではなく、地図の道や建物を押してください'; return; } openMeal(d, k); }).addTo(mealLayer);
    })); matchMeal();
  }
  function mealOf(d, k) { const e = d.events[k], m = e && e.type === 'lunch' && meals[mealKey(d, e)], p = m && (Number.isFinite(m.lat) ? { lat: m.lat, lon: m.lon } : m.id && googleOn && mealPos.get(m.id)); return p ? { lat: p.lat, lon: p.lon, ...(m.id ? googleOn ? { pid: m.id } : { gid: m.id, called: '昼食のお店' } : { called: m.name }) } : null; }
  // 吹き出しの中のお店の情報。ok は大きさが変わったときに呼ぶ
  function mealInto(box, id, ok) {
    const old = mealPops.get(id); if (old) { box.replaceChildren(old); setTimeout(ok); return; }
    const bad = why => { const w = mealPops.get(id), b = w && w.parentElement; mealPops.delete(id); const at = b || box; at.innerHTML = `<p class="meta">${why}</p>`; ok(); };
    if (Basemap.authBad()) return bad(BADMEAL); if (!Basemap.rateUse.take()) return bad('Googleの表示が今日の上限（150回）に達しました。');
    const c = mealCard(id, () => { ok(); setTimeout(ok, 300); }, () => bad(BADMEAL)); mealPops.set(id, c); box.replaceChildren(c);
  }
  function openMeal(d, k) {
    const p = mealOf(d, k); if (!p) return; peek(null);
    popup([p.lat, p.lon], `<h3>${d.off + 1}日目の昼食</h3>${p.pid ? '<div class="mealcard"></div>' : `<p>${esc(p.called)}</p>`}${p.pid || p.gid ? `<p class="plink"><a href="${esc(mealUrl({ id: p.pid || p.gid }))}" target="_blank" rel="noopener">Googleマップ</a></p>` : ''}<div class="actions"><button type="button" class="mealchg">お店を変える</button></div>`, null, { c: color('auto'), n: '昼食' });
    const pop = openPop, el = pop.getElement(); if (p.pid) mealInto(el.querySelector('.mealcard'), p.pid, () => { if (pop.isOpen()) settle(pop); });
    el.querySelector('.mealchg').onclick = () => { const b = $('planOut').querySelector(`[data-meal="${d.index}-${k}"]`); if (b) pickMeal(d, k, b); };
  }
  let mealNew = null; // いま選んだばかりで、地図の中から場所を探す昼食
  // 道筋が変わるときは計算し直し、変わらなければ描き直すだけ
  function mealChanged(route) {
    if (route && retime()) return keepLast(); const pos = $('panel').scrollTop; showPlan(plan, false); $('panel').scrollTop = pos; keepLast();
  }
  const mealRouted = key => plan.days.some(d => d.events.some(e => e.key === key));
  function setMeal(key, m) {
    const routed = mealRouted(key); if (m) meals[key] = m; else delete meals[key]; mealNew = m && m.id ? key : null;
    if (!$('web').hidden && $('webBody').querySelector('.mealpane')) closeWeb();
    mealChanged(routed);
  }
  // お店の場所を決めて、そこに寄る道筋と時刻にする。p は、地図（OpenStreetMap）に載っている場所か、本人が地図で押した場所。Googleの位置は、決まりで経路の計算に使えない
  function setMealAt(key, p) {
    const m = meals[key]; if (!m || !plan) return; meals[key] = { ...(m.id ? { id: m.id } : { name: m.name }), lat: p.lat, lon: p.lon, ...(p.label ? { label: p.label } : {}) }; mealChanged(true);
  }
  async function matchMeal() {
    const key = mealNew, m = key && meals[key], p = m && m.id && !m.lat && mealPos.get(m.id); if (!p) return; mealNew = null;
    map.setView([p.lat, p.lon], 16, { animate: false }); const f = await Basemap.near(map, p.lat, p.lon, 60).catch(e => { console.warn(e); return null; });
    if (meals[key] !== m) return; if (f) { setMealAt(key, f); map.setView([f.lat, f.lon], 14, { animate: false }); }
  }
  function aimMeal(d, k) {
    const e = d.events[k], m = meals[mealKey(d, e)], p = mealOf(d, k) || mealAt(d, e); closeWeb(); map.closePopup(); map.setView([p.lat, p.lon], m && m.id && mealPos.has(m.id) ? 17 : 14, { animate: false }); arm('meal:' + mealKey(d, e)); showMap();
  }
  const showMap = () => document.dispatchEvent(new CustomEvent('carcam:map')); // スマホ版は、下の画面をたたんで地図を見せる（phone.js）
  // お店を選ぶ画面を開いている間、探している範囲を地図に点線で出す。言葉で探すときは、Googleの決まりで範囲が四角になる
  const mealRange = L.layerGroup().addTo(map), mealAim = new Map(); // mealAim: 昼食ごとの、動かした範囲 { at, r, word }。開いている間だけ持つ
  const RANGELINE = { color: '#a8400c', weight: 3, dashArray: '4 9', fillColor: '#a8400c', fillOpacity: .06, interactive: false }, AIMFAR = 20; // 元の場所から動かせる距離（km）
  const rangeBox = (at, r) => { const dy = r / 111, dx = dy / Math.cos(at.lat * Math.PI / 180); return L.latLngBounds([at.lat - dy, at.lon - dx], [at.lat + dy, at.lon + dx]); };
  const rangeShape = (at, r, word) => word ? L.rectangle(rangeBox(at, r), RANGELINE) : L.circle([at.lat, at.lon], { ...RANGELINE, radius: r * 1000 });
  let rangeNow = null, rangeGrab = null, rangeEat = false; // 出している範囲 { at, r, word, key, home, shape, grip, drop }、動かしている途中、動かした直後
  function showRange(at, r, word, o) {
    const same = rangeNow && rangeNow.key === o.key; mealRange.clearLayers(); const shape = rangeShape(at, r, word).addTo(mealRange), box = rangeBox(at, r);
    const grip = L.marker([at.lat, at.lon], { interactive: false, keyboard: false, zIndexOffset: 1200, icon: L.divIcon({ className: 'rangegrip', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>', iconSize: [34, 34], iconAnchor: [17, -5] }) }).addTo(mealRange); // 目的地のピンに隠れないよう、中心のすぐ下に置く
    rangeNow = { at, r, word, shape, grip, ...o };
    if (same && o.moved) { if (!map.getBounds().contains(box)) map.panTo([at.lat, at.lon]); return; } // 動かしたあとは、縮尺を変えずに真ん中へ
    setTimeout(() => { if (rangeNow && rangeNow.shape === shape) map.fitBounds(box, { padding: [14, 14], animate: false }); }, 350); // 下の画面や右側が開いて、地図の大きさが決まってから
  }
  // 一覧に出たお店を、地図にも印で出す。位置はGoogleの部品が教えるもので、一覧を開いている間だけ使う（保存も、道筋の計算への利用もしない）
  const mealCands = L.layerGroup().addTo(map);
  function drawCands(places, put) {
    mealCands.clearLayers(); let n = 0;
    (places || []).forEach(x => {
      const l = x && x.location, v = f => typeof f === 'function' ? f.call(l) : +f, lat = l ? v(l.lat) : NaN, lon = l ? v(l.lng) : NaN, m = mealOk({ id: x && x.id }); if (!m || !Number.isFinite(lat) || !Number.isFinite(lon)) return; n++;
      L.marker([lat, lon], { title: '候補のお店', zIndexOffset: 1000, icon: L.divIcon({ className: '', html: `<div class="mealcand">${line(factPic.店)}</div>`, iconSize: [28, 28] }) }).on('click', () => {
        peek(null); popup([lat, lon], '<h3>候補のお店</h3><div class="mealcard"></div><div class="actions"><button type="button" class="mealput">昼食に入れる</button></div>', null, { c: color('auto'), n: '昼食' });
        const pop = openPop, el = pop.getElement(); mealInto(el.querySelector('.mealcard'), m.id, () => { if (pop.isOpen()) settle(pop); }); el.querySelector('.mealput').onclick = () => put(m);
      }).addTo(mealCands);
    }); return n;
  }
  function hideRange() { mealRange.clearLayers(); mealCands.clearLayers(); rangeNow = rangeGrab = null; map.getContainer().classList.remove('ranging'); }
  // 範囲の中を押さえて動かすと、範囲が動く。範囲が地図からはみ出すほど拡大しているときは、真ん中の印だけで動かす（地図を動かせるように残す）
  function onRange(e) {
    if (!rangeNow || armed || e.button > 0 || e.target.closest('.leaflet-popup,.leaflet-control,.leaflet-tooltip,button,a') || !e.target.closest('.leaflet-container')) return false;
    if (e.target.closest('.rangegrip')) return true; const { at, r, word } = rangeNow, box = rangeBox(at, r), g = map.mouseEventToLatLng(e);
    return map.getBounds().contains(box) && (word ? box.contains(g) : P.km(at.lat, at.lon, g.lat, g.lng) <= r);
  }
  function putRange(at) { Object.assign(rangeNow, { at }); rangeNow.grip.setLatLng([at.lat, at.lon]); if (rangeNow.word) rangeNow.shape.setBounds(rangeBox(at, rangeNow.r)); else rangeNow.shape.setLatLng([at.lat, at.lon]); }
  {
    const el = map.getContainer(), stop = e => { if (rangeGrab) { e.stopPropagation(); if (e.type === 'mousedown') e.preventDefault(); } };
    const end = back => { const g = rangeGrab; rangeGrab = null; if (!g || !g.moved || !rangeNow) return; if (back) return putRange(g.at); rangeEat = true; setTimeout(() => { rangeEat = false; }, 60); rangeNow.drop(rangeNow.at); };
    el.addEventListener('pointerdown', e => {
      if (rangeGrab) { if (e.pointerId !== rangeGrab.id) end(true); return; } if (!e.isPrimary || !onRange(e)) return;
      map.stop(); rangeGrab = { id: e.pointerId, x: e.clientX, y: e.clientY, from: map.latLngToContainerPoint([rangeNow.at.lat, rangeNow.at.lon]), at: rangeNow.at, moved: false }; e.stopPropagation();
    }, true);
    el.addEventListener('mousedown', stop, true); el.addEventListener('touchstart', e => { if (e.touches.length > 1) end(true); else stop(e); }, { capture: true, passive: true });
    el.addEventListener('pointermove', e => { if (!rangeGrab) el.classList.toggle('ranging', e.pointerType === 'mouse' && !e.buttons && onRange(e)); });
    document.addEventListener('pointermove', e => {
      const g = rangeGrab; if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.moved && Math.hypot(dx, dy) < 5) return; if (!g.moved) { g.moved = true; map.closePopup(); peek(null); }
      const t = map.containerPointToLatLng([g.from.x + dx, g.from.y + dy]), h = rangeNow.home, k = P.km(h.lat, h.lon, t.lat, t.lng), f = k > AIMFAR ? AIMFAR / k : 1; putRange({ lat: h.lat + (t.lat - h.lat) * f, lon: h.lon + (t.lng - h.lon) * f });
    });
    document.addEventListener('pointerup', e => { if (rangeGrab && e.pointerId === rangeGrab.id) end(false); }); document.addEventListener('pointercancel', e => { if (rangeGrab && e.pointerId === rangeGrab.id) end(true); });
    el.addEventListener('click', e => { if (rangeEat) { rangeEat = false; e.stopPropagation(); } }, true); // 動かし終わりを、地図を押したことにしない
  }
  new MutationObserver(() => { if (!$('webBody').querySelector('.mealpane')) hideRange(); }).observe($('webBody'), { childList: true });
  function pickMeal(d, k, btn) {
    const e = d.events[k], home = mealAt(d, e), key = mealKey(d, e), pane = document.createElement('div'), by = plan; pane.className = 'mealpane'; let at = (mealAim.get(key) || { at: home }).at;
    pane.innerHTML = `<form class="mealfind"><input type="search" aria-label="お店の種類や名前で探す" placeholder="そば、ラーメンなど"><button>探す</button></form><p class="meta" role="status"></p><p class="meta rangetip" hidden><button type="button" class="link">元の場所に戻す</button></p><div class="meallist"></div>
      <p><a href="${esc(nearUrl(at))}" target="_blank" rel="noopener">Googleマップの地図で見る</a></p><details><summary>お店の名前を自分で書いて入れる</summary><form class="mealown"><input type="text" maxlength="60" aria-label="お店の名前" placeholder="お店の名前"><button>昼食に入れる</button></form></details>`;
    const say = t => { pane.querySelector('[role=status]').textContent = t; }, list = pane.querySelector('.meallist'), put = m => { if (plan === by) setMeal(key, m); else say('旅程が変わりました。昼食の行から、もう一度開いてください。'); }; let seq = 0;
    pane.querySelector('.mealown').onsubmit = ev => { ev.preventDefault(); const m = mealOk({ name: ev.target.querySelector('input').value }); if (m) put(m); };
    const own = why => { say(why); list.textContent = ''; pane.querySelector('details').open = true; };
    const back = pane.querySelector('.rangetip button'), move = p => { at = p; find(rangeNow.word, rangeNow.r, true); }; back.onclick = () => { if (rangeNow) move(home); };
    async function find(word, r, moved) {
      const my = ++seq, away = at !== home; mealCands.clearLayers(); if (away || mealAim.has(key) || word || r !== 5) mealAim.set(key, { at, r, word }); back.parentElement.hidden = !away; showRange(at, r, word, { key, home, moved, drop: move }); pane.querySelector('a').href = nearUrl(at, word); if (!googleOn) return own('お店の一覧は、「設定」でGoogleのキーを入れると、ここに出ます。キーがなくても、Googleマップの地図で探して、お店の名前を下に書くと、昼食に入れられます。');
      if (Basemap.rateUse.full()) return own('Googleの表示が、今日の上限（150回）に達しました。お店の名前を下に書くと、昼食に入れられます。'); say('お店を探しています'); list.textContent = '';
      const bad = () => { if (my === seq) own('お店の一覧を出せませんでした。お店の名前を下に書くと、昼食に入れられます。'); };
      try { await Basemap.loadPlaces(Basemap.getKey()); } catch (x) { return bad(); } if (my !== seq || !pane.isConnected) return; if (Basemap.authBad() || !Basemap.rateUse.take()) return bad();
      try {
        const s = document.createElement('gmp-place-search'), q = document.createElement(word ? 'gmp-place-text-search-request' : 'gmp-place-nearby-search-request'), dy = r / 111, dx = dy / Math.cos(at.lat * Math.PI / 180), t = setTimeout(bad, 15000);
        q.maxResultCount = 20; if (word) { q.textQuery = word; q.locationRestriction = { south: at.lat - dy, north: at.lat + dy, west: at.lon - dx, east: at.lon + dx }; } else { q.includedTypes = ['restaurant']; q.locationRestriction = { center: { lat: at.lat, lng: at.lon }, radius: r * 1000 }; }
        s.selectable = true; s.setAttribute('selectable', '');
        s.addEventListener('gmp-load', () => { clearTimeout(t); if (my !== seq) return; if (s.places && !s.places.length) { if (r < 10) return find(word, 12); list.textContent = ''; return say('近くに見つかりませんでした。言葉を変えて探してください。'); } drawCands(s.places, put); say(''); /* 一覧が出たら、説明の文は出さない（本人の希望） */ });
        s.addEventListener('gmp-error', () => { clearTimeout(t); bad(); });
        s.addEventListener('gmp-select', ev => { const m = mealOk({ id: ev.place && ev.place.id }); if (m) put(m); });
        s.append(document.createElement('gmp-place-all-content'), q); list.append(s);
      } catch (x) { console.error(x); bad(); }
    }
    pane.querySelector('.mealfind').onsubmit = ev => { ev.preventDefault(); find(ev.target.querySelector('input').value.trim(), 5); };
    if (narrow()) { const host = btn.closest('li').lastElementChild; host.querySelector('.mealpane')?.remove(); host.append(pane); }
    else { map.closePopup(); webSeq++; $('webName').textContent = '昼食のお店' + (e.place ? `（${e.place}の周辺）` : '（走っている付近）'); $('webOut').href = nearUrl(at); $('webBody').replaceChildren(pane); const was = $('web').hidden || webShut; webShut = $('web').hidden = $('wsplit').hidden = false; if (was) refit(); }
    { const w = mealAim.get(key) || { r: 5, word: '' }; pane.querySelector('.mealfind input').value = w.word; find(w.word, w.r); }
  }
  $('planOut').addEventListener('click', e => { const b = e.target.closest('[data-meal]'); if (!b || !plan) return; const [di, k] = b.dataset.meal.split('-').map(Number), d = plan.days[di]; if (b.dataset.off) setMeal(mealKey(d, d.events[k]), null); else if (b.dataset.aim) aimMeal(d, k); else pickMeal(d, k, b); });

  // 「条件適用」で決めた、着く時刻・冷え込み・休憩のとおりにできなかった日を知らせる
  function wishWarn(p) {
    const r = p.req, n = d => `${d.off + 1}日目`, hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, out = [], late = P.lateDays(p), high = r.cold ? p.days.filter(d => d.night && d.night.spot.kind !== 'hotel' && ((window.ELEV || {})[d.night.spot.id] || 0) >= 500) : [], gap = r.restMin ? p.days.filter(d => d.restGap > r.restMin + 20) : [];
    if (late.length) { const by = Math.max(...late.map(d => d.arriveClock - r.arrive)), at = x => Math.floor((r.departMin - x) / 15) * 15, go = r.departMin >= 720 && at(by) < 720 ? at(by + 60) : at(by); /* 正午より前の出発にすると、昼食の1時間が入る */ out.push(`宿に着くのが、決めた${r.arrive / 60}時より遅くなります（${late.map(d => `${n(d)}は${hm(Math.round(d.arriveClock))}ごろ`).join('、')}）。${go >= 300 && !redo ? `<button type="button" data-act="leave" data-k="${String(Math.floor(go / 60)).padStart(2, '0')}:${String(go % 60).padStart(2, '0')}">${hm(go)}の出発で作り直す</button>` : ''}`); }
    if (high.length) out.push(`標高が高く、夜に冷え込みやすい宿があります（${high.map(d => `${n(d)}の${esc(d.night.spot.name)}、約${Math.round(window.ELEV[d.night.spot.id] / 50) * 50}m`).join('。')}）。標高: ${SKYBY}`);
    if (gap.length) out.push(`道の駅やSA・PAが少なく、休憩の間隔が長くなる所があります（${gap.map(d => `${n(d)}に${dur(d.restGap)}`).join('、')}）。`);
    return out.map(t => `<p class="warn">${t}</p>`).join('');
  }
  function showPlan(p, fit) {
    if (fit) { folded.clear(); bathShut.clear(); spareShut.clear(); shopShut.clear(); shopMax.clear(); nearShut.clear(); nearGroup.clear(); sightMax = WAYFIRST; aroundMax.clear(); festMax = 5; } plan = p; spares = P.spare(p, sights, 4); say(''); drawPicks(); const rate = realRate(p.req.date), asks = p.days.filter(d => d.night && P.season(d.night.spot, monthOf(d.off + d.ship)) === 'ask'), rests = p.days.filter(d => d.night && P.shut(d.night.spot, p.req.date, d.off + d.ship));
    $('planOut').style.paddingBottom = ''; $('planOut').innerHTML = `${tripHtml(p, rate)}
      ${roadWarn(p)}${shutWarn(p)}${snowWarn(p)}
      ${p.ferry ? '<p class="warn">フェリーを使う経路です。船の時間は距離からの見積もりです。時刻表と車の予約を確認してください。</p>' : ''}
      ${(p.far || []).filter(x => !p.req.dests.some(d => d.name === x.name && ruleOf(d))).map(x => `<p class="warn">「${esc(x.name)}」は、いちばん近い車の道路から約${Math.round(x.km)}km離れています。車で行けるのは道路の所までです。</p>`).join('')}${rests.length ? `<p class="warn">定休日に当たる宿があります（${rests.map(d => esc(d.night.spot.name)).join('、')}）。宿か出発日を変えてください。</p>` : ''}
      ${overHtml(p)}${asks.length ? `<p class="warn">冬の営業を確認できていない宿が${asks.length}か所あります（${asks.map(d => esc(d.night.spot.name)).join('、')}）。休業のことが多いので、先に施設へ確かめてください。</p>` : ''}
      ${wishWarn(p)}${p.widened ? `<p class="warn">近くに候補が少なく、ルートから${p.widened}kmまで広げて探しました。</p>` : ''}
      ${window.PHONE || !nightBtn(p) ? '' : `<div class="actions">${nightBtn(p)}</div>`}${p.days.map(dayHtml).join('')}<div id="sightBox"></div>`;
    drawCond(false); drawButler(); drawSave(); drawPlan(fit); drawWays(); fillMeals(); fillShops();
  }
  /* ---- 執事 ---- 旅程の計算結果から、決まりに沿って助言を選ぶ（AIは使わない）。直せるものはボタンで直し、元に戻せる。絵は本人が作ったもの（icon/butler-*.webp。b1: 手を重ねる、b2: 歩く、b3: 吹き出しを指す） */
  let tipNo = 0, tipDone = null, tipSwap = new Set(); // tipSwap: 入れ替えで後ろに回した場所。元の順番に戻す助言を続けて出さない
  const INDOOR = /水族館|美術館|博物館|資料館|記念館|科学館|ミュージアム|温泉|の湯|ホテル|旅館|市場|モール|アウトレット|ショッピング|マート|ローソン|セブン|レストラン|食堂|酒場|酒蔵|道の駅|駅$|夜景|イルミネーション|ライトアップ/; // 暗くなってからでもよい所
  // 日の入り（分）。予報の範囲の外の日でも出せるように、緯度・経度・日付から計算する（誤差は数分）
  function sunsetOf(p, date) {
    const [y, m, d] = date.split('-').map(Number), n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1, r = Math.PI / 180, b = 2 * Math.PI * (n - 81) / 364, eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b), dec = 23.45 * Math.sin(2 * Math.PI * (284 + n) / 365) * r;
    return 720 + 4 * (135 - p.lon) - eq + Math.acos((Math.sin(-.833 * r) - Math.sin(p.lat * r) * Math.sin(dec)) / (Math.cos(p.lat * r) * Math.cos(dec))) / r * 4;
  }
  // 旅程の上に出している留意点を、1つずつ執事の話にする（本人の希望）。直すボタンがあれば、そのまま使う
  const POLITE = [['この旅程は無理があります。', 'この旅程は、ご無理がございます。'], [/泊数が足りません。(\d+)泊以上にしてください。/, '泊数が足りませんので、$1泊以上になさってください。'], ['おそれがあります', 'おそれがございます'], ['冬用タイヤをはき、チェーンも積んでください', '冬用タイヤに替え、チェーンもお積みください'], [/先に施設へ確かめてください/, '先に施設へお確かめください'], [/確かめてください/g, 'お確かめください'], [/定休日に当たる宿があります/, '定休日に当たるお宿がございます'], [/所があります（/, '所がございます（']];
  function cautions(p) {
    if (p !== plan) return []; return [...$('planOut').children].filter(x => x.matches('.warn') && !x.textContent.startsWith('近くに候補が少なく')).map(x => {
      const c = x.cloneNode(true), b = x.querySelector('button'), heavy = x.textContent.includes('この旅程は無理があります'), nights = +(/泊数が足りません。(\d+)泊以上/.exec(x.textContent) || [])[1]; c.querySelectorAll('button').forEach(q => q.remove());
      return { heavy, top: x.matches('.over'), t: POLITE.reduce((t, [a, z]) => t.replace(a, z), c.innerHTML.trim()), fix: nights && nights <= 10 && !redo ? { label: `${nights}泊${nights + 1}日にする`, nights } : null, act: b ? { label: esc(b.textContent), f: () => b.click() } : null };
    });
  }
  function advise(p) {
    const out = [], n = d => `${d.off + 1}日目`, nm = s => `「${esc(shortName(s.name))}」`, free = !redo, max = p.req.maxMin, nights = p.days.filter(d => d.night).length;
    const early = (d, by) => { const t = p.req.departMin - Math.ceil(by / 30) * 30; return free && d === p.days[0] && t >= 300 ? { label: `${clock(t)}の出発にする`, t } : null; };
    const mind = cautions(p); out.push(...mind.filter(x => x.top)); if (p.approx) return out.concat(mind.filter(x => !x.top));
    if (!mind.some(x => x.heavy)) p.days.forEach(d => { if (d.min > max * 1.05) out.push({ t: `${n(d)}の運転は${dur(d.min)}で、1日の上限の${dur(max)}を超えます。${nights < 10 ? '1泊増やされてはいかがでしょう。' : '休憩を多めにお取りください。'}`, fix: free && nights < 10 ? { label: '1泊増やす', nights: nights + 1, d: d.off } : null }); });
    p.days.forEach(d => { const a = d.arriveClock - d.ship * 1440, f = d.night && a > 1200 && early(d, a - 1200); if (d.night && a > 1200) out.push({ t: `${n(d)}は、お宿に着くのが${clock(a)}でございます。${f ? '早めのご出発はいかがでしょう。' : 'チェックインの締切にご注意ください。'}`, fix: f ? { ...f, night: d.off } : null }); });
    { const d = p.days[p.days.length - 1], a = d.arriveClock - d.ship * 1440; if (!d.night && d.last.role === 'goal' && a > 1320) out.push({ t: `お帰りは${clock(a)}になります。${nights < 10 ? 'ご無理なさらず、1泊増やされてはいかがでしょう。' : '休憩を多めにお取りください。'}`, fix: free && nights < 10 && !out.some(x => x.fix && x.fix.nights) ? { label: nights ? '1泊増やす' : '1泊2日にする', nights: nights + 1 } : null }); }
    p.days.forEach(d => d.events.forEach((e, k) => {
      if (e.type !== 'dest' || e.stop.bath || e.stop.slept || e.stop.sleep || e.stop.via || e.stop.shop != null || INDOOR.test(e.stop.name)) return; const set = sunsetOf(e.stop, isoDay(p.req.date, d.off)); if (e.clock < set + 3 || e.clock > 1440) return;
      const i = destOf(`${d.index}-${k}`), b = d.events.slice(0, k).reverse().find(x => x.type === 'dest' && !x.stop.bath), j = b ? destOf(`${d.index}-${d.events.indexOf(b)}`) : -1, swap = free && b && !tipSwap.has(e.stop.name) && !b.stop.slept && !b.stop.sleep && i > 0 && j === i - 1, f = !swap && early(d, e.clock - set + 30);
      out.push({ t: `${nm(e.stop)}へのご到着は${clock(e.clock)}、日の入りの${clock(set)}ごろより後でございます。${swap ? `${nm(b.stop)}より先に回られてはいかがでしょう。` : f ? '早めのご出発はいかがでしょう。' : '景色をご覧になるなら、明るいうちがよろしいかと。'}`, fix: swap ? { label: '順番を入れ替える', i, see: e.stop, after: b.stop.name } : f ? { ...f, see: e.stop } : null });
    }));
    p.days.forEach(d => { if (!d.night || d.morning >= 30 || d.night.spot.chg) return; const s = d.night.spot, c = data.ev.filter(e => e.type === 'chademo' && !e.dl && !e.hw).map(e => ({ e, k: P.km(s.lat, s.lon, e.lat, e.lon) })).filter(x => x.k < 15).sort((x, y) => x.k - y.k).map(x => x.e)[0]; out.push({ t: `${n(d)}の翌朝、電池は${pct(d.morning)}の見込みです。${c ? `お宿から約${Math.max(.1, P.km(s.lat, s.lon, c.lat, c.lon)).toFixed(1)}kmに「${esc(c.name)}」の急速充電器がございます。前の晩に寄られると安心です。` : '近くに急速充電器が見当たりません。早めの充電をおすすめいたします。'}`, go: c }); });
    out.push(...mind.filter(x => !x.top));
    const wet = p.days.map(d => { const s = skySpot(d, p.req), v = skyDay(s, isoDay(p.req.date, d.off)); return v && /雨|雷/.test(skyText(v)[1]) && v.pop >= 50 ? `${n(d)}の${nm(s)}（降水確率${v.pop}%）` : ''; }).filter(Boolean);
    const word = voice(p); if (wet.length) out.push({ t: `${wet.slice(0, 3).join('、')}${wet.length > 3 ? 'など' : ''}は、雨の予報でございます。${word('rain', '雨具をお持ちください。', '傘と、濡れてもよい靴があると安心です。', '路面が滑りやすくなりますので、速度は控えめに。')}　${SKYBY}` });
    // 夜の冷え込みと昼の暑さ。車で寝る日と、外を歩く日に
    const cold = p.days.filter(d => d.night && d.night.spot.kind !== 'hotel' && d.air && d.air.t != null && d.air.t <= 2).sort((a, b) => a.air.t - b.air.t)[0]; if (cold) out.push({ t: `${n(cold)}の夜は、平均で${deg(cold.air.t)}まで冷え込む予報です。${word('cold', '寝袋や毛布を、多めにお持ちください。', '窓の目隠しをしておかれると、冷えがやわらぎます。', '温かい飲み物をご用意になるとよろしいかと。')}${cold.air.t <= 0 ? '朝は、路面の凍結にもお気をつけください。' : ''}　${SKYBY}` });
    const hot = p.days.map(d => ({ d, v: skyDay(skySpot(d, p.req), isoDay(p.req.date, d.off)) })).filter(x => x.v && x.v.max >= 33).sort((a, b) => b.v.max - a.v.max)[0]; if (hot) out.push({ t: `${n(hot.d)}は、${deg(hot.v.max)}まで上がる予報でございます。${word('hot', '飲み物を多めにお持ちください。', '外を歩かれるのは、午前のうちがよろしいかと。')}　${SKYBY}` });
    const rush = [[1229, 103, '年末年始'], [429, 505, '大型連休'], [811, 816, 'お盆']].find(r => p.days.some(d => inSpan(mmdd(isoDay(p.req.date, d.off)), r))); if (rush) out.push({ t: `${rush[2]}の時期に重なります。${word('rush', '道も駐車場も混み合いますので、早めの行動がよろしいかと。', 'ふだんと営業時間の違う所が多うございます。お出かけの前にご確認ください。')}` });
    return out;
  }
  /* 寄り道の提案。旅の日のイベント、目的地の近くと途中の名所、時間の余る日の名所、宿の近くの入浴場所を、同じ物差しの点数で比べ、よい順に話す。
     着く時刻に開いていない所、あとの予定が間に合わなくなる所は出さない。雨の日は屋内、晴れの日は景色のよい所を先にする。時刻は直線距離からの見込み */
  const offers = new WeakMap(), ROOFED = '美術館 博物館 水族館'.split(' '), VIEWS = '展望塔 岬 海岸 砂丘 湖 高原 景勝地 滝 峡谷 湿原 公園 橋 動物園 遊園地'.split(' '), BLOOM = [[/梅林|梅園|梅の里/, 205, 325], [/千本桜|桜(並木|堤|づつみ|の里)|さくらの里/, 320, 425], [/つつじ|ツツジ/, 415, 520], [/あじさい|アジサイ|紫陽花/, 601, 715], [/ラベンダー/, 620, 810], [/ひまわり/, 710, 831], [/コスモス/, 920, 1110], [/もみじ|紅葉/, 1020, 1210]], GATED = '寺 城 美術館 博物館 水族館 動物園 遊園地 展望塔'.split(' ');
  const kindOf = s => /教会|天主堂/.test(s.name) ? '教会' : /聖堂$|廟$/.test(s.name) ? '史跡' : s.kind; // 話の中での種類の呼び方
  const roofed = s => ROOFED.includes(s.kind) || /^(展覧会|展示)/.test(s.tag || '') || /館|ミュージアム|ホール|ドーム/.test(s.place || '');
  const dayMood = (p, d) => { const v = skyDay(skySpot(d, p.req), isoDay(p.req.date, d.off)); if (!v) return ''; const k = skyText(v)[1]; return /雨|雷|雪/.test(k) && v.pop >= 50 ? 'wet' : k === '晴' || k === '半' ? 'fine' : ''; };
  const needOf = s => s.rest ? 30 : s.kind === '遊園地' ? 150 : s.kind === '動物園' || s.kind === '水族館' ? 90 : 60; // 閉まる何分前までに着きたいか
  // その日のどこに入れるのがよいか。h は開いている時間 [分, 分]（分からなければ null）。入れられなければ null
  function slotFor(p, d, s, h, view, only) { // only: この区間だけで考える
    const k = (a, b) => P.km(a.lat, a.lon, b.lat, b.lon), day = isoDay(p.req.date, d.off), STAY = s.rest || 60, evs = d.events.map((x, i) => ({ x, i })).filter(o => o.x.type === 'dest'), pts = [d.from, ...d.stops.filter(x => x.role !== 'meal' && x.role !== 'again')];
    const leave = [p.req.departMin, ...evs.map(({ x, i }) => (d.events[i + 2] || {}).type === 'again' ? d.events[i + 2].clock + d.events[i + 2].stay : x.clock + x.stay + ((d.events[i + 1] || {}).type === 'lunch' ? d.events[i + 1].stay : 0))], n0 = p.days.slice(0, d.index).reduce((a, x) => a + x.stops.filter(q => q.role === 'dest').length, 0), set = sunsetOf(s, day); let best = null;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pts[i].slept || leave[i] == null || (only != null && i !== only)) continue; if (pts[i].bath) break;
      const span = k(pts[i], pts[i + 1]), until = evs[i] ? evs[i].x.clock : d.arriveClock - d.ship * 1440, halts = d.events.filter(x => (x.type === 'lunch' || x.type === 'charge') && x.clock >= leave[i] && x.clock < until), took = until - leave[i] - halts.reduce((a, x) => a + (x.stay || 0), 0), pace = span > 8 && took > 0 ? Math.min(2.4, Math.max(1, took / span)) : 2.2, /* その区間を実際に走る速さ（直線1kmあたりの分） */ more = Math.max(0, k(pts[i], s) + k(s, pts[i + 1]) - span), way = leave[i] + 4 + k(pts[i], s) * pace, ev = halts.filter(x => x.type === 'charge'), lit = ev.reduce((a, x) => x.clock < a ? a + (x.stay || 0) : a, way), noon = d.events.find(x => x.type === 'lunch'), /* 途中の充電と昼食の分。昼食は、11時半ごろから13時に着く所なら見学の前、正午を過ぎて走っていれば途中でとる（planner.js の lunchAt と同じ） */ at = lit + (!noon || noon.clock < leave[i] ? 0 : !s.rest && lit >= 675 && lit <= 780 ? 80 : lit > 720 ? 60 : 0), vague = ev.some(x => x.clock < lit), drive = more * 2.2, push = STAY + drive, wait = h && h[0] != null ? Math.max(0, h[0] - at) : 0, home = d.arriveClock - d.ship * 1440 + push + wait;
      if (wait > 20 || (h && h[1] != null && h[1] - Math.max(at, h[0] || 0) < needOf(s) - 15 + (vague ? 60 : 0)) || (view && at + 40 > set) || d.min + drive > p.req.maxMin || home > (d.night ? 1140 : 1290)) continue;
      // あとに回る所が、閉まったり暗くなったりするなら、ここには入れない
      if (evs.slice(i).some(({ x }) => { if (x.stop.bath || x.stop.slept || x.stop.sleep || x.stop.shop != null) return false; const to = x.stop.fest ? festHours(x.stop.fest.time || '').to : (hoursOn(x.stop, day) || [])[1], dark = sunsetOf(x.stop, day); return to != null && to > 0 ? to - x.clock >= 30 && to - x.clock - push < 45 : !INDOOR.test(x.stop.name) && x.clock <= dark && x.clock + push > dark; })) continue;
      const cost = more + wait / 10; if (!best || cost < best.cost - .01) best = { i, vague, cost, more, wait, clock: Math.round((at + wait) / 5) * 5, at: n0 + i };
    }
    return best;
  }
  // 県の名物。昼食の店を決めていない日に、話の種にする
  const DISH = { 北海道: '海鮮丼 ジンギスカン スープカレー', 青森県: 'せんべい汁 ほたて料理', 岩手県: '盛岡冷麺 わんこそば じゃじゃ麺', 宮城県: '牛たん焼き ずんだ餅', 秋田県: '稲庭うどん きりたんぽ鍋 横手やきそば', 山形県: '冷たい肉そば 芋煮 米沢牛', 福島県: '喜多方ラーメン ソースカツ丼', 茨城県: 'あんこう鍋 常陸秋そば', 栃木県: '宇都宮餃子 佐野ラーメン ゆば料理', 群馬県: '水沢うどん おっきりこみ', 埼玉県: '武蔵野うどん わらじカツ丼', 千葉県: 'なめろう 勝浦タンタンメン', 東京都: '江戸前寿司 もんじゃ焼き 深川めし', 神奈川県: 'しらす丼 サンマーメン', 新潟県: 'へぎそば タレかつ丼', 富山県: 'ます寿し 白えび料理 富山ブラックラーメン', 石川県: '金沢おでん 治部煮', 福井県: '越前おろしそば ソースカツ丼', 山梨県: 'ほうとう 吉田のうどん', 長野県: '信州そば おやき 山賊焼', 岐阜県: '飛騨牛 高山ラーメン 鶏ちゃん', 静岡県: 'うなぎ 桜えび 富士宮やきそば', 愛知県: 'ひつまぶし 味噌カツ きしめん', 三重県: '伊勢うどん てこね寿司 松阪牛', 滋賀県: '近江牛 近江ちゃんぽん', 京都府: '湯豆腐 にしんそば', 大阪府: 'お好み焼き たこ焼き かすうどん', 兵庫県: '明石焼き 出石そば 神戸牛', 奈良県: '柿の葉寿司 三輪そうめん', 和歌山県: '和歌山ラーメン めはり寿司 まぐろ料理', 鳥取県: '牛骨ラーメン かに料理', 島根県: '出雲そば しじみ汁', 岡山県: 'ばら寿司 デミカツ丼 ひるぜん焼そば', 広島県: 'お好み焼き 牡蠣料理 尾道ラーメン', 山口県: '瓦そば ふぐ料理', 徳島県: '徳島ラーメン そば米雑炊', 香川県: '讃岐うどん 骨付鳥', 愛媛県: '鯛めし じゃこ天', 高知県: '鰹のたたき 鍋焼きラーメン', 福岡県: '博多ラーメン ごぼ天うどん', 佐賀県: 'いかの活き造り シシリアンライス', 長崎県: 'ちゃんぽん 皿うどん トルコライス', 熊本県: '熊本ラーメン 太平燕 あか牛丼', 大分県: 'とり天 だんご汁', 宮崎県: 'チキン南蛮 冷や汁', 鹿児島県: '黒豚料理 鶏飯', 沖縄県: '沖縄そば タコライス' };
  const DUSK = '岬 海岸 展望塔 湖 高原 砂丘 橋 景勝地'.split(' '), codeOf = t => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  // 言い回しを順に使い分ける。旅ごとに始まりが変わり、同じ旅では描き直しても変わらない
  const voice = p => { const base = codeOf(p.req.date + p.req.dests.map(d => d.name).join()), used = new Map(); return (key, ...l) => { const k = used.get(key) || 0; used.set(key, k + 1); return l[(base + codeOf(key) + k) % l.length]; }; };
  // その時季ならではのひとこと
  const seasonWord = (s, date) => { const m = +date.slice(5, 7), day = +date.slice(8), k = kindOf(s); return (k === '神社' || k === '寺') && m === 1 && day <= 15 ? '初詣を兼ねたお参りにも、よろしいかと。' : k === '滝' && m >= 7 && m <= 9 ? '暑い時季に、涼を求めるのにもよろしいかと。' : k === '高原' && (m === 7 || m === 8) ? '平地より涼しく、過ごしやすいかと。' : k === '温泉' && (m >= 11 || m <= 3) ? '寒い時季の湯は、格別でございます。' : (k === '岬' || k === '海岸') && (m === 12 || m <= 2) ? '海風が冷たい時季ですので、上着をお持ちください。' : (k === '湿原' || k === '高原') && (m === 12 || m <= 3) ? '雪の時季ですので、道の状況をお確かめください。' : ''; };
  function propose(p) {
    const had = offers.get(p); if (p.approx || !sameDests()) return had ? had.l : []; const moods = p.days.map(d => dayMood(p, d)), nights = p.days.filter(d => d.night && d.night.spot.kind !== 'hotel'), stocked = d => getShops(...around1(d.night.spot, SHOPKM)) === true, eaten = Object.keys(meals).join(), mark = JSON.stringify([moods, nights.map(stocked), eaten]); if (had && had.f === fests && had.mark === mark) return had.l;
    const pool = [], word = voice(p), n = d => p.days.length > 1 ? `${d.off + 1}日目` : 'この日', q = s => `「${esc(s.name)}」`, far = k => k < 1 ? '1km以内' : `約${Math.round(k)}km`, hm2 = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const see = s => { map.setView([s.lat, s.lon], Math.max(map.getZoom(), 11), { animate: false }); openSight(s); };
    const sky = (s, d) => { const m = moods[d.index], view = VIEWS.includes(s.kind); return m === 'wet' ? roofed(s) ? [14, () => word('wet', '屋内ですので、雨の予報でも安心でございます。', '雨の予報の日には、屋内の所がよろしいかと。', '雨でも、ゆっくりご覧いただけます。')] : view ? [-18] : [-4] : m === 'fine' && view ? [6, () => word('fine', '晴れの予報で、景色も楽しめそうです。', 'お天気に恵まれそうですので、眺めにも期待が持てます。', '晴れの予報の日に、ぴったりの所でございます。')] : [0]; };
    const when = (w, h, ask, s) => `${w.vague ? `お着きは${hm2(w.clock)}ごろの見込みですが、充電と昼食の取り方しだいで、1〜2時間ほど前後いたします。` : word('when', `${hm2(w.clock)}ごろに着く見込みです。`, `お着きは${hm2(w.clock)}ごろの見込みです。`, `${hm2(w.clock)}ごろにお着きになれそうです。`)}${h && h[1] != null && h[1] < 1440 ? h[1] - w.clock < needOf(s) + 90 ? `${hm2(h[1])}に閉まりますので、${hm2(h[1] - needOf(s))}までにお着きください。` : '' : ask ? '開いている時間は、公式サイトでお確かめください。' : ''}`;
    // イベント
    festPicks().forEach(({ e, days, ...o }) => {
      const h = festHours(e.time || ''), got = days.map(({ d }) => ({ d, w: slotFor(p, d, e, h.from == null && h.to == null ? null : [h.from, h.to], false) })).filter(x => x.w && !(e.tag === '夜' && !e.time && x.w.clock < 960)).sort((a, b) => a.w.cost - b.w.cost)[0]; if (!got) return; const { d, w } = got, [pt, say] = sky(e, d), one = e.dates.length === 1;
      pool.push({ g: 'イベント', d, score: 24 + (one ? 12 : e.dates.length === 2 ? 5 : 0) + (o.near ? 6 - o.near.k * .5 : 0) - w.more * .8 - w.wait / 5 - (e.rough ? 5 : 0) - (e.time ? 0 : 5) + pt, tip: { at: e, run: () => toggleVia(festSpot(e), d.index, w.at), show: () => openFest(e, true),
        t: () => { const day = `${p.days.length > 1 ? n(d) + 'の' : ''}${mdw(isoDay(p.req.date, d.off))}`, ev = `${esc(e.tag)}のイベント${q(e)}`, tail = say ? say() : ''; return `${one ? word('fest1', `${day}だけの、${ev}がございます。`, `${day}に、ちょうど${ev}が開かれます。この日だけの催しです。`, `${ev}は、${day}の1日だけでございます。`) : word('fest', `${day}に、${ev}がございます。`, `${day}は、${ev}の会期中でございます。`, `${day}に、${ev}へお寄りになってはいかがでしょう。`)}${e.place ? `会場は${esc(e.place)}、` : ''}${o.near ? `${esc(o.near.s.name)}から${far(o.near.k)}` : `ルートから${far(o.off)}`}です。${e.time ? `時間は${esc(e.time)}、${when(w, null, false)}` : '時間は紹介ページでご確認ください。'}${tail ? tail + SKYBY : ''}`; } } });
    });
    // 名所。目的地の近く、道の途中、時間の余る日に足をのばせる所、宿のそばで翌朝いちばんに寄れる所
    const sets = new Map(), put = (s, d, x) => { if (d && !isVia(s)) { const l = sets.get(s.i) || sets.set(s.i, { s, l: [] }).get(s.i); l.l.push({ d, ...x }); } }, dayAt = d => p.days.find(x => x.stops.some(s => s.role === 'dest' && samePt(s, d)) || (x.night && samePt(x.night.spot, d))), known = s => p.req.dests.some(y => isDest(s, y, P.km(y.lat, y.lon, s.lat, s.lon)));
    mainDests().forEach(m => { const d = dayAt(m); if (d) sights.forEach(s => { const k = P.km(m.lat, m.lon, s.lat, s.lon); if (k <= 6 && !P.overSea(s, p.req.dests) && !known(s)) put(s, d, { m, k }); }); });
    p.days.forEach((d, i) => { const e = p.days[i + 1]; if (d.night && e) sights.forEach(s => { const k = P.km(d.night.spot.lat, d.night.spot.lon, s.lat, s.lon); if (k <= 4 && !P.overSea(s, [d.night.spot]) && !known(s)) put(s, e, { inn: true, k }); }); });
    const g = sightGroup, mx = sightMax; sightGroup = ''; sightMax = 40; let way = []; try { way = suggest().list; } finally { sightGroup = g; sightMax = mx; }
    way.filter(c => c.off <= 5).forEach(c => p.days.forEach(d => { if (P.along(d.legs, [c.spot], 5).length) put(c.spot, d, { off: c.off }); }));
    spares.forEach(o => o.list.forEach(x => put(x.spot, p.days[o.day], { free: o.free })));
    sets.forEach(({ s, l }) => {
      const got = l.map(x => { const day = isoDay(p.req.date, x.d.off), h = hoursOn(s, day), r = ruleOf(s); if ((h && h[0] < 0) || (r && ruleNow(r, day).length)) return null; const gate = !h && GATED.includes(s.kind), w = slotFor(p, x.d, s, h || (gate ? [540, 1005] : null), !h && !gate && !INDOOR.test(s.name)); return w && !(x.inn && w.i) ? { ...x, h, w, gate } : null; }).filter(Boolean).sort((a, b) => a.w.cost - b.w.cost)[0]; if (!got) return;
      const { d, w, h, gate } = got, day = isoDay(p.req.date, d.off), spare = spares.find(o => o.day === d.index), [pt, say] = sky(s, d), set = sunsetOf(s, day), left = set - w.clock, dusk = DUSK.includes(s.kind) && moods[d.index] !== 'wet' && left >= 40 && left <= 90 && (!h || h[1] >= set), bloom = BLOOM.find(b => b[0].test(s.name)), open = bloom && inSpan(mmdd(day), [bloom[1], bloom[2]]), wh = s.kind === '世界遺産' || (places[s.i] || {}).wh, Q = `${q(s)}（${kindOf(s)}）`;
      pool.push({ g: groupOf[s.kind] || '遊ぶ', d, score: Math.log(s.fame) * 10 - w.more * .8 - w.wait / 5 + (got.m ? 8 - got.k : got.inn ? 6 - got.k : 0) + (spare ? 8 : 0) + (gate ? -3 : 0) + (bloom ? open ? 12 : -30 : 0) + (dusk ? 6 : 0) + (wh ? 3 : 0) + pt, tip: { at: s, run: () => toggleVia(s, d.index, w.at), show: () => see(s),
        t: said => {
          const W = got.m ? `${esc(got.m.name)}から${far(got.k)}` : got.off != null ? `${n(d)}の道の途中、ルートから${far(got.off)}` : '', lead = W ? word('near', `${W}の所に、${Q}がございます。`, `${Q}はいかがでしょう。${W}の所でございます。`, `せっかくですので、${Q}にもお寄りになってはいかがでしょう。${W}です。`, `${W}の、${Q}もおすすめでございます。`)
            : got.inn ? word('inn', `${n(d)}の朝いちばんに、${Q}はいかがでしょう。お宿から${far(got.k)}です。`, `お宿から${far(got.k)}の所に、${Q}がございます。${n(d)}は、まずこちらからいかがでしょう。`, `${n(d)}の朝は、お宿のそばの${Q}から始めるのもよろしいかと。`)
            : said.has(d) ? word('more', `${n(d)}は、${Q}まで足をのばすこともできます。`, `${n(d)}でしたら、${Q}に寄る余裕もございます。`, `${n(d)}の候補に、${Q}もお加えください。`) : said.add(d) && word('free', `${n(d)}は、約${dur(Math.floor(got.free / 30) * 30)}の余裕がございます。${Q}にお寄りになってはいかがでしょう。`, `${n(d)}には、約${dur(Math.floor(got.free / 30) * 30)}のゆとりがございます。${Q}はいかがでしょう。`);
          const note = open ? 'ちょうど見頃にあたる時季でございます。' : dusk ? `日の入りは${hm2(Math.round(set))}ごろ。空が晴れていれば、夕暮れの景色もご覧になれそうです。` : say ? say() + SKYBY : seasonWord(s, day) || (wh ? '世界遺産に登録されている所でございます。' : '');
          return `${lead}${when(w, h, gate, s)}${note}`;
        } } });
    });
    // 道の駅。続けて走る時間が長い日のひと休み。最後の日の帰り道なら、おみやげ探しにも
    const michi = data.spots.filter(s => s.kind === 'michi' && !known(s)); p.days.forEach(d => d.legs.forEach((g, i) => {
      if (g.min < 100 || (d.stops[i] || {}).role === 'meal') return; const c = P.along([g], michi, 2).map(x => ({ s: x.spot, off: x.off, gap: Math.abs(x.t - g.min / 2) })).filter(x => x.gap < g.min * .25).sort((a, b) => a.gap + a.off * 8 - b.gap - b.off * 8);
      for (const x of c.slice(0, 6)) { const s = { ...x.s, rest: 30 }, w = slotFor(p, d, s, [540, 1020], false, d.stops.slice(0, i).filter(x => x.role !== 'meal' && x.role !== 'again').length); if (!w) continue; const home = d.last.role === 'goal' && i === d.legs.length - 1, Q = `「${esc(s.name.replace(/^道の駅[:：]\s*/, '道の駅 '))}」`;
        pool.push({ g: '休憩', d, score: 20 + Math.min(10, (g.min - 100) / 8) - w.more * .8 + (home ? 2 : 0), tip: { at: s, run: () => toggleVia(s, d.index, w.at), show: () => openSpot(x.s, true),
          t: () => `${home ? word('gift', `お帰りの道の途中に、${Q}がございます。ひと休みしながら、おみやげをお探しになってはいかがでしょう。`, `旅の締めくくりに、${Q}へお寄りになるのはいかがでしょう。おみやげ選びにもよろしいかと。`) : word('rest', `${n(d)}は、約${dur(g.min)}続けて走る区間がございます。${Q}でひと休みなさいませ。`, `約${dur(g.min)}の長い道のりですので、途中の${Q}で、ひと息つかれてはいかがでしょう。`)}${when(w, null, false)}営業時間は、公式サイトでお確かめください。` } }); break; }
    }));
    // 昼食。店をまだ選んでいない最初の日に、その県の名物を伝える
    for (const d of p.days) {
      const k = d.events.findIndex(e => e.type === 'lunch'), e = d.events[k]; if (!e || meals[mealKey(d, e)]) continue; const at = mealAt(d, e), s = at && sights.reduce((b, s) => { const k = P.km(at.lat, at.lon, s.lat, s.lon); return k < b.k ? { k, s } : b; }, { k: 20 }).s, l = s && DISH[s.pref] && DISH[s.pref].split(' '); if (!l) continue;
      const o = codeOf(p.req.date + s.pref) % l.length, a = `「${l[o]}」`, b = `「${l[(o + 1) % l.length]}」`;
      pool.push({ g: '昼食', d, score: 27, tip: { act: { label: 'お店を探す', f: () => findLunch(d, k) }, t: () => `${n(d)}のお昼は、${s.pref}のあたりになりそうです。${word('dish', `名物の${a}や${b}はいかがでしょう。`, `${a}や${b}など、土地の味をお楽しみください。`, `こちらの名物と申しますと、${a}や${b}がございます。`)}` } }); break;
    }
    // 買い出しと洗濯。宿の近くのお店
    const shopFor = (d, kind, km) => { const food = k => k === 4 ? 0 : k; if (!stocked(d) || dests.some(x => food(x.shop) === food(kind) && P.km(x.lat, x.lon, d.night.spot.lat, d.night.spot.lon) <= SHOPKM)) return null; const t = d.arriveClock - d.ship * 1440; return P.nearest(shopAll.filter(s => s.shop === kind), d.night.spot, km, 30).find(({ x }) => { const h = x.hours && festHours(x.hours); return !/跡|閉店/.test(x.name) && (/24時間/.test(x.hours || '') || (h && h.to != null ? t >= (h.from || 0) && h.to - t >= 40 : t < 1170)); }); };
    const addShop = (d, c, score, t) => pool.push({ g: 'お店', d, score: score - c.d, tip: { at: c.x, noPic: true, run: () => { const { cur, at } = bathSlot(d.index); return toggleVia(c.x, d.index, cur < 0 ? at : cur); }, show: () => { map.setView([c.x.lat, c.x.lon], Math.max(map.getZoom(), 14), { animate: false }); openShop(c.x); }, t: () => `${t()}${c.x.hours ? `営業時間は、${esc(c.x.hours)}の登録です。` : '営業時間は、お店の案内でお確かめください。'}` } });
    for (const d of nights) { const c = shopFor(d, 0, 6) || shopFor(d, 4, 6); if (!c) continue; /* 開いているスーパーがなければコンビニ */ const k = Math.max(.1, c.d).toFixed(1); addShop(d, c, 26, () => word('shop', `${n(d)}のお宿に着く前に、${q(c.x)}で夕食や朝食の買い出しはいかがでしょう。お宿から約${k}kmです。`, `${n(d)}のお宿から約${k}kmに、${q(c.x)}がございます。お食事や飲み物は、こちらでそろえられます。`)); break; }
    if (nights.length >= 3) { const d = nights[Math.floor(nights.length / 2)], c = shopFor(d, 2, 8); if (c) addShop(d, c, 25, () => `${n(d)}は、旅の半ばでございます。お宿から約${Math.max(.1, c.d).toFixed(1)}kmの${q(c.x)}で、お洗濯を済ませておかれると、荷物が軽くなります。`); }
    // 入浴
    p.days.filter(d => d.night && d.onsen.length && d.night.spot.kind !== 'hotel' && !d.stops.some(s => s.bath) && d.onsen[0].d <= 8).slice(0, 1).forEach(d => { const o = d.onsen[0], k = Math.max(.1, o.d).toFixed(1); pool.push({ g: '入浴', d, score: 34 - o.d * 1.5, tip: { at: o.x, run: () => pickBath(d.index, { name: o.x.name, lat: o.x.lat, lon: o.x.lon }), show: () => { map.setView([o.x.lat, o.x.lon], Math.max(map.getZoom(), 12), { animate: false }); openBath(o.x, d.night.spot); },
      t: () => `${word('bath', `${n(d)}のお宿から約${k}kmに、${q(o.x)}がございます。お休みの前に、ひと風呂いかがでしょう。`, `${n(d)}の旅の疲れは、お宿から約${k}kmの${q(o.x)}で流されてはいかがでしょう。`, `${n(d)}の夜は、${q(o.x)}で温まってからお休みください。お宿から約${k}kmです。`)}営業時間は、公式サイトでお確かめください。` } }); });
    // よい順に選ぶ。同じ種類、同じ日、すぐ隣が続かないように、選ぶたびに点を引く
    const out = [], left = pool.slice(); while (out.length < 8 && left.length) {
      const pts = c => c.score - out.reduce((a, o) => a + (o.g === c.g ? 7 : 0) + (o.d === c.d ? 2 : 0) + (o.tip.at && c.tip.at && P.km(o.tip.at.lat, o.tip.at.lon, c.tip.at.lat, c.tip.at.lon) < 1 ? 6 : 0), 0), top = left.map(c => ({ c, v: pts(c) })).sort((a, b) => b.v - a.v)[0];
      if (top.v < 12) break; left.splice(left.indexOf(top.c), 1); if (out.filter(o => o.g === top.c.g).length >= ({ イベント: 2, 休憩: 1 }[top.c.g] || 9)) continue; out.push(top.c);
    }
    const said = new Set(), l = out.map(o => ({ ...o.tip, t: o.tip.t(said) })); offers.set(p, { f: fests, mark, l, out });
    nights.filter(d => !stocked(d)).forEach(d => { const g = getShops(...around1(d.night.spot, SHOPKM)); if (g !== true) Promise.resolve(g).then(() => { if (plan === p) drawButler(); }, () => {}); }); return l; // お店の情報は、届いたら足す
  }
  // 旅程の昼食の行へ行き、お店の選択を開く
  function findLunch(d, k) { if (current !== 'plan') tab('plan'); const b = $('planOut').querySelector(`[data-meal="${d.index}-${k}"]`); if (!b) return; for (let x = b.parentElement; x && x !== $('planOut'); x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; b.scrollIntoView({ block: 'center' }); b.click(); }
  const tips = p => advise(p).concat(propose(p));
  /* 旅程がないときの話。空模様、週末のお出かけ日和、週末のイベント、季節の見どころ、日帰りと1泊の行き先、保存した旅の日が近いこと。
     天気は、出発地の位置を送らず、まわりの県庁所在地（下の表）の分をまとめて聞く。行き先は日替わり */
  const CITY = { 北海道: [43.06, 141.35], 青森県: [40.82, 140.74], 岩手県: [39.70, 141.15], 宮城県: [38.27, 140.87], 秋田県: [39.72, 140.10], 山形県: [38.24, 140.36], 福島県: [37.75, 140.47], 茨城県: [36.34, 140.45], 栃木県: [36.57, 139.88], 群馬県: [36.39, 139.06], 埼玉県: [35.86, 139.65], 千葉県: [35.61, 140.12], 東京都: [35.69, 139.69], 神奈川県: [35.45, 139.64], 新潟県: [37.90, 139.02], 富山県: [36.70, 137.21], 石川県: [36.59, 136.63], 福井県: [36.07, 136.22], 山梨県: [35.66, 138.57], 長野県: [36.65, 138.18], 岐阜県: [35.39, 136.72], 静岡県: [34.98, 138.38], 愛知県: [35.18, 136.91], 三重県: [34.73, 136.51], 滋賀県: [35.00, 135.87], 京都府: [35.02, 135.76], 大阪府: [34.69, 135.52], 兵庫県: [34.69, 135.18], 奈良県: [34.69, 135.83], 和歌山県: [34.23, 135.17], 鳥取県: [35.50, 134.24], 島根県: [35.47, 133.05], 岡山県: [34.66, 133.93], 広島県: [34.40, 132.46], 山口県: [34.19, 131.47], 徳島県: [34.07, 134.56], 香川県: [34.34, 134.04], 愛媛県: [33.84, 132.77], 高知県: [33.56, 133.53], 福岡県: [33.61, 130.42], 佐賀県: [33.25, 130.30], 長崎県: [32.74, 129.87], 熊本県: [32.79, 130.74], 大分県: [33.24, 131.61], 宮崎県: [31.91, 131.42], 鹿児島県: [31.56, 130.56], 沖縄県: [26.21, 127.68] };
  const CITIES = Object.entries(CITY).map(([k, [lat, lon]]) => ({ n: k.replace(/[都府県]$/, ''), lat, lon })), nearCity = p => CITIES.reduce((b, c) => { const k = P.km(p.lat, p.lon, c.lat, c.lon); return k < b.k ? { c, k } : b; }, { k: 1e9 }).c;
  let idleOn = false, idleGot = null; const idleBase = () => start || home;
  const idleCities = b => CITIES.filter(c => P.km(b.lat, b.lon, c.lat, c.lon) <= 280).sort((a, c) => P.km(b.lat, b.lon, a.lat, a.lon) - P.km(b.lat, b.lon, c.lat, c.lon)).slice(0, 14);
  // 天気を取ってから出てくる。取れなければ、天気の話を抜く
  async function idleReady() {
    const b = idleBase(); if (!store.butlerOn || plan || waiting || !b) return; const near = nearCity(b), l = idleCities(b); if (!l.includes(near)) l.push(near);
    await getSky(l.map(skyKey).sort()); if (!plan && idleBase() === b) drawButler(); // 並べ替えて、どこが近いかは伝えない
  }
  // 話の土日。土曜は昼までなら今日から、日曜も昼までなら今日だけ
  function idleDays() { const d = new Date(), t = iso(d), w = d.getDay(); return w === 6 ? d.getHours() < 12 ? [t, isoDay(t, 1)] : [isoDay(t, 1)] : w === 0 && d.getHours() < 12 ? [t] : [isoDay(t, 6 - w), isoDay(t, 7 - w)]; }
  const cityMood = (c, date) => { const v = skyDay(c, date); if (!v) return ''; const k = skyText(v)[1]; return /雨|雷|雪/.test(k) ? v.pop == null || v.pop >= 50 ? 'wet' : '' : k === '晴' || k === '半' ? 'fine' : ''; };
  // これから12時間の空模様
  function soonSky(c) {
    const s = sky.get(skyKey(c)), h = s && s.hourly, now = new Date(), i0 = h && h.weather_code ? h.time.indexOf(`${iso(now)}T${String(now.getHours()).padStart(2, '0')}:00`) : -1; if (i0 < 0) return '';
    const l = Array.from({ length: 12 }, (_, i) => ({ code: h.weather_code[i0 + i], pop: (h.precipitation_probability || [])[i0 + i], t: h.temperature_2m[i0 + i], h: now.getHours() + i })).filter(x => x.code != null && Number.isFinite(x.t)); if (l.length < 6) return '';
    const wet = x => x.code >= 51 && (x.pop == null || x.pop >= 40), snow = x => /雪/.test(skyText({ code: x.code })[1]), at = x => `${x.h > 23 ? '明日の' : ''}${x.h % 24}時`, a = l.findIndex(wet), z = a < 0 ? -1 : l.findIndex((x, i) => i > a && !wet(x) && (!l[i + 1] || !wet(l[i + 1]))), lo = Math.round(Math.min(...l.map(x => x.t))), hi = Math.round(Math.max(...l.map(x => x.t)));
    const n = { 晴れ: 0, くもり: 0 }; l.forEach(x => { n[x.code <= 2 ? '晴れ' : 'くもり']++; }); const w = a >= 0 && snow(l[a]) ? '雪' : '雨';
    return `${c.n}のあたりは、${a < 0 ? `この後12時間ほど、雨の心配はなさそうです。空は、おおむね${n.晴れ >= n.くもり ? '晴れ' : 'くもり'}の予報でございます。` : a === 0 ? `${w}の空模様でございます。${z > 0 ? `${at(l[z])}ごろには、やみそうです。` : 'しばらく続きそうですので、足もとにお気をつけください。'}` : `${at(l[a])}ごろから、${w}になりそうです。お出かけでしたら、${w === '雪' ? '道の状況もお確かめください。' : '傘をお持ちください。'}`}気温は${lo === hi ? lo : `${lo}〜${hi}`}℃の見込みです。${lo <= 0 ? '路面の凍結にも、お気をつけください。' : hi >= 33 ? 'お水を、こまめにお取りください。' : ''}　${SKYBY}`;
  }
  function idleTalk() {
    const base = idleBase(); if (!base) return []; const now = new Date(), today = iso(now), days = idleDays(), C = nearCity(base), cs = idleCities(base), mark = JSON.stringify([today, now.getHours(), base.lat, base.lon, skyKey(C), cs.map(c => (sky.get(skyKey(c)) || {}).got || 0), store.plans.map(p => p.id), dests.length]); if (idleGot && idleGot.mark === mark && idleGot.f === fests) return idleGot.l;
    const out = [], rnd = s => codeOf(today + s) % 1000 / 1000, pick = (k, ...l) => l[codeOf(today + k) % l.length], q = s => `「${esc(s.name)}」`, km = s => P.km(base.lat, base.lon, s.lat, s.lon), hm2 = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, far = s => `出発地から直線で約${Math.round(km(s))}km`;
    const label = now.getDay() === 6 ? '明日' : now.getDay() === 0 ? '次の週末' : '今週末', order = l => l.slice().sort((a, b) => ['fine', '', 'wet'].indexOf(cityMood(C, a)) - ['fine', '', 'wet'].indexOf(cityMood(C, b)))[0], good = order(days), later = days.filter(d => d > today), next = (6 - now.getDay() + 7) % 7 || 7, sky2 = later.length ? later : [isoDay(today, next), isoDay(today, next + 1)], sat = days.length > 1 ? days[0] : isoDay(today, next);
    // 保存した旅の日が近い
    store.plans.filter(p => p.req.date >= today && p.req.date <= isoDay(today, 14)).sort((a, b) => a.req.date < b.req.date ? -1 : 1).slice(0, 1).forEach(p => { const n = Math.round((new Date(p.req.date + 'T00:00') - new Date(today + 'T00:00')) / 864e5); out.push({ t: `「${esc(typeof p.name === 'string' && p.name || p.title)}」は、${n ? n === 1 ? '明日' : `あと${n}日` : '本日'}でございます。${n ? n <= 3 ? '充電とお荷物のご用意は、お済みでしょうか。' : pick('soon', '楽しみでございますね。', 'ご準備を、少しずつ始めてまいりましょう。') : 'お気をつけて、いってらっしゃいませ。'}`, act: { label: 'この旅を開く', f: () => loadPlan(p, document.createElement('button')) } }); });
    // 空模様
    const soon = soonSky(C); if (soon) out.push({ t: soon });
    const seen = sky2.map(d => ({ d, v: skyDay(C, d), m: cityMood(C, d) })).filter(x => x.v); if (seen.length) {
      const all = seen.every(x => x.m === 'fine'), bad = seen.every(x => x.m === 'wet'), dry = bad || !seen.some(x => x.m === 'fine') ? cs.filter(c => c !== C && !P.overSea(c, [base]) && sky2.some(d => cityMood(c, d) === 'fine')).slice(0, 2) : [], go = order(sky2), set = seen.some(x => x.m === 'fine') && !dests.length && $('date').value !== go;
      out.push({ t: `${label}の${C.n}は、${seen.map(x => `${seen.length > 1 ? mdw(x.d) + 'が' : ''}${skyText(x.v)[0]}で最高${deg(x.v.max)}`).join('、')}の予報です。${all ? pick('fine', 'お出かけ日和でございます。', '遠出にも、よろしいかと。') : bad ? '屋内の所か、温泉がよろしいかと。' : seen.some(x => x.m === 'fine') ? `お出かけは、${mdw(go)}がよろしいかと。` : ''}${dry.length ? `${dry.map(c => c.n).join('や')}の方面は、晴れ間がありそうです。` : ''}　${SKYBY}`, ...(set ? { act: { label: `出発日を${mdw(go)}に`, stay: true, f: () => { const was = $('date').value; setDate(go); idleDone(`出発日を${mdw(go)}にいたしました。行き先は、お決まりでしょうか。`, () => setDate(was)); } } } : {}) });
    }
    const wx = (s, d) => { const c = nearCity(s), m = cityMood(c, d); return { m, c }; }, sun = (s, d) => { const { m, c } = wx(s, d); return m === 'fine' ? `${c.n}は晴れの予報です。${SKYBY}` : m === 'wet' && roofed(s) ? `雨の予報ですが、屋内ですので安心でございます。${SKYBY}` : m === 'wet' ? `あいにく、雨の予報でございます。${SKYBY}` : ''; };
    const see = s => { map.setView([s.lat, s.lon], Math.max(map.getZoom(), 11), { animate: false }); openSight(s); };
    // イベント
    const evs = fests.map(e => ({ e, d: e.dates.find(d => days.includes(d)) })).filter(x => x.d && km(x.e) <= 120 && !dests.some(d => d.fest && d.fest.id === x.e.id)).map(x => ({ ...x, v: (x.e.dates.length === 1 ? 10 : x.e.dates.length === 2 ? 5 : 0) - km(x.e) * .12 - (x.e.rough ? 4 : 0) - (x.e.time ? 0 : 3) + rnd(x.e.id) * 8 + (wx(x.e, x.d).m === 'wet' ? roofed(x.e) ? 3 : -10 : 0) })).sort((a, b) => b.v - a.v), ev = evs.slice(0, 1).concat(evs.filter(x => x.e.tag !== (evs[0] || { e: {} }).e.tag && P.km(x.e.lat, x.e.lon, evs[0].e.lat, evs[0].e.lon) > 3).slice(0, 1));
    const evTip = ({ e, d }) => ({ at: e, date: d, run: () => festSpot(e), show: () => openFest(e, true), t: `${mdw(d)}に、${esc(e.tag)}のイベント${q(e)}がございます。会場は${esc(e.place)}${e.area && !e.place.includes(e.area) ? `（${esc(e.area)}）` : ''}、${far(e)}です。${e.time ? `時間は${esc(e.time)}。` : '時間は紹介ページでご確認ください。'}${sun(e, d)}` });
    // 行き先。近い順ではなく、知名度・天気・日替わりの運で選ぶ
    const GONE = /^(石山|山科)本願寺|廃寺|寺跡/, ok = (s, d) => { if (GONE.test(s.name)) return false; const h = hoursOn(s, d), r = ruleOf(s), b = BLOOM.find(b => b[0].test(s.name)); return !(h && h[0] < 0) && !(r && ruleNow(r, d).length) && !(b && !inSpan(mmdd(d), [b[1], b[2]])) && !P.overSea(s, [base]) && !dests.some(x => P.km(x.lat, x.lon, s.lat, s.lon) < 1); }, used = [];
    const best = (lo, hi, d, more) => { const l = sights.filter(s => { const k = km(s); return k >= lo && k <= hi && more(s) !== null && !used.some(u => groupOf[u.kind] === groupOf[s.kind] && u.pref === s.pref || P.km(u.lat, u.lon, s.lat, s.lon) < 15); }).map(s => { const { m } = wx(s, d), view = VIEWS.includes(s.kind); return { s, v: Math.min(6, Math.log(s.fame)) * 8 + rnd(s.name) * 18 + more(s) + (m === 'fine' ? view ? 8 : 4 : m === 'wet' ? roofed(s) ? 2 : -14 : 0) }; }).sort((a, b) => b.v - a.v).find(x => ok(x.s, d)); if (l) used.push(l.s); return l && l.s; };
    const sightTip = (s, d, nights, head) => { const h = hoursOn(s, d); return { at: s, date: d, nights, run: () => ({ name: s.name, lat: s.lat, lon: s.lon }), show: () => see(s), t: `${head}${h && h[1] < 1440 ? `開いている時間は、${hm2(h[0])}から${hm2(h[1])}です。` : !h && GATED.includes(s.kind) ? '開いている時間は、公式サイトでお確かめください。' : ''}${sun(s, d)}` }; }, Q = s => `${esc(s.pref)}の${q(s)}（${kindOf(s)}）`;
    const inSeason = s => { const b = BLOOM.find(b => b[0].test(s.name)), k = kindOf(s), m = +good.slice(5, 7); return b ? inSpan(mmdd(good), [b[1], b[2]]) ? 30 : null : '神社 滝 高原 温泉'.split(' ').includes(k) && seasonWord(s, good) ? 0 : (m >= 4 && m <= 6 || m === 10) && VIEWS.includes(s.kind) ? 0 : null; };
    const d1 = best(20, 110, good, () => 0), se = best(15, 150, good, inSeason), n1 = best(130, 290, sat, () => 0), d2 = best(20, 110, good, () => 0);
    const list = [ev[0] && evTip(ev[0]), d1 && sightTip(d1, good, -1, pick('d1', `日帰りでしたら、${Q(d1)}はいかがでしょう。${far(d1)}です。`, `${Q(d1)}まで、日帰りで足をのばすのはいかがでしょう。${far(d1)}です。`)), se && sightTip(se, good, -1, `${pick('se', 'この時季のおすすめは、', '季節の見どころでしたら、')}${Q(se)}でございます。${BLOOM.some(b => b[0].test(se.name)) ? 'ちょうど見頃にあたる時季でございます。' : seasonWord(se, good) || '外を歩くのに、心地よい時季でございます。'}${far(se)}です。`), n1 && sightTip(n1, sat, 1, pick('n1', `1泊でしたら、${Q(n1)}まで行けそうです。${far(n1)}です。`, `車中泊で1泊なさるなら、${Q(n1)}の方面はいかがでしょう。${far(n1)}です。`)), ev[1] && evTip(ev[1]), d2 && sightTip(d2, good, -1, pick('d2', `お近くでしたら、${Q(d2)}もよろしいかと。${far(d2)}です。`, `日帰りの候補に、${Q(d2)}もお加えください。${far(d2)}です。`))].filter(Boolean);
    out.push(...list); if (out.length) { const h = now.getHours(), hi = h < 4 ? '夜分に失礼いたします。' : h < 11 ? 'おはようございます。' : h < 18 ? 'こんにちは。' : 'こんばんは。'; out[0] = { ...out[0], t: hi + out[0].t }; }
    idleGot = { mark, f: fests, l: out }; return out;
  }
  const setDate = v => { $('date').value = v; $('date').dispatchEvent(new Event('change', { bubbles: true })); };
  const idleDone = (t, back, make) => { tipDone = { plan, t, make, back: () => { back(); tipDone = null; drawButler(); } }; Object.assign(bt, { shut: false, gone: false }); drawButler(); };
  // 話に出た所を目的地に入れる。最初の目的地なら、出発日と泊数も話のとおりにする
  function idleAdd(a) {
    const was = { dests: dests.slice(), date: $('date').value, nights: $('nights').value }, first = !dests.length; addDest(a.run()); if (first) { setDate(a.date); if (a.nights) $('nights').value = String(a.nights); }
    idleDone(`かしこまりました。「${esc(a.at.name)}」を目的地に入れました。${first ? `出発日は${mdw(a.date)}${a.nights ? a.nights > 0 ? '、1泊2日' : '、日帰り' : ''}にしてございます。` : ''}よろしければ、旅程をお作りいたします。`, () => { dests = was.dests; if (first) { setDate(was.date); $('nights').value = was.nights; } drawDests(); }, true);
  }
  const talks = () => plan ? tips(plan) : idleTalk();
  // 提案に添える写真。Wikipediaの記事の代表写真（近くにあると分かる記事だけ）、なければ Commons で、近くで撮られて名前の合う1枚を選ぶ。位置だけで選ぶと関係のない建物が写るので、名前の合う物がなければ出さない。イベントは主催者の写真を使えないので、会場の写真にする
  // tipPics: 名前と位置 → 写真。null は見つからなかった物
  const tipPics = new Map(), picKey = s => [s.name, s.place || '', s.lat.toFixed(3), s.lon.toFixed(3)].join('|'); let picFor = null;
  function picNames(s) {
    if (typeof WIKI[aboutKey(s)] === 'string') return [{ n: WIKI[aboutKey(s)], tag: '' }, { n: bare(s.name), tag: '' }];
    if (s.shop >= 0) return []; if (s.kind === 'michi') { const n = s.name.normalize('NFKC'); return [{ n: n.replace(/\s+/g, ''), tag: '' }, { n, tag: '' }]; } // お店の写真は探さない。道の駅は、地名の写真と取り違えないよう、そのままの名前で探す
    const ev = s.place != null, [a, b = ''] = (ev ? s.place : s.name).normalize('NFKC').split(/[(（]/), l = [[bare(a), ev ? '会場' : ''], [b.replace(/[)）].*$/, '').replace(/前$/, ''), ev ? '会場' : '']];
    if (ev) l.unshift([s.name.normalize('NFKC').replace(/^第\d+回\s*/, '').replace(/\s*20\d\d.*$|[(【].*$/g, ''), 'イベント名で見つけた写真']);
    return l.map(([n, tag]) => ({ n: n.trim(), tag })).filter(x => x.n.length > 1 && !/[|#<>[\]{}]/.test(x.n));
  }
  const toPic = (x, tag) => { const i = x.imageinfo[0], m = i.extmetadata || {}; return { src: safeUrl(i.thumburl || i.url), link: safeUrl(i.descriptionurl), by: [tag, plain((m.Artist || {}).value).slice(0, 30) || '作者不明', plain((m.LicenseShortName || {}).value) || 'Commons'].filter(Boolean).join(' / ') }; };
  async function loadTipPics() {
    const p = plan, l = p ? propose(p) : idleTalk(), known = l.map(a => a.at).filter(s => s && s.i >= 0 && s.fame), todo = l.map(a => a.at).filter(s => s && !tipPics.has(picKey(s))); if (known.some(s => !abouts.has(aboutKey(s)))) loadAbouts(known).then(() => { if (plan === p) putPic(); }, e => console.warn('説明', e.message)); if (!todo.length || picFor === l) return; picFor = l;
    const retry = async f => { for (const ms of [0, 1500, 4000]) { await new Promise(r => setTimeout(r, ms)); if (plan !== p) return null; try { return await f(); } catch (e) { console.warn('写真', e.message); } } return null; }, set = (s, v) => { tipPics.set(picKey(s), v); putPic(); };
    const names = [...new Set(todo.flatMap(s => picNames(s).map(x => x.n)))].slice(0, 50), lead = names.length && await retry(async () => {
      const j = await (await fetch('https://ja.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', origin: '*', redirects: 1, titles: names.join('|'), prop: 'pageimages|coordinates', piprop: 'name', pilicense: 'free', pilimit: 50, colimit: 'max' }))).json(); if (j.error) throw new Error(j.error.info);
      const q = j.query || {}, to = new Map([...(q.normalized || []), ...(q.redirects || [])].map(r => [r.from, r.tofragment ? '' : r.to])), pages = new Map(Object.values(q.pages || {}).map(x => [x.title, x])); return n => { for (let i = 0; i < 3 && to.has(n); i++) n = to.get(n); return pages.get(n); };
    });
    const found = new Map(); if (lead) todo.forEach(s => { for (const x of picNames(s)) { const g = lead(x.n), c = g && g.pageimage && g.coordinates && g.coordinates[0]; if (c && P.km(s.lat, s.lon, c.lat, c.lon) < 10) { found.set(s, { file: 'File:' + g.pageimage.replace(/_/g, ' '), tag: x.tag }); break; } } });
    const pics = found.size ? await retry(() => commons({ titles: [...new Set([...found.values()].map(x => x.file))].join('|') })) : []; if (plan !== p) return;
    const rest = todo.filter(s => { const f = found.get(s), x = f && (pics || []).find(x => x.title === f.file); if (x) set(s, toPic(x, f.tag)); return !x; });
    for (const s of rest) { // 代表写真のない所は、1件ずつ探す
      const la = s.lat.toFixed(3), lo = s.lon.toFixed(3); let hit = null, ok = true;
      for (const x of picNames(s)) { const r = await retry(() => commons({ generator: 'search', gsrnamespace: 6, gsrlimit: 5, gsrsearch: `nearcoord:3km,${la},${lo} "${x.n}"` })); if (plan !== p) return; if (!r) { ok = false; break; } if (r[0]) { hit = toPic(r[0], x.tag); break; } }
      if (hit || ok) set(s, hit);
    }
  }
  // いま話している提案の写真を、吹き出しに入れる
  function putPic() {
    const t = $('butler').querySelector('.btxt'), a = !tipDone && talks()[tipNo], ab = a && a.run && a.at.i >= 0 && abouts.get(aboutKey(a.at)); if (t && ab && !t.querySelector('.about')) t.insertAdjacentHTML('beforeend', `<div class="about">${esc(ab.short)}${aboutBy(ab)}</div>`); const k = a && a.run && picKey(a.at), v = k && tipPics.get(k); if (!t || !v || t.querySelector('.bpic')) return;
    t.insertAdjacentHTML('afterbegin', `<figure class="bpic"><a href="${esc(v.link)}" target="_blank" rel="noopener"><img src="${esc(v.src)}" alt="${esc(a.at.place || a.at.name)}の写真"></a><figcaption>${esc(v.by)}</figcaption></figure>`); t.querySelector('.bpic img').onerror = () => { tipPics.set(k, null); t.querySelector('.bpic')?.remove(); };
  }
  // 執事は地図の右下に立つ。出るのは、旅程（日付・出発時間・行き先・宿）が前に見せたものから変わったときだけ
  // sig: いまの旅程、shut: 吹き出しを閉じた、gone: 歩いて去った（または変化がなく出なかった）、calm: 何もなく、去る前の一言
  const bt = { sig: null, shut: false, gone: false, calm: false, timer: 0, wait: 0, auto: false, called: false, ring: false, hello: false }, BSEEN = 'carcam.butler'; let butlerSeen = null; try { butlerSeen = localStorage.getItem(BSEEN); } catch (e) { /* 控えなし */ }
  const butlerSig = p => JSON.stringify([p.req.date, p.req.departMin, p.req.round].concat([p.days[0].from, ...p.days.flatMap(d => d.stops.filter(s => s.role === 'dest' || s.role === 'night'))].map(s => s.lat.toFixed(4) + ',' + s.lon.toFixed(4))));
  const butlerPic = (who, pose) => { const f = who === 'b' ? 'b' + pose : who; return `<img src="icon/butler-${f}.webp" alt="">`.repeat(who === 'b' ? 1 : 3) + `<i class="lid" style="background-image:url(icon/butler-${f}-e.webp)"></i>`; }; // lid は目を閉じた絵。瞬きのときだけ重ねる
  function drawButler() {
    const box = $('butler'), who = store.butler; document.querySelectorAll('#butlerSet input').forEach(x => { x.checked = x.value === who; });
    if (!store.butlerOn || !plan && !bt.called && !(idleOn && !waiting && talks().length)) { clearTimeout(bt.timer); Object.assign(bt, { sig: null, gone: false, calm: false }); box.innerHTML = ''; return; }
    if (tipDone && tipDone.plan !== plan) tipDone = null; const sig = plan ? butlerSig(plan) : 'idle';
    if (sig !== bt.sig) { clearTimeout(bt.timer); Object.assign(bt, { sig, shut: !!window.PHONE && !bt.ring, gone: sig === butlerSeen, calm: false, hello: bt.ring, ring: false }); tipNo = 0; if (bt.gone || box.querySelector('.walk')) box.innerHTML = ''; } // スマホは地図が狭いので、はじめは件数だけを出し、押すと話す
    if (bt.gone) return; if (plan && butlerSeen !== sig) { butlerSeen = sig; try { localStorage.setItem(BSEEN, sig); } catch (e) { /* 閉じるまで有効 */ } }
    const w = plan ? advise(plan) : [], l = talks(), warn = !!plan && !!$('planOut').querySelector('.warn'); tipNo = l.length ? tipNo % l.length : 0; const a = l[tipNo], done = tipDone, calm = !done && !a && !warn;
    if (calm && bt.calm) return; clearTimeout(bt.timer); bt.calm = calm; if (calm) bt.shut = false;
    const text = (bt.hello && !done ? 'お呼びでございますか。' : '') + (done ? done.t : a ? bt.hello ? a.t.replace(/^こんにちは。/, '') : a.t : !plan ? 'ただいまお伝えできることがございません。行き先をお決めになりましたら、旅程に沿ってご案内いたします。' : warn ? 'わたくしからの助言はございません。旅程の中の注意書きを、ご出発の前にご確認ください。' : voice(plan)('calm', '気になる所は見当たりません。どうぞよい旅を。', '申し分のない旅程でございます。いってらっしゃいませ。', '準備は整っております。お気をつけてお出かけください。')), kind = tipNo < w.length ? '助言' : '提案';
    // 「次へ」のボタンは置かず、吹き出しを押すと次の話へ進む（本人の希望）。隅の小さな文字は、いま何件目かの目安
    const more = t => `<span class="bnext" role="button" tabindex="0" aria-label="次のコメントへ（${t}）">${t}</span>`, btn = done ? (done.make ? '<button type="button" class="primary" data-butler="make">旅程を作成</button>' : '') + (done.note ? '' : '<button type="button" data-butler="undo">元に戻す</button>') + (l.length ? more(done.note ? '戻る' : 'ほかの提案') : '') : a ? (a.run ? '<button type="button" class="primary" data-butler="add">' + (!plan ? '目的地にする' : window.PHONE ? '追加' : '旅程に入れる') + '</button><button type="button" data-butler="show">' + (window.PHONE ? '地図' : '地図で見る') + '</button>' : a.act ? `<button type="button" class="primary" data-butler="act">${a.act.label}</button>` : a.fix ? `<button type="button" class="primary" data-butler="fix">${a.fix.label}</button>` : a.go ? '<button type="button" class="primary" data-butler="go">地図で見る</button>' : '') + (l.length > 1 ? more(`${tipNo + 1}/${l.length}`) : '') : '', page = done ? l.length > 0 : l.length > 1;
    const fresh = !box.firstChild, pose = bt.shut ? 1 : done ? 2 : a && (a.run || a.act) ? 3 : 1;
    box.innerHTML = `<div class="bman ${bt.shut ? 'shut' : ''} ${fresh ? 'come' : ''}"><button type="button" class="bface" data-butler="talk" aria-expanded="${!bt.shut}" aria-label="執事の${kind}">${butlerPic(who, pose)}${l.length ? `<i class="bnum">${l.length}</i>` : ''}</button><div class="bsay"${page ? ' data-butler="next" title="押すと次のコメントへ"' : ''}><div class="btxt ${bt.auto ? 'turn' : ''}"><p ${bt.auto ? '' : 'role="status"'}>${text}</p></div>${btn ? `<div class="bact">${btn}</div>` : ''}${calm ? '' : '<button type="button" class="bclose" data-butler="close" aria-label="執事を下がらせる" title="執事を下がらせる">×</button>'}</div></div>`;
    bt.wait = 0; bt.auto = false; if (!bt.shut) { putPic(); loadTipPics(); } placeButler(); if (calm) bt.timer = setTimeout(butlerLeave, 4500);
  }
  // 読み終わるころに、次の話へ進む。長い文ほど長く待つ。マウスを乗せている間、キーボードで選んでいる間、ほかの物を開いている間は進まない
  setInterval(() => {
    const box = $('butler'), t = box.querySelector('.btxt p'); if (!t || document.hidden || bt.shut || bt.gone || bt.calm || tipDone || $('go').disabled) return;
    if (box.querySelector('.bsay:hover, .bface:hover, :focus-visible') && !matchMedia('(hover: none)').matches || document.querySelector('dialog[open], #map .leaflet-popup') || talks().length < 2) { bt.wait = 0; return; }
    if (++bt.wait >= 10 + (t.textContent.length + (t.parentElement.querySelector('.about') || { textContent: '' }).textContent.length) / 6) { tipNo++; if (!plan && tipNo >= talks().length) { tipNo = 0; bt.shut = true; } /* 旅程がないときは、ひととおり話したら黙って控える */ bt.auto = true; bt.hello = false; drawButler(); }
  }, 1000);
  ['pointerdown', 'wheel', 'touchmove'].forEach(k => $('butler').addEventListener(k, () => { bt.wait = 0; }, { passive: true })); // さわっている間は待つ
  // 瞬き。2〜7秒おきに不定期で、ときどき2回続ける
  (function blink(again) {
    setTimeout(() => {
      const f = $('butler').querySelector('.bface'); if (f && !document.hidden) { f.classList.add('blink'); setTimeout(() => f.classList.remove('blink'), 140); }
      blink(!again && Math.random() < .2);
    }, again ? 320 : 2000 + Math.random() * 5000);
  })();
  // 吹き出しを消し、地図の右端の外へ歩いて消える
  function butlerLeave() {
    const box = $('butler'), man = box.querySelector('.bman'); if (!man) return; clearTimeout(bt.timer); Object.assign(bt, { gone: true, called: false, hello: false }); tipDone = null; const back = man.contains(document.activeElement) && document.activeElement.matches(':focus-visible'), end = () => { box.innerHTML = ''; bt.timer = 0; if (back && document.activeElement === document.body) $('bell').focus({ preventScroll: true }); };
    if (man.contains(document.activeElement)) document.activeElement.blur();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { man.style.transition = 'opacity .6s'; man.style.opacity = 0; bt.timer = setTimeout(end, 700); return; }
    if (store.butler === 'b') man.querySelector('.bface').innerHTML = butlerPic('b', 2); const far = box.getBoundingClientRect().right - man.querySelector('.bface').getBoundingClientRect().left + 12, ms = Math.max(2400, far * 24); man.classList.remove('come'); man.classList.add('walk'); man.style.transition = `transform ${ms}ms linear .4s`; man.getBoundingClientRect(); man.style.transform = `translateX(${far}px)`; bt.timer = setTimeout(end, ms + 500);
  }
  // 地図の著作権の表示と縮尺を隠さない高さに立たせる
  function placeButler() {
    const box = $('butler'), w = $('mapWrap').getBoundingClientRect(), tops = ['.leaflet-control-attribution', '.leaflet-control-scale'].map(q => $('map').querySelector(q)).filter(Boolean).map(x => x.getBoundingClientRect()).filter(r => r.height).map(r => r.top);
    const low = Math.min($('map').getBoundingClientRect().bottom, ...tops) - w.top - 4; box.style.height = Math.max(0, low) + 'px'; box.style.setProperty('--room', Math.max(90, low - (window.PHONE ? 16 : 90)) + 'px'); box.classList.toggle('tiny', low < 150);
    // 呼び鈴は虫めがねと同じ大きさで、同じ右端にそろえる（本人の希望）。地図が低くて＋−に重なるときは、その左に置く
    const bell = $('bell'), zoom = $('map').querySelector('.leaflet-control-zoom'), z = zoom && zoom.getBoundingClientRect(), size = parseFloat(getComputedStyle(bell).height) || 42, top = low - size - 6; bell.hidden = low < 150; bell.style.top = top + 'px'; bell.classList.toggle('aside', !!(z && z.height && z.right > w.right - 60 && z.bottom - w.top > top - 6));
  }
  new ResizeObserver(placeButler).observe($('map')); { const c = $('map').querySelector('.leaflet-control-attribution'); if (c) new ResizeObserver(placeButler).observe(c); }
  // 場所の吹き出しと重なるときは、閉じるまで隠れる
  map.on('popupopen', e => setTimeout(() => { const p = e.popup.getElement(), m = $('butler').querySelector('.bman'); if (!p || !p.isConnected) return; const a = p.getBoundingClientRect(), hit = [...(m ? m.children : [$('bell')])].some(x => { const r = x.getBoundingClientRect(); return r.width && a.left < r.right && a.right > r.left && a.top < r.bottom && a.bottom > r.top; }); $('butler').classList.toggle('duck', hit); $('bell').classList.toggle('duck', hit); }, 350));
  map.on('popupclose', () => ['butler', 'bell'].forEach(i => $(i).classList.remove('duck')));
  map.on('dragstart', () => { if (window.PHONE && !bt.shut && !bt.calm && !bt.gone && $('butler').firstChild) { bt.shut = true; drawButler(); } }); // スマホは地図が狭いので、地図を動かしたら吹き出しを閉じる
  // 直す前の状態を控えてから、目的地の順番・出発時間・泊数のどれかを変えて作り直す
  async function butlerFix(f) {
    if (busyPlan()) return; const was = { plan, dests: dests.slice(), nights: $('nights').value, depart: $('depart').value, meals: { ...meals }, apart: new Set(apart), eats: new Map(eats), ways: new Map(ways), no: tipNo };
    const back = () => { ({ meals, apart, eats, ways } = was); dests = was.dests; $('nights').value = was.nights; $('depart').value = was.depart; tipNo = was.no; drawMore(); drawDests(); };
    if (f.i != null) dests.splice(f.i - 1, 0, dests.splice(f.i, 1)[0]); if (f.t != null) $('depart').value = String(Math.floor(f.t / 60)).padStart(2, '0') + ':' + String(f.t % 60).padStart(2, '0'); if (f.nights) $('nights').value = String(f.nights);
    drawMore(); drawDests(); await makePlan(true); if (busyPlan()) return; if (plan === was.plan) { const m = $('planMsg').textContent; if (dests.length === was.dests.length) back(); if (m) { tipDone = { plan, t: `申し訳ございません。まだ直せておりません。${esc(m)}`, note: true }; bt.shut = false; drawButler(); } return; }
    let t = 'かしこまりました。';
    if (f.see) { let hit; plan.days.forEach(d => d.events.forEach(e => { if (!hit && e.type === 'dest' && samePt(e.stop, f.see)) hit = { e, set: sunsetOf(e.stop, isoDay(plan.req.date, d.off)) }; })); if (hit) t += `「${esc(shortName(f.see.name))}」には${clock(hit.e.clock)}に着く見込みです。日の入りは${clock(hit.set)}ごろで${hit.e.clock > hit.set ? '、まだ間に合いません' : 'ございます'}。`; }
    else if (f.nights) t += `${plan.days.filter(d => d.night).length}泊にいたしました。1日の運転は、長い日で${dur(Math.max(...plan.days.map(d => d.min)))}でございます。`;
    else if (f.night != null) { const d = plan.days.find(x => x.off === f.night && x.night); if (d) t += `お宿には${clock(d.arriveClock - d.ship * 1440)}に着く見込みです。`; }
    if (f.after) tipSwap.add(f.after); tipDone = { plan, t, back: () => { tipSwap.delete(f.after); back(); showPlan(was.plan, true); } }; Object.assign(bt, { shut: false, gone: false }); tipNo = 0; drawButler();
  }
  // 提案の場所を旅程に入れ、着く時刻と走行距離の変わり方を伝える
  async function butlerAdd(a) {
    if (busyPlan()) return; if (!sameDests()) return say('目的地が変わっています。先に「旅程を作成」を押してください。'); const was = { plan, dests: dests.slice(), nights: $('nights').value };
    await a.run(); if (busyPlan() || plan === was.plan) return; let hit = null; plan.days.forEach(d => d.events.forEach(e => { if (!hit && e.type === 'dest' && samePt(e.stop, a.at)) hit = { e, d }; }));
    const k = Math.round(plan.km - was.plan.km), ask = hit && /class="ask">([^<]+)/.exec(festNote(hit.e, hit.d) + openNote(hit.e, hit.d)), t = `${voice(plan)('ok' + a.at.name, 'かしこまりました。', '承知いたしました。', 'よいお選びでございます。')}「${esc(a.at.name)}」を${hit && plan.days.length > 1 ? `${hit.d.off + 1}日目に` : '旅程に'}入れました。${hit ? `${clock(hit.e.clock)}に着く見込みで、` : ''}走行は${Math.abs(k) < 1 ? 'ほとんど変わりません' : `約${Math.abs(k)}km${k > 0 ? '増えます' : '減ります'}`}。${ask ? `ただし、${ask[1]}。` : ''}`;
    tipDone = { plan, t, back: () => { dests = was.dests; $('nights').value = was.nights; drawMore(); drawDests(); showPlan(was.plan, true); } }; Object.assign(bt, { shut: false, gone: false }); tipNo = 0; drawButler();
  }
  $('butler').addEventListener('click', e => {
    const b = e.target.closest('a, [data-butler]'); if (!b || b.matches('a') || bt.gone) return; const k = b.dataset.butler, a = talks()[tipNo]; if (k === 'next' && String(getSelection())) return; // 文字を選んだときは進めない
    if (k === 'close') { store.butlerOn = false; save(); return butlerLeave(); } /* 下がらせたら、次に鈴を鳴らすまで出てこない（本人が選んだ形） */ if (k === 'talk' && bt.calm) return butlerLeave();
    if (k === 'talk') { bt.shut = !bt.shut; drawButler(); } else if (k === 'next') { if (tipDone) tipDone = null; else tipNo++; bt.hello = false; drawButler(); } else if (k === 'undo' && tipDone) tipDone.back(); else if (k === 'make') { bt.shut = true; tipDone = null; drawButler(); return $('planForm').requestSubmit(); }
    else if (k === 'go' && a && a.go) { map.setView([a.go.lat, a.go.lon], Math.max(map.getZoom(), 12), { animate: false }); return openEv(a.go); } else if (k === 'act' && a && a.act) { if (a.act.stay) return a.act.f(); bt.shut = true; drawButler(); return a.act.f(); } else if (k === 'show' && a && a.show) return a.show(); else if (k === 'fix' && a && a.fix) return void butlerFix(a.fix); else if (k === 'add' && a && a.run) return void (plan ? butlerAdd(a) : idleAdd(a));
    const n = $('butler').querySelector(k === 'next' ? '.bnext' : `[data-butler="${k}"]`), m = n && n.offsetParent ? n : $('butler').querySelector('.bface'); if (m) m.focus({ preventScroll: true });
  });
  $('butler').addEventListener('keydown', e => { if (e.target.matches('.bnext') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); } });
  $('butlerSet').addEventListener('change', e => { store.butler = e.target.value; save(); drawButler(); });
  // 呼び鈴。執事がいない間だけ、立つ場所に置く。鳴らすと、旅程が同じでも出てきて話す
  $('bell').onclick = async () => {
    const b = $('bell'), nap = ms => new Promise(r => setTimeout(r, ms)); if (b.classList.contains('ring')) return; const key = b.matches(':focus-visible'); b.classList.add('ring'); store.butlerOn = true; save(); butlerSeen = null;
    await nap(450); Object.assign(bt, { sig: null, gone: false, calm: false, ring: true });
    await Promise.race([idleReady().catch(() => {}), nap(3000)]); b.classList.remove('ring');
    if (!$('butler').querySelector('.bman')) { bt.called = true; drawButler(); } else if (bt.shut) { bt.shut = false; bt.hello = true; drawButler(); } const f = $('butler').querySelector('.bface'); if (key && f) f.focus({ preventScroll: true });
  };
  drawButler();
  // 復路のうち、往路と同じ道（約60m以内）を通る所を分ける。同じ道は往路の線の上に破線で重ね、両方の色が見えるようにする
  function splitBack(out, back) {
    const C = .0006, key = (a, b) => a + ',' + b, cells = new Set(), fine = (l, step) => l.flatMap((p, i) => { if (!i) return [p]; const q = l[i - 1], n = Math.min(4000, Math.ceil(P.km(q[0], q[1], p[0], p[1]) / step)) || 1; return Array.from({ length: n }, (_, k) => [q[0] + (p[0] - q[0]) * (k + 1) / n, q[1] + (p[1] - q[1]) * (k + 1) / n]); });
    fine(out, .04).forEach(p => { const a = Math.floor(p[0] / C), b = Math.floor(p[1] / C); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add(key(a + i, b + j)); });
    const runs = []; fine(back, .1).forEach(p => { const same = cells.has(key(Math.floor(p[0] / C), Math.floor(p[1] / C))), r = runs[runs.length - 1]; if (r && r.same === same) r.l.push(p); else runs.push({ same, l: r ? [r.l[r.l.length - 1], p] : [p] }); });
    // 交差点などの短い切れ目は、前の続きとみる
    const long = r => r.l.length > 6, res = []; runs.forEach((r, i) => { const e = res[res.length - 1]; if (e && (e.same === r.same || (!long(r) && i < runs.length))) e.l.push(...r.l.slice(1)); else res.push({ same: r.same, l: r.l.slice() }); });
    return res;
  }
  function drawPlan(fit) {
    planLayer.clearLayers(); if (fit) mealAim.clear(); if (rangeNow) hideRange(); map.closePopup(); drawSights();
    const all = L.latLngBounds([]), pin = (p, txt, c, flag, title) => L.marker([p.lat, p.lon], { title, zIndexOffset: txt[0] === '泊' ? 1000 : 0, icon: L.divIcon({ className: '', html: `<div class="daylabel ${flag ? 'flag' : ''}" style="--dc:${c};width:28px;height:28px">${txt}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(planLayer);
    const place = (m, p) => m.on('click', () => { if (!fillArmed(p)) openPlace(p); });
    plan.days.forEach(d => {
      const c = DAYC[d.index % DAYC.length], lineOf = legs => legs.flatMap(l => l.path || l.pts.map(p => [p.lat, p.lon])), line = lineOf(d.legs), turn = turnOf(d), out = turn ? lineOf(d.legs.slice(0, turn.leg)) : line;
      const back = turn ? splitBack(out, lineOf(d.legs.slice(turn.leg))) : [], draw = (l, o) => L.polyline(l, { interactive: false, ...o }).addTo(planLayer), edge = { color: '#fff', weight: 8, opacity: .9 };
      draw(out, edge); back.forEach(r => { if (!r.same) draw(r.l, edge); });
      draw(out, { color: c, weight: 4.5 }); back.forEach(r => draw(r.l, { color: BACKC, weight: 4.5, ...(r.same ? { dashArray: '12 12', lineCap: 'butt' } : {}) }));
      line.forEach(p => all.extend(p));
    });
    // 入浴先から宿までの道は青。行きや翌日と同じ道でも見えるように、いちばん上に引く
    plan.days.forEach(d => {
      const k = d.night ? d.stops.findIndex(s => s.role === 'dest' && s.bath) : -1; if (k < 0) return;
      const l = d.legs.slice(k + 1).flatMap(x => x.path || x.pts.map(p => [p.lat, p.lon])); [{ color: '#fff', weight: 9, opacity: .9 }, { color: BATHC, weight: 5 }].forEach(o => L.polyline(l, { interactive: false, ...o }).addTo(planLayer));
    });
    plan.days.forEach(d => {
      const c = DAYC[d.index % DAYC.length];
      d.stops.forEach(s => { if (s.role === 'dest' && s.bath) place(pin(s, '♨\uFE0E', color('bath'), true, s.name), s); }); // 目的地と経由地は drawPicks が番号で出す
      d.charges.forEach(x => pin(x.station || x.pos, '電', color('ev'), true, x.station ? x.station.name : '充電が必要な付近').on('click', () => { if (!fillArmed(x.station || x.pos)) openCharge(x); }));
      if (d.night) pin(d.night.spot, '泊' + (d.index + 1), c, false, d.night.spot.name).on('click', () => { if (!fillArmed(d.night.spot)) openSpot(d.night.spot); });
    });
    if (fit && all.isValid()) map.fitBounds(all, { padding: [40, 40] });
    drawPlanSpots();
  }
  async function doSwap(night, id) {
    const s = byId.get(id); if (!plan || !s) return;
    if (plan.chosen.some((c, i) => i !== night && c.spot.id === id)) { say('その場所は、ほかの夜の宿に選ばれています。'); return; }
    const my = ++busy, pos = $('panel').scrollTop; $('go').disabled = true; say('');
    try {
      // 前の宿の近くで選んだ入浴場所は、新しい宿から遠ければ外す
      const k = sameDests() ? bathSlot(night).cur : -1, gone = k >= 0 && P.km(dests[k].lat, dests[k].lon, s.lat, s.lon) > P.bathKm(s, data) ? dests[k] : null; let from = plan;
      if (gone) from = await P.revise(plan, { ...plan.req, dests: plan.req.dests.filter((d, i) => i !== k) }, data, plan.chosen.map(c => c.leg > k ? c.leg - 1 : c.leg));
      if (from.error) return say(from.error);
      const p = await P.swap(from, night, s, data); if (my === busy) { if (gone) { dests.splice(k, 1); drawDests(); } showPlan(p, false); if (gone) say(`新しい宿から遠いため、「${gone.name}」を旅程から外しました。`); tab('plan'); $('panel').scrollTop = pos; } }
    catch (e) { console.error(e); say('宿を変更できませんでした。もう一度お試しください。'); }
    finally { if (my === busy) { $('go').disabled = false; $('go').textContent = '旅程を作成'; } }
  }

  /* ---- 選んだ都道府県の境目 ---- */
  map.createPane('border').style.zIndex = 390; map.getPane('border').style.pointerEvents = 'none';
  const borderLayer = L.layerGroup().addTo(map), borderSvg = L.svg({ pane: 'border' }); let borderLoad = null;
  // 境目のデータは、初めて県を選んだときに読み込む
  const loadBorders = () => borderLoad = borderLoad || new Promise((ok, ng) => { const s = document.createElement('script'); s.src = 'data/borders.js'; s.onload = ok; s.onerror = () => { borderLoad = null; s.remove(); ng(new Error('県境を読み込めません')); }; document.head.append(s); });
  async function drawBorder() {
    const pf = current === 'plan' ? $('pref').value : ''; borderLayer.clearLayers(); if (!pf) return;
    try { await loadBorders(); } catch (e) { console.warn(e); return; }
    if (current !== 'plan' || $('pref').value !== pf) return; borderLayer.clearLayers();
    const rings = (window.BORDERS[pf] || []).map(f => { const l = []; let a = 0, b = 0; for (let i = 0; i < f.length; i += 2) l.push([(a += f[i]) / 1e4, (b += f[i + 1]) / 1e4]); return l; });
    const o = { pane: 'border', renderer: borderSvg, interactive: false, lineJoin: 'round' };
    L.polyline(rings, { ...o, color: '#fff', weight: 7, opacity: .85 }).addTo(borderLayer);
    L.polyline(rings, { ...o, color: '#d6281f', weight: 3, attribution: '県境: 国土数値情報（行政区域データ）を加工' }).addTo(borderLayer);
  }

  /* ---- 探す ---- */
  const FIRST = 10, NEXT = 20; let limit = FIRST; // 一覧は上位10件だけ出し、あとは「さらに表示」で足す（本人の希望）
  const prefs = [...new Set(base.map(s => s.pref))];
  const order = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');
  $('pref').innerHTML = '<option value="">全国</option>' + order.filter(p => prefs.includes(p)).map(p => `<option>${p}</option>`).join('');
  // 駐車場と充電器の欄は index.html にあるものを、描き直すたびに観光名所の後ろへ戻す
  const evBox = $('evBox'), parkBox = $('parkBox'), listBox = $('listBox'), favBox = $('favBox'), drawEv = () => { evCount(); if (evBox.querySelector('.fall')) drawFold(evBox); const on = EVS.concat('evac').some(k => evIn(k).checked); on ? evLayer.addTo(map) : evLayer.remove(); drawEvMarks(); $('evNote').hidden = !on; drawPark(); drawShops(); };
  const drawFindKinds = () => { const on = checkedIn('findKinds'); evBox.remove(); parkBox.remove(); $('findKinds').innerHTML = festKinds(on) + `<fieldset class="fgroup gsee"><legend>観光名所</legend><div class="checks">${kindChecks(SEES, on)}</div></fieldset>`; $('findKinds').append(parkBox, evBox); addFolds(); };
  // 種類の欄は、見出しを押すとたためる。たたんでいる間は、選んだものを見出しの横に出す。最初は泊まる場所だけを開く
  const FOLD = 'carcam.fold2'; let shutSets = ['充電器', '駐車場', '観光名所', '週末イベント']; try { const l = JSON.parse(localStorage.getItem(FOLD)); if (Array.isArray(l)) shutSets = l.map(x => x === '週末の' + 'イベント' ? '週末イベント' : x); /* 前の帯の名前 */ } catch (e) { /* 最初の状態で始める */ }
  const foldSets = () => [...document.querySelectorAll('#panel .fgroup')];
  const favSpots = () => { const f = new Set(store.favs); return data.spots.concat(places, parks).filter(s => f.has(s.id)).concat(fests.filter(e => f.has('e:' + e.id))); };
  let listN = 0; // 一覧の件数。帯の右端にいつも出す
  // 帯の右に出す件数。選んだ内容は出さない（本人の希望）
  const bandText = fs => fs === listBox ? listN.toLocaleString() + '件' : fs === favBox ? favSpots().length + store.plans.length + '件' : '';
  const drawFold = fs => { const a = fs.querySelector('.fall'); if (a) { const on = allOn(fs); a.hidden = !allOf(fs).length; a.setAttribute('aria-pressed', String(on)); a.title = on ? 'すべて外す' : 'すべて選ぶ'; a.setAttribute('aria-label', fs.querySelector('.fold').dataset.fold + 'を' + a.title); } const b = fs.querySelector('.fold'), shut = fs === favBox ? !$('favOnly').checked : shutSets.includes(b.dataset.fold); fs.classList.toggle('shut', shut); b.setAttribute('aria-expanded', String(!shut)); b.querySelector('span').textContent = bandText(fs); if (fs.matches('.gfest')) b.querySelector('small').textContent = festInfo && festInfo.at ? `最終更新日：${+festInfo.at.slice(5, 7)}/${+festInfo.at.slice(8, 10)}` : ''; }; // イベントの帯には、情報の更新日をいつも出す
  const setFold = (fs, shut) => { const k = fs.querySelector('.fold').dataset.fold; shutSets = shutSets.filter(x => x !== k); if (shut) shutSets.push(k); drawFold(fs); try { localStorage.setItem(FOLD, JSON.stringify(shutSets)); } catch (e) { /* 次回は最初の状態になるだけ */ } };
  function addFolds() { foldSets().forEach(fs => { const g = fs.querySelector('legend'); if (!g.querySelector('.fold')) { const n = g.textContent.trim(); g.innerHTML = `<button type="button" class="fold" data-fold="${n}"><i aria-hidden="true"></i>${(k => k ? line(FOLDPIC[k]) : '')(Object.keys(FOLDPIC).find(k => fs.classList.contains(k)))}<b>${n}</b><span></span>${fs.matches('.gfest') ? '<small></small>' : ''}</button>${fs.matches('.gstay, .gsee, .gfest, .gpark, .gev') ? ALLBTN : ''}`; } drawFold(fs); }); }
  $('panel').addEventListener('click', e => { const b = e.target.closest('.fold'); if (!b) return; const fs = b.closest('fieldset'); if (fs === favBox) { $('favOnly').checked = !$('favOnly').checked; $('favOnly').onchange(); } else holdFold(fs, b); });
  // たたむと下が短くなって画面が動くので、押した帯がその場に留まるだけの余白を下に足す。余白は、上へ動かした分だけ減らす
  const roomBox = $('findPart'), room = () => parseFloat(roomBox.style.paddingBottom) || 0;
  function holdFold(fs, b) {
    const p = $('panel'), y = b.getBoundingClientRect().top, off = () => b.getBoundingClientRect().top - y;
    setFold(fs, b.getAttribute('aria-expanded') === 'true'); p.scrollTop += off();
    if (off() > 1) { roomBox.style.paddingBottom = room() + Math.ceil(off()) + 'px'; p.scrollTop += off(); }
  }
  $('panel').addEventListener('scroll', () => { const r = room(), p = $('panel'); if (r) { const spare = Math.floor(p.scrollHeight - p.scrollTop - p.clientHeight); if (spare > 0) roomBox.style.paddingBottom = Math.max(0, r - spare) + 'px'; } });
  // 何も選ばずに「旅程を作成」を押したときは、選べるように開く
  $('planForm').addEventListener('submit', () => { if (!$('stayBox').querySelector('input:checked')) setFold($('stayBox'), false); });
  // 週末イベントの県。空はすべて。「都道府県」の欄とは、あとから選んだ方を使う
  let festPref = '';
  const FESTPREFS = ['奈良県', '京都府', '大阪府', '滋賀県', '和歌山県', '三重県']; // 情報がまだない県も、タブはいつも出す（本人の希望）
  const TAGPIC = { 行事: '<path d="M4 5c5 1.5 11 1.5 16 0M6 9.5h12M8 6v14M16 6v14"/>', 展覧会: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="m4 16 5-5 4 4 3-2.5 4 3.5"/><circle cx="15.5" cy="9" r="1.2"/>', 夜: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>', 自然: '<path d="M5 19c0-9 5-14 15-14 0 10-5 14-12 14M5 20c2-5 5-8 9-9.5"/>', 体験: '<path d="M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3"/>', グルメ: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1-4 4-4 7.5V13h4"/>', その他: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>' };
  // 県のタブは横に流す（本人の希望）。続きがある側の端をぼかし、選んだタブは見える所へ寄せる
  const tabEdge = () => { const t = $('festTabs'); if (!t) return; t.classList.toggle('l', t.scrollLeft > 2); t.classList.toggle('r', t.scrollLeft + t.clientWidth < t.scrollWidth - 2); };
  const tabSeen = () => { const t = $('festTabs'), b = t && t.querySelector('[aria-pressed=true]'); if (b && t.clientWidth) { const l = b.offsetLeft - t.offsetLeft, g = 24; if (l < t.scrollLeft + g) t.scrollLeft = l - g; else if (l + b.offsetWidth > t.scrollLeft + t.clientWidth - g) t.scrollLeft = l + b.offsetWidth - t.clientWidth + g; } tabEdge(); };
  const tabFirst = () => { const t = $('festTabs'); if (t && t.clientWidth && !t.seen) { t.seen = true; tabSeen(); } else tabEdge(); }; // 寄せるのは最初に見えたときだけ。手で動かした位置は変えない
  const drawFestTabs = () => document.querySelectorAll('#festTabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fp === festPref))) || tabSeen();
  // 何も選んでいないときと、選んだ県に情報がないときの案内
  const festHint = () => { const h = $('festHint'); if (!h) return; const now = iso(new Date()), t = festPref && !fests.some(e => e.pref === festPref && e.dates.some(d => d >= now)) ? `${festPref}のイベントの情報は、まだありません。` : ''; h.textContent = t; h.hidden = !t; tabFirst(); };
  // イベントは日付と種類で選ぶ。片方だけ選んだときは、もう片方はすべてとみなす
  function festKinds(on) {
    const now = iso(new Date()), days = [...new Set(fests.flatMap(e => e.dates))].filter(d => d >= now).sort(), n = {}; fests.forEach(e => { n[e.tag] = (n[e.tag] || 0) + 1; });
    const next = fests.filter(e => e.dates.some(d => d >= now)), ps = [...new Set(FESTPREFS.concat(next.map(e => e.pref)))]; if (fests.length && !ps.includes(festPref)) festPref = '';
    const tab = (p, t) => `<button type="button" data-fp="${esc(p)}" aria-pressed="${p === festPref}">${esc(t)}<small>${next.filter(e => !p || e.pref === p).length}</small></button>`;
    const one = (v, t, c = '', pic = '') => `<label class="pick ${c}" style="--c:var(--fest)"><input type="checkbox" value="${esc(v)}" ${on.includes(v) ? 'checked' : ''}>${pic}${esc(t)}</label>`, week = d => /（土）/.test(mdw(d)) ? 'sat' : /（日）/.test(mdw(d)) ? 'sun' : '', pic = t => `<svg class="tagpic" viewBox="0 0 24 24" aria-hidden="true">${TAGPIC[t] || TAGPIC.その他}</svg>`;
    return `<fieldset class="fgroup gfest"><legend>週末イベント</legend>${days.length ? `<div id="festTabs" role="group" aria-label="イベントの県">${tab('', 'すべて') + ps.map(p => tab(p, p.replace(/[都府県]$/, ''))).join('')}</div><p class="note" id="festHint" role="status" hidden></p><p class="note">日付</p><div class="checks days">${days.map(d => one('ed' + d, mdw(d), week(d))).join('')}</div><p class="note">種類</p><div class="checks">${Object.keys(n).sort((a, b) => n[b] - n[a]).map(t => one('et' + t, t, '', pic(t))).join('')}</div>` : '<p class="note">これから開かれるイベントの情報がありません。通信できる所で開き直してください。</p>'}</fieldset>`;
  }
  function festFound(ws, pf) {
    const v = [...$('findKinds').querySelectorAll('[value^=ed]:checked, [value^=et]:checked')].map(x => x.value), ds = v.filter(x => x[1] === 'd').map(x => x.slice(2)), ts = v.filter(x => x[1] === 't').map(x => x.slice(2)), now = iso(new Date());
    if (!ws.length && !v.length) return [];
    const fp = ws.length ? pf : festPref || pf; // 名前で探すときは、隠れているタブを使わない
    return fests.filter(e => (!fp || e.pref === fp) && e.dates.some(d => d >= now && (ws.length || !ds.length || ds.includes(d))) && (ws.length ? hitRank(e, ws) < 9 : !ts.length || ts.includes(e.tag)));
  }
  // マウスでもタブの列をつかんで動かせる。動かしたあとの「押した」は無視する。指は画面の標準の動きに任せる
  { const k = $('findKinds'); let x0 = 0, s0 = 0, held = null, moved = false;
    k.addEventListener('scroll', e => { if (e.target.id === 'festTabs') tabEdge(); }, true);
    k.addEventListener('pointerdown', e => { moved = false; const t = e.pointerType === 'mouse' && e.button === 0 && e.target.closest('#festTabs'); if (t) { held = t; x0 = e.clientX; s0 = t.scrollLeft; } });
    addEventListener('pointermove', e => { if (!held) return; if (!(e.buttons & 1)) { held = null; return; } const d = e.clientX - x0; if (Math.abs(d) > 5) moved = true; if (moved) held.scrollLeft = s0 - d; });
    addEventListener('pointerup', () => { held = null; });
    k.addEventListener('click', e => { if (moved && e.target.closest('#festTabs')) { e.preventDefault(); e.stopImmediatePropagation(); } moved = false; }, true);
    new ResizeObserver(tabFirst).observe(k); }
  $('findKinds').onclick = e => {
    const b = e.target.closest('[data-fp]'); if (!b) { if (pickAll(e)) { drawEv(); refind(); } return; }
    // 日付も種類も選んでいなければ、全部の日付を選んで、その県のイベントをすぐ出す
    festPref = b.dataset.fp; drawFestTabs(); const g = b.closest('fieldset'); if (!g.querySelector('input:checked')) g.querySelectorAll('[value^=ed]').forEach(x => { x.checked = true; });
    map.closePopup(); refind(); const l = festShown, v = map.getBounds(); if (l.length && (festPref || !l.some(x => v.contains([x.lat, x.lon])))) map.fitBounds(l.map(x => [x.lat, x.lon]), { animate: false, maxZoom: 12, padding: [40, 40] });
  };
  drawFindKinds();
  // 名前の検索。空白で区切ると、すべてを含む場所だけにする。順位: 0 名前が同じ、1 名前に含む、2 種類や都道府県も合わせて含む、9 合わない
  const words = () => $('q').value.trim().split(/\s+/).map(norm).filter(Boolean);
  // 名所は読みがな（data/yomi.js）でも探せる。カタカナはひらがなとして比べ、「姫路じょう」のような漢字まじりは、漢字を名前、かなを読みと比べる
  const hira = s => norm(s).replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)), YOMI = new Map(places.filter(s => s.sight >= 0 && (window.YOMI || {})[s.name]).map(s => [s, window.YOMI[s.name].split(' ').map(hira)]));
  const KANA = /[ぁ-んー]+/g, readHit = (w, n, y) => y.includes(w) || (() => { const k = w.match(KANA) || [], j = w.split(KANA).filter(Boolean); return k.length && j.length && k.join('').length > 1 && j.every(x => n.includes(x)) && k.every(x => y.includes(x)); })();
  function yomiRank(s, ws) { const l = YOMI.get(s); if (!l) return 9; const q = ws.map(hira), n = norm(s.name); if (l.includes(q.join(''))) return 0; if (q.join('').length < 2) return 9; return l.some(y => q.every(w => readHit(w, n, y))) ? l.some(y => y.startsWith(q[0])) ? 1.2 : 1.5 : 9; }
  const hitRank = (s, ws) => { const n = norm(s.name); if (n === ws.join('')) return 0; const y = s.sight >= 0 ? yomiRank(s, ws) : 9; if (!y) return 0; if (ws.every(w => n.includes(w))) return 1; if (y < 9) return y; const all = n + ' ' + norm(s.ev ? `${s.place} ${s.area} ${s.tag} イベント` : kindText(s) + ' ' + KINDS[s.kind].n) + ' ' + norm(s.pref || ''); return ws.every(w => all.includes(w)) ? 2 : 9; };
  // 入浴施設（データに県がないので、全国で探しているときだけ）。名前が同じもの、短いものから30件まで
  const bathHits = () => { const ws = words(); return !ws.length || ws.join('').length < 2 || $('pref').value ? [] : data.onsen.filter(o => { const n = norm(o.name), rest = ws.filter(w => !n.includes(w)); if (!rest.length) return true; // 「有馬温泉 金の湯」のように、近くの地名を添えたときも探す
    const at = rest.length < ws.length ? rest : ws.length === 1 && n.length > 2 && ws[0].endsWith(n) ? [ws[0].slice(0, -n.length)] : null; return !!at && at.every(w => w.length > 1 && places.some(p => p.sight >= 0 && Math.abs(p.lat - o.lat) < .05 && P.km(p.lat, p.lon, o.lat, o.lon) < 4 && norm(p.name).includes(w))); }).sort((a, b) => a.name.length - b.name.length).slice(0, 30).map(o => ({ name: o.name, lat: o.lat, lon: o.lon, sub: '入浴施設', spa: true })); };
  const listed = () => bathHits().concat(geo);
  // 登録のない場所は、国土地理院の地名検索で補う
  let geo = [], geoSeq = 0, geoTimer = 0;
  function lookGeo() {
    clearTimeout(geoTimer); const my = ++geoSeq, q = $('q').value.trim(), pf = $('pref').value; geo = []; if (norm(q).length < 2) return;
    geoTimer = setTimeout(async () => { let g = []; try { g = await geocode(q); } catch (e) { return; } if (my !== geoSeq) return; geo = g.filter(x => !pf || x.name.startsWith(pf) || x.sub.startsWith(pf)); drawFind(false); showHits(); }, 400);
  }
  // 結果が今の地図に1つも入っていなければ、入る所まで地図を動かす
  function showHits() { if (!words().length) return; const l = filtered().concat(listed()), b = map.getBounds(); if (l.length && !l.some(s => b.contains([s.lat, s.lon]))) map.fitBounds(l.slice(0, 200).map(s => [s.lat, s.lon]), { animate: false, maxZoom: 12, padding: [40, 40] }); }
  function openGeo(g) {
    if (g.spa) return openBath(g);
    map.setView([g.lat, g.lon], Math.max(map.getZoom(), 12), { animate: false });
    popup([g.lat, g.lon], `<h3>${esc(g.name)}</h3>${ruleLine(g)}${parkLine(g)}${bathLine(g)}${gLink(g)}<div class="actions"><button data-act="geoDest">目的地に追加</button><button data-act="geoStart">出発地にする</button></div>`, undefined, { c: '#1c2622', n: '地点', sub: subOf(g.sub, start && away(g)) }); openPop.geo = g; backTo(g, () => openGeo(g));
  }
  function filtered() {
    const ws = words(), pf = $('pref').value, ks = new Set(['kindChecks', 'findKinds'].flatMap(i => [...$(i).querySelectorAll(ws.length ? 'input' : ':checked')]).map(x => x.value));
    return data.spots.concat(places).filter(s => (ks.has(s.kind) || (s.wh && ks.has('v2'))) && (!pf || s.pref === pf) && (ws.length ? hitRank(s, ws) < 9 : !rvEv() || !noChg(s))).concat(ws.length && !pf ? parks.filter(s => hitRank(s, ws) < 2) : [], festFound(ws, pf));
  }
  // 種類やお気に入りが1つでも選ばれている間、「選択をすべてオフ」に色を付ける。「条件適用」の中身は数えない
  const drawOff = () => $('offAll').classList.toggle('on', $('favOnly').checked || ['kindChecks', 'findKinds'].some(i => $(i).querySelector('input[type=checkbox]:checked:not([value=evdl])')));
  ['change', 'click'].forEach(t => $('panel').addEventListener(t, () => setTimeout(drawOff)));
  const drawFavN = () => drawFold(favBox);
  // 名前の検索と種類の選択は、あとから使った方を地図と一覧に出す。お気に入りは、どちらとも別に並べる
  const leaveFind = e => { if (e.target.closest('#evBox') || (e.type === 'click' && !e.target.closest('[data-all], [data-fp]'))) return; $('q').value = ''; geo = []; geoSeq++; };
  ['stayBox', 'findKinds'].forEach(i => ['change', 'click'].forEach(t => $(i).addEventListener(t, leaveFind, true)));
  // 並び順の「旅程のルート沿い」は旅程があるときだけ出し、旅程ができたら選んでおく。都道府県とは、あとから選んだ方を使う
  function syncNear() {
    const n = $('near'), o = n.querySelector('[value=route]');
    if (plan && !o) { n.insertAdjacentHTML('afterbegin', '<option value="route">旅程のルート沿い</option>'); n.value = 'route'; $('pref').value = ''; drawBorder(); }
    if (!plan && o) { const was = n.value === 'route'; o.remove(); if (was) n.value = 'start'; }
  }
  // ルートの近くの場所と、ルートまでの距離。宿は旅程で選べる範囲と同じにする。観光名所と、県のタブで選んだイベントは、遠くても残す
  function onRoute(l) {
    const m = new Map(), put = (x, legs, km) => P.along(legs, x, km).forEach(c => { if (!m.has(c.spot) || c.off < m.get(c.spot)) m.set(c.spot, c.off); }), legs = plan.days.flatMap(d => d.legs), stay = s => !s.ev && s.kind !== 'sapa' && s.kind !== 'subaru' && !isSee(s.kind);
    put(l.filter(stay), plan.baseLegs, plan.widened || plan.req.detourKm); put(l.filter(s => s.kind === 'sapa'), legs, 1); put(l.filter(s => !stay(s) && s.kind !== 'sapa'), legs, plan.req.detourKm);
    l.forEach(s => { if ((s.ev ? festPref : isSee(s.kind)) && !m.has(s)) m.set(s, Infinity); }); return m;
  }
  // 欄が上に隠れているときは、見える所まで戻す。low なら、下の方にあるときも引き上げる
  const seeBox = (fs, low) => { const p = $('panel'), d = fs.getBoundingClientRect().top - p.getBoundingClientRect().top - (getComputedStyle($('route')).position === 'sticky' ? $('route').offsetHeight : 0) - 8; if (d < 0 || (low && d > p.clientHeight * .4)) p.scrollTop += d; };
  // 一覧に出す範囲（本人の希望で、地図に映っている所だけ）。地図を動かすと変わる。次の2つでは変えない:
  // 一覧の場所を押して地図が寄ったとき（続けて次の場所を見られるように）と、下の画面を広げて地図が低くなっただけのとき（スマホ）
  let seen = map.getBounds(), was = { c: map.getCenter(), z: map.getZoom(), h: map.getSize().y }, holdTill = 0, kept = false, shrunk = false; // was.c0: 高さが変わる前の中心
  const inView = s => s.lat >= seen.getSouth() && s.lat <= seen.getNorth() && s.lon >= seen.getWest() && s.lon <= seen.getEast();
  ['results', 'favs'].forEach(i => $(i).addEventListener('click', e => { if (e.target.closest('.name')) holdTill = Date.now() + 900; }, true));
  map.on('moveend', () => {
    const c = map.getCenter(), z = map.getZoom(), h = map.getSize().y, near = p => p && z === was.z && map.project(c, z).distanceTo(map.project(p, z)) < 3;
    if (h !== was.h && z === was.z) { shrunk = h < was.h; was = { c, c0: was.c, z, h }; if (kept || shrunk) return; } // 高さだけが変わった
    else if ((kept || shrunk) && (near(was.c) || near(was.c0))) { was.c = c; return; } // 高さが変わったあと、中心を元に戻した
    else { was = { c, z, h }; shrunk = false; kept = Date.now() < holdTill; if (kept) return; }
    seen = map.getBounds(); if (!words().length) { limit = FIRST; drawFind(false); }
  });
  const HITS = 10; let hitOpen = true;
  let found = []; // 一覧と候補に出している、入浴施設と地名
  function drawFind(redraw) {
    let l = filtered(); const byRoute = plan && $('near').value === 'route' && !words().length, off = byRoute ? onRoute(l) : null, dist = s => off && Number.isFinite(off.get(s)) ? '・ルートから' + (off.get(s) < 1 ? '1km以内' : '約' + Math.round(off.get(s)) + 'km') : start ? '・' + away(s) : ''; if (off) l = l.filter(s => off.has(s)); const all = l; if (!words().length) l = l.filter(inView);
    const m = map.getCenter(), c = $('near').value === 'map' || !origin() ? { lat: m.lat, lon: m.lng } : origin();
    const fo = $('favOnly').checked, fv = fo ? favSpots() : [];
    [l, fv].forEach(l => { if ($('near').value !== 'name') { l.forEach(s => s._d = P.km(c.lat, c.lon, s.lat, s.lon)); l.sort((a, b) => a._d - b._d); } else l.sort((a, b) => a.name.localeCompare(b.name, 'ja')); });
    if (off) l.sort((a, b) => { const x = off.get(a), y = off.get(b); if (festPref && !a.ev !== !b.ev) return a.ev ? -1 : 1; /* 県を選んだイベントは先に出す */ return x === y ? 0 : x - y; });
    const ws = words(), q = $('q').value.trim(), geo = found = listed(), more = l.length <= Math.max(limit, 60) ? geo : []; if (ws.length) { const r = new Map(l.map(s => [s, hitRank(s, ws) + (s.kind === 'pk' ? .5 : 0)])); l.sort((a, b) => r.get(a) - r.get(b)); }
    drawOff(); drawFavN(); festHint(); listN = l.length + (ws.length ? geo.length : 0); drawFold(listBox); $('webFind').hidden = !ws.length;
    if (ws.length) $('webFind').innerHTML = `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" data-web="${esc(q)}" data-embed="${esc('https://www.google.com/maps?q=' + encodeURIComponent(q) + '&hl=ja&output=embed')}" target="_blank" rel="noopener">「${esc(q)}」をGoogleマップで探す</a>`;
    $('count').textContent = ws.length ? `「${q}」の検索結果 ${(l.length + geo.length).toLocaleString()}件` + (l.length + geo.length ? '' : $('pref').value ? '。都道府県を「全国」にすると広げられます。' : '') : all.length ? '' : !checkedIn('kindChecks').concat(checkedIn('findKinds')).some(k => !/^(ev|rvev|pk)/.test(k)) ? '' : off ? 'ルート沿いにはありません。並び順を変えると、全国から探せます。' : '条件に合う場所がありません。種類や都道府県を広げてください。';
    peek(null); const spotRow = s => s.ev ? `<li><button class="name" data-act="fest" data-f="${esc(s.id)}"><i class="dot festdot"></i><span>${store.favs.includes('e:' + s.id) ? '★ ' : ''}${esc(s.name)}</span></button><p class="meta"><i class="fwhen">${festDates(s)}</i> ${esc([s.time, s.tag].filter(Boolean).join('・'))}<br>${esc(s.place)}${roughTag(s)}${dist(s)}</p></li>` : `<li><button class="name" data-act="open" data-id="${esc(s.id)}">${kindDot(s.kind)}<span>${store.favs.includes(s.id) ? '★ ' : ''}${esc(s.name)}</span></button><p class="meta">${[listText(s), esc(s.pref || ''), dist(s).slice(1), feats(s)].filter(Boolean).join('・')}</p></li>`, geoRow = (g, i) => `<li><button class="name" data-act="geo" data-g="${i}"><i class="dot" style="--c:${g.spa ? 'var(--bath)' : '#1c2622'}"></i><span>${esc(g.name)}</span></button><p class="meta">${esc(g.sub)}${start ? '・' + away(g) : ''}</p></li>`;
    $('results').innerHTML = l.slice(0, limit).map(spotRow).join('') + more.map(geoRow).join('');
    $('favs').innerHTML = fv.map(spotRow).join(''); $('favNote').textContent = fo && !fv.length ? 'お気に入りはまだありません。地図の吹き出しの「☆ お気に入り」を押すと、ここに並びます。' : '';
    // 地図の上の検索の候補。全部は「スポット一覧」に出す
    const total = l.length + geo.length, rest = total - HITS; $('hitBox').hidden = !ws.length || !hitOpen;
    $('hits').innerHTML = ws.length ? l.slice(0, HITS).map(spotRow).join('') + geo.slice(0, Math.max(0, HITS - l.length)).map(geoRow).join('') : '';
    $('hitNote').innerHTML = !ws.length ? '' : !total ? '見つかりません。' + ($('pref').value ? '都道府県を「全国」にすると広げられます。' : '') + '<br>' + $('webFind').innerHTML : rest > 0 ? `ほか${rest.toLocaleString()}件は「スポット一覧」に出ています` : '';
    $('more').hidden = l.length <= limit; $('more').textContent = `さらに表示（あと${(l.length - limit).toLocaleString()}件）`;
    if (redraw) { const stay = plan && !ws.length ? plan.chosen.map(c => c.spot).filter(s => !s.dest && !all.includes(s)) : []; const on = [...new Set(all.concat(stay, fv))]; /* お気に入りを開いている間は、地図にも足す */ drawSpots(on.filter(s => !s.ev)); drawFests(on.filter(s => s.ev)); }
  }
  const refind = () => { rvCount(); foldSets().forEach(drawFold); limit = FIRST; drawPlanSpots(); };
  $('q').oninput = e => { geo = []; geoSeq++; hitOpen = true; refind(); if (!e.isComposing) lookGeo(); }; $('q').addEventListener('compositionend', () => { refind(); lookGeo(); });
  $('q').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const b = $('hits').querySelector('.name'); if (b) { $('q').blur(); b.click(); } } };
  // 検索は、地図の右上の虫めがねから開く。候補を押すと候補だけをたたみ、×とEscで検索の前に戻す
  const showHit = on => { hitOpen = on; $('hitBox').hidden = !on || !words().length; if (!on) peek(null); };
  const setFind = on => {
    $('findPane').hidden = !on; $('findBtn').hidden = on; $('findBtn').setAttribute('aria-expanded', String(on)); if (on) { arm(null); hitOpen = true; $('q').focus(); return; }
    const had = $('q').value || $('pref').value; $('q').value = $('pref').value = ''; geo = []; geoSeq++; peek(null); if (had) { seen = map.getBounds(); drawBorder(); refind(); } if (openPop && openPop.isOpen()) settle(openPop); $('findBtn').focus({ preventScroll: true });
  };
  $('findBtn').onclick = () => setFind(true); $('findClose').onclick = () => setFind(false);
  $('find').addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing && !$('findPane').hidden) { e.preventDefault(); setFind(false); } });
  ['focus', 'click'].forEach(t => $('q').addEventListener(t, () => showHit(true)));
  $('hits').addEventListener('click', e => { if (e.target.closest('.name')) { $('q').blur(); showHit(false); } });
  $('findKinds').onchange = refind; $('near').onchange = () => { if ($('near').value === 'route' && $('pref').value) { $('pref').value = ''; drawBorder(); } refind(); }; $('favOnly').onchange = () => { map.closePopup(); refind(); if ($('favOnly').checked) readKept(); seeBox(favBox, $('favOnly').checked); const l = favSpots(); if ($('favOnly').checked && l.length) map.fitBounds(l.map(s => [s.lat, s.lon]), { animate: false, maxZoom: 12, padding: [40, 40] }); };
  $('pref').onchange = () => { if ($('pref').value && $('near').value === 'route') $('near').value = 'start'; festPref = ''; drawFestTabs(); drawBorder(); refind(); lookGeo(); if (words().length) return showHits(); const l = data.spots.filter(s => s.pref === $('pref').value); if (l.length && $('pref').value !== '') map.fitBounds(l.map(s => [s.lat, s.lon]), { animate: false }); };
  $('more').onclick = () => { limit += NEXT; drawFind(false); };
  evBox.addEventListener('change', drawEv);
  // ここから下の選択をまとめてオフにする。上にある「条件適用」の中身は変えない。「スバル以外のディーラーを除く」は、選んだものではなく旅程の充電の決まりなので残す
  $('offAll').onclick = () => {
    ['kindChecks', 'findKinds'].forEach(i => $(i).querySelectorAll('input[type=checkbox]:not([value=evdl])').forEach(x => { x.checked = false; }));
    $('q').value = ''; geo = []; geoSeq++; $('favOnly').checked = false; stale(); drawEv(); refind();
  };

  /* ---- 月に一度の更新（tools/monthly.py が data/update.js に結果を書く） ---- */
  let updSeen = false;
  function drawUpdate() {
    const u = window.UPDATE || {}, old = u.state === 'running' && Date.now() / 1000 - u.at > 5400, run = u.state === 'running' && !old, bar = $('updBar');
    if (run) updSeen = true;
    bar.hidden = !updSeen; bar.innerHTML = run ? '今月の情報を更新しています（そのまま使えます）' : (u.state === 'offline' ? 'ネットにつながらず、更新できませんでした' : '情報を更新しました <button type="button" id="updGo">読み込み直す</button>');
    if ($('updGo')) $('updGo').onclick = () => location.reload();
    const names = l => l.length ? `<details><summary>名前を見る</summary><p class="note">${l.map(esc).join('、')}</p></details>` : '', ck = Object.entries(u.check || {});
    $('updOut').innerHTML = `<p class="note">毎月、最初にデスクトップのアイコンから起動したときに、裏で自動更新します。${run ? '<b>いま更新しています。</b>' : old ? '前回の更新は途中で止まりました。次の起動でやり直します。' : u.state === 'offline' ? '前回はネットにつながりませんでした。次の起動でやり直します。' : u.end ? '前回の更新: ' + esc(u.end) : ''}${u.state === 'partial' ? '　更新できなかった分は前の情報のままです。次の起動でやり直します。' : ''}</p>`
      + (u.items || []).map(i => `<div class="upd"><b>${esc(i.name)}</b> ${i.ok ? `${i.n.toLocaleString()}件${i.na || i.nd ? `（追加${i.na}・削除${i.nd}）` : ''}${i.add.length ? '<p class="note">追加</p>' + names(i.add) : ''}${i.del.length ? '<p class="note">削除</p>' + names(i.del) : ''}` : '<span class="warn">更新できず。前の情報のまま</span>'}</div>`).join('')
      + (ck.length ? `<h3>営業を確認したいRVパーク</h3><ul class="spots">${ck.filter(([id]) => byId.has(id)).map(([id, t]) => `<li>${`<button type="button" class="link" data-act="open" data-id="${esc(id)}">${esc(byId.get(id).name)}</button>`}<p class="meta">${esc(t)}</p></li>`).join('')}</ul>` : '');
    if (run) setTimeout(() => { const s = document.createElement('script'); s.src = 'data/update.js?' + Date.now(); s.onload = s.onerror = () => { s.remove(); drawUpdate(); }; document.head.append(s); }, 15000);
  }
  drawUpdate();

  /* ---- 自分のスポット ---- */
  let sPos = null;
  $('sKind').innerHTML = [['泊まる場所・休憩', [...RVS, 'conv', 'auto', 'camp', 'michi', 'other', 'hotel']], ['観光名所', SEES]].map(([t, l]) => `<optgroup label="${t}">${l.map(k => `<option value="${k}">${KINDS[k].n}</option>`).join('')}</optgroup>`).join('');
  const setSPos = p => { sPos = p; $('sPos').textContent = p ? '位置: ' + p.lat.toFixed(4) + ', ' + p.lon.toFixed(4) : `地図を${window.PHONE ? '長押し' : '右クリック'}して登録することもできます。`; };
  const resolveS = combo($('sPlace'), p => { $('sPlace').value = p.name; setSPos(p); });
  $('sPlace').addEventListener('input', () => setSPos(null));
  function openAdd(p) { $('spotForm').reset(); $('sMsg').textContent = ''; setSPos(p); $('spotDialog').showModal(); }
  $('sCancel').onclick = () => $('spotDialog').close();
  $('spotForm').onsubmit = async e => {
    e.preventDefault(); if (!sPos) { const p = await resolveS(); if (p === 'many') { $('sMsg').textContent = '場所の候補が複数あります。一覧から選んでください。'; return; } if (p) setSPos(p); }
    if (!sPos) { $('sMsg').textContent = '場所が決まっていません。住所や地名を入れて候補から選んでください。'; return; }
    const near = P.nearest(base, sPos, 60, 1)[0];
    const s = { id: 'my' + Date.now(), custom: true, kind: $('sKind').value, name: $('sName').value.trim(), pref: near ? near.x.pref : '', lat: sPos.lat, lon: sPos.lon, f: '', url: safeUrl($('sUrl').value), memo: $('sMemo').value.trim() };
    if (!s.name) { $('sMsg').textContent = '名前を入れてください。'; return; }
    store.custom.push(s); if (!save()) { store.custom.pop(); return; } refreshSpots(); $('spotDialog').close(); tab('plan'); openSpot(s, true);
  };

  /* ---- 保存した旅 ---- */
  function drawSaved() {
    $('savedList').innerHTML = store.plans.length ? store.plans.map((p, i) => `<li><h3>${esc(typeof p.name === 'string' && p.name || p.title)}</h3><p class="meta">${typeof p.name === 'string' && p.name ? esc(p.title) + '<br>' : ''}${dateOf(p.req.date, 0)}出発・${p.spots.length ? '宿: ' + p.spots.map(s => esc(s.name)).join('、') : '日帰り'}<br>${offOk.has(p.id) ? '<b class="ready">圏外でも開けます</b>' : '電波のある所で一度開くと、圏外でも開けます'}</p><div class="actions"><button data-act="load" data-i="${i}">開く</button><button data-act="unsave" data-i="${i}">削除</button></div></li>`).join('') : '<li>まだありません。旅程を作って「この旅を保存」を押すと、ここに並びます。</li>'; drawFavN();
  }
  function packPlan() {
    const r = plan.req, cut = c => ({ leg: c.leg, t: c.t, off: c.off, ...(c.fixed ? { fixed: true } : {}) });
    const own = ownName(plan); return { title: destNames(r.dests) + ' ' + (plan.nights ? plan.nights + '泊' : '日帰り'), name: own || tripOf(plan).name, named: !!own, meals: packMeals(), ...(apart.size ? { apart: [...apart] } : {}), ...(eats.size ? { eats: Object.fromEntries(eats) } : {}), ...(plan.days.some(d => d.legs.some(l => l.way)) ? { ways: packWays() } : {}), req: { ...r, kinds: [...r.kinds], favs: [], car: undefined }, spots: plan.chosen.map(c => ({ id: c.spot.id, name: c.spot.name, spot: c.spot, ...cut(c) })) };
  }
  // 同じ旅を二重に保存しない。openId は、開いている（または直前に保存した）旅。行き先が1つも重ならない旅になったら、別の旅とみなす
  let openId = null;
  const sigOf = p => JSON.stringify([p.req.start, ...p.req.dests].map(d => [d.name, d.lat, d.lon, d.stay || 0, !!d.sleep]).concat([[p.req.date, p.req.departMin, p.req.round, !!p.req.noToll, p.req.stayMin], p.spots.map(s => s.id)], p.named ? p.name : '', p.meals && Object.keys(p.meals).length ? p.meals : '', ...(p.eats && Object.keys(p.eats).length ? [p.eats] : []), ...(p.ways && Object.keys(p.ways).length ? [{ ways: p.ways }] : []), ...(p.req.restMin ? [{ rest: p.req.restMin }] : [])));
  const openOne = () => store.plans.find(p => p.id === openId && p.req.dests.some(a => !a.via && plan.req.dests.some(b => samePt(a, b))));
  function saveHtml(done) {
    const g = sigOf(packPlan());
    if (store.plans.some(p => sigOf(p) === g)) return `<button type="button" data-act="savedList" title="保存した旅の一覧を見る">${done ? '保存しました' : '保存済み'}（一覧）</button>`;
    return openOne() ? '<button type="button" data-act="save" data-over="1">上書き保存</button><button type="button" data-act="save" title="別の旅として保存">別に保存</button>' : '<button type="button" data-act="save">この旅を保存</button>';
  }
  // 保存のボタンは「旅程を作成」の右に置く（本人の希望）。旅程がないときは出さない
  function drawSave(done) {
    if (!plan) return; $('saveBox').innerHTML = saveHtml(done); const g = sigOf(packPlan()), o = store.plans.find(p => sigOf(p) === g); if (!o || plan.approx) return;
    P.keep(o.id, plan).then(readKept); if (window.PHONE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { /* 端末まかせ */ });
  }
  // 圏外でも開ける旅（道のりの控えがそろっている旅）
  let offOk = new Set(); const readKept = () => P.kept().then(s => { offOk = s; drawSaved(); });
  // 保存した旅は「お気に入り」の帯の中に置く（本人の希望）。地図は動かさずに帯を開く
  const showSaved = () => { tab('plan'); if (!$('favOnly').checked) { $('favOnly').checked = true; refind(); } readKept(); seeBox(favBox, true); };
  function savePlan(over) {
    const was = store.plans.slice(), old = over && openOne(), p = { ...packPlan(), id: old ? old.id : 'p' + Date.now() };
    if (old) store.plans[store.plans.indexOf(old)] = p; else store.plans.unshift(p);
    if (save()) { openId = p.id; drawSaved(); drawSave(true); } else store.plans = was;
  }
  // 保存した形から旅程を組み直す。途中でほかの操作が始まったら null
  async function rebuild(p, my) {
    const req = { ...p.req, kinds: new Set(usable(p.req.kinds).length ? usable(p.req.kinds) : newKinds(['rv', 'auto', 'camp'])), favs: new Set(store.favs), car: { ...carFor(p.req.date), ...(Number.isFinite(p.req.soc0) ? { startSoc: p.req.soc0 } : {}) }, nights: p.spots.length || -1 };
    const q = await P.plan(req, data, p.spots.length ? p.spots.map(s => ({ spot: byId.get(s.id) || s.spot, leg: s.leg, t: s.t, off: s.off, cost: 0, ...(s.fixed ? { fixed: true } : {}) })) : undefined); return my === busy ? q : null; // 宿は保存したものを使う
  }
  async function loadPlan(p, btn) {
    btn.disabled = true; btn.textContent = '読み込んでいます'; const my = ++busy;
    try {
      const back = holdMeals(); takeMeals(p); const q = await rebuild(p, my).catch(e => { back(); throw e; }); if (!q) { back(); return; }
      if (q.error) { back(); alert(q.error); return; }
      const req = q.req;
      start = req.start; redo = req.goal ? { goal: req.goal, first: req.first, ate: req.ate, soc0: req.soc0, badEv: req.badEv } : null; drawStart(); dests = req.dests.slice(); drawDests();
      $('nights').value = String(p.spots.length || -1); $('date').value = req.date; $('round').checked = req.round; $('useMore').checked = req.more !== false; if (req.more !== false) { $('maxH').value = req.maxMin / 60; $('stay').value = req.stayMin; $('detour').value = req.detourKm; $('onsen').checked = req.onsen; $('noToll').checked = !!req.noToll; $('arrive').value = String(req.arrive || 0); $('restEvery').value = String(req.restMin || 0); $('cold').checked = !!req.cold; } drawMore(); drawDests();
      $('depart').value = String(Math.floor(req.departMin / 60)).padStart(2, '0') + ':' + String(req.departMin % 60).padStart(2, '0'); drawMore();
      $('kindChecks').querySelectorAll('input').forEach(x => { if (x.value !== 'sapa' && x.value !== 'subaru') x.checked = x.value === 'rvev' ? !!req.rvev : req.kinds.has(x.value); }); $('kindChecks').onchange();
      openId = p.id; takeName(p); alt = wayDay = null; say(''); toPlan(); showPlan(q, true);
    } catch (e) { console.error(e); alert('旅を開けませんでした。通信状態を確認してください。'); }
    finally { drawSaved(); $('go').disabled = false; $('go').textContent = '旅程を作成'; }
  }
  $('export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(store)], { type: 'application/json' })); a.download = 'CarCamPlanner_控え.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('import').onclick = () => $('importFile').click();
  $('importFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let s; try { s = clean(readSaved(await f.text())); } catch (x) { alert('読み込めないファイルです。このアプリで書き出したファイルを選んでください。'); return; }
    if (!confirm('今の保存内容を、このファイルの内容に置き換えます。よろしいですか？')) return;
    store = s; save(); refreshSpots(); drawKinds(); drawFindKinds(); drawSaved(); drawCar(); drawButler(); alert('読み込みました。');
  };

  // 写真の表示・非表示。隠した選択は覚えておく
  const setPhotos = on => {
    noPhoto = !on; try { on ? localStorage.removeItem('tomarimichi.nophoto') : localStorage.setItem('tomarimichi.nophoto', '1'); } catch (e) { /* 今回だけ有効 */ }
    $('photoOn').checked = on; showPhotos(photoPlace); if (openPop) settle(openPop);
  };
  $('phOff').onclick = () => setPhotos(noPhoto); $('photoOn').onchange = e => setPhotos(e.target.checked); $('photoOn').checked = !noPhoto;

  /* ---- 車と電池 ---- */
  function drawCar() {
    const c = store.car, rate = realRate($('date').value || '2026-05-01');
    ['startSoc', 'reserve', 'chargeKw', 'acHours', 'acKw'].forEach(k => { if (document.activeElement !== $(k)) $(k).value = c[k]; });
    $('season').checked = c.season; $('real').value = rate; $('real').disabled = c.season; $('realOut').textContent = rate + '%';
    const range = GRADE.range * rate / 100, kwh = c.acHours * c.acKw, p = kwh / BATT * 100;
    $('carOut').innerHTML = `<h2>この設定での目安</h2><table><tr><th>満充電で走れる距離</th><td>約${Math.round(range)}km</td></tr><tr><th>残量${c.reserve}%を残して走れる距離</th><td>約${Math.round(range * (100 - c.reserve) / 100)}km</td></tr><tr><th>急速充電1回（30分まで）で増える量</th><td>約${Math.round(c.chargeKw / 2 / BATT * 100)}%</td></tr><tr><th>エアコン一晩の消費（0℃の夜）</th><td>${kwh.toFixed(1)}kWh（${p.toFixed(1)}%）</td></tr><tr><th>一晩で減る航続距離</th><td>約${Math.round(range * p / 100)}km</td></tr></table>
      <p class="note">トレイルシーカー最上位の${GRADE.name}で計算しています。電池の総電力量74.7kWhとWLTC航続${GRADE.range}kmはSUBARUの諸元表（2026年4月）の値です。エアコンの平均消費は0℃の夜の値とみて、予報が出ている旅では夜の気温に合わせて増減します。実走の割合、エアコンの消費、充電の平均出力は仮の値なので、試乗や実際の旅の結果で直してください。</p>
      <h2>購入前に販売店で聞きたいこと</h2><ul><li>充電ケーブルをつながずに、停車したまま一晩エアコンを使い続けられるか（自動で電源が切れないか）</li><li>マイルームモードの有無と条件。兄弟車bZ4Xの取扱説明書では、充電ケーブル接続中に使う機能と書かれています</li><li>後席を倒したときの、平らに寝られる長さ</li><li>RVパークの電源を車の充電に使うには、施設側の許可が必要なことが多い点</li></ul>`;
  }
  $('carForm').onsubmit = e => e.preventDefault();
  $('carForm').oninput = e => {
    const t = e.target, c = store.car;
    if (t.id === 'season') { if (!t.checked) c.real = realRate($('date').value || '2026-05-01'); c.season = t.checked; }
    else { if (t.value === '' || !t.checkValidity()) return; c[t.id] = +t.value; }
    save(); drawCar();
  };

  /* ---- Googleマップ ---- */
  let limited = false;
  function showUse() {
    const u = Basemap.usage.read(), c = Basemap.usage.cap(); if (document.activeElement !== $('gCap')) $('gCap').value = c;
    $('gUse').textContent = `今日 ${u.n.toLocaleString()} / ${c.toLocaleString()}枚、今月 ${u.m.toLocaleString()}枚（無料枠は月100,000枚）。上限に達すると、自動で無料の航空写真に切り替わります。`;
    const r = Basemap.rateUse.read(); $('gRate').textContent = `星の数・施設情報の表示: 今日 ${r.n} / 150回、今月 ${r.m.toLocaleString()}回（無料枠は月10,000回）。上限に達すると、その日は表示を止めます。`;
  }
  Basemap.onLimit(() => { if (!limited) applyMap(); });
  map.on('moveend', () => { if (limited && !Basemap.usage.full()) applyMap(); else if (current === 'car') showUse(); });
  $('gCap').onchange = () => { if (!$('gCap').checkValidity()) { $('gCap').reportValidity(); return; } Basemap.setCap(+$('gCap').value); if (Basemap.isOn() && Basemap.getKey() && limited !== Basemap.usage.full()) applyMap(); else showUse(); };
  async function applyMap(note) {
    const k = Basemap.getKey(), want = !!k && Basemap.isOn(), full = Basemap.usage.full(), on = want && !full;
    limited = want && full; showUse();
    $('gKey').value = k; $('gDel').hidden = !k; $('gOff').disabled = !want; if (note) $('gMsg').textContent = '切り替えています';
    const r = await useMap(on ? k : ''); googleOn = !!r.google || limited; if (plan) fillMeals(); // 開いたときに戻した旅程は、ここまでお店の名前を出せない
    showUse();
    $('gMsg').textContent = limited ? '今日の上限に達したため、無料の航空写真を表示しています。日本時間の午後4時か5時を過ぎると、Googleに戻ります。' : r.google ? '航空写真はGoogle、「地図」は無料の地図で表示しています。' : r.error ? 'Googleマップを使えませんでした。キー、請求先、Map Tiles APIの有効化を確認してください。（' + r.error + '）'
      : note || (k ? 'キーは保存してあります。「使う」を押すと、航空写真がGoogleになります。' : '');
  }
  $('gForm').onsubmit = e => { e.preventDefault(); const k = $('gKey').value.trim(); if (!k) { $('gMsg').textContent = 'キーを貼り付けてください。'; return; } Basemap.setKey(k); Basemap.setOn(true); applyMap('切り替えました。'); };
  $('gOff').onclick = () => { Basemap.setOn(false); applyMap('Googleを使わない地図にしました。キーは保存したままなので、「使う」を押すだけで戻せます。'); };
  $('gDel').onclick = () => { if (!confirm('保存したキーをこのブラウザから削除しますか？もう一度使うときは、キーの貼り付けが必要です。')) return; Basemap.setKey(''); Basemap.setOn(true); applyMap('キーを削除しました。'); };
  applyMap(false);

  /* ---- 共通の操作 ---- */
  let current = 'plan';
  function tab(n) {
    if (n === current) return; current = n;
    document.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === n));
    document.querySelectorAll('#panel > section').forEach(s => s.hidden = s.dataset.view !== n); $('panel').scrollTop = 0;
    drawBorder();
    if (n === 'plan') plan ? drawPlan(true) : drawPlanSpots();
    if (n === 'car') { drawCar(); showUse(); }
  }
  // 目的地や出発地を足したら、足した欄が見えるようにする
  const toPlan = () => { tab('plan'); $('panel').scrollTop = 0; };
  // 「設定」は緑の帯だけに置く（本人の希望）。選んだら帯は隠す
  document.querySelectorAll('[role=tablist]').forEach(l => { l.onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; if (ui.closed) ui.closed = false; ui.nohead = true; keepUi(); tab(b.dataset.tab); }; });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || (b.classList.contains('dayhead') && e.target.closest('.waydist,.waymenu'))) return; // 枠の中のルート選びでは、たたまない
    const a = b.dataset.act, s = byId.get(b.dataset.id), pt = b.dataset.lat ? point(+b.dataset.lat, +b.dataset.lon) : null;
    if (a === 'open' && s) openSpot(s, true);
    if (a === 'park' && parks[+b.dataset.k]) openPark(parks[+b.dataset.k], openPop && openPop.back);
    if (a === 'shop' && shopAll[+b.dataset.k]) { const x = shopAll[+b.dataset.k]; map.setView([x.lat, x.lon], Math.max(map.getZoom(), 15), { animate: false }); openShop(x); }
    if (a === 'shopVia' && shopAll[+b.dataset.k]) stopAt(shopAll[+b.dataset.k], b.dataset.d === undefined ? null : +b.dataset.d);
    if (a === 'shopTab') { shopTab.set(+b.dataset.d, +b.dataset.t); shopMax.delete(+b.dataset.d); fillShops(+b.dataset.d, `[data-act=shopTab][data-t="${b.dataset.t}"]`); }
    if (a === 'shopMore') { shopMax.set(+b.dataset.d, (shopMax.get(+b.dataset.d) || 4) + 6); fillShops(+b.dataset.d, '[data-act=shopMore], li:last-child .add'); }
    asNap = b.dataset.nap === '1';
    if (a === 'bath') openBath({ name: b.dataset.n, lat: +b.dataset.la, lon: +b.dataset.lo }, s || (b.closest('.leaflet-popup') && openPop ? openPop.back : null));
    if (a === 'bathBack' && bathFrom) { const f = bathFrom; map.setView([f.lat, f.lon], map.getZoom(), { animate: false }); f.again(); }
    if (a === 'soak' && openPop && openPop.geo) setBath({ name: openPop.geo.name, lat: openPop.geo.lat, lon: openPop.geo.lon });
    if (a === 'unsoak' && dests[+b.dataset.b]) setBath(dests[+b.dataset.b]);
    if (a === 'bathPick') pickBath(+b.dataset.d, b.dataset.la ? { name: b.dataset.n, lat: +b.dataset.la, lon: +b.dataset.lo } : null);
    if (a === 'geo' && found[+b.dataset.g]) openGeo(found[+b.dataset.g]);
    if ((a === 'geoDest' || a === 'geoStart') && openPop && openPop.geo) { const { name, lat, lon, point: pin, here } = openPop.geo; (a === 'geoDest' ? addDest : setStart)({ name, lat, lon, point: pin, here }); map.closePopup(); toPlan(); }
    if (a === 'fav') { const i = store.favs.indexOf(b.dataset.id); i < 0 ? store.favs.push(b.dataset.id) : store.favs.splice(i, 1); save(); drawSpots(shownSpots); if (festShown.length) drawFests(festShown); if (plan) drawSights(); if (current === 'plan') drawFind($('favOnly').checked); b.setAttribute('aria-pressed', String(i < 0)); b.textContent = (i < 0 ? '★' : '☆') + (b.matches('.pfav') ? '' : ' お気に入り'); }
    if (a === 'napDest' && openPop && openPop.inDest) { const d = openPop.inDest, i = dests.findIndex(x => x === d || (!x.via && !x.bath && samePt(x, d) && x.name === d.name)); map.closePopup(); if (i >= 0) { const on = !sleepIdx().includes(i); setStay(i, on ? 'sleep' : String(dests[i].stay || cond().stayMin)); if (on && !canSleep(dests[i], i)) say(CANTNAP); } toPlan(); }
    if (a === 'unDest' && openPop && openPop.inDest) { const d0 = openPop.inDest, i = dests.findIndex(d => d === d0 || (!d.via && !d.bath && samePt(d, d0) && d.name === d0.name)); map.closePopup(); if (i >= 0) dropDest(i); toPlan(); }
    if (a === 'dest' && s) { addDest(s); map.closePopup(); toPlan(); }
    if ((a === 'start' && s) || a === 'ptStart') { setStart(s || pt); map.closePopup(); toPlan(); }
    if (a === 'via' && plan && current !== 'plan') tab('plan');
    if (a === 'spare') toggleVia(sights[+b.dataset.s], +b.dataset.d, +b.dataset.at, b.dataset.d);
    if (a === 'fest' && festById.has(b.dataset.f)) openFest(festById.get(b.dataset.f), true);
    if (a === 'festDest' && festById.has(b.dataset.f)) { const f = festById.get(b.dataset.f); addDest(festSpot(f)); map.closePopup(); toPlan(); say(`「${f.name}」は${festDates(f)}の開催です。出発日を合わせて「旅程を作成」を押してください。`); }
    if (a === 'festAdd' && plan && festById.has(b.dataset.f)) { const f = festById.get(b.dataset.f), d = plan.days[+b.dataset.d]; if (current !== 'plan') tab('plan'); if (d) toggleVia(festSpot(f), d.index, festSlot(d, f).at); }
    if (a === 'moreFests') { festMax += 10; drawSights(); }
    if (a === 'via' && b.dataset.f) { const x = dests.find(d => d.via && d.fest && d.fest.id === b.dataset.f); if (x) toggleVia(x); }
    else if (a === 'via') toggleVia(b.dataset.s ? sights[+b.dataset.s] : { lat: +b.dataset.lat, lon: +b.dataset.lon }, undefined, undefined, (b.closest('.nearby') || { dataset: {} }).dataset.k);
    if (a === 'viaSee') {
      const at = { lat: +b.dataset.lat, lon: +b.dataset.lon }, f = b.dataset.f && festById.get(b.dataset.f), v = dests.find(d => d.via && sameVia(d, at)), g = sights.find(s => samePt(s, at));
      if (f) openFest(f, true); else { map.setView([at.lat, at.lon], Math.max(map.getZoom(), 11), { animate: false }); if (g) openSight(g); else if (v) openPlace(v); }
    }
    if (a === 'sight') { const g = sights[+b.dataset.s]; map.setView([g.lat, g.lon], Math.max(map.getZoom(), 11), { animate: false }); openSight(g); }
    if (a === 'goto' && plan) goTo(plan.days[+b.dataset.d], b.dataset.k);
    if (a === 'leave') { $('depart').value = b.dataset.k; drawMore(); $('planForm').requestSubmit(); $('panel').scrollTop = 0; }
    if (a === 'widen') { const l = b.dataset.k.split(' '); $('kindChecks').querySelectorAll('input[type=checkbox]').forEach(x => { if (l.includes(x.value)) x.checked = true; }); $('kindChecks').onchange(); $('planForm').requestSubmit(); $('panel').scrollTop = 0; }
    if (a === 'kind' && plan) { // 種類のタブ。data-n があれば、その目的地の周辺、なければ途中の候補
      const { g, n } = b.dataset, y = b.getBoundingClientRect().top, same = () => [...document.querySelectorAll('.ktabs button')].find(x => x.dataset.n === n && x.dataset.g === g);
      if (n) { const k = nearKey(mainDests()[+n]); nearGroup.set(k, g); aroundMax.delete(k); } else { sightGroup = g; sightMax = WAYFIRST; } drawSights(); const x = same(); if (x) { x.focus({ preventScroll: true }); $('panel').scrollTop += x.getBoundingClientRect().top - y; }
    }
    if (a === 'moreAround') { const d = mainDests()[+b.dataset.n], k = nearKey(d); aroundMax.set(k, (aroundMax.get(k) || 5) + 10); drawSights(); }
    if (a === 'moreSights') { sightMax += 10; drawSights(); }
    if (a === 'swap') { map.closePopup(); doSwap(+b.dataset.night, b.dataset.id); }
    if (a === 'del' && s && confirm('「' + s.name + '」を削除しますか？')) { store.custom = store.custom.filter(x => x.id !== s.id); store.favs = store.favs.filter(x => x !== s.id); save(); refreshSpots(); map.closePopup(); if (current === 'plan') refind(); }
    if (a === 'ptDest') { addDest(pt); map.closePopup(); toPlan(); }
    if (a === 'ptAdd') { map.closePopup(); openAdd(pt); }
    if (a === 'fold') { const i = +b.dataset.i, f = !folded.has(i), y = b.getBoundingClientRect().top, off = () => b.getBoundingClientRect().top - y, out = $('planOut'); f ? folded.add(i) : folded.delete(i);
      out.style.paddingBottom = ''; b.closest('.day').classList.toggle('folded', f); b.closest('.day').querySelector('.dayttl').setAttribute('aria-expanded', String(!f));
      // 押した見出しは動かさない。下が短くなって位置を保てないときは、その分だけ下に余白を足す
      $('panel').scrollTop += off(); if (off() > 1) { out.style.paddingBottom = Math.ceil(off()) + 'px'; $('panel').scrollTop += off(); } }
    if (a === 'save') savePlan(!!b.dataset.over); else if (a === 'savedList') showSaved();
    if (a === 'rulePark') { const d = dests[+b.dataset.i], r = d && ruleOf(d); if (!r || !r.park) return; const { sleep, ...keep } = d; dests[+b.dataset.i] = copy({ ...keep, id: undefined, name: r.park[0], lat: r.park[1], lon: r.park[2] }); drawDests(); $('planForm').requestSubmit(); $('panel').scrollTop = 0; }
    if (a === 'nights') { $('nights').value = b.dataset.n; $('planForm').requestSubmit(); $('panel').scrollTop = 0; }
    if (a === 'load') loadPlan(store.plans[+b.dataset.i], b);
    if (a === 'unsave' && confirm('この旅を削除しますか？')) { P.drop(store.plans.splice(+b.dataset.i, 1)[0].id); save(); drawSaved(); drawSave(); }
  });
  drawPlanSpots(); drawSaved();

  /* ---- 左の画面の開閉と幅 ---- */
  const main = document.querySelector('main'), split = $('split'), UI = 'tomarimichi.ui';
  let ui = { w: 440, closed: false, nohead: true, web: 560 }; // nohead: 緑の帯を隠す。開くたびに隠れた状態から始める
  try { const u = JSON.parse(localStorage.getItem(UI)); if (u && Number.isFinite(u.w)) ui = { w: u.w, closed: !!u.closed, nohead: true, web: Number.isFinite(u.web) ? u.web : 560 }; } catch (e) { /* 初期の幅を使う */ }
  let webShut = false; // 右側のサイトの画面を、開いたまま隠しているか。次のサイトを開くと出る
  function layout() {
    const web = !$('web').hidden && !webShut, max = Math.max(300, window.innerWidth - (web ? 620 : 300)), w = Math.round(Math.min(max, Math.max(300, ui.w)));
    if (web) { const room = window.innerWidth - (ui.closed ? 23 : w + 18) - 260; main.style.setProperty('--web', Math.round(Math.max(300, Math.min(room, ui.web))) + 'px'); }
    main.classList.toggle('web', web); main.classList.toggle('webshut', !$('web').hidden && webShut);
    $('wsplit').title = webShut ? 'ダブルクリックか、左へドラッグでサイトの画面を表示' : 'ドラッグで幅を変更。ダブルクリックで隠す。右端まで動かすと閉じる';
    main.style.setProperty('--panel', w + 'px'); main.classList.toggle('closed', ui.closed); document.body.classList.toggle('nohead', ui.nohead);
    $('hsplit').title = ui.nohead ? 'クリックで「設定」を表示' : 'クリックで隠す';
    split.setAttribute('aria-valuemin', 300); split.setAttribute('aria-valuemax', max); split.setAttribute('aria-valuenow', w);
    split.title = ui.closed ? 'ダブルクリックか、右へドラッグで左の画面を表示' : 'ドラッグで幅を変更。左端まで動かすか、ダブルクリックで隠す';
    map.invalidateSize({ animate: false, pan: false }); return w;
  }
  const keepUi = () => { const w = layout(); if ($('web').hidden || webShut) ui.w = w; try { localStorage.setItem(UI, JSON.stringify(ui)); } catch (e) { /* 次回は初期の幅になるだけ */ } };
  const HIDE = 150; let w0 = ui.w; // この位置より左で離すと隠す。次に開くときは動かす前の幅に戻す
  split.onpointerdown = e => { e.preventDefault(); w0 = ui.w; split.setPointerCapture(e.pointerId); split.classList.add('drag'); document.body.classList.add('resizing'); };
  split.onpointermove = e => { if (split.classList.contains('drag')) { const x = e.clientX - 4; ui.closed = x < HIDE; ui.w = ui.closed ? w0 : x; layout(); } };
  split.onpointerup = split.onpointercancel = () => { if (!split.classList.contains('drag')) return; split.classList.remove('drag'); document.body.classList.remove('resizing'); keepUi(); };
  const flip = () => { ui.closed = !ui.closed; keepUi(); };
  split.ondblclick = flip;
  split.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); flip(); return; } const d = { ArrowLeft: -20, ArrowRight: 20 }[e.key]; if (d && !ui.closed) { e.preventDefault(); ui.w += d; keepUi(); } };
  /* ---- 右側に公式サイトを出す ---- */
  const refit = () => { layout(); if (openPop) settle(openPop); };
  let webSeq = 0; // 右側の中身を変えるたびに増やし、遅れて届いた前の表示を捨てる
  function closeWeb() { webSeq++; webShut = false; $('web').hidden = $('wsplit').hidden = true; $('webBody').textContent = ''; refit(); }
  // 開けたら true。false のときは、ふつうのリンクとして別のタブで開く
  const narrow = () => window.innerWidth <= 860 && !window.PHONE; // スマホ版は下の画面に出す（mobile/phone.js）
  function showWeb(url, name, embed) {
    if (narrow() || (!embed && mixed(url))) return false;
    webSeq++; const f = document.createElement('iframe'); // 毎回作り直し、「戻る」の履歴を増やさない
    // サイトの側から、このアプリの画面ごと移動させることは許さない
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'); f.referrerPolicy = 'no-referrer'; f.title = name + (embed ? 'のGoogleマップ' : 'の公式サイト');
    $('webName').textContent = name + (embed ? '（Googleマップ）' : ''); $('webOut').href = url; $('webBody').innerHTML = '<p class="note" role="status">読み込んでいます</p>'; f.style.visibility = 'hidden';
    const show = () => { f.style.visibility = ''; }; f.onload = show; setTimeout(show, 4000); f.src = embed || url; $('webBody').append(f);
    const was = $('web').hidden || webShut; webShut = $('web').hidden = $('wsplit').hidden = false; if (was) refit(); return true;
  }
  // Googleマップの施設情報（写真・評価・口コミ・営業時間など）を右側に出す。出せないときは簡易版の地図にする
  async function showPlace(a, pop) {
    const name = a.dataset.web, back = why => { if (my !== webSeq) return; clearTimeout(timer); showWeb(a.href, name, a.dataset.embed); if (why) $('webBody').insertAdjacentHTML('afterbegin', `<p class="note why">${why}</p>`); };
    const my = ++webSeq, body = $('webBody'), was = $('web').hidden || webShut; let timer = 0;
    $('webName').textContent = name + '（Googleマップ）'; $('webOut').href = a.href; body.innerHTML = '<p class="note" role="status">読み込んでいます</p>';
    webShut = $('web').hidden = $('wsplit').hidden = false; if (was) refit();
    for (let i = 0; i < 80 && pop.gid === undefined && pop.isOpen(); i++) { await new Promise(r => setTimeout(r, 200)); if (my !== webSeq) return; }
    if (!pop.gid && Basemap.rateUse.full()) return back('Googleの表示が今日の上限（150回）に達したため、地図を表示しています。');
    if (!pop.gid) return back('施設の情報が見つからないため、地図を表示しています。');
    if (!Basemap.rateUse.take()) return back('Googleの表示が今日の上限（150回）に達したため、地図を表示しています。');
    const d = document.createElement('gmp-place-details'), q = document.createElement('gmp-place-details-place-request'); q.place = pop.gid; d.className = 'gplace'; d.append(q, document.createElement('gmp-place-all-content'));
    timer = setTimeout(() => back('施設の情報を読み込めなかったため、地図を表示しています。'), 15000);
    d.addEventListener('gmp-load', () => { clearTimeout(timer); if (my === webSeq) body.querySelector('.note')?.remove(); });
    d.addEventListener('gmp-error', () => back('施設の情報を読み込めなかったため、地図を表示しています。'));
    if (pop.gwarn) body.insertAdjacentHTML('beforeend', `<p class="gwarn">${pop.gwarn}</p>`); body.append(d);
  }
  // Googleの枠の中のリンクは、どれを押しても別のタブで開いてしまう（部品の中は外から変えられない）。そこで、枠を押したら右側に施設情報を出す。
  // 下端の「Google Maps」と ⓘ（出典の表示）は、Googleの決まりなのでそのまま働かせる
  const mapsLink = () => openPop && openPop.isOpen() && openPop.getElement().querySelector('a[data-embed]');
  document.addEventListener('click', e => {
    const box = e.target.closest && e.target.closest('.grate gmp-place-search'), a = box && mapsLink();
    if (!a || !e.detail || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || e.clientY > box.getBoundingClientRect().bottom - 40) return;
    e.preventDefault(); e.stopImmediatePropagation(); a.click();
  }, true);
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-embed]'); if (!a || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || narrow() || !openPop || !openPop.getElement().contains(a) || !openPop.getElement().querySelector('.grate')) return;
    e.preventDefault(); e.stopImmediatePropagation(); showPlace(a, openPop);
  });
  document.addEventListener('click', e => { const a = e.target.closest('a[data-web]'); if (a && !e.ctrlKey && !e.shiftKey && !e.metaKey && !e.altKey && showWeb(a.href, a.dataset.web, a.dataset.embed)) e.preventDefault(); });
  // PC版では、外のページをアプリの上に重なる別のウィンドウで開く。安全のため開いた先とは切り離すので、同じウィンドウの使い回しはできず、少しずつずらして重ねる。Ctrl などを押しながらのときと、ブラウザに止められたときは、ふつうにタブで開く
  let subs = 0;
  document.addEventListener('click', e => {
    const a = e.target.closest('a[target=_blank]'); if (window.PHONE || !a || e.defaultPrevented || e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || !/^https?:/.test(a.href)) return;
    const W = window.outerWidth || screen.availWidth, H = window.outerHeight || screen.availHeight, w = Math.round(Math.min(screen.availWidth, Math.max(480, Math.min(1000, W * .6)))), h = Math.round(Math.min(screen.availHeight, Math.max(480, Math.min(900, H * .8)))), k = subs++ % 5 * 28;
    const sub = window.open('', '_blank', `popup=yes,width=${w},height=${h},left=${Math.round(window.screenX + Math.max(0, W - w - 40 - k))},top=${Math.round(window.screenY + Math.max(0, (H - h) / 2) + k)}`); if (!sub) return;
    e.preventDefault(); try { sub.opener = null; } catch (x) { /* 開いた先からアプリを動かせないようにする */ } sub.location.replace(a.href); sub.focus();
  });
  $('webClose').onclick = closeWeb;
  const ws = $('wsplit'); let wx = 0;
  ws.onpointerdown = e => { e.preventDefault(); ws.setPointerCapture(e.pointerId); ws.classList.add('drag'); document.body.classList.add('resizing'); };
  ws.onpointermove = e => { if (!ws.classList.contains('drag')) return; wx = window.innerWidth - e.clientX - 4; if (wx >= 150) { webShut = false; ui.web = Math.max(300, wx); layout(); } };
  const flipWeb = () => { webShut = !webShut; refit(); keepUi(); }; ws.ondblclick = flipWeb;
  ws.onpointerup = ws.onpointercancel = e => { if (!ws.classList.contains('drag')) return; ws.classList.remove('drag'); document.body.classList.remove('resizing'); if (e.type === 'pointerup' && !webShut && window.innerWidth - e.clientX < 150) closeWeb(); else refit(); keepUi(); };
  ws.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); flipWeb(); return; } const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d && !webShut) { e.preventDefault(); ui.web = Math.max(300, ui.web + d); refit(); keepUi(); } };
  // 上の行（アプリ名とタブ）も同じ操作で隠す
  const hs = $('hsplit'), flipHead = () => { ui.nohead = !ui.nohead; keepUi(); };
  let hy = 0, moved = false;
  hs.onpointerdown = e => { e.preventDefault(); hy = e.clientY; moved = false; hs.setPointerCapture(e.pointerId); hs.classList.add('drag'); };
  hs.onpointermove = e => { if (!hs.classList.contains('drag')) return; if (Math.abs(e.clientY - hy) > 5) moved = true; if (!moved) return; const hide = e.clientY < 28; if (hide !== ui.nohead) { ui.nohead = hide; layout(); } };
  hs.onpointerup = hs.onpointercancel = () => { if (hs.classList.contains('drag')) { hs.classList.remove('drag'); moved ? keepUi() : flipHead(); } };
  hs.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); flipHead(); } };
  window.addEventListener('resize', layout); layout();

  /* ---- 費用のめやす ---- 高速代・充電代は計算し、宿代・入浴代は本人が入れる（値段は場所ごとに覚える） */
  let costOpen = false; ['date', 'depart'].forEach(k => $(k).addEventListener('change', () => { if (redo) redo = { goal: redo.goal, badEv: redo.badEv }; }));
  const yenText = v => `約${(Math.round(v / 10) * 10).toLocaleString()}円`;
  const CONVYEN = 2500; // コンビニRVパークの宿代の初めの値。ローソンの発表（2026-11-06）は、1回1区画 2,500〜3,000円
  const yenOf = o => store.cost.yen[o.k] ?? o.def; // 本人が入れた金額が先
  function costOf(p) {
    const fast = p.days.flatMap(d => d.charges).filter(c => c.station).reduce((a, c) => a + c.min, 0), last = p.days[p.days.length - 1], used = last.last.role === 'goal' ? Math.max(0, p.days[0].socStart - last.socEnd) * BATT / 100 : 0, key = tripKey(p.req.dests);
    const auto = [['高速・有料道路', p.approx ? 0 : p.yen, p.approx ? '計算できませんでした' : ''], fast > 0 && ['急速充電', fast * store.cost.min, dur(fast)], used >= 1 && ['帰ってからの自宅の充電', used * store.cost.home, `${Math.round(used)}kWh`]].filter(Boolean), asks = [], at = new Map();
    p.days.forEach(d => { if (!d.night || d.night.spot.kind === 'michi') return; const s = d.night.spot, k = 's:' + s.id, was = at.get(k); if (was) was.x++; else { const o = { k, n: '宿代　' + s.name, x: 1, ...(s.kind === 'conv' ? { def: CONVYEN, sub: '2,500〜3,000円。予約の金額に直せます' } : {}) }; at.set(k, o); asks.push(o); } });
    p.days.forEach(d => d.stops.forEach(s => { if (s.role === 'dest' && s.bath) asks.push({ k: 'b:' + s.lat + ',' + s.lon, n: '入浴　' + s.name, x: 1 }); }));
    if (p.shipMin) asks.push({ k: 'f:' + key, n: '船の運賃', x: 1 }); asks.push({ k: 'o:' + key, n: '食事・入場料・駐車場など', x: 1, free: true });
    const sum = auto.reduce((a, x) => a + x[1], 0) + asks.reduce((a, o) => a + (yenOf(o) || 0) * o.x, 0), blank = asks.filter(o => !o.free && yenOf(o) == null).length;
    return { auto, asks, sum, blank };
  }
  const costHead = c => `費用のめやす：<b>${yenText(c.sum)}</b>${c.blank ? `<small>（未入力${c.blank}件を除く）</small>` : ''}`;
  function costHtml(p) {
    const c = costOf(p), num = (attr, v, label) => `<input type="number" inputmode="numeric" min="0" max="9999999" ${attr} value="${v ?? ''}" aria-label="${esc(label)}" placeholder="円">`;
    return `<details class="costs" ${costOpen ? 'open' : ''}><summary>${costHead(c)}</summary><ul>${c.auto.map((x, i) => `<li><span>${x[0]}${x[2] ? `<small>${x[2]}</small>` : ''}</span><b data-auto="${i}">${yenText(x[1])}</b></li>`).join('')}${c.asks.map(o => `<li><span>${esc(o.n)}${o.x > 1 ? `<small>1泊分。${o.x}泊で計算</small>` : ''}${o.sub ? `<small>${o.sub}</small>` : ''}</span>${num(`data-yen="${esc(o.k)}"`, yenOf(o), o.n + '（円）')}</li>`).join('')}</ul><p class="rates"><span>急速充電 1分 ${num('data-rate="min"', store.cost.min, '急速充電の1分あたりの料金')}円</span> <span>自宅の電気 1kWh ${num('data-rate="home"', store.cost.home, '自宅の電気の1kWhあたりの料金')}円</span></p><p>充電の単価は仮の値です。お使いの充電カードの料金に直してください。宿代などは、入れると場所ごとに覚えます。</p></details>`;
  }
  $('planOut').addEventListener('input', e => {
    const { yen, rate } = e.target.dataset; if (!plan || (!yen && !rate)) return; const v = e.target.value === '' ? null : +e.target.value; if (v != null && !e.target.checkValidity()) return;
    if (yen) { if (v == null) delete store.cost.yen[yen]; else store.cost.yen[yen] = v; } else if (v != null) store.cost[rate] = v;
    const c = costOf(plan), box = e.target.closest('.costs'); box.querySelector('summary').innerHTML = costHead(c); c.auto.forEach((x, i) => { box.querySelector(`[data-auto="${i}"]`).textContent = yenText(x[1]); });
  });
  $('planOut').addEventListener('change', e => { const k = e.target.dataset.yen; if (k && e.target.value === '') e.target.value = (costOf(plan).asks.find(o => o.k === k) || {}).def ?? ''; /* 消したら初めの値に戻す */ if (k || e.target.dataset.rate) save(); });
  $('planOut').addEventListener('toggle', e => { if (e.target.isConnected && e.target.matches('.costs')) costOpen = e.target.open; }, true);

  /* ---- 旅の受け渡し ---- 旅の中身を縮めてリンクの # の後ろに入れる。# の後ろはサーバーへ送られない。QRコードは端末の中で作る（qr.js） */
  const APPURL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin + '/phone_site/' : 'https://black8123.github.io/carcam/', shareBox = $('shareBox');
  const b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 4096) s += String.fromCharCode(...a.subarray(i, i + 4096)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, r2 = v => Math.round(v * 100) / 100;
  const shrink = async t => b64(new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()));
  async function expand(s) {
    const a = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), rd = new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), out = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 2e5) throw new Error('大きすぎる'); out.push(value); } return new TextDecoder().decode(await new Blob(out).arrayBuffer());
  }
  async function shareUrl() {
    const p = packPlan(), q = p.req, pt = o => [o.name, o.lat, o.lon], yen = costOf(plan).asks.filter(o => store.cost.yen[o.k] != null).map(o => [o.k, store.cost.yen[o.k]]);
    const o = { v: 1, n: p.name, m: p.named ? 1 : 0, s: pt(q.start), ...(q.goal ? { g: pt(q.goal) } : {}), d: q.dests.map(d => [...pt(d), (d.via ? 1 : 0) + (d.bath ? 2 : 0) + (d.sleep ? 4 : 0) + (d.point ? 8 : 0), d.stay || 0, d.shop >= 0 ? d.shop : -1, d.fest ? d.fest.id : '']),
      r: [q.date, q.departMin, +!!q.round, +!!q.more, q.maxMin, q.stayMin, q.detourKm, +!!q.onsen, +!!q.noToll, +!!q.rvev, q.kinds.join(' '), q.arrive || 0, q.restMin || 0, +!!q.cold], p: p.spots.map(x => [x.id, x.name, x.spot.kind, x.spot.lat, x.spot.lon, x.spot.pref || '', x.leg, r2(x.t), r2(x.off), +!!x.fixed]), ...(Object.keys(p.meals).length ? { e: p.meals } : {}), ...(p.apart ? { a: p.apart } : {}), ...(p.eats ? { l: p.eats } : {}), ...(p.ways ? { w: p.ways } : {}) };
    let t = await shrink(JSON.stringify({ ...o, y: yen })); if (t.length > 1300) t = await shrink(JSON.stringify(o)); return APPURL + '#t=' + t;
  }
  // 受け取った中身は、決まった形のものだけを拾って組み直す
  function fromShare(o) {
    const str = (x, n = 80) => typeof x === 'string' ? x.slice(0, n) : '', num = (x, a, b, d) => Number.isFinite(x) && x >= a && x <= b ? x : d, pt = a => { if (!Array.isArray(a) || !str(a[0]) || num(a[1], 20, 50, null) === null || num(a[2], 120, 155, null) === null) throw new Error('場所の形が違う'); return { name: str(a[0]), lat: a[1], lon: a[2] }; };
    if (!o || o.v !== 1 || !Array.isArray(o.d) || !Array.isArray(o.r) || !Array.isArray(o.p) || !o.d.length || o.d.length > 40 || o.p.length > 20 || !/^\d{4}-\d\d-\d\d$/.test(o.r[0])) throw new Error('旅の形が違う'); const r = o.r;
    const dests = o.d.map(a => { const f = festById.get(a[6]), b = num(a[3], 0, 15, 0); return { ...pt(a), ...(b & 1 ? { via: true } : {}), ...(b & 2 ? { bath: true } : {}), ...(b & 4 ? { sleep: true } : {}), ...(b & 8 ? { point: true } : {}), ...(num(a[4], 5, 1440, 0) ? { stay: a[4] } : {}), ...(SHOPK[a[5]] ? { shop: a[5] } : {}), ...(f ? { fest: festSpot(f).fest } : {}) }; });
    const spots = o.p.map(a => { const q = pt([a[1], a[3], a[4]]), id = str(a[0], 200), dest = a[2] === 'dest'; if (!id || (!dest && !KINDS[newKind({ id, kind: a[2] }).kind])) throw new Error('宿の形が違う'); return { id, name: q.name, leg: num(a[6], 0, 40, 0) | 0, t: num(a[7], 0, 1e5, 0), off: num(a[8], 0, 200, 0), ...(a[9] ? { fixed: true } : {}), spot: { id, kind: a[2], ...(dest ? { dest: true } : {}), ...q, pref: str(a[5], 10), f: '', cap: '' } }; });
    const p = { id: 'p' + Date.now(), name: str(o.n, 40), named: o.m === 1, title: '', meals: o.e && typeof o.e === 'object' ? o.e : {}, apart: Array.isArray(o.a) ? o.a.filter(Number.isInteger) : [], ...(o.l && typeof o.l === 'object' ? { eats: o.l } : {}), ...(o.w && typeof o.w === 'object' ? { ways: o.w } : {}), spots, req: { start: pt(o.s), ...(o.g ? { goal: pt(o.g) } : {}), dests, date: r[0], departMin: num(r[1], 0, 1439, 540), round: !!r[2], more: !!r[3], maxMin: num(r[4], 60, 900, 300), stayMin: num(r[5], 5, 1440, 120), detourKm: num(r[6], 1, 100, 15), onsen: !!r[7], noToll: !!r[8], rvev: !!r[9], kinds: str(r[10], 200).split(' ').filter(k => KINDS[k]), arrive: [900, 1020, 1080, 1140, 1260].includes(r[11]) ? r[11] : 0, restMin: [90, 120].includes(r[12]) ? r[12] : 0, cold: !!r[13], favs: [], nights: spots.length || -1 } };
    p.title = destNames(dests) + ' ' + (spots.length ? spots.length + '泊' : '日帰り');
    return { p: clean({ plans: [p] }).plans[0], yen: (Array.isArray(o.y) ? o.y : []).filter(x => Array.isArray(x) && typeof x[0] === 'string' && num(x[1], 0, 1e7, null) !== null).slice(0, 40) };
  }
  const openBox = h => { shareBox.innerHTML = h; if (!shareBox.open) shareBox.showModal(); };
  const copyText = async (t, inp) => { try { await navigator.clipboard.writeText(t); return true; } catch (e) { inp.select(); return document.execCommand('copy'); } };
  async function openShare() {
    let u; try { u = await shareUrl(); } catch (e) { console.error(e); return say('リンクを作れませんでした。ブラウザを新しくしてから、もう一度お試しください。'); }
    const qr = window.PHONE ? null : window.makeQR(u), n = qr && qr.length + 8, warn = '<p class="note">リンクには、出発地の場所も入っています。ほかの人に送るときは気をつけてください。</p>';
    openBox(`<h2 id="shareTitle">${window.PHONE ? 'リンクで送る' : 'スマホに送る'}</h2>${qr ? `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="この旅のQRコード" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${qr.map((l, y) => l.map((c, x) => c ? `M${x + 4} ${y + 4}h1v1h-1z` : '').join('')).join('')}"/></svg><p>スマホのカメラで読み取ってリンクを開くと、この旅がスマホ版に入ります。</p>` : window.PHONE ? '<p>PCでは、受け取ったリンクを、「お気に入り」の中の「送られてきた旅を開く」に貼り付けると開けます。</p>' : '<p>旅が長くてQRコードに入りません。リンクをコピーして、メールなどでスマホに送ってください。</p>'}<div class="gotrow"><input readonly aria-label="この旅のリンク" value="${esc(u)}"><button type="button" data-s="copy">コピー</button></div>${warn}<div class="actions">${window.PHONE && navigator.share ? '<button type="button" class="primary" data-s="send">送る</button>' : ''}<button type="button" data-s="x">閉じる</button></div>`);
    shareBox.onclick = async e => { const k = e.target.dataset.s, inp = shareBox.querySelector('input'); if (k === 'x') shareBox.close(); if (k === 'copy') e.target.textContent = await copyText(u, inp) ? 'コピーしました' : 'コピーできません'; if (k === 'send') navigator.share({ title: 'CarCamPlanner', url: u }).catch(() => { /* やめただけ */ }); };
  }
  /* ---- カレンダーに入れる ---- 1日を1件としてGoogleカレンダーの入力画面を開くか、予定を1件ずつのファイル（.ics）にする。出発地の名前は入れない（カレンダーを家族などと共有していることがあるため） */
  const CALPIC = '<path d="M4 5.5h16v15H4zM4 10h16M8 3v4M16 3v4M12 12.5v5M9.5 15h5"/>';
  // その日の0時からの分を、世界標準時の書き方にする。画面の時刻と同じく5分きざみ
  const calAt = (d, m) => { const [y, mo, da] = plan.req.date.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, da + d.off, -9, Math.round(m / 5) * 5)).toISOString().replace(/[-:]|\.\d+/g, ''); };
  function calSteps(d) {
    const out = [], home = s => s.kind === 'goal' && samePt(s.p, plan.req.start);
    todaySteps(d).forEach(s => {
      const i = s.e ? d.events.indexOf(s.e) : -1, eat = i >= 0 && (d.events[i + 1] || {}).type === 'lunch' && d.events[i + 1].at ? d.events[i + 1] : null;
      const name = { night: '泊: ', bath: '入浴: ', charge: s.eat ? '充電と昼食: ' : '充電: ', rest: '休憩: ' }[s.kind] || '';
      out.push({ ...s, name: home(s) ? '帰着' : name + s.name, dep: eat ? eat.at - (eat.hopMin || 0) : s.dep });
      if (eat && eat.hop === 'both') out.push({ kind: 'dest', name: s.name + '（続き）', p: s.p, arr: eat.at + eat.eat + eat.hopMin, dep: s.e.clock + s.e.stay + eat.stay });
    });
    d.events.forEach(e => { if (e.type === 'again') out.push({ kind: 'dest', name: e.name + '（続き）', p: e.stop, arr: e.clock, dep: e.clock + e.stay }); });
    return out.map((s, i) => [s, i]).sort((a, b) => a[0].arr == null || b[0].arr == null ? a[1] - b[1] : a[0].arr - b[0].arr || a[1] - b[1]).map(x => x[0]);
  }
  const calDay = d => { const l = calSteps(d); return [`${clock(d.depart)} 出発`, ...l.filter(s => s.arr != null).map(s => `${clock(s.arr)}${s.dep != null && s.dep > s.arr ? '〜' + clock(s.dep) : ''} ${s.name}`), ...l.filter(s => s.arr == null).map(s => s.name), `走行 約${Math.round(d.km)}km・運転 ${dur(d.min)}`]; };
  const calTitle = d => packPlan().name + (plan.days.length > 1 ? `（${d.off + 1}日目）` : ''), calPlace = d => { const s = calSteps(d).find(x => x.kind === 'dest'); return s ? s.name.replace(/（続き）$/, '') : ''; };
  const calUrl = d => 'https://calendar.google.com/calendar/render?action=TEMPLATE&ctz=Asia%2FTokyo&dates=' + calAt(d, d.depart) + '%2F' + calAt(d, d.arriveClock) + '&text=' + encodeURIComponent(calTitle(d)) + '&location=' + encodeURIComponent(calPlace(d)) + '&details=' + encodeURIComponent(calDay(d).join('\n').slice(0, 600));
  function calFile() {
    const t = s => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n'), out = [], now = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), key = plan.req.date + '-' + Date.now().toString(36);
    // 1行は75バイトまで。日本語は1文字3〜4バイトなので、18文字ごとに折り返す
    const put = s => { const c = Array.from(s); for (let i = 0; i < c.length; i += 18) out.push((i ? ' ' : '') + c.slice(i, i + 18).join('')); };
    const add = (d, from, to, name, p, memo) => { out.push('BEGIN:VEVENT'); put(`UID:${key}-${out.length}@carcamplanner`); out.push('DTSTAMP:' + now, 'DTSTART:' + from, 'DTEND:' + to); put('SUMMARY:' + t(name)); if (p) put('LOCATION:' + t(p)); if (memo) put('DESCRIPTION:' + t(memo)); out.push('END:VEVENT'); };
    out.push('BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CarCamPlanner//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'); const trip = packPlan().name;
    plan.days.forEach((d, i) => {
      const l = calSteps(d), baths = l.filter(s => s.kind === 'bath').map(s => s.name), next = plan.days[i + 1], first = l.find(s => s.arr != null);
      add(d, calAt(d, d.depart), calAt(d, first ? Math.max(d.depart + 5, first.arr) : d.arriveClock), (i ? '' : '旅の') + '出発', '', trip + '\n' + calDay(d).join('\n'));
      l.filter(s => s.arr != null).forEach(s => add(d, calAt(d, s.arr), s.kind === 'night' && next ? calAt(next, next.depart) : calAt(d, Math.max(s.arr + 15, s.dep || 0)), s.name, s.kind === 'goal' || (s.p && s.p.point) || (s.kind === 'charge' && !s.st) ? '' : s.p && s.p.name || '', [/^(lunch|charge|ferry)$/.test(s.kind) && s.sub, s.kind === 'night' && baths.join('、')].filter(Boolean).join('\n')));
    });
    out.push('END:VCALENDAR'); return out.join('\r\n') + '\r\n';
  }
  function openCal() {
    const sp = window.PHONE;
    openBox(`<h2 id="shareTitle">カレンダーに入れる</h2><h3>Googleカレンダーに1日ずつ</h3><p>押すと、その日の旅程が入った入力画面が開きます。内容を見て「保存」を押すと入ります。</p><ul class="callist">${plan.days.map(d => `<li><a href="${esc(calUrl(d))}" target="_blank" rel="noopener"><b>${d.off + 1}日目 ${dateOf(plan.req.date, d.off)}</b><span>${clock(d.depart)}〜${clock(d.arriveClock)}</span></a></li>`).join('')}</ul><details><summary>目的地・昼食・宿を別々の予定にする</summary><p>${sp ? '予定のファイルを保存します。保存したファイルを開き、カレンダーのアプリを選んでください。開けないときは、上の「1日ずつ」を使ってください。' : '予定のファイルを保存します。Googleカレンダーの「設定」→「インポート / エクスポート」で、そのファイルを選ぶと入ります。'}</p><button type="button" data-s="ics">予定のファイルを保存</button></details><p class="note">旅程を作り直しても、入れた予定は変わりません。古い予定を消してから、入れ直してください。</p><div class="actions"><button type="button" data-s="x">閉じる</button></div>`);
    shareBox.onclick = e => { const k = e.target.dataset.s; if (k === 'x') shareBox.close(); if (k === 'ics') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([calFile()], { type: 'text/calendar' })); a.download = `CarCamPlanner_${plan.req.date}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); e.target.textContent = '保存しました'; } };
  }
  // リンクから旅を受け取る。開く前に必ず確かめる
  async function takeShare(text) {
    const m = /#t=([\w-]{20,8000})/.exec(text); if (!m) return 'このアプリで作ったリンクではありません。'; let g; try { g = fromShare(JSON.parse(await expand(m[1]))); if (!g.p) throw new Error('旅の形が違う'); } catch (e) { console.warn(e); return 'リンクを読み取れませんでした。リンク全体が入っているか確かめてください。'; }
    const p = g.p, lose = plan && !store.plans.some(x => sigOf(x) === sigOf(packPlan()));
    openBox(`<h2 id="shareTitle">旅を受け取りました</h2><p><b>${esc(p.name || p.title)}</b><br>${esc(p.title)}<br>${dateOf(p.req.date, 0)}出発${p.spots.length ? `<br>宿: ${p.spots.map(s => esc(s.name)).join('、')}` : ''}</p>${lose ? '<p class="warn">いま表示している旅は、まだ保存していません。開くと、受け取った旅に置き換わります。</p>' : ''}<div class="actions"><button type="button" class="primary" data-s="ok">保存して開く</button><button type="button" data-s="x">やめる</button></div>`);
    shareBox.onclick = async e => {
      const k = e.target.dataset.s; if (k === 'x') return shareBox.close(); if (k !== 'ok') return; e.target.disabled = true;
      g.yen.forEach(([a, v]) => { store.cost.yen[a] = v; }); const old = store.plans.find(x => sigOf(x) === sigOf(p)); if (!old) store.plans.unshift(p); save(); drawSaved(); await loadPlan(old || p, e.target); shareBox.close();
    }; return '';
  }
  $('gotGo').onclick = async () => { $('gotMsg').textContent = await takeShare($('gotLink').value.trim()); if (!$('gotMsg').textContent) $('gotLink').value = ''; };
  async function fromHash() { const h = location.hash; if (!h.startsWith('#t=')) return; history.replaceState(null, '', location.pathname + location.search); await window.APP.ready; const e = await takeShare(h); if (e) alert(e); }
  window.addEventListener('hashchange', fromHash);

  /* ---- 「旅を進める」の画面（スマホ版。もとの名前は当日モード） ---- 次の行き先とナビのボタンだけを大きく出す。遅れたときは、いまの場所と時刻から残りを組み直す */
  const TODAY = 'carcam.today'; let td = { sig: '', day: 0, at: 0, delay: 0, orig: null }; try { const t = JSON.parse(localStorage.getItem(TODAY)); if (t && typeof t.sig === 'string' && Number.isInteger(t.day) && Number.isInteger(t.at)) td = { ...td, ...t, delay: +t.delay || 0 }; } catch (e) { /* 最初から */ }
  const keepToday = () => { try { localStorage.setItem(TODAY, JSON.stringify(td)); } catch (e) { /* 閉じるまで有効 */ } }, daySig = () => JSON.stringify([plan.req.date, plan.req.first ?? '', tripKey(plan.req.dests), plan.chosen.map(c => c.spot.id)]);
  const todayBox = document.createElement('dialog'); todayBox.id = 'today'; todayBox.setAttribute('aria-label', '旅を進める'); document.body.append(todayBox);
  const evKey = s => s.name + '|' + s.lat.toFixed(3), nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  // その日の0時からの、いまの時刻（分）。夜中の4時までは前の日の続きとみる。旅のその日でなければ null
  const dayNow = d => { const t = iso(new Date()), m = nowMin(); return t === isoDay(plan.req.date, d.off) ? m : m < 240 && t === isoDay(plan.req.date, d.off + 1) ? m + 1440 : null; }, onDay = d => dayNow(d) != null;
  let inns = null; // 代わりの宿を選んでいる間の { at: いまの場所, near: 予定の宿から測ったか, k: 種類, n: 出す数 }
  function todaySteps(d) {
    const out = [];
    d.events.forEach((e, k) => {
      const o = { t: e.t, arr: e.clock, dep: e.clock + e.stay };
      if (e.type === 'dest' && !e.stop.slept) out.push({ ...o, kind: e.stop.bath ? 'bath' : 'dest', name: e.name, p: e.stop, stop: e.stop, e, pic: placePic(e.stop), ...(e.stop.bath ? { arr: null, dep: null } : {}) });
      if (e.type === 'lunch') { const on = e.at || e.clock + (e.hop === 'to' ? e.hopMin : 0), m = meals[mealKey(d, e)]; out.push({ ...o, arr: on, dep: on + e.eat, kind: 'lunch', name: m && m.name ? '昼食: ' + m.name : '昼食', p: m && Number.isFinite(m.lat) ? m : null, sub: e.place ? e.place + 'の周辺' : m ? '選んだお店' : '途中のお店で', find: m ? null : mealAt(d, e) }); }
      if (e.type === 'charge') { const c = e.charge; out.push({ ...o, kind: 'charge', name: c.station ? c.station.name : 'この付近で充電が必要', p: c.station || c.pos, st: c.station, eat: c.eat, sub: `${c.eat ? '充電と昼食' : '充電'} ${pct(c.from)} → ${pct(c.to)}` }); }
      if (e.type === 'ferry') out.push({ ...o, kind: 'ferry', name: e.ship.name || 'フェリー', p: e.ship, sub: '船に乗る' });
      if (e.type === 'rest') out.push({ ...o, kind: 'rest', name: e.spot.name, p: e.spot, sub: '休憩' });
    });
    if (d.night) out.push({ t: d.min, arr: d.arriveClock, kind: 'night', name: d.night.spot.name, p: d.night.spot, pic: placePic(d.night.spot), sub: '今夜の宿' });
    else if (d.last.role !== 'dest' || d.last.bath) out.push({ t: d.min, arr: d.arriveClock, kind: 'goal', name: d.last.name, p: d.last, sub: '到着' });
    return out;
  }
  // いまの電池の見込み。最後に済ませた行き先までの運転時間で按分する
  function socNow(d, steps) {
    const used = d.socStart - d.socEnd + d.charges.reduce((a, c) => a + c.to - c.from, 0), past = steps.slice(0, td.at), t = past.length ? past[past.length - 1].t : 0, c = d.charges[past.filter(x => x.kind === 'charge').length - 1];
    return Math.max(5, Math.min(100, Math.round((c ? c.to : d.socStart) - Math.max(0, t - (c ? c.t : 0)) * used / (d.min || 1))));
  }
  const navUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(5)},${p.lon.toFixed(5)}&travelmode=driving&dir_action=navigate`;
  function openToday() {
    if (!plan) return; const s = daySig(), i = plan.days.findIndex(onDay); if (td.sig !== s) td = { sig: s, day: Math.max(0, i), at: 0, delay: 0, orig: null }; else if (i >= 0 && i !== td.day && !(plan.days[td.day] && onDay(plan.days[td.day]))) td = { ...td, day: i, at: 0, delay: 0 };
    inns = null; keepToday(); drawToday(); if (!todayBox.open) todayBox.showModal(); todayBox.scrollTop = 0;
  }
  /* 代わりの宿。満車のときや、うるさくて眠れないときに、いまの場所から近い順に出す。空きは分からないので、電話とサイトを添える */
  const INNK = { car: ['RVパーク・道の駅など', s => isRv(s.kind) || ['conv', 'other', 'michi'].includes(s.kind)], camp: ['キャンプ場', s => s.kind === 'auto' || s.kind === 'camp'], hotel: ['ホテル', s => s.kind === 'hotel'] };
  function innList(d) {
    const m = +isoDay(plan.req.date, d.off).slice(5, 7), bad = new Set(inns.bad), on = d.stops.concat(d.from, { ...inns.at });
    return data.spots.filter(s => INNK[inns.k][1](s) && s.id !== d.night.spot.id && !bad.has(s.id) && P.season(s, m) !== 'closed' && !P.shut(s, plan.req.date, d.off) && !P.overSea(s, on))
      .map(s => ({ s, km: P.km(inns.at.lat, inns.at.lon, s.lat, s.lon), ask: P.season(s, m) === 'ask' })).filter(x => x.km > .15 && x.km < 80).sort((a, b) => a.km - b.km);
  }
  const kmText = k => k < 1 ? Math.max(50, Math.round(k * 20) * 50) + 'm' : k < 10 ? k.toFixed(1) + 'km' : Math.round(k) + 'km', telLink = v => { const t = String(v || '').split(';')[0].replace(/^\+81[-\s]?0?/, '0').trim(); return t ? `<a class="tdlink" href="tel:${esc(t.replace(/[^\d+#*]/g, '').replace('#', '%23'))}">電話 ${esc(t)}</a>` : ''; };
  function drawInns(msg = '') {
    const d = plan.days[td.day], all = innList(d), l = all.slice(0, inns.n);
    todayBox.innerHTML = `<div class="tdhead"><b>近くの別の宿</b><button type="button" data-td="innx">戻る</button></div>${msg ? `<p class="warn" role="status">${esc(msg)}</p>` : ''}
      <p class="tdnow">予定の宿: ${esc(d.night.spot.name)}</p><div class="tdtabs" role="group" aria-label="宿の種類">${Object.entries(INNK).map(([k, v]) => `<button type="button" data-td="innk" data-k="${k}" aria-pressed="${k === inns.k}">${v[0]}</button>`).join('')}</div>
      <p class="note">${inns.near ? '現在地が分からないため、予定の宿から近い順です。' : 'いまいる所から近い順です。'}距離は直線です。空きと受付時間は、行く前に確かめてください。</p>
      ${l.length ? `<ul class="tdinns">${l.map(({ s, km, ask }) => { const u = safeUrl(s.id in SITES ? SITES[s.id] : s.url); return `<li><h3>${placePic(s)}<span>${esc(s.name)}</span><b>${kmText(km)}</b></h3><p>${esc(isRv(s.kind) ? 'RVパーク' : s.kind === 'other' ? '車中泊できる所' : KINDS[s.kind].n)}${feats(s) ? '・' + feats(s) : ''}${ask ? '・冬の営業は要確認' : ''}</p><div>${telLink(s.tel)}${u ? `<a class="tdlink" href="${esc(u)}" target="_blank" rel="noopener">サイト</a>` : ''}<a class="tdlink" href="${esc(mapUrl(s))}" target="_blank" rel="noopener">地図</a><button type="button" class="primary" data-td="innok" data-id="${esc(s.id)}">ここに変える</button></div></li>`; }).join('')}</ul>${all.length > l.length ? '<button type="button" data-td="innmore">さらに表示</button>' : ''}` : '<p class="tdnow">80km以内に見つかりませんでした。別の種類を選んでください。</p>'}`;
  }
  const mapUrl = gmap;
  async function openInns(b) {
    const d = plan.days[td.day]; b.disabled = true; b.textContent = '現在地を調べています'; let at = null; try { at = await where(); } catch (e) { /* 予定の宿から探す */ }
    if (!todayBox.open) return; inns = { at: at || d.night.spot, near: !at, k: 'car', n: 6, bad: [d.night.spot.id, ...(td.bad || [])] }; drawInns(); todayBox.scrollTop = 0;
  }
  function drawToday(msg = '') {
    if (inns) return drawInns(msg);
    const d = plan.days[td.day] || plan.days[0], steps = todaySteps(d), live = onDay(d), at = Math.min(td.at, steps.length), x = steps[at], was = steps[at - 1], now = dayNow(d), late = live && x && x.arr != null ? Math.max(td.delay, now - x.arr) : td.delay, est = m => clock(m + (live ? Math.max(0, late) : 0)), over = live && !!x && x.arr != null && now > x.arr + td.delay + 5;
    const plans = live && x && late >= 10 ? `<p class="late">予定より約${dur(late)}${over ? '以上' : ''}遅れています</p>` : '';
    const gap = x && x.e && !x.e.stop.bath ? openState({ ...x.e, clock: x.arr + Math.max(0, late) }, d) : null;
    todayBox.innerHTML = `<div class="tdhead"><b>旅を進める</b>${plan.days.length > 1 ? `<select data-td="day" aria-label="日">${plan.days.map((y, i) => `<option value="${i}" ${i === td.day ? 'selected' : ''}>${y.off + 1}日目 ${dateOf(plan.req.date, y.off)}</option>`).join('')}</select>` : `<span>${dateOf(plan.req.date, d.off)}</span>`}<button type="button" class="tdsos" data-td="sos">もしもの時</button><button type="button" data-td="x">閉じる</button></div>
      ${msg ? `<p class="warn" role="status">${esc(msg)}</p>` : ''}${live ? '' : '<p class="note">今日は、この日の旅の日ではありません。時刻は予定のまま出しています。</p>'}${plans}
      ${at ? `<p class="tdnow">いま：${esc(was.name)}${was.dep != null && x ? `<br>${est(was.dep)}に出発の予定` : ''}</p>` : `<p class="tdnow">${clock(d.depart)}に出発：${esc(d.from.name)}</p>`}
      ${x ? `<div class="tdcard"><small>次の行き先</small><h2>${x.pic || ''}<span>${esc(x.name)}</span></h2>${x.sub ? `<p>${esc(x.sub)}</p>` : ''}${x.arr != null ? `<p class="tdtime">${over ? `<b>${clock(x.arr + td.delay)}</b> に着く予定でした` : `<b>${est(x.arr)}</b> に着く予定`}</p>` : ''}${gap ? `<p class="ask">${gap.text}</p>` : ''}
        ${x.p ? `<a class="tdnav" href="${esc(navUrl(x.p))}" target="_blank" rel="noopener">${line(ACTICON.today)}ナビを開く</a>` : x.find ? `<a class="tdnav" href="${esc(nearUrl(x.find))}" target="_blank" rel="noopener">近くのお店を探す</a>` : ''}
        <button type="button" class="primary tdgo" data-td="next">${x.kind === 'lunch' ? '昼食を始めた' : '着いた'}</button>
        ${x.kind === 'charge' && x.st ? '<button type="button" data-td="bad">使えなかった。別の充電器にする</button>' : x.kind === 'dest' || x.kind === 'bath' ? '<button type="button" data-td="skip">ここに寄らずに組み直す</button>' : ''}</div>` : `<div class="tdcard"><h2><span>この日の予定は終わりです</span></h2>${plan.days[td.day + 1] ? `<p>明日は${clock(plan.days[td.day + 1].depart)}に出発の予定です。</p>` : '<p>おつかれさまでした。</p>'}</div>`}
      ${at ? '<button type="button" class="link" data-td="back">1つ前に戻す</button>' : ''}
      ${steps.length > at + 1 ? `<h3>このあと</h3><ol class="tdlist">${steps.slice(at + 1).map(y => `<li><time>${y.arr == null ? '' : est(y.arr)}</time><span>${esc(y.name)}${y.sub ? `<small>${esc(y.sub)}</small>` : ''}</span></li>`).join('')}</ol>` : ''}
      ${x ? `<div class="tdredo"><h3>予定がずれたとき</h3><div class="tdsoc"><label for="tdSoc">いまの電池</label><input type="number" id="tdSoc" inputmode="numeric" min="5" max="100" value="${socNow(d, steps)}"><span>%</span></div><button type="button" data-td="redo" ${live ? '' : 'disabled'}>いまの場所と時刻で組み直す</button><p class="note">${live ? '宿と残りの行き先はそのままで、時刻と充電を計算し直します。電池は車の表示に合わせて直してください。' : '旅の当日に使えます。'}</p></div>` : ''}${d.night ? `<div class="tdredo"><h3>満車や、うるさくて眠れないとき</h3><button type="button" data-td="inns" ${live ? '' : 'disabled'}>近くの別の宿に変える</button>${live ? '' : '<p class="note">旅の当日に使えます。</p>'}</div>` : ''}${td.orig ? '<button type="button" class="link" data-td="orig">組み直す前の旅程に戻す</button>' : ''}`;
  }
  const where = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: Math.round(p.coords.latitude * 1000) / 1000, lon: Math.round(p.coords.longitude * 1000) / 1000 }), no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }) : no(new Error('none')));
  // how: redo いまの場所で / skip 次に寄らない / bad 充電器が使えなかった / inn 今夜の宿を inn に変える
  async function redoToday(how, inn) {
    const d = plan.days[td.day], steps = todaySteps(d), left = steps.slice(td.at), x = left[0], soc0 = Math.min(100, Math.max(5, +($('tdSoc') || {}).value || socNow(d, steps))), bad = (plan.req.badEv || []).concat(how === 'bad' && x.st ? [evKey(x.st)] : []); if (!onDay(d)) return drawToday('組み直しは、旅の当日に使えます。'); if (busyPlan()) return;
    todayBox.querySelectorAll('button, select').forEach(b => { b.disabled = true; }); const btn = inn ? [...todayBox.querySelectorAll('[data-td=innok]')].find(b => b.dataset.id === inn.id) : todayBox.querySelector(`[data-td=${how}]`), back = inns; inns = null; btn.textContent = '組み直しています'; let here; try { here = await where(); } catch (e) { inns = back; return drawToday(e && e.code === 1 ? '現在地の利用が許可されていません。スマホの設定で許可してください。' : '現在地が分かりませんでした。もう一度お試しください。'); }
    const keep = s => s.role === 'dest' && (s.slept ? !inn : left.some((y, i) => y.stop === s && !(how === 'skip' && i === 0))), dests1 = [], spots = [];
    plan.days.slice(td.day).forEach((y, i) => { y.stops.filter(s => i ? s.role === 'dest' : keep(s)).forEach(s => dests1.push(copy({ ...s, stay: s.full || s.stay }))); if (y.night) { const c0 = plan.chosen[y.last.night], c = inn && !i ? { spot: inn, t: c0.t, off: 0 } : c0; spots.push({ id: c.spot.id, name: c.spot.name, spot: c.spot, leg: dests1.length, t: c.t, off: c.off, ...(c.fixed ? { fixed: true } : {}) }); } });
    if (!dests1.length && !plan.req.round && !spots.length) return drawToday('残りの行き先がないため、組み直せません。');
    const shift = k => { const m = /^day(\d+)$/.exec(k); return m ? 'day' + (m[1] - d.off) : k; }, before = packPlan(), orig = td.orig || { ...before, id: openId || 'p0' }, old = plan, name = ownName(plan) || tripOf(plan).name;
    const p = { ...before, id: openId, name, named: true, meals: Object.fromEntries(Object.entries(before.meals).map(([k, m]) => [shift(k), m])), apart: [...apart].map(n => n - d.off).filter(n => n >= 0), eats: Object.fromEntries([...eats].filter(([n, v]) => n > d.off || (n === d.off && v.m !== 'drive')).map(([n, v]) => [n - d.off, v])), spots, req: { ...before.req, start: { name: '現在地', ...here, point: true, here: true }, goal: copy(plan.req.goal || plan.req.start), dests: dests1, date: isoDay(plan.req.date, d.off), first: Math.ceil(dayNow(d) / 5) * 5, ate: !left.some(y => y.kind === 'lunch' || y.eat), soc0, badEv: bad } };
    await loadPlan(p, btn); if (plan === old) return drawToday('組み直せませんでした。通信状態を確かめてください。');
    td = { sig: daySig(), day: 0, at: 0, delay: 0, orig, bad: (td.bad || []).concat(inn ? d.night.spot.id : []) }; keepToday(); keepLast(); drawToday((inn ? `今夜の宿を「${inn.name}」に変えました。` : 'いまの場所と時刻で組み直しました。') + (plan.approx ? '電波がないため、道のりは直線距離からの目安です。電波のある所でもう一度組み直してください。' : '')); todayBox.scrollTop = 0;
  }
  todayBox.addEventListener('change', e => { if (e.target.dataset.td === 'day') { td = { ...td, day: +e.target.value, at: 0, delay: 0 }; keepToday(); drawToday(); } });
  todayBox.addEventListener('click', async e => {
    const k = (e.target.closest('button[data-td]') || { dataset: {} }).dataset.td; if (!k || !plan) return; const d = plan.days[td.day], x = todaySteps(d)[td.at];
    if (k === 'x') todayBox.close();
    if (k === 'next') { td = { ...td, at: td.at + 1, delay: onDay(d) && x.arr != null ? Math.round((dayNow(d) - x.arr) / 5) * 5 : td.delay }; keepToday(); drawToday(); todayBox.scrollTop = 0; }
    if (k === 'back') { td = { ...td, at: Math.max(0, td.at - 1) }; keepToday(); drawToday(); }
    if (k === 'sos') openSos();
    if (k === 'inns') openInns(e.target.closest('button'));
    if (k === 'innx') { inns = null; drawToday(); todayBox.scrollTop = 0; }
    if (k === 'innk') { inns.k = e.target.dataset.k; inns.n = 6; drawInns(); }
    if (k === 'innmore') { inns.n += 6; drawInns(); }
    if (k === 'innok') { const s = byId.get(e.target.dataset.id); if (s) redoToday('inn', s); }
    if (k === 'redo' || k === 'skip' || k === 'bad') redoToday(k);
    if (k === 'orig') { const o = td.orig, old = plan; await loadPlan(clean({ plans: [o] }).plans[0], e.target); if (plan !== old) { td = { sig: '', day: 0, at: 0, delay: 0, orig: null }; openToday(); } else drawToday('戻せませんでした。通信状態を確かめてください。'); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && todayBox.open && plan && !busyPlan() && !inns) drawToday(); });
  todayBox.addEventListener('cancel', e => { if (inns) { e.preventDefault(); inns = null; drawToday(); } }); // 戻る操作では、ひとつ前の画面へ

  /* ---- もしもの時（スマホ版） ---- 緊急の電話と、いまの場所から近い病院・警察・急速充電器。データは端末の中にあるので、圏外でも一覧は出る。現在地は外へ送らない。
     番号は公式ページで確認（2027-01-02）: #7119 は消防庁、#9910 は国土交通省、#8139 は JAF */
  const sosBox = document.createElement('dialog'); sosBox.id = 'sos'; sosBox.setAttribute('aria-label', 'もしもの時'); document.body.append(sosBox);
  let sosLoad = null, sosAt = null, sosMax = {}; const loadSos = () => sosLoad = sosLoad || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'data/sos.js'; s.onload = ok; s.onerror = () => { sosLoad = null; s.remove(); no(new Error('病院と警察の一覧を読み込めません')); }; document.head.append(s); });
  const callBtn = (t, n, sub, big) => `<a class="call ${big ? 'big' : ''}" href="tel:${esc(t.replace(/[^\d+#*]/g, '').replace('#', '%23'))}"><b>${esc(n)}</b><span>${sub}</span></a>`;
  function sosRows(k, title, l, note, sub) {
    const near = l.map(s => ({ s, km: P.km(sosAt.lat, sosAt.lon, s.lat, s.lon) })).filter(x => x.km < 100).sort((a, b) => a.km - b.km), n = sosMax[k] || 3;
    return `<h3>${title}</h3>${note}${near.length ? `<ul class="tdinns">${near.slice(0, n).map(({ s, km }) => `<li><h3><span>${esc(s.name)}</span><b>${kmText(km)}</b></h3>${sub(s)}<div>${telLink(s.tel)}<a class="tdlink" href="${esc(mapUrl(s))}" target="_blank" rel="noopener">${s.tel || k === 'ev' ? '地図' : '地図と電話番号'}</a><a class="tdlink go" href="${esc(navUrl(s))}" target="_blank" rel="noopener">ナビ</a></div></li>`).join('')}</ul>${near.length > n ? `<button type="button" data-sos="more" data-k="${k}">さらに表示</button>` : ''}` : '<p class="note">100km以内に見つかりません。</p>'}`;
  }
  function drawSos(msg = '') {
    const r = store.road, S = window.SOS, pt = a => ({ name: a[0], lat: a[1], lon: a[2], tel: a[3] || '', er: !!a[4] }), at = sosAt, mark = at && data.spots.concat(sights).reduce((m, s) => { const k = P.km(at.lat, at.lon, s.lat, s.lon); return k < m.k ? { k, s } : m; }, { k: 30, s: null });
    sosBox.innerHTML = `<div class="tdhead"><b>もしもの時</b><button type="button" data-sos="x">閉じる</button></div>
      <div class="calls">${callBtn('119', '119', '救急・火事', true)}${callBtn('110', '110', '事故・事件', true)}${callBtn('#7119', '#7119', '救急車を呼ぶか迷うとき<br>（使えない地域・時間あり）')}${r.tel ? callBtn(r.tel, r.name || 'ロードサービス', esc(r.tel)) : callBtn('#8139', '#8139', 'JAF ロードサービス<br>（会員でなくても有料で可）')}${callBtn('#9910', '#9910', '道路の穴や落下物')}</div>
      ${r.tel ? '' : '<p class="note">自分のロードサービスの番号は、「設定」で登録できます。</p>'}
      <h3>いまいる所</h3>${at ? `<p class="sosat"><b>北緯 ${at.lat.toFixed(5)}　東経 ${at.lon.toFixed(5)}</b>${mark.s ? `<br>「${esc(mark.s.name)}」から約${kmText(mark.k)}` : ''}${at.acc > 100 ? `<br>${Math.round(at.acc / 10) * 10}mほどずれていることがあります` : ''}</p><div class="sosrow"><button type="button" data-sos="copy">位置をコピー</button><a class="tdlink" href="https://www.google.com/maps/search/?api=1&query=${at.lat.toFixed(5)},${at.lon.toFixed(5)}" target="_blank" rel="noopener">地図</a><button type="button" data-sos="here">取り直す</button></div>` : `<p class="note" role="status">${esc(msg || '現在地を調べています')}</p>${msg ? '<button type="button" data-sos="here">もう一度調べる</button>' : ''}`}
      ${at && S ? sosRows('hos', '近くの病院', S.hos.map(pt), '<p class="note">救急を受け付けているかは、行く前に電話で確かめてください。<a href="https://www.iryou.teikyouseido.mhlw.go.jp/" target="_blank" rel="noopener">いま診療中の病院を探す（厚生労働省）</a></p>', s => s.er ? '<p>救急あり（OpenStreetMapの登録）</p>' : '') + sosRows('pol', '近くの警察', S.pol.map(pt), '', () => '') : at ? `<p class="note">${sosLoad ? '病院と警察の一覧を読み込んでいます' : '病院と警察の一覧を読み込めませんでした。'}</p>` : ''}
      ${at ? sosRows('ev', '近くの急速充電器', data.ev.filter(e => e.type === 'chademo'), '', s => `<p>${[s.kw && s.kw + 'kW', s.hours, s.hw && '高速道路の中'].filter(Boolean).map(esc).join('・')}</p>`) : ''}
      <p class="note">距離は直線です。病院と警察の位置: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors</p>`;
  }
  function findSos() {
    sosAt = null; drawSos(); loadSos().then(() => { if (sosBox.open && sosAt) drawSos(); }, () => { if (sosBox.open && sosAt) drawSos(); });
    const bad = e => drawSos(e && e.code === 1 ? '現在地の利用が許可されていません。スマホの設定で許可してください。' : '現在地が分かりませんでした。'); if (!navigator.geolocation) return bad();
    navigator.geolocation.getCurrentPosition(p => { sosAt = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 0 }; if (sosBox.open) drawSos(); }, bad, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
  }
  function openSos() { sosMax = {}; if (!sosBox.open) sosBox.showModal(); findSos(); sosBox.scrollTop = 0; }
  sosBox.addEventListener('click', async e => {
    const b = e.target.closest('button[data-sos]'); if (!b) return; const k = b.dataset.sos;
    if (k === 'x') sosBox.close(); if (k === 'here') findSos(); if (k === 'more') { sosMax[b.dataset.k] = (sosMax[b.dataset.k] || 3) + 5; drawSos(); }
    if (k === 'copy') { try { await navigator.clipboard.writeText(`${sosAt.lat.toFixed(5)},${sosAt.lon.toFixed(5)}`); b.textContent = 'コピーしました'; } catch (x) { b.textContent = 'コピーできませんでした'; } }
  });
  if (window.PHONE) {
    const f = $('sosSet'); f.hidden = false; f.innerHTML = `<h2>もしもの時</h2><p class="note">緊急の電話と、いまいる所に近い病院・警察・充電器を出します。</p><button type="button" class="primary" id="sosGo">もしもの時を開く</button><div class="roadset"><div class="field"><label for="roadName">ロードサービスの名前</label><input id="roadName" maxlength="30" autocomplete="off" placeholder="例: 保険のロードサービス"></div><div class="field"><label for="roadTel">電話番号</label><input id="roadTel" type="tel" maxlength="20" autocomplete="off"></div></div><p class="note" id="roadMsg" role="status"></p>`;
    const fill = () => { $('roadName').value = store.road.name; $('roadTel').value = store.road.tel; }; fill(); document.querySelector('[data-tab=car]').addEventListener('click', fill); $('sosGo').onclick = openSos;
    f.onchange = () => { const t = roadTel($('roadTel').value), bad = !!$('roadTel').value.trim() && !t; if (!bad) { store.road = { name: $('roadName').value.trim(), tel: t }; $('roadTel').value = t; } $('roadMsg').textContent = bad ? '電話番号の形を確かめてください。' : save() ? 'この端末に保存しました。' : ''; };
  }

  /* ---- 地図の混み合い（スマホ版） ---- 札や大きい印と重なる名所・イベントの印は小さな点にする。拡大すると元の大きさに戻る */
  function thin() {
    if (!plan) return; const put = [], at = m => map.latLngToContainerPoint(m.getLatLng()), hit = (p, r) => put.some(q => Math.abs(q.x - p.x) < (r + q.r) && Math.abs(q.y - p.y) < (r + q.r));
    [planLayer, mealLayer].forEach(l => l.eachLayer(m => { if (m instanceof L.Marker) put.push({ ...pick2(at(m)), r: 14 }); })); [pickLayer, startLayer].forEach(l => l.eachLayer(m => { const p = at(m); put.push({ x: p.x, y: p.y - 24, r: 18 }); }));
    sightLayer.eachLayer(m => { const el = m.getElement && m.getElement(); if (!el) return; const p = at(m), h = hit(p, 13); el.classList.toggle('tiny', h); if (!h) put.push({ x: p.x, y: p.y, r: 13 }); });
  }
  const pick2 = p => ({ x: p.x, y: p.y }); let thinT = 0; if (window.PHONE) { map.on('zoomend', thin); sightLayer.on('layeradd', () => { clearTimeout(thinT); thinT = setTimeout(thin); }); planLayer.on('layeradd', () => { clearTimeout(thinT); thinT = setTimeout(thin); }); }
  /* ---- 前回の内容。閉じても、次に開いたときに続きから使えるようにする ---- */
  const LAST = 'tomarimichi.last', FORM = ['nights', 'date', 'depart', 'maxH', 'stay', 'detour', 'near', 'arrive', 'restEvery'], FLAGS = ['round', 'onsen', 'noToll', 'cold', 'useMore'];
  let waiting = null, lastTimer = 0; // waiting: 開いた直後で、まだ組み直している旅程
  function keepLast() {
    clearTimeout(lastTimer); const v = {}; FORM.concat(FLAGS).forEach(i => { v[i] = FLAGS.includes(i) ? $(i).checked : $(i).value; });
    try { localStorage.setItem(LAST, JSON.stringify({ start, dests, v, kinds: checkedIn('kindChecks'), find: checkedIn('findKinds'), festPref, plan: plan ? packPlan() : waiting })); } catch (e) { /* 次回は最初の状態で始まるだけ */ }
  }
  async function bringBack() {
    let s = null; try { s = readSaved(localStorage.getItem(LAST)); } catch (e) { /* 最初の状態で始める */ } if (!s || !s.v) return;
    const pt = o => o && typeof o.name === 'string' && Number.isFinite(o.lat) && Number.isFinite(o.lon), today = new Date(), iso = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
    const old = s.plan && clean({ plans: [s.plan] }).plans[0]; waiting = old && old.spots.every(x => x && (byId.has(x.id) || pt(x.spot))) ? old : null;
    const bare = !waiting && !(Array.isArray(s.dests) && s.dests.length); // 旅程も目的地もなければ、出発の日時は初期設定で始める
    FORM.forEach(i => { if (bare && (i === 'date' || i === 'depart')) return; const x = s.v[i]; if (typeof x !== 'string' || (i === 'date' && !waiting && x < iso)) return; const was = $(i).value; $(i).value = x; if (!$(i).value && x) $(i).value = was; }); // 過ぎた出発日は戻さない
    FLAGS.forEach(i => { if (typeof s.v[i] === 'boolean') $(i).checked = s.v[i]; }); drawMore(); if (typeof s.festPref === 'string') { festPref = s.festPref; if (!FESTPREFS.includes(festPref) && !fests.some(e => e.pref === festPref)) festPref = ''; drawFestTabs(); }
    const kinds = Array.isArray(s.kinds) ? s.kinds : [], find = Array.isArray(s.find) ? s.find : [], had = kinds.length ? kinds.concat(find.filter(k => k === 'subaru')) : find; // 2つの画面に分かれていたころの控えも読む
    [['kindChecks', had], ['findKinds', find]].forEach(([id, l]) => $(id).querySelectorAll('input[type=checkbox]').forEach(x => { x.checked = l.includes(x.value) || (EVS.includes(x.value) && l.includes('charger')); })); drawEv();
    if (pt(s.start) && (waiting || !home)) start = s.start; if (waiting && waiting.req.goal) { const r = waiting.req; redo = { goal: r.goal, first: r.first, ate: r.ate, soc0: r.soc0, badEv: r.badEv }; } /* 旅程がなければ、いつも自宅から始める */ dests = (Array.isArray(s.dests) ? s.dests : []).filter(pt); drawStart(); drawDests(); refind();
    if (!waiting) return; const my = ++busy; say('前回の旅程を開いています。');
    takeMeals(waiting); try { const q = await rebuild(waiting, my); if (!q) return; if (q.error) { say('前回の旅程を開けませんでした。「旅程を作成」を押すと作り直せます。'); return; } takeName(waiting); showPlan(q, current === 'plan'); }
    catch (e) { console.error(e); say('前回の旅程を開けませんでした。「旅程を作成」を押すと作り直せます。'); }
    finally { waiting = null; }
  }
  window.APP = { map, setStart, refit, plan: () => plan, start: () => start, home: () => home, goHome, ready: bringBack().finally(keepLast) }; // スマホ版（mobile/phone.js）が使う
  // 旅程がなければ、執事が空模様や行き先の話をする。前回の旅程を開くかどうかと、イベントの情報（長くて4秒）を待ってから出る
  Promise.all([window.APP.ready.catch(() => {}), Promise.race([loadFests(), new Promise(r => setTimeout(r, 4000))])]).then(() => { idleOn = true; return idleReady(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && idleOn) idleReady(); }); fromHash();
  ['click', 'change'].forEach(t => document.addEventListener(t, () => { clearTimeout(lastTimer); lastTimer = setTimeout(keepLast, 400); }));
  window.addEventListener('pagehide', keepLast);
  window.APP_DATA = data; // 動作検査用
})();
