/* 背景地図だけを担当するファイル。
   キーなし: 国土地理院の航空写真 + OpenFreeMap の地名・道路。
   Googleのキーあり: 航空写真だけ Google Map Tiles API。「地図」はどちらでも OpenFreeMap。 */
(function () {
  'use strict';
  const GKEY = 'tomarimichi.google';
  const FONT = '"BIZ UDPGothic", "Yu Gothic UI", "Noto Sans JP", sans-serif';
  const GSI = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
  const OSM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
  const SPOTS = 'スポット・経路 &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
  const gsi = (id, ext) => L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/' + id + '/{z}/{x}/{y}.' + ext, { maxZoom: 18, attribution: GSI });

  // 地名を日本語だけにして、細かすぎる記号を外す
  const JA = ['coalesce', ['get', 'name:ja'], ['get', 'name']];
  const DROP = /^(building-3d|poi_r20|poi_r7|road_one_way|highway-shield-us|road_shield_us|natural_earth)/;
  function japanese(style) {
    const s = structuredClone(style);
    s.layers = s.layers.filter(l => !DROP.test(l.id));
    s.layers.forEach(l => { if (l.type === 'symbol' && JSON.stringify(l.layout['text-field'] || '').includes('name')) l.layout['text-field'] = JA; });
    return s;
  }
  // 地形: 国土地理院の陰影起伏図に、標高の色分けを薄く重ねる
  const relief = () => [L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/hillshademap/{z}/{x}/{y}.png', { maxZoom: 18, maxNativeZoom: 16, opacity: .6, attribution: GSI }),
    L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/relief/{z}/{x}/{y}.png', { maxZoom: 18, maxNativeZoom: 15, opacity: .35, attribution: '海域部は海上保安庁海洋情報部の資料を使用して作成' })];
  // 航空写真と地形に重ねる用: 主要道路の線と地名だけを残す。light は明るい背景（地形）用
  function overlay(style, light) {
    const s = japanese(style);
    s.layers = s.layers.filter(l => /^(road|bridge|tunnel)_(motorway|trunk_primary)$/.test(l.id) || (light && /^(road|bridge|tunnel)_(secondary_tertiary|minor|street|service_track)$|^waterway/.test(l.id) && l.type === 'line') || l.id === 'boundary_3' || (l.type === 'symbol' && /^(label_|highway-shield-non-us|airport|poi_transit|water_name)/.test(l.id)));
    if (light) {
      s.layers.forEach(l => { if (/trunk_primary/.test(l.id)) l.minzoom = 8.5; if (l.type === 'line') l.paint = { ...l.paint, 'line-color': l.id === 'boundary_3' ? '#5a5a5a' : /^waterway/.test(l.id) ? '#2b7fc4' : /motorway/.test(l.id) ? '#d96a00' : /trunk/.test(l.id) ? '#c98a00' : '#ffffff', 'line-opacity': .85 }; else if (l.id !== 'highway-shield-non-us') l.paint = { ...l.paint, 'text-color': '#1c2622', 'text-halo-color': 'rgba(255,255,255,.9)', 'text-halo-width': 1.8 }; });
      return s;
    }
    s.layers.forEach(l => {
      if (/trunk_primary/.test(l.id)) l.minzoom = 8.5; // 広域では高速道路だけ見せる
      if (l.type === 'line') { l.paint = { ...l.paint, 'line-color': l.id === 'boundary_3' ? '#ffffff' : /motorway/.test(l.id) ? '#ffc94d' : '#ffffff', 'line-opacity': l.id === 'boundary_3' ? .45 : /motorway/.test(l.id) ? .85 : .5 }; }
      else if (l.id !== 'highway-shield-non-us') l.paint = { ...l.paint, 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,.8)', 'text-halo-width': 1.8, 'text-halo-blur': .3 };
    });
    return s;
  }
  const vector = (style, pane) => L.maplibreGL({ style, pane, interactive: false, attributionControl: false, localIdeographFontFamily: FONT, attribution: OSM });

  async function freeLayers() {
    try {
      const r = await fetch('https://tiles.openfreemap.org/styles/liberty');
      if (!r.ok || !window.maplibregl || !document.createElement('canvas').getContext('webgl2')) throw new Error('vector map unavailable');
      const style = await r.json();
      return { photo: L.layerGroup([gsi('seamlessphoto', 'jpg'), vector(overlay(style), 'labels')]), map: vector(japanese(style), 'tilePane'), land: L.layerGroup([...relief(), vector(overlay(style, true), 'labels')]) };
    } catch (e) {
      console.warn(e); // 文字のない写真と地理院の地図だけで続ける
      return { photo: gsi('seamlessphoto', 'jpg'), map: gsi('std', 'png'), land: L.layerGroup(relief()) };
    }
  }

  /* Googleの地図画像の枚数を数え、1日の上限で止める。
     無料枠は月10万枚。PCとスマホの2台で使うので、上限は1台1,500枚/日。2台で31日使い切っても9万3,000枚に収まる。
     日付の区切りはGoogleに合わせて米国太平洋時間。 */
  const MAX_DAY = 1500;
  let onLimit = () => {};
  // 回数の記録。name は保存名、cap は1日の上限を返す関数
  const counter = (name, cap) => { let memo = null; const usage = {
    today: () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
    read() {
      let u = memo; try { u = JSON.parse(localStorage.getItem(GKEY + name)) || memo; } catch (e) { /* 保存できない環境ではメモリ上の数を使う */ }
      const d = usage.today(); u = u && Number.isFinite(u.n) && Number.isFinite(u.m) ? u : { day: d, n: 0, m: 0 };
      if (u.day !== d) u = { day: d, n: 0, m: String(u.day).slice(0, 7) === d.slice(0, 7) ? u.m : 0 };
      return u;
    },
    cap,
    full: () => usage.read().n >= usage.cap(),
    // 1枚読み込む前に呼ぶ。上限なら false を返し、画像は要求しない
    take() {
      const u = usage.read(); if (u.n >= usage.cap()) return false;
      u.n++; u.m++; memo = u; try { localStorage.setItem(GKEY + name, JSON.stringify(u)); } catch (e) { /* memo に残る */ } return true;
    }
  }; return usage; };
  const usage = counter('.use', () => { let c = NaN; try { c = parseInt(localStorage.getItem(GKEY + '.cap'), 10); } catch (e) { /* 初期値 */ } return c >= 100 && c <= MAX_DAY ? c : MAX_DAY; });
  // 星の数（Places UI Kit）は月1万回まで無料。1台1日150回なら、PCとスマホの2台で31日使っても9,300回に収まる
  const rateUse = counter('.rate', () => 150);

  /* Googleの場所の部品を読み込む。1ページで使えるキーは1つなので、変えたら開き直しが必要 */
  let places = null, placesKey = '', authBad = false;
  window.gm_authFailure = () => { authBad = true; };
  function loadPlaces(key) {
    if (places && placesKey !== key) return Promise.reject(new Error('reload'));
    if (!places) {
      placesKey = key;
      places = new Promise((ok, ng) => {
        window.__tomariPlaces = ok; const s = document.createElement('script');
        s.src = 'https://maps.googleapis.com/maps/api/js?v=weekly&loading=async&language=ja&region=JP&callback=__tomariPlaces&key=' + encodeURIComponent(key);
        s.onerror = () => { places = null; s.remove(); ng(new Error('network')); }; document.head.append(s);
      }).then(() => google.maps.importLibrary('places'));
    }
    return places;
  }
  const GoogleTiles = L.TileLayer.extend({
    createTile(coords, done) {
      if (usage.take()) return L.TileLayer.prototype.createTile.call(this, coords, done);
      const el = document.createElement('img'); el.alt = ''; setTimeout(() => { done(null, el); onLimit(); }, 0); return el;
    }
  });

  async function googleLayer(key, body) {
    const r = await fetch('https://tile.googleapis.com/v1/createSession?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language: 'ja-JP', region: 'JP', ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.session) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status);
    const layer = new GoogleTiles('https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=' + encodeURIComponent(j.session) + '&key=' + encodeURIComponent(key), { maxZoom: 18, attribution: '<span class="gcopy">Google</span> | ' + SPOTS });
    let map = null, seq = 0;
    // 表示範囲ごとの著作権表示はGoogleの利用条件
    const credit = async () => {
      const b = map.getBounds(), my = ++seq, c = (v, m) => Math.max(-m, Math.min(m, v)).toFixed(5);
      try {
        const q = await fetch('https://tile.googleapis.com/tile/v1/viewport?session=' + encodeURIComponent(j.session) + '&key=' + encodeURIComponent(key) + '&zoom=' + Math.round(map.getZoom()) + '&north=' + c(b.getNorth(), 85) + '&south=' + c(b.getSouth(), 85) + '&east=' + c(b.getEast(), 179.9) + '&west=' + c(b.getWest(), 179.9));
        const v = await q.json(), el = map && map.getContainer().querySelector('.gcopy'); if (my === seq && el && v.copyright) el.textContent = v.copyright;
      } catch (e) { /* 次の移動で取り直す */ }
    };
    layer.on('add', () => { map = layer._map; map.on('moveend', credit); credit(); });
    layer.on('remove', () => { map.off('moveend', credit); seq++; });
    return layer;
  }

  window.Basemap = {
    /* 地図（OpenStreetMap）に載っている、その地点にいちばん近いお店や施設。飲食店を先に探す。
       いま出している地図の中身から探すので、先に地図をそこへ動かしておく。見つからなければ null */
    async near(map, lat, lon, m) {
      let gl = null; const look = l => { if (l.getMaplibreMap) gl = l.getMaplibreMap(); else if (l.eachLayer) l.eachLayer(look); }; map.eachLayer(look); if (!gl) return null;
      const src = () => { const s = gl.getStyle().sources; return Object.keys(s).find(k => s[k].type === 'vector'); };
      const find = id => gl.querySourceFeatures(id, { sourceLayer: 'poi' }).filter(f => f.geometry.type === 'Point' && f.properties.name).map(f => { const [x, y] = f.geometry.coordinates; return { lat: +y.toFixed(5), lon: +x.toFixed(5), label: f.properties['name:ja'] || f.properties.name, food: /^(restaurant|fast_food|cafe|bar|beer)$/.test(f.properties.class), d: L.latLng(lat, lon).distanceTo([y, x]) }; }).filter(x => x.d <= m).sort((a, b) => b.food - a.food || a.d - b.d)[0];
      // 地図が動き終わる前は、前の場所の内容で「読み込み済み」と答えることがある。見つからないときは、しばらく調べ直す
      for (let i = 0; i < 40; i++) {
        await new Promise(r => setTimeout(r, 250)); if (!gl.isStyleLoaded() || !gl.areTilesLoaded() || !gl.getBounds().contains([lon, lat])) continue;
        const id = src(), f = id && find(id); if (f) return f; if (!id || i >= 16) return null;
      }
      return null;
    },
    usage, MAX_DAY, rateUse, loadPlaces, authBad: () => authBad,
    setCap: n => localStorage.setItem(GKEY + '.cap', String(n)),
    onLimit: f => { onLimit = f; },
    getKey: () => { try { return localStorage.getItem(GKEY) || ''; } catch (e) { return ''; } },
    setKey: k => k ? localStorage.setItem(GKEY, k) : localStorage.removeItem(GKEY),
    // 使う・使わないはキーとは別に覚える。使わないにしてもキーは残す
    isOn: () => { try { return localStorage.getItem(GKEY + '.off') !== '1'; } catch (e) { return true; } },
    setOn: on => on ? localStorage.removeItem(GKEY + '.off') : localStorage.setItem(GKEY + '.off', '1'),
    /* 地図に切り替えボタンを付ける。use(key) で配信元を選び直す。 */
    attach(map) {
      map.createPane('labels').style.zIndex = 250; map.getPane('labels').style.pointerEvents = 'none';
      let layers = null, mode = 'map', shown = null, run = 0, google = false;
      const bar = L.control({ position: 'topleft' }), logo = L.control({ position: 'bottomleft' }); let el;
      const draw = () => {
        if (shown) shown.remove(); shown = layers[mode]; shown.addTo(map); google && mode === 'photo' ? logo.addTo(map) : logo.remove();
        el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.map === mode));
      };
      bar.onAdd = () => {
        el = L.DomUtil.create('div', 'mapswitch'); el.setAttribute('role', 'group'); el.setAttribute('aria-label', '地図の種類');
        el.innerHTML = '<button type="button" data-map="map" aria-pressed="true">地図</button><button type="button" data-map="photo" aria-pressed="false">航空写真</button><button type="button" data-map="land" aria-pressed="false">地形</button>';
        L.DomEvent.disableClickPropagation(el);
        el.onclick = e => { if (e.target.dataset.map && layers) { mode = e.target.dataset.map; draw(); } }; return el;
      };
      logo.onAdd = () => { const d = L.DomUtil.create('div', 'glogo'); d.textContent = 'Google Maps'; return d; };
      bar.addTo(map);
      return async key => {
        const my = ++run; let next, ok = false, error = '';
        if (!layers && !key) { layers = { photo: gsi('seamlessphoto', 'jpg'), map: gsi('std', 'png'), land: L.layerGroup(relief()) }; draw(); } // 読み込みを待たずに地理院の地図を出す
        if (key) {
          try {
            const [photo, free] = await Promise.all([googleLayer(key, { mapType: 'satellite', layerTypes: ['layerRoadmap'], overlay: false }), freeLayers()]);
            next = { photo, map: free.map, land: free.land }; ok = true;
          } catch (e) { error = e.message; }
        }
        if (!next) next = await freeLayers();
        if (my !== run) return { google: ok, error };
        layers = next; google = ok; draw();
        return { google: ok, error };
      };
    }
  };
})();
