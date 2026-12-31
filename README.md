<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:233da25483cce5371011a2ddda319cabdb87f3ec362c6752ed8ae22aedf83abe -->

# SonicDash

[**Abrir SonicDash en la web**](https://geraldxdd.github.io/SonicDash/)

SonicDash es un reproductor de música y videos para web, Android y Android TV, basado en [YTXTube](https://github.com/Koustubh12345/YTXTube). Conserva la licencia [GPLv3](LICENSE) y los créditos del proyecto original, que a su vez reconoce ideas de [FlashTube](https://github.com/JustaThinker/FlashTube).

## Instalar SonicDash

Abre la web en tu teléfono y toca **Instalar**. Si tu navegador no abre el instalador, usa su menú **Instalar app** o **Añadir a la pantalla de inicio**. En Safari para iPhone, abre **Compartir → Añadir a pantalla de inicio**. El icono aparecerá como **SonicDash**.

La app instalada y la web usan la misma publicación. Cuando abras SonicDash con conexión, se comprueba si hay una nueva versión. Si estás reproduciendo algo, espera a que pauses para actualizar. Puedes aplicar una versión lista tocando la nube. La reproducción de contenido en línea requiere conexión.

## Reproducción

- El buscador muestra sugerencias mientras escribes y corrige errores leves cuando reconoce una coincidencia. Los álbumes aparecen con portada y pistas del [catálogo musical de Apple](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/Searching.html). SonicDash busca las grabaciones correspondientes en YouTube. La disponibilidad depende del catálogo y de las fuentes de reproducción.
- Con la reproducción automática activada, la web y la PWA siguen el orden de **Más del artista**. Si eliges una pista desde un álbum, avanzan por el orden del álbum.

- **REPRODUCIR** inicia una cola de videos y canciones que marcaste con **Me gusta**. SonicDash usa tus búsquedas para ordenar la cola en este dispositivo. Las búsquedas manuales siguen en **Inicio** y se envían al proveedor de contenido.
- Para descargar un video o canción cuando su fuente lo permite, abre **Descargar** en el reproductor, elige una calidad y toca **Guardar en el dispositivo**. El navegador guarda el archivo en tus descargas o te pide elegir dónde guardarlo.
- Cambia la resolución o la calidad dentro del reproductor. Abre **Sonido** para ajustar el volumen de 0% a 300%, el bajo, la voz y otras frecuencias. En Android se procesa el audio en el reproductor. En la web, si el navegador no permite procesar ninguna pista compatible, se conserva el volumen normal y puedes cambiar de calidad.
- Desliza hacia abajo sobre el video o la portada de la canción para seguir en el minirreproductor. Toca el minirreproductor para volver a abrirlo.
- La app mantiene la reproducción de música y videos al cambiar de aplicación o bloquear la pantalla. Puedes pausar desde los controles multimedia de Android. En web, la reproducción con la pantalla bloqueada depende del navegador y del sistema, y puede detenerse en algunas fuentes. Cerrar la pestaña detiene la reproducción web.
- Los ajustes generales se abren desde **Biblioteca**.

## Desarrollo y publicación

```sh
npm install --legacy-peer-deps
npm run lint
node --import tsx --test src/utils/*.test.ts test/pwa-worker.test.mjs
GITHUB_PAGES=true npm run build
./gradlew :app:assembleDebug
```

Para Android, usa Temurin 21, Android SDK 37.0 y Build Tools 36.0.0. SonicDash se instala como `com.geraldxdd.sonicdash`, junto a YTXTube. Su historial y sus ajustes Android son independientes de los de YTXTube.

## Actualizaciones

- **Web.** GitHub Pages publica los cambios que llegan a `main`. Una pestaña abierta consulta la versión cada tres minutos, cuando el navegador lo permite. La nube parpadea mientras prepara los archivos. La web espera una pausa en la reproducción o puedes tocar la nube para aplicar la versión y guardar el punto de reproducción.
- **Android.** La app consulta las versiones oficiales al abrirse, cada cinco minutos mientras está activa y aproximadamente cada hora mediante el programador de Android. Descarga y verifica en segundo plano que la APK sea para SonicDash, tenga la misma firma y sea más reciente. Cuando la app está visible y la reproducción está en pausa, solicita la instalación automática si Android lo permite. Si pide confirmación, toca la nube. Si Android no vuelve a abrir la app, SonicDash recupera el punto guardado cuando la abras.
- **Firma.** Configura `SONICDASH_KEYSTORE_BASE64`, `SONICDASH_KEYSTORE_PASSWORD`, `SONICDASH_KEY_ALIAS` y `SONICDASH_KEY_PASSWORD` en GitHub Actions. Conserva la misma clave de publicación. Al fusionar cambios Android en `main` con un `versionName` y un `versionCode` nuevos, el flujo firma y publica `SonicDash.apk` automáticamente. También puedes publicar con una etiqueta que coincida con la versión, como `v2.4.2`.

GitHub Pages debe usar **GitHub Actions** como fuente en el repositorio SonicDash. La web y la PWA se publican juntas al actualizar `main`. El proyecto Android nativo se mantiene por separado; GitHub Pages no distribuye su APK.

<!-- /coderabbit-ai-generated:v1 -->


<!-- /coderabbit-ai-generated:v1 -->