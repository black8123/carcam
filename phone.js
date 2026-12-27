/* スマホ版だけの動き。PC版の app.js をそのまま使い、画面の並べ方と現在地をここで足す。
   このファイルは app.js より先に読み込む（tools/build_phone.py）。 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  // 下のタブ。4つとも1か所に並べる
  const tabs = $('ptabs'), panel = $('panel'), main = document.querySelector('main');
  [['saved', '保存した旅', '<path d="M6 3h12v18l-6-4-6 4z"/>'], ['car', '設定', '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>']].forEach(([k, n, d]) => { const b = document.querySelector(`#head [data-tab=${k}]`); b.innerHTML = svg(d) + n; tabs.append(b); });
  document.body.append(tabs);

  // 地図の下の画面。つまみで3段階に変える（low: 地図を広く、mid: 半分ずつ、high: 下を広く）
  const grip = document.createElement('button'); grip.type = 'button'; grip.id = 'grip'; grip.setAttribute('aria-label', '下の画面の大きさ');
  const sheet = document.createElement('div'); sheet.id = 'sheet'; panel.before(sheet); sheet.append(grip, panel);
  let size = 'mid', refit = () => {}, map = null;
  const height = k => { const h = main.clientHeight; return Math.round(k === 'low' ? 30 : k === 'mid' ? h * .56 : h - 96); };
  function setSheet(k) { const at = map && map.getCenter(); size = k; main.style.setProperty('--sh', height(k) + 'px'); sheet.classList.toggle('low', k === 'low'); sheet.classList.toggle('high', k === 'high'); grip.setAttribute('aria-expanded', String(k !== 'low')); refit(); if (at && !document.querySelector('.leaflet-popup')) map.setView(at, map.getZoom(), { animate: false }); }
  setSheet('mid'); window.addEventListener('resize', () => setSheet(size));
  let y0 = 0, h0 = 0, moved = false, down = false;
  grip.onpointerdown = e => { down = true; moved = false; y0 = e.clientY; h0 = sheet.offsetHeight; grip.setPointerCapture(e.pointerId); };
  grip.onpointermove = e => { if (!down) return; const d = y0 - e.clientY; if (Math.abs(d) > 6) moved = true; if (moved) { sheet.classList.remove('low', 'high'); main.style.setProperty('--sh', Math.max(30, Math.min(height('high'), h0 + d)) + 'px'); } };
  grip.onpointerup = grip.onpointercancel = () => {
    if (!down) return; down = false; if (!moved) return;
    const h = sheet.offsetHeight, up = h > h0, order = ['low', 'mid', 'high'], near = order.slice().sort((a, b) => Math.abs(height(a) - h) - Math.abs(height(b) - h))[0];
    // 少しだけ動かしたときも、動かした向きへ1段進める
    setSheet(near === size && Math.abs(h - h0) > 30 ? order[Math.max(0, Math.min(2, order.indexOf(size) + (up ? 1 : -1)))] : near);
  };
  grip.onclick = () => { if (moved) { moved = false; return; } setSheet(size === 'mid' ? 'high' : 'mid'); };
  // 選んでいるタブをもう一度押すと、地図を広げる・戻す
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; setSheet(b.getAttribute('aria-selected') === 'true' ? (size === 'low' ? 'mid' : 'low') : size === 'low' ? 'mid' : size); }, true);
  panel.addEventListener('focusin', e => { if (e.target.matches('input:not([type=checkbox]):not([type=range]):not([type=date]):not([type=time])')) setSheet('high'); });

  // 現在地。旅程は町内の精度で足りるので、約100mに丸めて使う
  const where = document.createElement('button'); where.type = 'button'; where.className = 'link'; where.id = 'here'; where.textContent = '現在地を出発地にする'; $('startReset').after(where);
  const why = document.createElement('p'); why.className = 'note'; why.id = 'hereNote'; why.setAttribute('role', 'status'); why.hidden = true; where.after(why);
  const note = t => { why.hidden = !t; why.textContent = t || ''; };
  const spot = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { timeout: 15000, maximumAge: 60000 }) : no(new Error('none')));
  const reason = e => e && e.code === 1 ? '現在地の利用が許可されていません。スマホの設定で許可するか、出発地を入力してください。' : '現在地が分かりませんでした。出発地を入力するか、もう一度お試しください。';
  let going = null; // 調べている途中なら、その結果を待つ
  const startHere = () => going = going || locate().finally(() => { going = null; });
  async function locate() {
    const inp = $('startInput'), hint = inp.placeholder; where.disabled = true; note(''); inp.value = ''; inp.placeholder = '現在地を調べています';
    try { const p = await spot(), r = v => Math.round(v * 1000) / 1000, s = { name: '現在地', lat: r(p.lat), lon: r(p.lon), point: true, here: true }; if (inp.value.trim()) return; /* 待つ間に入力された */ window.APP.setStart(s); if (!window.APP.plan()) window.APP.map.setView([s.lat, s.lon], 9, { animate: false }); }
    catch (e) { note(reason(e)); const s = window.APP.start(); if (s && !inp.value) inp.value = s.name; } finally { inp.placeholder = hint; where.disabled = false; }
  }
  where.onclick = startHere;
  // 出発地が空のまま「旅程を提案」を押したら、現在地を調べてから進む
  document.addEventListener('submit', e => { if (e.target.id !== 'planForm' || $('startInput').value.trim()) return; e.preventDefault(); e.stopImmediatePropagation(); startHere().then(() => { if ($('startInput').value.trim()) $('planForm').requestSubmit(); else $('hereNote').scrollIntoView({ block: 'center' }); }); }, true);

  window.addEventListener('load', () => {
    map = window.APP.map; refit = window.APP.refit; setSheet(size);
    map.on('popupopen', () => { if (size !== 'low') setTimeout(() => setSheet('low')); }); // 吹き出しの登録が済んでから、地図を広げて位置を直す
    let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => refit(), 80); }).observe($('map')); // 写真の欄が出入りして地図の高さが変わったとき
    // いまいる場所を地図に出すボタン。出発地は変えない
    const me = L.control({ position: 'bottomright' }); let dot = null;
    me.onAdd = () => { const b = L.DomUtil.create('button', 'mebtn'); b.type = 'button'; b.setAttribute('aria-label', 'いまいる場所を表示'); b.innerHTML = svg('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'); L.DomEvent.disableClickPropagation(b);
      b.onclick = async () => { b.disabled = true; try { const p = await spot(); if (dot) dot.remove(); dot = L.circleMarker([p.lat, p.lon], { radius: 8, weight: 3, color: '#fff', fillColor: '#1a73e8', fillOpacity: 1 }).bindTooltip('いまいる場所').addTo(map); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 13), { animate: false }); } catch (e) { alert(reason(e)); } finally { b.disabled = false; } }; return b; };
    me.addTo(map);
    // 目的地を選んだら、地図とまわりの入浴施設が見えるようにする
    new MutationObserver(l => { if (size === 'high' && l.some(x => x.addedNodes.length)) setSheet('mid'); }).observe($('destList'), { childList: true });
    // 旅程を消したら、出発地も現在地に戻す
    $('clearPlan').addEventListener('click', () => setTimeout(() => { const s = window.APP.start(); if (!window.APP.plan() && !(s && s.here)) startHere(); }));
    // 旅程ができたら、結果の先頭を見せる
    let asked = false; $('planForm').addEventListener('submit', () => { asked = true; document.activeElement && document.activeElement.blur(); });
    new MutationObserver(() => { if (!asked || !$('planOut').firstChild) return; asked = false; if (size !== 'mid') setSheet('mid'); $('planOut').scrollIntoView({ block: 'start' }); }).observe($('planOut'), { childList: true });
    const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone, end = (window.UPDATE || {}).end;
    $('updOut').innerHTML = `<p class="note">${end ? '収録している情報: ' + end + ' 時点。' : ''}新しい情報は、公開しているファイルを入れ替えると、次に開いたときに届きます。</p>${inst ? '' : '<h3>ホーム画面に置く</h3><p class="note">iPhone: Safariの共有ボタンから「ホーム画面に追加」。<br>Android: Chromeの右上のメニューから「ホーム画面に追加」。</p>'}`;
    // 前回の旅程がなければ、現在地を出発地にする
    window.APP.ready.then(() => { if (!window.APP.plan()) startHere(); });
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { /* 圏外で開けないだけ */ });
  });
})();
