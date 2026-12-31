<!-- coderabbit-ai-generated:v1 -->

# SonicDash

Un reproductor de música y video en español. La web y la APK para Android usan la misma interfaz. SonicDash no agrega anuncios.

| Fuente | Qué ofrece |
| --- | --- |
| [Audius](https://audius.co/) | Música que los artistas ofrecen para reproducir públicamente. Explora tendencias o busca pistas por nombre o artista. |
| [Wikimedia Commons](https://commons.wikimedia.org/) | Videos con atribución y enlace a su licencia. Puedes elegir las resoluciones que publica la fuente, como 480p, 720p, 1080p o el archivo original cuando existan. |
| Archivos locales | Reproduce audio y video compatibles con el navegador o Android. Los archivos se leen en el dispositivo. |
| [YouTube](https://www.youtube.com/) | Búsqueda opcional de su categoría musical y reproductor oficial. Requiere una clave personal de YouTube Data API v3. YouTube controla los anuncios, la calidad y el audio; si el video no se puede insertar, usa **Abrir en YouTube**. |

Los catálogos cambian según la fuente. Los favoritos de Audius y Commons se guardan en el dispositivo. El volumen inicial es 100%; el menú de audio incluye amplificación hasta 300% y un ecualizador de cinco bandas cuando Web Audio y la fuente lo permiten. Si una fuente directa bloquea el acceso al audio, SonicDash intenta reproducirla con el volumen normal.

## Instalar en Android

1. Abre **Actions → Compilar web y APK** en GitHub y elige una ejecución exitosa.
2. Descarga el artefacto **SonicDash-Android**, descomprime el ZIP y abre `app-debug.apk` en Android 7 o superior.
3. Si Android pregunta, permite la instalación para la app desde la que abriste el archivo. Usa una versión actualizada de Android System WebView.

Es una APK de prueba firmada con la clave de depuración del entorno. Una compilación hecha con otra clave puede requerir desinstalar la anterior, lo que borra sus favoritos. Para distribuir actualizaciones, prepara una firma de lanzamiento persistente. La web compilada también está en el artefacto **SonicDash-web**.

## Publicar la web

En **Settings → Pages**, selecciona **GitHub Actions** como fuente. Después de fusionar a `main`, ejecuta **Actions → Publicar sitio web → Run workflow**. Para desplegar automáticamente en cada cambio a `main`, crea la variable de repositorio `SONICDASH_PAGES` con valor `true` en **Settings → Secrets and variables → Actions → Variables**.

La URL se muestra en el paso de despliegue. Si GitHub Pages está disponible en el repositorio, la URL prevista para este proyecto es [geraldxdd.github.io/SonicDash](https://geraldxdd.github.io/SonicDash/).

## Opcional: activar YouTube

Habilita [YouTube Data API v3](https://developers.google.com/youtube/v3/getting-started) en un proyecto de Google Cloud, crea una clave y restríngela a esa API. Para la web, aplica las restricciones por sitio que correspondan a tu dominio. Introduce la clave en la pestaña **YouTube**; queda en memoria hasta recargar o cerrar SonicDash. Tus búsquedas se envían a la fuente que seleccionaste. YouTube recibe las solicitudes de reproducción al abrir uno de sus resultados.

## Desarrollo

Con Node.js 24:

```sh
npm ci
npm run dev
npm test
npm run build
```

Para Android, instala JDK 21, Android SDK Platform 36 y Build Tools 36.0.0. Apunta `ANDROID_HOME` al SDK:

```sh
npm run android:sync
cd android
./gradlew --no-daemon --max-workers=2 lintDebug assembleDebug
```

La APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`.
