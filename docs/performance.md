# Rendimiento: que todo vaya fluido

Pandi corre sobre todo en teléfonos Android de gama media. Ahí JavaScript (Hermes) es unas 10 veces más lento que en el navegador de un computador: algo que en la web no se nota se traba en el teléfono. Por eso el rendimiento es una **regla**, no un extra.

## Reglas
1. **Todo componente y hook debe compilarse con el React Compiler.** `npm run check:compiler` (en `apps/mobile`) falla si el compilador se salta alguno, y corre en CI. Un componente saltado no se memoiza y se vuelve a dibujar entero en cada cambio.
2. **Lo que se mueve a 60 fps no pasa por React.** Posiciones, rotaciones, partículas y sprites van en shared values de Reanimated (`useSharedValue` + `useAnimatedStyle`) o en el buffer de sprites del motor (`engine/arena`, `atrapa/ui` `useFrameBuffer`). React solo se entera de cambios "de pantalla": puntaje, vidas, fase, fin del juego.
2b. **Lo que se mueve solo (un bloque que va y viene, un fondo que corre) se calcula en el hilo de UI** con `useFrameCallback` (worklet) y shared values, no con un loop de JS: así un tirón del hilo de JS (sonidos, popups, un render) no lo congela. JS solo lee la posición cuando hace falta (ej. al soltar el bloque en `torre`). Los juegos con física (`useFixedLoop`) siguen en JS a 60 Hz fijos y publican un buffer de sprites.
3. **El estado de React cambia poco y solo si cambió de verdad.** HUD: compara antes de `setState` (clave o valores) y redondea lo que se muestra (segundos enteros, no décimas). Nunca `setState` en cada frame.
4. **Separa lo estático de lo que cambia.** Tableros, grillas, fondos y decorados van en un componente propio con props estables; así el compilador los salta cuando cambia el resto (ej. `Grass` en gusanito pasó de ~290 a ~36 componentes por movimiento).
5. **Gestos con la API de hooks de RNGH 3** (`usePanGesture`, `useTapGesture`…) con `runOnJS: true` si tocan refs o estado. Los builders antiguos (`Gesture.Pan().onUpdate(...)`) con refs hacen que el compilador se salte el componente.
6. **Sonidos**: usa `fx.play`/`playSfx`. En Android suenan con el módulo nativo `modules/pandi-sfx` (SoundPool): se decodifican una vez y `play` vuelve al instante. `expo-audio` crea un ExoPlayer por sonido y cada llamada bloquea JS esperando al hilo principal: déjalo para audios largos (voz, comunicados).
7. **Listas**: `FlatList`/`FlashList` con `keyExtractor` y elementos de tamaño estable; nada de `.map` sobre cientos de elementos en un `ScrollView`.

8. **Android: actualizaciones síncronas de Reanimated.** `package.json` activa `reanimated.staticFeatureFlags.ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`: transform, opacity, colores y bordes animados van directo a la vista nativa sin un commit del árbol en cada frame (requiere build nativo; no aplica a web). Consecuencia: el `Pressable` de `react-native` hit-testea con la posición del árbol de React, que no ve esas animaciones. **Un objetivo táctil que se mueve con una animación usa el `Pressable` de `react-native-gesture-handler`** (o un `GestureDetector`), que hit-testea la vista nativa real (ej. asteroides, peces, puertas, fichas del deslizante).
9. No más de ~100 vistas animadas a la vez en Android de gama baja: para muchas partículas o sprites usa los pools existentes (`ParticleLayer`, `Sprite`) en vez de crear vistas nuevas.

10. **Solo estas propiedades se animan gratis en Android**: `transform`, `opacity`, `backgroundColor`, `borderColor`, `borderRadius`, `elevation`, `tintColor`, `shadowColor` y `outline*`. Cualquier otra en un `useAnimatedStyle` (`width`, `height`, `left`, `top`, `color`, `boxShadow`…) obliga a rehacer el árbol completo en cada frame. Una barra que se llena va con `translateX: '-40%'` dentro de un contenedor con `overflow: 'hidden'`; algo que crece, con `scaleY`.
11. **Lo oculto no se mueve**: un sprite o partícula inactivo devuelve solo `{ opacity: 0 }`. Un `transform` nuevo cuenta como cambio aunque valga lo mismo.
12. **Resortes con `mass` explícita.** Reanimated 4 usa `mass: 4` por defecto (antes 1): el mismo resorte oscila 4 veces más tiempo, se ve pegajoso y mantiene la pantalla a 60 fps por 5 a 10 segundos. Si defines `damping`, define también `stiffness` y `mass: 1`; en entradas, `.springify().damping(14).stiffness(220).mass(1)`.
13. **SVG que cambia seguido**: en Android lo pinta la CPU en un bitmap. Junta formas en pocos `Path`, usa `fillOpacity`/`strokeOpacity` (cada elemento con `opacity` crea otro bitmap completo) y no lo hagas más grande de lo necesario (`DETAIL` en `torre-rebote`). Si solo se desplaza, dibújalo una vez y muévelo con `transform` (ej. `Parallax` y `Water` en `batalla`).
14. **Frames parejos**: los loops con paso fijo usan `engine/pacing.ts` (`useFixedLoop` y las arenas ya lo hacen). Evita frames con 0 o 2 pasos en 60 Hz e interpola en pantallas de 90/120 Hz, en cámara lenta y en "Fácil".

