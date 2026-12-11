# Enviar lista a la TV

Página para enviar el enlace de una lista IPTV desde el móvil a la app **IPTV Player** de la Smart TV.

**Dirección:** https://arielxt.github.io/IPTV-EnviarEnlaceCanal/

1. En la TV: *Listas y ajustes → Agregar desde el móvil*. Aparece un código QR.
2. Escanea el QR con la cámara del móvil (o abre esta página y escribe el código de la TV).
3. Pega el enlace de tu lista (o usuario y contraseña) y pulsa **Enviar a la TV**.

Privacidad: el enlace se cifra en el móvil con el código de la TV antes de enviarse a través de [ntfy.sh](https://ntfy.sh). Ni esta página ni ntfy pueden leerlo, y la página no guarda nada.

Esta página no contiene canales ni contenido: solo pasa el enlace del móvil a la TV.

> Los archivos se generan desde el proyecto principal (`phone/` + `src/js/link-crypto.js`). No los edites aquí: cámbialos allí y vuelve a copiar con `sh phone/deploy.sh`.
