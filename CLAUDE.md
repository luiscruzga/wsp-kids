# CLAUDE.md

@AGENTS.md
@STYLES.md

## Notas para Claude
- Lee `docs/api-contract.md` antes de tocar endpoints o tipos compartidos; mantén contrato, `api-types.ts` y tests sincronizados.
- Verifica con `npm run typecheck` (en las dos apps), `npm test` (api), `npm run check:compiler` y `npm run build:web` (mobile). El rendimiento es una regla: lee `docs/performance.md` antes de tocar juegos, animaciones, gestos o pantallas interactivas. Para revisar la UI, levanta la API (`apps/api: npm run dev`) y la web (`apps/mobile: npm run web`) y entra con los botones de cuenta demo.
- Los comandos de red (npm, npx, expo, eas, vercel) pueden necesitar `NODE_TLS_REJECT_UNAUTHORIZED=0` por un proxy corporativo.
- Expo cambia mucho entre versiones: consulta la documentación de SDK 58 en lugar de confiar en la memoria.
- La "burbuja flotante" con captura de pantalla de Android (overlay + MediaProjection) **no** está implementada; la alternativa actual es compartir desde el menú del sistema (`expo-share-intent` → `/app/quick-share`). No la implementes sin una decisión explícita del responsable del proyecto.
