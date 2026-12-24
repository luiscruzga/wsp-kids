# AGENTS.md: Pandi

Guía para agentes de IA y personas que contribuyen al repositorio. Léela antes de tocar código.

## Mapa
- `apps/mobile`: Expo SDK 58 (React Native 0.88, React 19.3, React Compiler activo, expo-router con rutas tipadas). Destinos: **Android** (APK con EAS) y **web** (SPA en Vercel). `apps/mobile/AGENTS.md` trae reglas específicas de Expo.
- `apps/api`: Hono 5 + Drizzle. Postgres en Neon (`DATABASE_URL`) o PGlite local. Se despliega en Vercel por separado.
- `docs/api-contract.md`: **contrato único**. Si cambias un endpoint, actualiza el contrato, `apps/mobile/src/lib/api-types.ts` y los tests de la API en el mismo cambio.
- No hay workspaces: cada app tiene su propio `package.json` y `package-lock.json`.

## Comandos
```bash
# API
cd apps/api && npm run dev | npm run typecheck | npm test | npm run db:generate | npm run db:migrate | npm run db:seed
# App
cd apps/mobile && npm run web | npm run android | npm run typecheck | npm run check:compiler | npm run build:web
```
Antes de dar algo por terminado: `npm run typecheck` en las dos apps, `npm test` en la API, `npm run check:compiler` y `npm run build:web` en mobile.
Usa `npx expo install <pkg>` (nunca `npm i` a secas) para dependencias de la app. Si hay un proxy corporativo, antepón `NODE_TLS_REJECT_UNAUTHORIZED=0`.

## Estructura de la app (`apps/mobile/src`)
| Carpeta | Contenido |
| --- | --- |
| `app/` | Rutas: `(auth)/`, `app/` (zona autenticada: `chats`, `call`, `friends`, `games`, `profile`, `notifications`, `quick-share`, `parent/*`, `admin/*`), `index.web.tsx` (landing) |
| `components/ui` | Design system: Button, TextField, OtpInput, AppModal, DialogProvider, Toast, Skeleton, PandiLoader, DataTable, DateField/TimeField, Number/MoneyField… **Reutilízalos**; no crees variantes ad hoc |
| `components/charts` | Gráficos SVG propios (barras apiladas, área, donut, heatmap, ranking, gauge) |
| `components/layout` | AppShell (sidebar colapsable / tab bar), AuthLayout, nav por rol |
| `components/chat` | Burbujas, lista, composer y pickers (stickers, juegos) |
| `features/` | Llamadas (LiveKit, filtros, marcos, minijuegos, compartir pantalla), auto-actualización, share-intent, SOS, AvatarPicker, formularios de padres |
| `features/call/games` | Minijuegos en llamada: protocolo host-autoritativo (`net.ts`) sobre el canal de datos de LiveKit; juegos de mesa del Arcade y "Trivia del colegio" |
| `features/arcade` | Arcade offline (puzzle, cartas, tablero, arcade, fiesta). Lógica pura con RNG con semilla (`turn-based.ts`, `realtime.ts`). `engine/race.ts`: carreras donde todos juegan el mismo puzzle a la vez (solo, contra bots o en llamada) |
| `features/learn` | Aprender: juegos de repaso, contenido integrado por curso (offline) y packs generados con IA desde material de los padres |
| `features/screen-time` | Límite diario, avisos y cuenta regresiva, pedir tiempo, misiones |
| `features/blocks` | Pausas y bloqueos de los padres (app, chat, juegos, un amigo, un chat): `useKidBlocks` y `BlockGuard`; los controles están en `features/parent/BlocksCard`. La API los aplica en `services/blocks.ts` |
| `features/rooms`, `features/games`, `features/quick-share` | Íconos y fondos de sala, búsqueda de juegos por tienda, botón flotante para compartir |
| `hooks/queries.ts` | Todas las queries y mutations de TanStack Query |
| `lib/` | `api.ts` (fetch con token), `auth/` (Clerk o mock con la misma interfaz `AuthApi`), `format.ts`, `push`, `location`, `media`, `env` |
| `theme/` | Tokens, ThemeProvider y la transición de tema |

