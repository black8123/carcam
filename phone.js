/* スマホ版だけの動き。PC版の app.js をそのまま使い、画面の並べ方と現在地をここで足す。
   このファイルは app.js より先に読み込む（tools/build_phone.py）。 */
(() => {
  'use strict';
  window.PHONE = true;
  const $ = id => document.getElementById(id), svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  // 下のタブ。2つとも1か所に並べる
  const tabs = $('ptabs'), panel = $('panel'), main = document.querySelector('main');
  [['car', '設定', '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>']].forEach(([k, n, d]) => { const b = document.querySelector(`#head [data-tab=${k}]`); b.innerHTML = svg(d) + n; tabs.append(b); });
  document.body.append(tabs);
  // 下のタブの行はふだん隠す（本人の希望）。下端の「メニュー」で出し入れし、使わなければ自動で隠す。「設定」を開いている間は、戻れるように出したままにする
  const more = document.createElement('button'); more.type = 'button'; more.id = 'tabsBtn'; more.setAttribute('aria-controls', 'ptabs'); tabs.after(more);
  let tabsT = 0; const inSet = () => tabs.querySelector('[data-tab=car]').getAttribute('aria-selected') === 'true';
  function showTabs(on) {
    clearTimeout(tabsT); tabs.classList.toggle('off', !on); const stay = on && inSet(), was = tabs.classList.contains('stay'); tabs.classList.toggle('stay', stay); if (stay !== was) window.dispatchEvent(new Event('resize')); more.setAttribute('aria-expanded', String(on));
    more.innerHTML = svg(on ? '<path d="M6 9l6 6 6-6"/>' : '<path d="M6 15l6-6 6 6"/>') + (on ? '隠す' : 'メニュー'); if (on && !inSet()) tabsT = setTimeout(() => showTabs(inSet()), 5000);
  }
  more.onclick = () => showTabs(tabs.classList.contains('off'));
  tabs.addEventListener('click', e => { if (e.target.closest('[data-tab]')) setTimeout(() => showTabs(inSet())); });
  document.addEventListener('pointerdown', e => { if (!tabs.classList.contains('off') && !inSet() && !tabs.contains(e.target) && !more.contains(e.target)) showTabs(false); }, true);
  new MutationObserver(() => showTabs(inSet())).observe(tabs.querySelector('[data-tab=car]'), { attributes: true, attributeFilter: ['aria-selected'] });
  showTabs(false);

  // 地図の下の画面。最初は出発地と目的地までの高さ（base）。つまみのドラッグで好きな高さ（free）にできる
  const grip = document.createElement('button'); grip.type = 'button'; grip.id = 'grip'; grip.setAttribute('aria-label', '下の画面の大きさ');
  const sheet = document.createElement('div'); sheet.id = 'sheet'; panel.before(sheet); sheet.append(grip, panel, $('web'));
  // 地図を上に置くか、下に置くか（本人の希望で選べる）。つまみの横のボタンで入れ替え、端末に覚える
  const FLIP = 'carcam.mapdown', flip = document.createElement('button'), bar = document.createElement('div'); let down2 = false; try { down2 = localStorage.getItem(FLIP) === '1'; } catch (e) { /* 上のまま */ }
  flip.type = 'button'; flip.id = 'flip'; bar.id = 'gripbar'; grip.before(bar); bar.append(grip, flip);
  const drawFlip = () => { main.classList.toggle('mapdown', down2); flip.innerHTML = svg('<path d="M8 4v16M4.5 16.5L8 20l3.5-3.5M16 20V4M12.5 7.5L16 4l3.5 3.5"/>') + (down2 ? '地図を上へ' : '地図を下へ'); }; drawFlip();
  flip.onclick = () => { down2 = !down2; try { localStorage.setItem(FLIP, down2 ? '1' : '0'); } catch (e) { /* 閉じるまで有効 */ } drawFlip(); setSheet(size); };
  const LOW = 30, route = $('route');
  let size = 'base', px = 0, webPx = 0, last = 'base', prev = null, keepTop = 0, raised = null, top = 200, refit = () => {}, map = null;
  const full = () => main.clientHeight - 96;
  function height(k) {
    if (route.offsetHeight) top = route.offsetHeight; // 別のタブにいる間は、直前に測った高さを使う
    return Math.round(k === 'low' ? LOW : k === 'high' ? full() : k === 'free' ? Math.max(LOW, Math.min(full(), px)) : k === 'web' ? Math.min(full(), webPx || main.clientHeight * .6) : Math.min(main.clientHeight * .6, LOW + top + 12));
  }
  const look = h => { sheet.classList.toggle('low', h <= LOW); sheet.classList.toggle('high', main.clientHeight - h < 170); main.style.setProperty('--sh', h + 'px'); };
  function setSheet(k) {
    const at = map && map.getCenter(); size = k; if (k !== 'low' && k !== 'web' && !raised) last = k;
    look(height(k)); grip.setAttribute('aria-expanded', String(k !== 'low')); refit();
    if (at && !document.querySelector('.leaflet-popup')) map.setView(at, map.getZoom(), { animate: false });
  }
  setSheet('base'); window.addEventListener('resize', () => setSheet(size));
  new ResizeObserver(() => { if (size === 'base' && !down && height('base') !== sheet.offsetHeight) setSheet('base'); }).observe(route); // 目的地が増えたとき
  let y0 = 0, h0 = 0, moved = false, down = false;
  grip.onpointerdown = e => { down = true; document.body.classList.add('resizing'); /* サイトの表示に操作を取られないようにする */ moved = false; y0 = e.clientY; h0 = sheet.offsetHeight; grip.setPointerCapture(e.pointerId); };
  grip.onpointermove = e => { if (!down) return; const d = (y0 - e.clientY) * (down2 && !matchMedia('(orientation: landscape) and (max-height: 520px)').matches ? -1 : 1); if (Math.abs(d) > 6) moved = true; if (moved) look(Math.max(LOW, Math.min(full(), h0 + d))); };
  grip.onpointerup = grip.onpointercancel = () => {
    if (!down) return; down = false; document.body.classList.remove('resizing'); if (!moved) return;
    const h = sheet.offsetHeight; raised = null; if (prev) { if (h < 70) return shutWeb(); webPx = h; return setSheet('web'); } if (h < 70) return setSheet('low'); // ほとんど閉じたら、つまみだけにする
    px = h; setSheet('free');
  };
  grip.onclick = () => { if (moved) { moved = false; return; } raised = null; if (prev) { webPx = webPx >= full() ? 0 : full(); return setSheet('web'); } setSheet(size === 'base' ? 'high' : 'base'); };
  // 選んでいるタブをもう一度押すと、地図を広げる・元の高さに戻す
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; raised = null; if (prev) return shutWeb(last); setSheet(size === 'low' ? last : b.getAttribute('aria-selected') === 'true' ? 'low' : last); }, true);
  // 公式サイトとGoogleマップは下の画面に出す。その間は条件などの欄をたたみ、閉じたら元の欄と高さに戻す
  const web = $('web'); $('webOut').textContent = '別の画面で開く'; $('webOut').title = '下に出ないときは、こちらで開いてください';
  function syncWeb() {
    if (!web.hidden === !!prev) return;
    if (!web.hidden) { prev = raised || size; raised = null; webPx = 0; keepTop = panel.scrollTop; sheet.classList.add('webon'); setSheet('web'); }
    else { const k = prev; prev = null; sheet.classList.remove('webon'); setSheet(k); panel.scrollTop = keepTop; }
  }
  const shutWeb = k => { if (k) prev = k; $('webClose').click(); syncWeb(); };
  new MutationObserver(syncWeb).observe(web, { attributes: true, attributeFilter: ['hidden'] });
  // 文字を入れる間だけ広げて、終わったら元の高さに戻す
  const typing = e => e && e.matches('input:not([type=checkbox]):not([type=range]):not([type=date]):not([type=time])');
  let inRoute = true; // 目的地などの欄で入力したか。スポット検索の欄なら、位置を保つ
  const settle = () => { if (!raised) return; const k = raised; raised = null; setSheet(k); if (k === 'base' && inRoute) panel.scrollTop = 0; };
  panel.addEventListener('focusin', e => { inRoute = route.contains(e.target); if (typing(e.target) && !raised && size !== 'high') { raised = size === 'low' ? last : size; setSheet('high'); } });
  panel.addEventListener('focusout', () => setTimeout(() => { if (!typing(document.activeElement)) settle(); }, 250));

  // 現在地。旅程は町内の精度で足りるので、約100mに丸めて使う
  // 出発地の横のボタンは置かない（本人の希望）。自分で現在地を出発地にするときは、地図の丸いボタンから
  const why = document.createElement('p'); why.className = 'note'; why.id = 'hereNote'; why.setAttribute('role', 'status'); why.hidden = true; $('homeAsk').after(why);
  const note = t => { why.hidden = !t; why.textContent = t || ''; };
  const spot = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { timeout: 15000, maximumAge: 60000 }) : no(new Error('none')));
  const reason = e => e && e.code === 1 ? '現在地の利用が許可されていません。スマホの設定で許可するか、出発地を入力してください。' : '現在地が分かりませんでした。出発地を入力するか、もう一度お試しください。';
  let going = null; // 調べている途中なら、その結果を待つ
  const startHere = () => going = going || locate().finally(() => { going = null; });
  async function locate() {
    const inp = $('startInput'), hint = inp.placeholder; note(''); inp.value = ''; inp.placeholder = '現在地を調べています';
    try { const p = await spot(), r = v => Math.round(v * 1000) / 1000, s = { name: '現在地', lat: r(p.lat), lon: r(p.lon), point: true, here: true }; if (inp.value.trim()) return; /* 待つ間に入力された */ window.APP.setStart(s); if (!window.APP.plan()) window.APP.map.setView([s.lat, s.lon], 9, { animate: false }); }
    catch (e) { note(reason(e)); const s = window.APP.start(); if (s && !inp.value) inp.value = s.name; } finally { inp.placeholder = hint; }
  }
  // 出発地が空のまま「旅程を作成」を押したら、現在地を調べてから進む
  document.addEventListener('submit', e => { if (e.target.id !== 'planForm' || $('startInput').value.trim()) return; e.preventDefault(); e.stopImmediatePropagation(); startHere().then(() => { if ($('startInput').value.trim()) $('planForm').requestSubmit(); else $('hereNote').scrollIntoView({ block: 'center' }); }); }, true);

  window.addEventListener('load', () => {
    map = window.APP.map; refit = window.APP.refit; setSheet(size);
    // 昼食のお店を選ぶ画面では、印の吹き出しを出しても画面を閉じず、低くするだけにする。吹き出しを閉じたら、元の高さと地図に戻す
    let eat = null; const eating = () => prev && $('webBody').querySelector('.mealpane');
    map.on('popupclose', () => setTimeout(() => { if (!eat || map._popup && map._popup.isOpen()) return; const e = eat; eat = null; if (!eating()) return; webPx = e.px; setSheet('web'); map.setView(e.at, e.zoom, { animate: false }); }, 90));
    map.on('popupopen', () => { if (eating()) { if (!eat) { eat = { px: webPx, at: map.getCenter(), zoom: map.getZoom() }; setTimeout(() => { if (eat) { webPx = 120; setSheet('web'); } }); } return; } if (prev) return void setTimeout(() => shutWeb('low')); if (size !== 'low') setTimeout(() => { raised = null; setSheet('low'); }); }); // 吹き出しの登録が済んでから、地図を広げて位置を直す
    let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => refit(), 80); $('butler').classList.toggle('flat', $('map').clientHeight < (down2 ? 295 : 275)); /* 地図が低いときは、執事が＋−ボタンに重ならない位置にする */ }).observe($('map')); // 写真の欄が出入りして地図の高さが変わったとき
    // いまいる場所を地図に出すボタン。出発地は、吹き出しの「出発地にする」を押したときだけ変える
    const me = L.control({ position: 'topleft' }); let dot = null;
    const hereBox = p => { const d = document.createElement('div'); d.innerHTML = '<h3>いまいる場所</h3><div class="actions"><button type="button">出発地にする</button></div>';
      d.querySelector('button').onclick = () => { const r = v => Math.round(v * 1000) / 1000; window.APP.setStart({ name: '現在地', lat: r(p.lat), lon: r(p.lon), point: true, here: true }); note(''); map.closePopup(); setSheet(last === 'low' ? 'base' : last); panel.scrollTop = 0; }; return d; };
    me.onAdd = () => { const b = L.DomUtil.create('button', 'mebtn'); b.type = 'button'; b.setAttribute('aria-label', 'いまいる場所を表示'); b.innerHTML = svg('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>') + '<span>現在地</span>'; L.DomEvent.disableClickPropagation(b);
      b.onclick = async () => { b.disabled = true; try { const p = await spot(); if (dot) dot.remove(); dot = L.circleMarker([p.lat, p.lon], { radius: 8, weight: 3, color: '#fff', fillColor: '#1a73e8', fillOpacity: 1 }).bindTooltip('いまいる場所').bindPopup(hereBox(p)).addTo(map); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 13), { animate: false }); dot.openPopup(); setTimeout(() => map.setView([p.lat, p.lon], map.getZoom(), { animate: false }), 200); /* 下の画面がたたまれてから、真ん中に置き直す */ } catch (e) { alert(reason(e)); } finally { b.disabled = false; } }; return b; };
    me.addTo(map);
    // 地図の種類の切り替えは、いまの種類だけを出してたたむ。押すと開き、選ぶか外を押すとたたむ（本人の希望）
    const sw = document.querySelector('.mapswitch'), fold = on => { sw.classList.toggle('shut', on); sw.querySelectorAll('button').forEach(b => b.getAttribute('aria-pressed') === 'true' ? b.setAttribute('aria-expanded', String(!on)) : b.removeAttribute('aria-expanded')); }; fold(true);
    sw.addEventListener('click', e => { if (sw.classList.contains('shut')) { e.stopPropagation(); fold(false); } }, true); sw.addEventListener('click', e => { if (e.target.closest('button')) fold(true); });
    document.addEventListener('pointerdown', e => { if (!sw.contains(e.target)) fold(true); }, true); sw.addEventListener('keydown', e => { if (e.key === 'Escape') fold(true); });
    // 検索を開いている間は地図を広げ、閉じたら元の高さに戻す
    let findBack = null; $('findBtn').addEventListener('click', () => { findBack = null; if (prev) return shutWeb('low'); if (size !== 'low') { raised = null; findBack = size; setSheet('low'); } });
    new MutationObserver(() => { if (!$('findPane').hidden) return; const k = findBack; findBack = null; if (k && size === 'low' && !prev && !document.querySelector('.leaflet-popup')) setSheet(k); }).observe($('findPane'), { attributes: true, attributeFilter: ['hidden'] });
    // 目的地を選んだら、地図とまわりの入浴施設が見えるようにする
    new MutationObserver(l => { if (l.some(x => x.addedNodes.length)) settle(); }).observe($('destList'), { childList: true });
    // 入浴先を指定したら、結果の行が見えるように下の画面を開く
    document.addEventListener('carcam:show', e => { raised = null; if (size === 'low') setSheet(last === 'low' ? 'base' : last); e.detail.scrollIntoView({ block: 'center' }); });
    // 昼食のお店の場所を地図で押すときは、下の画面をたたむ
    document.addEventListener('carcam:map', () => setTimeout(() => { raised = null; setSheet('low'); }));
    // 旅程を消したら、出発地も自宅（登録がなければ現在地）に戻す
    $('clearPlan').addEventListener('click', () => setTimeout(() => { const s = window.APP.start(); if (window.APP.plan()) return; if (window.APP.home()) window.APP.goHome(); else if (!(s && s.here)) startHere(); }));
    // 旅程ができたら、結果の先頭を見せる
    let asked = false; $('planForm').addEventListener('submit', () => { asked = true; document.activeElement && document.activeElement.blur(); });
    new MutationObserver(() => { if (!asked || !$('planOut').firstChild) return; asked = false; settle(); if (size === 'low') setSheet(last); $('planOut').scrollIntoView({ block: 'start' }); }).observe($('planOut'), { childList: true });
    const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone, end = (window.UPDATE || {}).end;
    $('updOut').innerHTML = `<p class="note">${end ? '収録している情報: ' + end + ' 時点。' : ''}新しい情報は、公開しているファイルを入れ替えると、次に開いたときに届きます。</p>${inst ? '' : '<h3>ホーム画面に置く</h3><p class="note">iPhone: Safariの共有ボタンから「ホーム画面に追加」。<br>Android: Chromeの右上のメニューから「ホーム画面に追加」。</p>'}`;
    // 前回の旅程がなければ、自宅（登録がなければ現在地）を出発地にする
    window.APP.ready.then(() => { if (window.APP.plan()) return; const h = window.APP.home(); if (h) map.setView([h.lat, h.lon], 9, { animate: false }); else startHere(); });
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { /* 圏外で開けないだけ */ });
  });
})();
