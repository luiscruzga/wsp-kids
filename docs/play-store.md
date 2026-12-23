# Publicar Pandi en Google Play

Guía para subir la app a Play Console. La parte técnica ya está lista en el repo; lo que queda son pasos de cuenta y formularios que solo puede hacer quien publica.

## Qué hay en el repo

| Pieza | Dónde |
| --- | --- |
| Variante `play` (AAB) | `apps/mobile/app.config.ts` + perfil `production` de `eas.json` (`APP_VARIANT=play`) |
| Sin auto-actualización por APK ni `REQUEST_INSTALL_PACKAGES` en Play | `lib/distribution.ts` (`isPlayBuild`), `lib/update-service.ts`, perfil → "Abrir en Google Play" |
| Sin ID de publicidad (`AD_ID` bloqueado en todas las variantes) | `app.config.ts` |
| Solo HTTPS en Play (`usesCleartextTraffic: false`) | `app.config.ts` |
| Eliminar cuenta en la app | Perfil (adulto) → "Eliminar mi cuenta"; Panel → peque → Perfil → "Eliminar cuenta de …" (`DELETE /v1/me`, `DELETE /v1/parent/children/:id`) |
| Política de privacidad | `https://<web>/privacidad` (`apps/mobile/public/legal/privacidad.html`) |
| Eliminar cuenta sin la app | `https://<web>/eliminar-cuenta` (`apps/mobile/public/legal/eliminar-cuenta.html`) |
| Compilar y subir el AAB | `.github/workflows/android-play.yml` (manual) o `eas build -p android --profile production` |
| Gráficos de la ficha | `apps/mobile/store/icon-512.png` (512×512) y `apps/mobile/store/feature-graphic.png` (1024×500) |

El canal de APK por GitHub Releases (`android-apk.yml`, perfil `preview`) sigue igual, con su auto-actualización.

## Antes de la primera subida (bloqueantes)

1. ~~Completar los datos de contacto~~ en `public/legal/privacidad.html` y `public/legal/eliminar-cuenta.html`: listo (responsable y correo de contacto publicados en la web).
2. **Autenticación real**: producción corre hoy en modo demo (`DEMO_MODE`, `MOCK_SHOW_CODES`). Configurar Clerk (`CLERK_*` en la API, `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` en `APP_DOTENV`) y apagar los modos demo antes de abrir la app al público.
3. **`APP_DOTENV`** con `EXPO_PUBLIC_API_URL=https://…` (el workflow falla si es `http://`).
4. **Notificaciones push**: subir `GOOGLE_SERVICES_JSON` (Firebase) y la clave FCM V1 en expo.dev → Credentials.
5. **Cuenta de desarrollador de Google Play** (pago único de 25 USD). Las cuentas personales nuevas deben hacer una **prueba cerrada con al menos 12 testers durante 14 días** antes de poder pedir producción.

## Firma

- EAS guarda el keystore de la app (el mismo que firma los APK de GitHub). En Play se usa como **clave de subida** con *Play App Signing* activado (por defecto).
- Google vuelve a firmar con su propia clave, así que **un APK de GitHub y la versión de Play no se actualizan entre sí**: quien cambie de canal debe desinstalar primero. Conviene avisarlo en el README / landing cuando Play esté disponible.

## Compilar y subir

```bash
cd apps/mobile
# AAB en los servidores de EAS (o usa el workflow "Android Play (AAB)" en GitHub, que compila con --local)
NODE_TLS_REJECT_UNAUTHORIZED=0 eas build -p android --profile production
# Envío (requiere apps/mobile/play-service-account.json, ignorado por git)
NODE_TLS_REJECT_UNAUTHORIZED=0 eas submit -p android --profile production --latest
```

- La **primera** versión se sube a mano en Play Console (Pruebas → Prueba interna → Crear versión → subir el `.aab`). Después funcionan `eas submit` y el workflow.
- `versionCode` lo incrementa EAS (`appVersionSource: remote`, `autoIncrement`). `expo.version` en `app.json` es el nombre visible.
- `eas submit` deja la versión como **borrador** en la pista `internal` (`eas.json` → `submit.production`).

## Formularios de Play Console