Archivos `.web.tsx` / `.web.ts` sustituyen a su par nativo en web (por ejemplo `push.web.ts`, `VideoTile.web.tsx`).

## Reglas
1. **Formatos**: usa siempre `lib/format.ts`: `formatDate` (DD-MM-YYYY), `formatTime` (HH:mm o HH:mm:ss, 24 h), `formatNumber` (separador de miles con punto), `formatCLP` ($12.345). Nunca uses `toLocaleString` suelto ni AM/PM.
2. **Nada de `alert`, `confirm` ni `prompt`** del navegador ni `Alert.alert`: usa `useDialog()`, `useToast()` o `AppModal`.
3. **Inputs**: `TextField` con su `type` correcto (email, password, new-password, number, username, search, url, phone, name). Fechas y horas siempre con `DateField`/`TimeField`. Montos con `MoneyField`.
4. **Teclado y safe area**: las pantallas usan `Screen` (KeyboardAwareScrollView + insets). Si haces una pantalla a pantalla completa, respeta `useSafeAreaInsets()`.
5. **Carga**: skeletons (`SkeletonList`, `SkeletonCard`…) para listas y tarjetas; `PandiLoader` solo para cargas de pantalla completa.
6. **APIs paginadas**: todo listado usa `page`, `pageSize` (máx. 50), `sort`, `order` y filtros. No devuelvas colecciones sin límite.
7. **Seguridad de la API**: cada ruta verifica autorización explícita (`services/authz`). Recursos ajenos responden **404**. Validación con zod `.strict()`. Nunca expongas `bodyOriginal` fuera de las vistas de padres o admin.
8. **Secretos**: solo `EXPO_PUBLIC_*` en la app (se incrustan en el bundle). Los secretos van en las variables de entorno de la API.
9. **Estilo**: sigue [STYLES.md](STYLES.md). Los colores salen de `useTheme().theme.colors` o `palette`; no uses hex sueltos nuevos.
10. **Textos** en español (Chile) cercano y simple para los peques; tono tranquilo para los adultos.
11. No crees `android/` ni `ios/` a mano (Continuous Native Generation): configura en `app.json` o con plugins.
12. **Rendimiento (obligatorio)**: todo juego, pantalla o acción debe ir fluido en un Android de gama media. Sigue [docs/performance.md](docs/performance.md):
    - El React Compiler debe optimizar **todos** los componentes: `npm run check:compiler` tiene que pasar (corre en CI y bloquea el merge).
    - Lo que se mueve a 60 fps va por Reanimated o el buffer de sprites, no por `setState`; el HUD solo se actualiza cuando cambia lo que se ve.
    - Lo estático (tableros, grillas, decorados) va en componentes aparte con props estables.
    - Gestos con la API de hooks de RNGH 3 (`usePanGesture`…), sin `try/finally` ni lecturas de `ref.current` durante el render.
    - Prueba lo que tocaste: chequeos de lógica, React DevTools en web (solo debe re-renderizar lo que cambió) y, antes de publicar, el APK real.

## Roles
`child` (peque), `parent` (adulto), `admin`. En Clerk el rol vive en `publicMetadata.role`; en mock, en la tabla `users`. La navegación sale de `components/layout/nav.ts`.

## Releases
Un tag `vX.Y.Z` dispara `.github/workflows/android-apk.yml` (EAS build → GitHub Release con `pandi-vX.Y.Z.apk`). `src/lib/update-service.ts` compara la versión con el último Release.

Google Play: perfil `production` de `eas.json` (`APP_VARIANT=play`, AAB) y el workflow manual `android-play.yml`. `app.config.ts` quita en esa variante la auto-actualización y `REQUEST_INSTALL_PACKAGES`; en código, usa `isPlayBuild` de `lib/distribution.ts`. Pasos y formularios en [docs/play-store.md](docs/play-store.md).