## Batería
- **Una pantalla quieta dibuja 0 fps.** Nada de `useFrameCallback` siempre activo ni de `requestAnimationFrame` que se repite sin trabajo: actívalo cuando algo se mueve y apágalo al terminar (`slide.setActive` en `torre`, `runPools` en `ParticleLayer`, el loop de `batalla`).
- **Las animaciones infinitas paran cuando nadie las ve**: con `useIsFocused()` si otra pantalla queda encima (el Stack mantiene montado lo de abajo) y con el contexto `IdlePaused` cuando el juego está en pausa (`useJuicy` ya lo respeta). En el teléfono, las miniaturas del Arcade son fijas.

## Cómo probar
- Fluidez y batería en un APK de release: `adb shell dumpsys gfxinfo <paquete> reset`, juega unos segundos y mira `adb shell dumpsys gfxinfo <paquete>`. En pausa o sin tocar, "Total frames rendered" casi no debe subir.
- `npm run check:compiler`: tiene que terminar en ✅. Con archivos: `node scripts/check-compiler.cjs src/ruta/Archivo.tsx`.
- Juegos: los chequeos de lógica (`npx tsx src/features/arcade/__checks__/<juego>.check.ts`, `npx tsx src/features/call/games/__checks__.ts`).
- En la web (`npm run web`) con React DevTools ("Highlight updates" o el Profiler): al jugar, solo deben destellar el HUD y lo que de verdad cambió, nunca el tablero entero. Un frame de JS no debería pasar de ~8 ms en web (en el teléfono serán ~80).
- Antes de publicar, prueba en un APK real los juegos o pantallas que tocaste.

## Arreglos típicos cuando el compilador se salta algo
| Mensaje | Arreglo |
| --- | --- |
| `Cannot access refs during render` (`ref.current` en el render) | Lo que se dibuja va en estado (`useState`) o en un shared value. Para valores iniciales: `const [init] = useState(() => crear())` y `useRef(init)`. Para objetos fijos: `const [x] = useState(() => valor)` en vez de `useRef(valor).current`. |
| … `ref` pasado como `obj.ref` (`<View ref={field.ref}>`) | Desestructura: `const { ref: fieldRef, ...field } = useFieldOrigin()`. |
| … callbacks de `Gesture.Pan()` que tocan refs | `usePanGesture({ runOnJS: true, onBegin, onUpdate, onFinalize })`. Eventos planos (`e.x`, `e.translationX`); `onFinalize` no trae `translation*`: guarda el inicio en `onBegin`. |
| `This value cannot be modified` (escribir `sv.value = …` o un objeto devuelto por un hook) | `sv.set(…)`; para buffers, una función helper de módulo (`setShake(buf, x, y)`). |
| `Handle TryStatement with a finalizer` (`try/finally`) | Sin `finally`: `const r = await promesa.catch(() => null)` y luego el código común, o mueve el `try` a una función de módulo. |
| `Support value blocks` (ternario, `??`, `?.` dentro de `try`) | Calcula el valor antes del `try` o mueve el bloque a una función de módulo. |
| `UpdateExpression` (`x++` sobre una variable capturada) / `for (; i < n; i++)` | `x += 1`; usa `while (i < n) { …; i += 1; }`. |
| `??=` | `if (x == null) x = …`. |
| `Cannot access variable before it is declared` | Declara la función antes de usarla (ordena las declaraciones). |
| `eslint-disable react-hooks/...` | Quita el comentario y arregla la dependencia; el compilador ya trata los efectos correctamente. |

Si un componente es muy grande y mezcla simulación con render, divídelo: un hook (`useXxxSim`) que corre el loop y publica un snapshot chico en estado, y componentes de render puros.
