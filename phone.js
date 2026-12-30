/* スマホ版だけの動き。PC版の app.js をそのまま使い、画面の並べ方と現在地をここで足す。
   このファイルは app.js より先に読み込む（tools/build_phone.py）。 */
(() => {
  'use strict';
  window.PHONE = true;
  const $ = id => document.getElementById(id), svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  // 下のタブ。4つとも1か所に並べる
  const tabs = $('ptabs'), panel = $('panel'), main = document.querySelector('main');
  [['saved', '保存した旅', '<path d="M6 3h12v18l-6-4-6 4z"/>'], ['car', '設定', '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>']].forEach(([k, n, d]) => { const b = document.querySelector(`#head [data-tab=${k}]`); b.innerHTML = svg(d) + n; tabs.append(b); });
  document.body.append(tabs);

  // 地図の下の画面。最初は出発地と目的地までの高さ（base）。つまみのドラッグで好きな高さ（free）にできる
  const grip = document.createElement('button'); grip.type = 'button'; grip.id = 'grip'; grip.setAttribute('aria-label', '下の画面の大きさ');
  const sheet = document.createElement('div'); sheet.id = 'sheet'; panel.before(sheet); sheet.append(grip, panel, $('web'));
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
  grip.onpointermove = e => { if (!down) return; const d = y0 - e.clientY; if (Math.abs(d) > 6) moved = true; if (moved) look(Math.max(LOW, Math.min(full(), h0 + d))); };
  grip.onpointerup = grip.onpointercancel = () => {
    if (!down) return; down = false; document.body.classList.remove('resizing'); if (!moved) return;
    const h = sheet.offsetHeight; raised = null; if (prev) { if (h < 70) return shutWeb(); webPx = h; return setSheet('web'); } if (h < 70) return setSheet('low'); // ほとんど閉じたら、つまみだけにする
    px = h; setSheet('free');
  };
  grip.onclick = () => { if (moved) { moved = false; return; } raised = null; if (prev) { webPx = webPx >= full() ? 0 : full(); return setSheet('web'); } setSheet(size === 'base' ? 'high' : 'base'); };
  // 選んでいるタブをもう一度押すと、地図を広げる・元の高さに戻す
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; raised = null; if (prev) return shutWeb(last); setSheet(size === 'low' ? last : b.getAttribute('aria-selected') === 'true' ? 'low' : last); }, true);
  // 下の画面を左右に払うと、旅程作成とスポット検索を切り替える。スライダーや横に動かせる表の上と、画面の端（スマホの「戻る」）は除く
  let sw = null; const sideways = e => { for (let n = e; n && n !== panel; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true; return false; };
  panel.addEventListener('touchstart', e => { const t = e.touches[0]; sw = e.touches.length > 1 || t.clientX < 24 || t.clientX > innerWidth - 24 || e.target.closest('input[type=range], .rvslide, .suggest, .grab') || sideways(e.target) ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp }; }, { passive: true });
  panel.addEventListener('touchcancel', () => { sw = null; });
  panel.addEventListener('touchend', e => {
    if (!sw) return; const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y, slow = e.timeStamp - sw.at > 700; sw = null;
    if (slow || Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const now = tabs.querySelector('[aria-selected=true]').dataset.tab, to = dx < 0 && now === 'plan' ? 'find' : dx > 0 && now === 'find' ? 'plan' : null; if (!to) return;
    e.preventDefault(); tabs.querySelector(`[data-tab=${to}]`).click(); // 払い終わりの指で、下のボタンが押されないようにする
    panel.classList.remove('inl', 'inr'); void panel.offsetWidth; panel.classList.add(dx < 0 ? 'inr' : 'inl');
  });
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
  const settle = () => { if (!raised) return; const k = raised; raised = null; setSheet(k); if (k === 'base') panel.scrollTop = 0; };
  panel.addEventListener('focusin', e => { if (typing(e.target) && !raised && size !== 'high') { raised = size === 'low' ? last : size; setSheet('high'); } });
  panel.addEventListener('focusout', () => setTimeout(() => { if (!typing(document.activeElement)) settle(); }, 250));

  // 現在地。旅程は町内の精度で足りるので、約100mに丸めて使う
  const where = document.createElement('button'); where.type = 'button'; where.id = 'here'; where.innerHTML = svg('<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>') + '現在地を取得';
  const row = document.createElement('div'), lab = document.querySelector('label[for=startInput]'); row.className = 'labrow'; lab.before(row); row.append(lab, where);
  const why = document.createElement('p'); why.className = 'note'; why.id = 'hereNote'; why.setAttribute('role', 'status'); why.hidden = true; $('startReset').after(why);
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
    map.on('popupopen', () => { if (prev) return void setTimeout(() => shutWeb('low')); if (size !== 'low') setTimeout(() => { raised = null; setSheet('low'); }); }); // 吹き出しの登録が済んでから、地図を広げて位置を直す
    let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => refit(), 80); }).observe($('map')); // 写真の欄が出入りして地図の高さが変わったとき
    // いまいる場所を地図に出すボタン。出発地は変えない
    const me = L.control({ position: 'bottomright' }); let dot = null;
    me.onAdd = () => { const b = L.DomUtil.create('button', 'mebtn'); b.type = 'button'; b.setAttribute('aria-label', 'いまいる場所を表示'); b.innerHTML = svg('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'); L.DomEvent.disableClickPropagation(b);
      b.onclick = async () => { b.disabled = true; try { const p = await spot(); if (dot) dot.remove(); dot = L.circleMarker([p.lat, p.lon], { radius: 8, weight: 3, color: '#fff', fillColor: '#1a73e8', fillOpacity: 1 }).bindTooltip('いまいる場所').addTo(map); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 13), { animate: false }); } catch (e) { alert(reason(e)); } finally { b.disabled = false; } }; return b; };
    me.addTo(map);
    // 「泊まる場所」などの種類の欄は、見出しを押すとたためる。たたんでいる間は、選んだものを見出しの横に出す
    const FOLD = 'carcam.fold'; let folded = []; try { folded = JSON.parse(localStorage.getItem(FOLD)) || []; } catch (e) { /* すべて開いた状態で始める */ }
    const sets = () => [$('kindChecks').closest('fieldset'), ...$('findKinds').querySelectorAll('fieldset')];
    const picked = fs => { const l = [...new Set([...fs.querySelectorAll('input:checked')].filter(x => !x.value.startsWith('ed') || !fs.querySelector('[value^=et]:checked')).map(x => x.value.startsWith('rv') ? 'RVパーク' : x.closest('label').textContent.trim().replace(/（.*/, '')))]; return l.length > 3 ? `${l.slice(0, 2).join('・')} など${l.length}種類` : l.join('・') || '未選択'; };
    const drawFold = fs => { const b = fs.querySelector('.fold'), shut = folded.includes(b.dataset.fold); fs.classList.toggle('shut', shut); b.setAttribute('aria-expanded', String(!shut)); b.lastElementChild.textContent = shut ? picked(fs) : ''; };
    const setFold = (fs, shut) => { const k = fs.querySelector('.fold').dataset.fold; folded = folded.filter(x => x !== k); if (shut) folded.push(k); drawFold(fs); try { localStorage.setItem(FOLD, JSON.stringify(folded)); } catch (e) { /* 次回は開いた状態になるだけ */ } };
    const addFolds = () => sets().forEach(fs => { const g = fs.querySelector('legend'); if (!g.querySelector('.fold')) { const n = g.textContent.trim(); g.innerHTML = `<button type="button" class="fold" data-fold="${n}"><i aria-hidden="true"></i><b>${n}</b><span></span></button>`; } drawFold(fs); });
    addFolds(); new MutationObserver(addFolds).observe($('findKinds'), { childList: true });
    panel.addEventListener('click', e => { const b = e.target.closest('.fold'); if (b) setFold(b.closest('fieldset'), b.getAttribute('aria-expanded') === 'true'); else setTimeout(() => sets().forEach(drawFold)); });
    // 何も選ばずに「旅程を提案」を押したときは、選べるように開く
    $('planForm').addEventListener('submit', () => { const fs = sets()[0]; if (!fs.querySelector('input:checked')) setFold(fs, false); });
    // 目的地を選んだら、地図とまわりの入浴施設が見えるようにする
    new MutationObserver(l => { if (l.some(x => x.addedNodes.length)) settle(); }).observe($('destList'), { childList: true });
    // 旅程を消したら、出発地も現在地に戻す
    $('clearPlan').addEventListener('click', () => setTimeout(() => { const s = window.APP.start(); if (!window.APP.plan() && !(s && s.here)) startHere(); }));
    // 旅程ができたら、結果の先頭を見せる
    let asked = false; $('planForm').addEventListener('submit', () => { asked = true; document.activeElement && document.activeElement.blur(); });
    new MutationObserver(() => { if (!asked || !$('planOut').firstChild) return; asked = false; settle(); if (size === 'low') setSheet(last); $('planOut').scrollIntoView({ block: 'start' }); }).observe($('planOut'), { childList: true });
    const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone, end = (window.UPDATE || {}).end;
    $('updOut').innerHTML = `<p class="note">${end ? '収録している情報: ' + end + ' 時点。' : ''}新しい情報は、公開しているファイルを入れ替えると、次に開いたときに届きます。</p>${inst ? '' : '<h3>ホーム画面に置く</h3><p class="note">iPhone: Safariの共有ボタンから「ホーム画面に追加」。<br>Android: Chromeの右上のメニューから「ホーム画面に追加」。</p>'}`;
    // 前回の旅程がなければ、現在地を出発地にする
    window.APP.ready.then(() => { sets().forEach(drawFold); if (!window.APP.plan()) startHere(); });
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { /* 圏外で開けないだけ */ });
  });
})();
