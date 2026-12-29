/*! faithBOT Mini App v75 — Native Voice Recorder, Audio/Photo File Uploader (Chunked to Drive), Progress Bar & Confirm Flow (RU/EN) */
(function () {
  'use strict';

  var API_URL = 'https://script.google.com/macros/s/AKfycbwDloc4sqhavEJE-DdpmKlXUd25oCbfDphbDz50w_s1f2UiO4hsghN5WsHT6VeD1Jibrw/exec?app=1';
  var CHUNK_RAW_BYTES = 38000; // ~50 KB base64 per chunk (safely under Apps Script 100 KB CacheService limit)
  var ACTIVE_REC = null;
  var REC_CHUNKS = [];
  var REC_TIMER = null;
  var REC_SEC = 0;
  var UPLOAD_QUEUE = [];

  function isRu() {
    try {
      var bodyTxt = (document.body && document.body.innerText) || '';
      if (/[А-Яа-яЁё]{3,}/.test(bodyTxt.slice(0, 1200))) return true;
      var l = localStorage.getItem('fb_lang') || document.documentElement.lang || '';
      return /^ru/i.test(l);
    } catch (e) { return true; }
  }

  function t(en, ru) { return isRu() ? ru : en; }

  function getAuth() {
    var init = '';
    var tok = '';
    try { init = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) || ''; } catch (e) {}
    try { tok = sessionStorage.getItem('fb_tok') || localStorage.getItem('fb_tok') || ''; } catch (e) {}
    return { init: init, tok: tok };
  }

  function apiCall(payload) {
    var auth = getAuth();
    var body = Object.assign({}, payload, { init: auth.init, tok: auth.init ? '' : auth.tok });
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  }

  function arrayBufferToBase64(buf) {
    var bytes = new Uint8Array(buf);
    var bin = '';
    var step = 8192;
    for (var i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function fmtTime(sec) {
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function ensureStyles() {
    if (document.getElementById('v75-fm-styles')) return;
    var st = document.createElement('style');
    st.id = 'v75-fm-styles';
    st.textContent = [
      '.v75-bar-btn{flex:0 0 auto;width:36px;height:36px;border-radius:50%;border:1px solid rgba(130,165,255,.35);background:rgba(48,78,160,.28);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:17px;cursor:pointer;margin-right:5px;transition:transform .12s,background .15s;padding:0;line-height:1}',
      '[data-theme="light"] .v75-bar-btn{background:rgba(66,105,214,.12);color:#204199;border-color:rgba(66,105,214,.3)}',
      '.v75-bar-btn:active{transform:scale(.92)}',
      '.v75-bar-btn.rec{background:#d93025!important;color:#fff!important;border-color:#ff7b72!important;animation:v75pulse 1.1s infinite}',
      '@keyframes v75pulse{0%,100%{box-shadow:0 0 0 0 rgba(217,48,37,.55)}50%{box-shadow:0 0 0 8px rgba(217,48,37,0)}}',
      '#v75-tray{position:fixed;left:12px;right:12px;bottom:118px;z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none}',
      '.v75-card{pointer-events:auto;background:rgba(16,28,64,.96);color:#f3f6ff;border:1px solid rgba(120,160,255,.38);border-radius:16px;padding:12px 14px;box-shadow:0 12px 32px rgba(0,0,0,.38);backdrop-filter:blur(16px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px}',
      '[data-theme="light"] .v75-card{background:rgba(255,255,255,.97);color:#14224a;border-color:rgba(66,105,214,.28);box-shadow:0 10px 26px rgba(20,34,74,.18)}',
      '.v75-row{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.v75-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}',
      '.v75-prog{height:6px;border-radius:99px;background:rgba(130,165,255,.22);overflow:hidden;margin:8px 0 6px}',
      '.v75-prog>i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#5b8cff,#36d1a4);transition:width .18s ease}',
      '.v75-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}',
      '.v75-btn{border:0;border-radius:11px;padding:8px 12px;font-size:13px;font-weight:600;cursor:pointer;background:rgba(130,165,255,.2);color:inherit}',
      '.v75-btn.pri{background:#3b6df6;color:#fff}',
      '.v75-btn.ok{background:#18a979;color:#fff}',
      '.v75-btn.bad{background:rgba(217,48,37,.22);color:#ff8a80}',
      '[data-theme="light"] .v75-btn.bad{color:#b3261e}',
      '.v75-input{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(130,165,255,.35);background:rgba(255,255,255,.08);color:inherit;padding:8px 10px;font-size:13px;margin-top:6px}',
      '[data-theme="light"] .v75-input{background:#f3f6ff;border-color:rgba(66,105,214,.3)}',
      '#v75-drop{position:fixed;inset:10px;z-index:10000;border-radius:20px;border:3px dashed #5b8cff;background:rgba(16,28,64,.82);color:#fff;display:none;align-items:center;justify-content:center;text-align:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:17px;font-weight:700;backdrop-filter:blur(10px);pointer-events:none;padding:24px}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function getTray() {
    var tr = document.getElementById('v75-tray');
    if (!tr) {
      tr = document.createElement('div');
      tr.id = 'v75-tray';
      document.body.appendChild(tr);
    }
    return tr;
  }

  function detectForumKind() {
    var dow = new Date().getDay(); // 0=Sun, 4=Thu, 6=Sat
    return (dow === 4 || dow === 6) ? 'gornitsa' : dow === 0 ? 'kafedra' : '';
  }

  function detectGroupSession() {
    var txt = (document.body && document.body.innerText) || '';
    return /группов|group session|next participant|следующего участника/i.test(txt);
  }

  function handleFileSelected(file) {
    if (!file) return;
    ensureStyles();
    var tray = getTray();
    var card = document.createElement('div');
    card.className = 'v75-card';
    var fileKey = Date.now() + '_' + Math.floor(Math.random() * 10000);
    var groupMode = detectGroupSession();
    var speakerInputId = 'v75-sp-' + fileKey;

    card.innerHTML =
      '<div class="v75-row">' +
        '<span class="v75-title">' + fileIcon(file) + escapeHtml(file.name || 'voice.m4a') + '</span>' +
        '<span class="v75-pct">0%</span>' +
      '</div>' +
      '<div class="v75-prog"><i></i></div>' +
      '<div class="v75-status" style="opacity:.82">' + t('Preparing upload…', 'Подготовка загрузки…') + '</div>' +
      '<input id="' + speakerInputId + '" class="v75-input" placeholder="' + t('Speaker name (optional, e.g. Diana F.)', 'Имя участника (необязательно, напр. Диана Ф.)') + '" />' +
      '<div class="v75-actions" style="display:none"></div>';
    tray.appendChild(card);

    var pctEl = card.querySelector('.v75-pct');
    var barEl = card.querySelector('.v75-prog > i');
    var statusEl = card.querySelector('.v75-status');
    var actEl = card.querySelector('.v75-actions');

    var reader = new FileReader();
    reader.onerror = function () {
      statusEl.textContent = t('Could not read file.', 'Не удалось прочитать файл.');
    };
    reader.onload = function () {
      var buf = reader.result;
      var totalChunks = Math.max(1, Math.ceil(buf.byteLength / CHUNK_RAW_BYTES));
      var spName = (document.getElementById(speakerInputId) || {}).value || '';
      var forumId = '';

      statusEl.textContent = t('Uploading directly to Google Drive (no 20 MB limit)…', 'Загрузка напрямую в Google Drive (без лимита 20 МБ)…');

      apiCall({
        a: 'v74_upload_init',
        fileKey: fileKey,
        name: file.name || (file.type && file.type.indexOf('image/') === 0 ? 'photo.jpg' : file.type && file.type.indexOf('text/') === 0 ? 'note.txt' : 'voice.m4a'),
        mime: file.type || 'audio/mp4',
        totalChunks: totalChunks,
        kind: detectForumKind(),
        speakerName: spName.trim()
      }).then(function (initRes) {
        if (!initRes || !initRes.ok) throw new Error((initRes && initRes.error) || 'init failed');
        forumId = initRes.forumId;
        var idx = 0;
        function sendNext() {
          if (idx >= totalChunks) return Promise.resolve();
          var slice = buf.slice(idx * CHUNK_RAW_BYTES, Math.min(buf.byteLength, (idx + 1) * CHUNK_RAW_BYTES));
          var b64 = arrayBufferToBase64(slice);
          return apiCall({
            a: 'v74_upload_chunk',
            forumId: forumId,
            fileKey: fileKey,
            chunkIndex: idx,
            totalChunks: totalChunks,
            data: b64
          }).then(function (cr) {
            if (!cr || !cr.ok) throw new Error((cr && cr.error) || 'chunk failed');
            var pct = cr.pct || Math.round(((idx + 1) / totalChunks) * 100);
            pctEl.textContent = pct + '%';
            barEl.style.width = pct + '%';
            idx++;
            return sendNext();
          });
        }
        return sendNext();
      }).then(function () {
        pctEl.textContent = '100%';
        barEl.style.width = '100%';
        statusEl.textContent = t('100% uploaded — tap Confirm to save & process.', 'Загружено 100% — нажмите «Подтвердить», чтобы сохранить и обработать.');
        actEl.style.display = 'flex';
        actEl.innerHTML =
          '<button class="v75-btn ok" data-do="ok">' + t('✅ Confirm & Process', '✅ Подтвердить и обработать') + '</button>' +
          '<button class="v75-btn" data-do="draft">' + t('💾 Save as draft', '💾 Сохранить черновик') + '</button>' +
          '<button class="v75-btn bad" data-do="x">✖</button>';
        actEl.querySelector('[data-do="x"]').onclick = function () { card.remove(); };
        function finish(processNow) {
          var finalName = ((document.getElementById(speakerInputId) || {}).value || '').trim();
          statusEl.textContent = t('Saving…', 'Сохранение…');
          actEl.style.display = 'none';
          var pRename = finalName ? apiCall({ a: 'v74_ren', id: forumId, title: finalName }).catch(function () {}) : Promise.resolve();
          pRename.then(function () {
            return apiCall({ a: 'v74_upload_confirm', forumId: forumId, fileKey: fileKey, processNow: processNow });
          }).then(function (res) {
            if (!res || !res.ok) throw new Error((res && res.error) || 'confirm failed');
            statusEl.textContent = processNow
              ? t('✅ Saved & processing in background! You can record the next person now.', '✅ Сохранено и обрабатывается в фоне! Можно сразу записывать следующего.')
              : t('💾 Saved safely as a draft.', '💾 Надёжно сохранено как черновик.');
            setTimeout(function () { if (card.parentNode) card.remove(); }, 4200);
          }).catch(function (err) {
            statusEl.textContent = t('Error: ', 'Ошибка: ') + (err && err.message || err);
            actEl.style.display = 'flex';
          });
        }
        actEl.querySelector('[data-do="ok"]').onclick = function () { finish(true); };
        actEl.querySelector('[data-do="draft"]').onclick = function () { finish(false); };
        if (groupMode) {
          statusEl.textContent = t('Uploaded 100% — tap Confirm to queue & immediately record next.', 'Загружено 100% — нажмите «Подтвердить» и сразу записывайте следующего.');
        }
      }).catch(function (err) {
        statusEl.textContent = t('Upload error: ', 'Ошибка загрузки: ') + (err && err.message || err);
        actEl.style.display = 'flex';
        actEl.innerHTML = '<button class="v75-btn bad" data-do="x">' + t('Close', 'Закрыть') + '</button>';
        actEl.querySelector('[data-do="x"]').onclick = function () { card.remove(); };
      });
    };
    reader.readAsArrayBuffer(file);
  }

  function toggleRecord(btn) {
    ensureStyles();
    if (ACTIVE_REC && ACTIVE_REC.state === 'recording') {
      ACTIVE_REC.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert(t('Microphone recording is not available in this WebView — tap 📎 to attach an audio file or voice memo.', 'Запись с микрофона недоступна в этом окне — нажмите 📎 чтобы прикрепить аудиофайл или диктофонную запись.'));
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var mime = '';
      ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].forEach(function (m) {
        if (!mime && window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) mime = m;
      });
      REC_CHUNKS = [];
      REC_SEC = 0;
      var rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      ACTIVE_REC = rec;
      btn.classList.add('rec');
      btn.textContent = '⏹';
      btn.title = t('Stop recording', 'Остановить запись');

      var tray = getTray();
      var liveCard = document.createElement('div');
      liveCard.id = 'v75-live-rec';
      liveCard.className = 'v75-card';
      liveCard.innerHTML = '<div class="v75-row"><span class="v75-title">🔴 ' + t('Recording…', 'Идёт запись…') + ' <b id="v75-rec-t">00:00</b></span><button class="v75-btn bad" id="v75-rec-stop">' + t('⏹ Stop', '⏹ Стоп') + '</button></div>';
      tray.appendChild(liveCard);
      liveCard.querySelector('#v75-rec-stop').onclick = function () { if (rec.state === 'recording') rec.stop(); };

      REC_TIMER = setInterval(function () {
        REC_SEC++;
        var el = document.getElementById('v75-rec-t');
        if (el) el.textContent = fmtTime(REC_SEC);
      }, 1000);

      rec.ondataavailable = function (e) { if (e.data && e.data.size > 0) REC_CHUNKS.push(e.data); };
      rec.onstop = function () {
        clearInterval(REC_TIMER);
        REC_TIMER = null;
        stream.getTracks().forEach(function (tr) { tr.stop(); });
        btn.classList.remove('rec');
        btn.textContent = '🎙';
        btn.title = t('Record voice note', 'Записать голосовое');
        var lc = document.getElementById('v75-live-rec');
        if (lc) lc.remove();
        ACTIVE_REC = null;
        var outMime = rec.mimeType || mime || 'audio/mp4';
        var ext = /webm/i.test(outMime) ? 'webm' : /ogg/i.test(outMime) ? 'ogg' : 'm4a';
        var blob = new Blob(REC_CHUNKS, { type: outMime });
        if (!blob.size) return;
        blob.name = 'forum_' + Date.now() + '.' + ext;
        handleFileSelected(blob);
      };
      rec.start(1000);
    }).catch(function () {
      alert(t('Microphone permission denied. You can still tap 📎 to upload a voice memo (.m4a, .mp3, .ogg, etc.).', 'Доступ к микрофону запрещён. Вы можете нажать 📎, чтобы загрузить запись (.m4a, .mp3, .ogg и др.).'));
    });
  }

  function fileIcon(file) {
    var tp = String((file && file.type) || '').toLowerCase();
    var nm = String((file && file.name) || '').toLowerCase();
    if (tp.indexOf('image/') === 0 || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(nm)) return '📸 ';
    if (tp.indexOf('audio/') === 0 || /\.(m4a|mp3|wav|ogg|opus|aac|amr|flac|3gp|wma|webm|caf)$/.test(nm)) return '🎙 ';
    if (tp.indexOf('video/') === 0 || /\.(mp4|mov|mkv|avi)$/.test(nm)) return '🎬 ';
    if (/\.(pdf|doc|docx|rtf|pages|odt)$/.test(nm) || /pdf|word/.test(tp)) return '📄 ';
    if (/\.(txt|md|csv)$/.test(nm) || tp.indexOf('text/') === 0) return '🗒 ';
    return '📎 ';
  }

  function handleFiles(fileList) {
    if (!fileList || !fileList.length) return;
    for (var i = 0; i < fileList.length; i++) {
      if (fileList[i]) handleFileSelected(fileList[i]);
    }
  }

  function installDropAndPaste() {
    if (document.getElementById('v75-drop')) return;
    ensureStyles();
    var dropEl = document.createElement('div');
    dropEl.id = 'v75-drop';
    document.body.appendChild(dropEl);
    var depth = 0;

    function hasFiles(e) {
      return e.dataTransfer && e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0;
    }

    document.addEventListener('dragenter', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      dropEl.textContent = t('📎 Drop files, audio, photos, PDFs or notes here…', '📎 Отпустите файлы, аудио, фото, PDF или заметки сюда…');
      dropEl.style.display = 'flex';
    });
    document.addEventListener('dragover', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
    });
    document.addEventListener('dragleave', function (e) {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) dropEl.style.display = 'none';
    });
    document.addEventListener('drop', function (e) {
      depth = 0;
      dropEl.style.display = 'none';
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      handleFiles(e.dataTransfer.files);
    });

    // Global paste: images, screenshots, copied audio/files, OR long pasted notes (>300 chars)
    document.addEventListener('paste', function (e) {
      var cd = e.clipboardData || window.clipboardData;
      if (!cd) return;
      var pastedFiles = [];
      if (cd.items && cd.items.length) {
        for (var i = 0; i < cd.items.length; i++) {
          var it = cd.items[i];
          if (it.kind === 'file') {
            var f = it.getAsFile();
            if (f) pastedFiles.push(f);
          }
        }
      } else if (cd.files && cd.files.length) {
        for (var j = 0; j < cd.files.length; j++) pastedFiles.push(cd.files[j]);
      }
      if (pastedFiles.length) {
        e.preventDefault();
        handleFiles(pastedFiles);
        return;
      }
      // If user pastes a large note/transcript outside or inside input, offer instant attach as note
      var txt = '';
      try { txt = cd.getData('text/plain') || ''; } catch (err) {}
      if (txt && txt.length >= 300) {
        var blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
        blob.name = 'pasted_note_' + Date.now() + '.txt';
        handleFileSelected(blob);
      }
    });
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function injectButtons() {
    ensureStyles();
    var inputs = document.querySelectorAll('input[placeholder], textarea[placeholder]');
    inputs.forEach(function (inp) {
      var ph = String(inp.getAttribute('placeholder') || '');
      if (!/(Write a message|Напишите сообщение|Your question|Ваш вопрос)/i.test(ph)) return;
      var bar = inp.parentElement;
      if (!bar || bar.getAttribute('data-v75-bar') === '1') return;
      bar.setAttribute('data-v75-bar', '1');

      var fileInp = document.createElement('input');
      fileInp.type = 'file';
      fileInp.multiple = true;
      fileInp.accept = '*/*,audio/*,image/*,video/*,.m4a,.mp3,.wav,.ogg,.opus,.aac,.amr,.flac,.3gp,.wma,.webm,.caf,.pdf,.doc,.docx,.txt,.md,.rtf,.pages,.odt,.csv,.heic';
      fileInp.style.display = 'none';
      fileInp.onchange = function () {
        if (fileInp.files && fileInp.files.length) handleFiles(fileInp.files);
        fileInp.value = '';
      };

      var attachBtn = document.createElement('button');
      attachBtn.type = 'button';
      attachBtn.className = 'v75-bar-btn';
      attachBtn.textContent = '📎';
      attachBtn.title = t('Attach any file, audio, photo, PDF or note (or drag/paste)', 'Прикрепить любой файл, аудио, фото, PDF или заметку (или перетащить/вставить)');
      attachBtn.setAttribute('aria-label', attachBtn.title);
      attachBtn.onclick = function (e) { e.preventDefault(); fileInp.click(); };

      var micBtn = document.createElement('button');
      micBtn.type = 'button';
      micBtn.className = 'v75-bar-btn';
      micBtn.textContent = '🎙';
      micBtn.title = t('Record voice note', 'Записать голосовое');
      micBtn.setAttribute('aria-label', micBtn.title);
      micBtn.onclick = function (e) { e.preventDefault(); toggleRecord(micBtn); };

      bar.insertBefore(fileInp, inp);
      bar.insertBefore(attachBtn, inp);
      bar.insertBefore(micBtn, inp);
    });
  }

  function start() {
    injectButtons();
    installDropAndPaste();
    var obs = new MutationObserver(function () { injectButtons(); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();