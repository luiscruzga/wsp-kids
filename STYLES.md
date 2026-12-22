# STYLES.md: el sistema visual "sticker pop" de Pandi

La idea es que Pandi parezca una libreta de stickers: papel crema, contornos de tinta gruesos, sombras duras desplazadas (sin desenfoque) y bloques de color caramelo. Evitamos lo genérico: nada de degradados morados, tarjetas grises con sombra difusa ni esquinas de píldora en todo.

Fuente de verdad: `apps/mobile/src/theme/tokens.ts`.

## Color

| Token | Hex | Uso |
| --- | --- | --- |
| `ink` | `#1E1B2E` | Texto, contornos (2 px) y sombras duras |
| `cream` | `#FFF7EC` | Fondo claro (papel) |
| `tangerine` | `#FF6B3D` | **Primario**: acciones, mis burbujas, elemento activo |
| `sunshine` | `#FFC83D` | Acento: avisos, destacados, fondo del ícono |
| `mint` | `#2EC4A6` | Éxito, aprobar, llamadas |
| `sky` | `#4DA8FF` | Información, mensajes |
| `bubblegum` | `#FF7AA8` | Diversión, imágenes |
| `grape` | `#7C5CFF` | Modo incógnito y elementos para adultos |
| `danger` | `#F2384B` | Alertas, SOS |

- Usa los colores caramelo **en bloques** (tarjetas, chips, stat tiles) con texto `ink` encima.
- El tema oscuro (`night`, `night2`, `night3`, `moon`) mantiene los contornos y cambia el papel por la noche. Ambos temas viven en `lightTheme` y `darkTheme`. **Claro por defecto.**
- En componentes, obtén los colores con `useTheme().theme.colors` (semánticos); usa `palette` solo para bloques de color fijo.

## Tipografía
- **Bricolage Grotesque 800** (`fonts.display`) para títulos (`hero`, `h1`, `h2`, `h3`).
- **Nunito** 500/700/800 para el cuerpo (`body`, `bodyBold`, `small`, `tiny`).
- Usa siempre `<Text variant=…>`; no definas `fontSize` sueltos salvo para emojis o stickers.

## Forma y elevación
- Contorno: `borderWidth: 2`, `borderColor: colors.border`.
- Sombra dura: `boxShadow: '4px 4px 0px <shadow>'` (helper `hardShadow(n)`). Al presionar, el elemento se desplaza hacia la sombra (`translate` + sombra menor): es el "click" de sticker de `Button` y `Card`.
- Radios: `radius.sm 10`, `md 14`, `lg 20`, `xl 28`. Las burbujas de chat usan `lg` con una esquina de 4 px.
- Espaciado en múltiplos de 4 (`space`).

## Movimiento
- Reanimated con springs (`motion.spring`): entradas `FadeInDown` escalonadas (40–80 ms) en listas, hover con una leve rotación o escala en web.
- Avisos, modales y diálogos (`Toast`, `AppModal`, `useDialog`) entran con un deslizamiento corto ease-out (`overlayEnter`, ~240 ms), **sin rebote**. Los rebotes con resorte quedan para celebraciones y juegos.
- **Cambio de tema "wow"**: en web, un círculo que se expande con la View Transitions API más confeti en canvas; en nativo, un círculo con Reanimated más confeti. Se respeta `prefers-reduced-motion`.
- La landing (`components/landing`) usa animaciones dirigidas por scroll (parallax, sticky phone story, marquee) solo con CSS y DOM.

## Componentes clave
| Necesidad | Usa |
| --- | --- |
| Botón | `Button` (variants: primary, secondary, ghost, danger, mint, sunshine; sizes sm/md/lg) / `IconButton` |
| Contenedor | `Card` (`lift`, `tint`, `onPress`) |
| Formularios | `TextField`, `OtpInput`, `NumberField`, `MoneyField`, `DateField`, `TimeField`, `Select`, `Switch`, `Segmented`, `Chip` |
| Feedback | `useToast`, `useDialog`, `AppModal` (hoja inferior en teléfono y diálogo en pantallas anchas) |
| Carga | `Skeleton*` para contenido; `PandiLoader` (mascota que rebota) a pantalla completa |
| Datos | `DataTable` (paginación de servidor, orden, columnas redimensionables, filtros) y `components/charts` |
| Vacíos | `EmptyState` con emoji y una frase amable |

## Layout
- Ancho de pantalla ≥ 768 (`tablet`): **sidebar** colapsable (solo logo ↔ logo + nombre, se recuerda en prefs). Por debajo: **tab bar** inferior, oculta en pantallas inmersivas (chat, llamada, modo incógnito).
- Contenido centrado con `maxWidth` (720–1100 según la pantalla).
- Status bar y notch: siempre con `useSafeAreaInsets`; teclado: `KeyboardAwareScrollView` o `KeyboardAvoidingView` de `react-native-keyboard-controller`.

## Voz
- Peques: frases cortas, positivas, con algún emoji ("¡Listo!", "Escribe algo amable…").
- Adultos: claro y tranquilo, sin alarmismo; las alertas dicen qué pasó, quién lo dijo y dónde.

## Marca
- Logo: burbuja de chat con carita de panda (`components/brand/Logo`), wordmark "pandi" (`Wordmark`, tonos `ink` y `cream`).
- Assets: `apps/mobile/assets/brand` (ícono, adaptativo, monocromo, splash, notificación) y `apps/mobile/public` (favicons, manifest, og-image).
