/*
 * Envío cifrado de la lista desde el móvil a la TV.
 * Este mismo archivo lo usan la TV (src/js) y la página del móvil (phone/).
 *
 * - La TV genera un código aleatorio de 12 caracteres (60 bits), por ejemplo "K7Q2-9MXA-RT4P",
 *   y lo muestra en el QR y en pantalla.
 * - Del código salen el canal de ntfy (topic) y la clave. El código nunca viaja por internet:
 *   en el QR va después del "#" de la dirección, que el navegador no envía a ningún servidor.
 * - El mensaje se cifra con SHA-256 en modo contador y se firma con HMAC-SHA256: el servidor
 *   intermedio solo ve texto ilegible y nadie puede cambiarlo sin que la TV lo note.
 *
 * Solo JavaScript ES5 (funciona en TVs de 2017).
 */
var LinkCrypto = (function () {
  // Sin 0/O ni 1/I/L para que no se confundan al leerlos en la TV
  var ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  var CODE_LEN = 12;
  var STRETCH = 400;   // repeticiones del hash: hace más lento probar códigos a ciegas

  // ---------- SHA-256 ----------
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(bytes) {
    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a,
        h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var len = bytes.length, bitLen = len * 8;
    var total = ((len + 9 + 63) >> 6) << 6;
    var m = new Array(total), i, j;
    for (i = 0; i < len; i++) m[i] = bytes[i] & 255;
    m[len] = 0x80;
    for (i = len + 1; i < total; i++) m[i] = 0;
    // longitud en bits (cabe en 32 bits para nuestros mensajes)
    m[total - 4] = (bitLen >>> 24) & 255; m[total - 3] = (bitLen >>> 16) & 255;
    m[total - 2] = (bitLen >>> 8) & 255; m[total - 1] = bitLen & 255;

    var w = new Array(64);
    for (var off = 0; off < total; off += 64) {
      for (i = 0; i < 16; i++) {
        j = off + i * 4;
        w[i] = (m[j] << 24) | (m[j + 1] << 16) | (m[j + 2] << 8) | m[j + 3];
      }
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    var out = [], hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (i = 0; i < 8; i++) out.push((hs[i] >>> 24) & 255, (hs[i] >>> 16) & 255, (hs[i] >>> 8) & 255, hs[i] & 255);
    return out;
  }

  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    var ipad = [], opad = [], i;
    for (i = 0; i < 64; i++) {
      var k = key[i] || 0;
      ipad.push(k ^ 0x36); opad.push(k ^ 0x5c);
    }
    return sha256(opad.concat(sha256(ipad.concat(msg))));
  }

  // ---------- Utilidades ----------
  function utf8(str) {
    var s = unescape(encodeURIComponent(str)), out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }
  function fromUtf8(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }
  function b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    var s = atob(str), out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }
  function hex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }
  function random(n) {
    var out = [], i;
    var c = (typeof window !== 'undefined' && (window.crypto || window.msCrypto)) || (typeof crypto !== 'undefined' ? crypto : null);
    if (c && c.getRandomValues) {
      var arr = new Uint8Array(n);
      c.getRandomValues(arr);
      for (i = 0; i < n; i++) out.push(arr[i]);
    } else {
      for (i = 0; i < n; i++) out.push(Math.floor(Math.random() * 256));
    }
    return out;
  }
  function equal(a, b) {
    if (a.length !== b.length) return false;
    var d = 0;
    for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i];
    return d === 0;
  }

  // ---------- Código ----------
  function newCode() {
    var bytes = random(CODE_LEN), s = '';
    for (var i = 0; i < CODE_LEN; i++) s += ALPHABET.charAt(bytes[i] % ALPHABET.length);
    return s;
  }
  // Acepta lo que escriba la persona: minúsculas, espacios o guiones
  function clean(code) {
    return (code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  }
  function valid(code) {
    code = clean(code);
    if (code.length !== CODE_LEN) return false;
    for (var i = 0; i < code.length; i++) if (ALPHABET.indexOf(code.charAt(i)) === -1) return false;
    return true;
  }
  function pretty(code) {
    code = clean(code);
    return code.substring(0, 4) + '-' + code.substring(4, 8) + '-' + code.substring(8);
  }
  function topic(code) {
    return 'iptvtv-' + hex(sha256(utf8('topic|' + clean(code)))).substring(0, 24);
  }
  function keys(code) {
    var k = utf8('key|' + clean(code));
    for (var i = 0; i < STRETCH; i++) k = sha256(k);
    return { enc: sha256(utf8('enc').concat(k)), mac: sha256(utf8('mac').concat(k)) };
  }

  function xor(encKey, nonce, data) {
    var out = [], block = [], counter = 0;
    for (var i = 0; i < data.length; i++) {
      if (i % 32 === 0) {
        block = sha256(encKey.concat(nonce, [(counter >>> 24) & 255, (counter >>> 16) & 255, (counter >>> 8) & 255, counter & 255]));
        counter++;
      }
      out.push(data[i] ^ block[i % 32]);
    }
    return out;
  }

  // Cifra un texto: "v1.<nonce>.<cifrado>.<firma>"
  function encrypt(code, text) {
    var k = keys(code), nonce = random(16);
    var ct = xor(k.enc, nonce, utf8(text));
    var mac = hmac(k.mac, nonce.concat(ct)).slice(0, 16);
    return 'v1.' + b64(nonce) + '.' + b64(ct) + '.' + b64(mac);
  }

  // Devuelve el texto, o null si el mensaje no es para este código o fue alterado
  function decrypt(code, msg, cachedKeys) {
    try {
      var p = String(msg).split('.');
      if (p.length !== 4 || p[0] !== 'v1') return null;
      var k = cachedKeys || keys(code), nonce = unb64(p[1]), ct = unb64(p[2]), mac = unb64(p[3]);
      if (!equal(hmac(k.mac, nonce.concat(ct)).slice(0, 16), mac)) return null;
      return fromUtf8(xor(k.enc, nonce, ct));
    } catch (e) { return null; }
  }

  return {
    newCode: newCode, clean: clean, valid: valid, pretty: pretty, topic: topic, keys: keys,
    encrypt: encrypt, decrypt: decrypt, _sha256hex: function (s) { return hex(sha256(utf8(s))); }
  };
})();

// Para pruebas con Node
if (typeof module !== 'undefined') module.exports = LinkCrypto;
