<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1d9c5afe6db30949f4921fb557119ade54513c3197257584f6bf38d158a491ca -->

# MusicDash

[**Abrir MusicDash en la web ↗**](https://geraldxdd.github.io/SonicDash/) · [**Descargar MusicDash.apk ↗**](https://github.com/GeraldxDD/SonicDash/releases/latest/download/MusicDash.apk) · [Versiones publicadas](https://github.com/GeraldxDD/SonicDash/releases)

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cfd89c6faac51b294f311f4612be64438ae39e0b004ff8a865c37e8db5546bf5 -->

## Escuchar y guardar

- **Música** acepta títulos, cantantes, bandas y álbumes aunque falten tildes o haya errores de escritura. Las grabaciones del catálogo oficial se muestran en **Apple Music**, con enlaces a la pista y al álbum. La reproducción completa allí depende de tu región y tu cuenta. MusicDash no usa los adelantos como si fueran canciones completas.
- **Dentro de MusicDash** se escuchan las pistas públicas de Audius y las grabaciones abiertas de Internet Archive. La búsqueda normal filtra mezclas, covers y remezclas identificadas y distingue las grabaciones disponibles dentro del reproductor. Los álbumes conservan las pistas reproducibles que ofrece su fuente.
- **Videos** muestra videos musicales de Wikimedia Commons y sus resoluciones disponibles. **Música** permite escuchar un video sin mostrar la imagen. Cuando coincide un video con la canción y el artista, se ofrece el acceso desde el reproductor de audio.
- **Favoritos** guarda los corazones dorados. Después de que inicias la reproducción, la cola normal prioriza canciones buscadas y escuchadas varias veces. La reproducción automática no cuenta como una escucha nueva. Puedes desactivar o borrar el historial desde el menú de audio; se guarda solo en este dispositivo. Las búsquedas se envían a los catálogos consultados.
- **Descargar música** y **Descargar video** aparecen para los MP3 abiertos de Internet Archive y los videos de Wikimedia Commons. Audius está disponible para escuchar. En Android, elige **Descargas** u otra carpeta fuera de la app en el selector del sistema; el archivo permanece tras desinstalar MusicDash. El límite por archivo es 250 MB. Consulta el origen y la licencia antes de redistribuirlo.

Los catálogos contienen música nueva e histórica. No se garantiza que todas las canciones tengan un video, un álbum completo o reproducción en MusicDash. El volumen comienza al 100% y se puede amplificar al 300% con ecualizador de cinco bandas cuando la fuente es compatible. MusicDash no agrega anuncios.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bde103ca43a825fc9f4eb1f22dc8443a788441421b3d5936a7d1067145ed008c -->

## Publicar la web en GitHub

En **[Settings → Pages](https://github.com/GeraldxDD/SonicDash/settings/pages) → Source**, selecciona **GitHub Actions** una sola vez. MusicDash se publica en cada cambio que entra a `main`. Si acabas de activar Pages, puedes lanzar el primer despliegue desde **[Actions → Publicar sitio web](https://github.com/GeraldxDD/SonicDash/actions/workflows/pages.yml) → Run workflow** seleccionando `main`.

Cuando termine la ejecución, el sitio estará en [geraldxdd.github.io/SonicDash](https://geraldxdd.github.io/SonicDash/). Para mostrarlo junto al código, abre el engranaje de **About** y pega la URL en **Website**. **Packages** es el registro de paquetes de software de GitHub y no muestra sitios web.

<!-- /coderabbit-ai-generated:v1 -->

## Publicar la APK directa

Configura estos secretos del repositorio en **Settings → Secrets and variables → Actions → Secrets** antes de publicar:

| Secreto | Valor |
| --- | --- |
| `MUSICDASH_KEYSTORE_BASE64` | Almacén de claves de lanzamiento en Base64, en una sola línea. |
| `MUSICDASH_KEYSTORE_PASSWORD` | Contraseña del almacén. |
| `MUSICDASH_KEY_ALIAS` | Alias de la clave de lanzamiento. |
| `MUSICDASH_KEY_PASSWORD` | Contraseña de la clave. |

Crea y envía una etiqueta con formato `v2.0.0` apuntando a un commit ya fusionado en `main`. **Publicar APK directa** construye, verifica y publica el archivo **MusicDash.apk** en GitHub Releases. El enlace **Descargar app** de la web apunta a ese archivo en la última versión. Conserva el mismo almacén de claves para las actualizaciones. No subas el archivo ni sus contraseñas al repositorio.

Android 7 o superior puede abrir el APK y pedir confirmación mediante su instalador. Android y Google Play Protect deciden qué avisos mostrar. Si usabas una APK de prueba firmada con otra clave, tendrás que desinstalarla para instalar la versión de lanzamiento. Esto borra preferencias y favoritos, pero conserva los archivos que guardaste fuera de la app. Para distribuir mediante una tienda, usa su proceso de publicación y revisión.

## Desarrollo local

Requiere Node.js 24 y, para Android, JDK 21, Android SDK Platform 36 y Build Tools 35.0.0 y 36.0.0. Apunta `ANDROID_HOME` al SDK.

```sh
npm ci
npm test
npm run dev
npm run android:sync
cd android
./gradlew --no-daemon --max-workers=2 lintDebug assembleDebug
```

La APK de prueba queda en `android/app/build/outputs/apk/debug/app-debug.apk`. La compilación web se encuentra en `dist/`.

<!-- /coderabbit-ai-generated:v1 -->
