# AlertLark Agent Android — experimental (E11)

**Etiqueta visible:** `Experimental — Android` en la cabecera de la app
(`agent-app/mobile/index.html`). No es una versión estable.

## Alcance

- Aprobar/alertar con number matching (código de 6–8 dígitos, un solo uso, TTL 5 min); sin botón simple "Aprobar".
- Han web/PWA de Chrome en `agent-app/mobile/` empaquetada como app Android experimental.
- **No promete vigilancia continua 24/7.**

## Límites conocidos y aceptados

- Android 15+ limita los servicios en primer plano (FGS) a ~6 h por ventana de 24 h.
  Usar `Service.onTimeout` y WorkManager cuando aplique; si el sistema pausa el
  servicio, la app lo indica y no simula estar activa.
- La verificación de desarrollador de Android añade fricción al sideload; la app
  muestra el aviso y el checksum público.
- Distribución $0 sin firma de pago durante prototipo/beta cerrada: APK sideload
  - **SHA-256 público** publicado con cada build.
- Sin dominio propio ni servicios pagos.

## Build y checksum

1. Empaquetar el APK con toolchain Android local (sin firma de pago).
2. Calcular el hash público:

```bash
scripts/agent-android-checksum.sh path/to/alertlark-agent.apk > alertlark-agent.sha256
sha256sum -c alertlark-agent.sha256
```

3. Publicar `alertlark-agent.sha256` junto al enlace de descarga del APK.
4. Probar en dispositivo: abrir, ver etiqueta experimental, leer límites FGS,
   registrar código de 6 dígitos y verificar que no existe botón simple Aprobar.