### Público objetivo y contenido
- **Edad del público objetivo**: incluir menores de 13 → aplica la [Política de familias](https://support.google.com/googleplay/android-developer/answer/9893335). Público mixto (peques y adultos): marcar también 18+.
- **Anuncios**: no contiene anuncios.
- **Ubicación**: la Política de familias no permite pedir ubicación en apps dirigidas **solo** a niños. Pandi la usa únicamente en primer plano, activada por el adulto o en el botón SOS, y la app tiene público mixto. Si Google la objeta, la salida es quitar `ACCESS_FINE_LOCATION`/`ACCESS_COARSE_LOCATION` de `app.json` y el plugin `expo-location` solo en la variante `play` (desde `app.config.ts`) y ocultar SOS/ubicación con `isPlayBuild`.
- **Acceso a la app**: dar a revisión una cuenta de adulto y una de peque de prueba (con Clerk configurado), e indicar que los peques se crean desde el panel del adulto.
- **Clasificación de contenido (IARC)**: categoría Comunicación / Social. Sí: los usuarios interactúan, comparten ubicación con su tutor, pueden enviar fotos. No: violencia, compras digitales directas, apuestas.
- **Servicio en primer plano** (`FOREGROUND_SERVICE_MEDIA_PROJECTION`): declarar "Proyección de contenido multimedia" → compartir pantalla durante una videollamada iniciada por el usuario, con un video corto que lo muestre.
- **Servicio en primer plano** (`FOREGROUND_SERVICE_MEDIA_PLAYBACK`, de expo-audio): declarar "Reproducción de contenido multimedia" → los comunicados familiares se reproducen en voz alta aunque la app esté cerrada (se ve una notificación de reproducción mientras suenan).
- **Política de privacidad**: `https://pandi-web.vercel.app/privacidad`.
- **Eliminación de cuenta**: `https://pandi-web.vercel.app/eliminar-cuenta`.

### Seguridad de los datos (Data safety)
Cifrado en tránsito: **sí**. Los usuarios pueden pedir la eliminación: **sí**. Datos compartidos con terceros: **no** (los proveedores actúan como encargados, que Play no cuenta como "compartir").

| Tipo de dato (Play) | ¿Se recopila? | Uso | Opcional |
| --- | --- | --- | --- |
| Nombre, correo, ID de usuario | Sí | Funcionalidad de la app, administración de la cuenta | No |
| Otra info personal (fecha de nacimiento) | Sí | Funcionalidad | Sí |
| Ubicación aproximada y precisa | Sí | Funcionalidad (SOS, ubicación para el tutor) | Sí |
| Mensajes (otros mensajes en la app) | Sí | Funcionalidad, seguridad (moderación y alertas a padres) | No |
| Fotos | Sí | Funcionalidad | Sí |
| Grabaciones de audio (sonidos de stickers) | Sí | Funcionalidad | Sí |
| Interacciones con la app, otras acciones (tiempo de uso, juegos) | Sí | Funcionalidad, control parental | No |
| ID de dispositivo u otros ID (token de notificaciones) | Sí | Funcionalidad | Sí |

Las llamadas de voz y video se transmiten pero no se almacenan (Play no las cuenta como recopiladas).

## Ficha de la tienda (borrador)

- **Nombre**: Pandi: chat seguro para peques
- **Descripción breve** (≤ 80): Chat, llamadas y juegos con amigos aprobados por mamá y papá.
- **Descripción completa**:

  > Pandi es el chat para la pandilla de tus peques: mensajes, stickers, llamadas y juegos, solo con amigos que tú apruebas.
  >
  > Para los peques: salas con sus amigos, stickers y encuestas, videollamadas con filtros y minijuegos, juegos de repaso para el colegio y un botón de ayuda que avisa a su familia.
  >
  > Para mamá y papá: apruebas cada amistad, recibes alertas cuando aparecen malas palabras o datos personales, ves un resumen de la semana, fijas horarios de descanso y un límite diario de pantalla.
  >
  > Sin anuncios. Sin desconocidos. Puedes eliminar las cuentas cuando quieras.

- **Categoría**: Comunicación. **Correo de contacto**: el mismo de la política de privacidad.
- **Capturas**: mínimo 2 de teléfono (16:9 o 9:16, lado corto ≥ 320 px). Sacarlas de la app web en 1080×1920 con las cuentas demo (chat, llamada, panel de padres, Aprender).
