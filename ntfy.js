/*
 * Conexión con ntfy (buzón para pasar la lista del móvil a la TV).
 * Este mismo archivo lo usan la TV (src/js) y la página del móvil (phone/).
 *
 * En lugar de preguntar cada pocos segundos ("¿llegó algo?"), se deja UNA conexión abierta
 * y ntfy envía cada mensaje en cuanto llega. Así varias TVs en la misma casa (misma IP)
 * no gastan el límite de consultas del servicio gratuito: cada una usa ~1 consulta
 * mientras espera, más una por reconexión si la conexión se corta.
 *
 * Solo JavaScript ES5 (funciona en TVs de 2017).
 */
var Ntfy = (function () {
  /*
   * Escucha un buzón.
   * opts: { since: momento desde el que leer (segundos unix o id de mensaje),
   *         onMessage(msg) -> devolver true para dejar de escuchar,
   *         onState('ok' | 'retry' | 'limit') para mostrar el estado }
   * Devuelve { stop() }.
   */
  function listen(base, topic, opts) {
    var since = String(opts.since || 'all'), stopped = false, xhr = null, timer = null, fails = 0, seen = {};

    function state(s) { if (opts.onState) opts.onState(s); }

    function connect() {
      if (stopped) return;
      var x = new XMLHttpRequest(), read = 0, buf = '', opened = Date.now();
      xhr = x;
      x.open('GET', base + '/' + topic + '/json?since=' + encodeURIComponent(since), true);

      // Lee las líneas nuevas a medida que llegan (una línea JSON por evento)
      function consume() {
        var text;
        try { text = x.responseText || ''; } catch (e) { return; }
        if (text.length <= read) return;
        buf += text.substring(read);
        read = text.length;
        var nl;
        while (!stopped && (nl = buf.indexOf('\n')) !== -1) {
          var line = buf.substring(0, nl);
          buf = buf.substring(nl + 1);
          if (!line) continue;
          var m;
          try { m = JSON.parse(line); } catch (e) { continue; }
          if (fails) { fails = 0; }
          state('ok');
          if (m.event !== 'message' || seen[m.id]) continue;   // "open" y "keepalive" solo mantienen viva la conexión
          seen[m.id] = 1;
          since = m.id;                                         // al reconectar, seguir desde aquí
          if (opts.onMessage(m) === true) { stop(); return; }
        }
      }

      x.onprogress = consume;
      x.onreadystatechange = function () {
        if (x.readyState === 3) consume();
        if (x.readyState !== 4) return;
        consume();
        if (stopped || x !== xhr) return;
        // La conexión terminó: volver a abrirla (los servidores la cortan cada cierto tiempo)
        var delay;
        if (x.status === 429) { delay = 30000; state('limit'); }               // demasiadas consultas desde esta red
        else if (x.status === 0 || x.status >= 400) { fails++; delay = Math.min(30000, 3000 * fails); state('retry'); }
        else delay = Date.now() - opened < 5000 ? 5000 : 1000;                   // cortes muy seguidos: esperar un poco
        timer = setTimeout(connect, delay);
      };
      try { x.send(); } catch (e) { fails++; timer = setTimeout(connect, 5000); }
    }

    function stop() {
      stopped = true;
      clearTimeout(timer);
      if (xhr) { var x = xhr; xhr = null; try { x.abort(); } catch (e) {} }
    }

    connect();
    return { stop: stop };
  }

  // Deja un mensaje en un buzón
  function publish(base, topic, body, ok, err) {
    var x = new XMLHttpRequest();
    x.open('POST', base + '/' + topic, true);
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status >= 200 && x.status < 300) { if (ok) ok(); }
      else if (err) err(x.status);
    };
    try { x.send(body); } catch (e) { if (err) err(0); }
  }

  return { listen: listen, publish: publish };
})();

if (typeof module !== 'undefined') module.exports = Ntfy;
