<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e196d510e7d432750a345e1dc384c0f33dbe2fdfc6051b18b9c1b583ff02901c -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3793739df6429748a87d150d09d7fae81dfef9d270b6c63e5987cbd9398fbc66 -->

# SonicDash

[**Abrir SonicDash en la web**](https://geraldxdd.github.io/SonicDash/) · [**Descargar app para Android**](https://geraldxdd.github.io/SonicDash/downloads/SonicDash.apk)

SonicDash es un reproductor de música y videos para web, Android y Android TV, basado en [YTXTube](https://github.com/Koustubh12345/YTXTube). Conserva la licencia [GPLv3](LICENSE) y los créditos del proyecto original, que a su vez reconoce ideas de [FlashTube](https://github.com/JustaThinker/FlashTube).

## Reproducción

- **REPRODUCIR** crea una cola de música o videos a partir de las búsquedas y reproducciones del dispositivo. Las búsquedas manuales siguen disponibles. Las búsquedas de contenido se envían al proveedor; el historial de SonicDash se guarda en el dispositivo.
- Cambia la resolución o la calidad dentro del reproductor. Abre **Sonido** para ajustar el volumen de 0% a 300%, el bajo, la voz y otras frecuencias. En Android se procesa el audio en el reproductor. En la web, si el navegador no permite procesar ninguna pista compatible, se conserva el volumen normal y puedes cambiar de calidad.
- Desliza hacia abajo sobre el video o la portada de la canción para seguir en el minirreproductor. Toca el minirreproductor para volver a abrirlo.
- La app mantiene la reproducción de música y videos al cambiar de aplicación o bloquear la pantalla. Puedes pausar desde los controles multimedia de Android. En web, la reproducción con la pantalla bloqueada depende del navegador y del sistema, y puede detenerse en algunas fuentes. Cerrar la pestaña detiene la reproducción web.
- Los ajustes generales se abren desde **Biblioteca**. Android pide confirmación para instalar la APK que descargas desde la web.

## Desarrollo y publicación

```sh
npm install --legacy-peer-deps
npm run lint
node --import tsx --test src/utils/*.test.ts
GITHUB_PAGES=true npm run build
./gradlew :app:assembleDebug
```

Para Android, usa Temurin 21, Android SDK 37.0 y Build Tools 36.0.0. SonicDash se instala como `com.geraldxdd.sonicdash`, junto a YTXTube. Su historial y sus ajustes Android son independientes de los de YTXTube.

Para publicar, configura en GitHub Actions `SONICDASH_KEYSTORE_BASE64`, `SONICDASH_KEYSTORE_PASSWORD`, `SONICDASH_KEY_ALIAS` y `SONICDASH_KEY_PASSWORD` con una clave privada nueva. Conserva esa clave para las actualizaciones. Al enviar una etiqueta como `v2.4.1` de la versión que quieras distribuir, el workflow firma, verifica y publica `SonicDash.apk`. Pages copia la APK oficial disponible al mismo sitio. Si todavía no hay una, usa la APK de prueba incluida y la identifica como tal. La firma de prueba solo sirve para pruebas: desinstala esa versión antes de instalar la primera versión oficial si Android detecta firmas distintas.

GitHub Pages debe usar **GitHub Actions** como fuente en el repositorio SonicDash. La web se publica al actualizar `main` y después de una publicación satisfactoria de Android desde una etiqueta.


<!-- /coderabbit-ai-generated:v1 -->


<!-- /coderabbit-ai-generated:v1 -->