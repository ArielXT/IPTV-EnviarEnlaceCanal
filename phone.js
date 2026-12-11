/*
 * Página del móvil: cifra el enlace con el código de la TV y lo envía por ntfy.
 * El código llega en la dirección después del "#" (desde el QR) o se escribe a mano.
 * Para pruebas: ?ntfy=http://localhost:8080/ntfy usa otro servidor ntfy.
 */
(function () {
  var NTFY = (/[?&]ntfy=([^&#]+)/.exec(location.search) || [])[1];
  NTFY = NTFY ? decodeURIComponent(NTFY) : 'https://ntfy.sh';
  function $(id) { return document.getElementById(id); }

  var tab = 'm3u', code = '';
  var fromQr = (/[#&]c=([0-9A-Za-z-]+)/.exec(location.hash) || [])[1];

  // ---------- Código ----------
  if (fromQr && LinkCrypto.valid(fromQr)) {
    code = LinkCrypto.clean(fromQr);
    $('codeBox').classList.add('hidden');
    $('tvState').textContent = 'Conectado con tu TV · código ' + LinkCrypto.pretty(code);
    // Quitar el código de la dirección (por si se comparte la captura o el historial)
    if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
  }
  $('code').addEventListener('input', function () {
    var c = LinkCrypto.clean(this.value).substring(0, 12);
    var pretty = c.length > 8 ? c.substring(0, 4) + '-' + c.substring(4, 8) + '-' + c.substring(8)
      : c.length > 4 ? c.substring(0, 4) + '-' + c.substring(4) : c;
    if (this.value !== pretty) this.value = pretty;
  });

  // ---------- Pestañas ----------
  var tabs = document.querySelectorAll('.tab');
  for (var i = 0; i < tabs.length; i++) tabs[i].addEventListener('click', function () { setTab(this.getAttribute('data-tab')); });
  function setTab(t) {
    tab = t;
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === t);
    var panes = document.querySelectorAll('.pane');
    for (var j = 0; j < panes.length; j++) panes[j].classList.toggle('hidden', panes[j].getAttribute('data-pane') !== t);
    msg('');
  }

  // ---------- Pegar y reconocer enlaces de servidor Xtream ----------
  if (navigator.clipboard && navigator.clipboard.readText) {
    $('paste').addEventListener('click', function () {
      navigator.clipboard.readText().then(function (t) { $('url').value = (t || '').trim(); checkUrl(); },
        function () { msg('No se pudo pegar. Mantén el dedo en el campo y elige «Pegar».', true); });
    });
  } else $('paste').classList.add('hidden');
  $('url').addEventListener('input', checkUrl);
  function checkUrl() {
    var v = $('url').value.trim();
    $('urlHint').textContent = /\/get\.php\?.*username=.*password=/i.test(v)
      ? 'Es un enlace de servidor Xtream: la TV lo conectará como cuenta, con guía de programación.'
      : 'Lo encuentras en el mensaje o correo de tu proveedor.';
  }

  function msg(t, err) { $('msg').textContent = t; $('msg').className = 'msg' + (err ? ' error' : ''); }

  // ---------- Enviar ----------
  $('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var c = code || LinkCrypto.clean($('code').value);
    if (!LinkCrypto.valid(c)) { msg('Revisa el código: son 12 letras y números, como aparece en la TV.', true); $('code').focus(); return; }
    var data = { v: 1, type: tab, name: $('name').value.trim(), t: Date.now() };
    if (tab === 'm3u') {
      data.url = $('url').value.trim();
      if (!/^https?:\/\/\S+$/i.test(data.url)) { msg('El enlace debe empezar con http:// o https://', true); $('url').focus(); return; }
    } else {
      data.server = $('server').value.trim(); data.user = $('user').value.trim(); data.pass = $('pass').value.trim();
      if (!data.server || !data.user || !data.pass) { msg('Completa servidor, usuario y contraseña.', true); return; }
      if (!/^https?:\/\//i.test(data.server)) data.server = 'http://' + data.server;
    }
    $('send').disabled = true;
    msg('Enviando…');
    var body = LinkCrypto.encrypt(c, JSON.stringify(data));
    var topic = LinkCrypto.topic(c);
    post(NTFY + '/' + topic, body, function () {
      $('send').disabled = false;
      showDone(topic);
    }, function () {
      $('send').disabled = false;
      msg('No se pudo enviar. Revisa la conexión a internet del móvil e inténtalo otra vez.', true);
    });
  });

  function post(url, body, ok, err) {
    var x = new XMLHttpRequest();
    x.open('POST', url, true);
    x.onreadystatechange = function () { if (x.readyState === 4) (x.status >= 200 && x.status < 300 ? ok : err)(); };
    x.send(body);
  }

  // ---------- Confirmación de la TV ----------
  var waitTimer = null;
  function showDone(topic) {
    $('form').classList.add('hidden'); document.querySelector('.tabs').classList.add('hidden'); $('codeBox').classList.add('hidden');
    $('done').classList.remove('hidden'); $('done').classList.remove('ok');
    $('doneTitle').textContent = 'Enviado';
    $('doneText').textContent = 'Esperando que la TV lo reciba… (deja la TV en la pantalla del código QR)';
    var since = Math.floor(Date.now() / 1000) - 5, until = Date.now() + 90000;
    clearTimeout(waitTimer);
    (function check() {
      var x = new XMLHttpRequest();
      x.open('GET', NTFY + '/' + topic + '-ok/json?poll=1&since=' + since, true);
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        if (x.status === 200 && hasMessage(x.responseText)) {
          $('done').classList.add('ok');
          $('doneTitle').textContent = '¡Listo!';
          $('doneText').textContent = 'La TV recibió tu lista y la está cargando. Ya puedes cerrar esta página.';
          return;
        }
        if (Date.now() < until) waitTimer = setTimeout(check, 3000);
        else $('doneText').textContent = 'La TV aún no confirma. Comprueba que siga mostrando el código QR y vuelve a enviar.';
      };
      x.send();
    })();
  }
  // ntfy responde una línea JSON por mensaje
  function hasMessage(text) {
    var lines = (text || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      try { if (JSON.parse(lines[i]).event === 'message') return true; } catch (e) {}
    }
    return false;
  }

  $('again').addEventListener('click', function () {
    clearTimeout(waitTimer);
    $('done').classList.add('hidden'); $('form').classList.remove('hidden'); document.querySelector('.tabs').classList.remove('hidden');
    if (!code) $('codeBox').classList.remove('hidden');
    msg('');
  });
})();
