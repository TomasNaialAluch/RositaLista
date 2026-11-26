# Relevamiento de la versión estática y plan de mejoras para la migración a Next

Rama: `Next`. Base: `main` @ `2aefcef`. Todo lo de abajo está medido sobre el código real (`js/`, `css/`, `data/`).

## 1. Estructura actual

| Capa | Qué hay | Tamaño |
|---|---|---|
| Entrada | `index.html` sin markup propio: solo `<link>` de 13 CSS y 19 `<script>` ordenados a mano | 60 líneas |
| Raíz | `js/app.js`: carga JSON, arma el árbol, filtra/ordena, anima entradas/salidas del catálogo | 380 |
| Dominio | `js/pricing.js` (modos kilo/unidad), `js/preparation.js` (opciones de preparación) | 107 |
| Estado | `cart/cartState.js`: tickets, líneas, kg, mínimo, envío (sin DOM) | 294 |
| UI catálogo | `cards.js` 727, `productList.js` 549, `calcularAsado.js` 522, `searchBar.js`, `asadoFilter.js` | ~1 970 |
| UI carrito | `cart.js` 625, `splitModal.js`, `swipeToClose.js` | ~780 |
| UI nav | `nav.js` 192, `orbe.js` 263 | 455 |
| Chrome | header, intro, toggles, footer | ~220 |
| Estilos | `css/styles.css` + 13 archivos por componente | ~2 360 |
| Datos | `data/products.json`, `config.json`, `asadoOrder.json` | 134 |

Total JS: ~4 600 líneas. El diseño ya es "un archivo por componente" y el modelo (`cartState`, `pricing`) está separado del DOM. Eso es lo bueno y lo que hace viable un port 1:1.

## 2. Hallazgos (medidos)

### Estabilidad
1. **18 módulos globales** (`const X = (function(){...})()`), con orden de carga manual en `index.html`. Un `<script>` fuera de orden rompe todo sin error claro. *En Next:* módulos ES con imports explícitos.
2. **Estado mutable compartido a mano.** `cartState` muta objetos y el que llama debe acordarse de refrescar la UI (lo dice el propio comentario del archivo). Es la fuente más probable de bugs de "no se actualizó el total". *En Next:* store con suscripción (`useCart`), ya hecho en `next/src/lib/cartStore.ts`.
3. **Listeners que no se limpian.** `swipeToClose.attach()` agrega `pointermove`/`pointerup` a `window` en cada llamada y nunca los saca; `nav.js` y `orbe.js` agregan `resize`/`scroll` a `window` (solo 1 `removeEventListener` en cada uno). Con cada apertura de modal o re-montaje se acumulan. *En Next:* `useEffect` con cleanup.
4. **Reconstrucción del DOM a mano** (`innerHTML = ""` + recrear) con ~60 usos de `innerHTML` y ~110 `querySelector/getElementById`. El estado visual (cantidad, modo elegido) se pierde o se pelea con el DOM. Hoy se evita con un "diff" artesanal en `app.js` (`diffItems`, `insertItemInOrder`, ~100 líneas). *En Next:* React resuelve eso con `key` y estado; ese código desaparece.
5. **Tiempos acoplados entre JS y CSS.** `EXIT_MS = 180` en `app.js` "debe coincidir" con la animación en tres CSS; hay 7 `setTimeout` con duraciones sueltas. Si alguien cambia un lado, se rompe en silencio. *En Next:* una constante/variable CSS compartida o `onAnimationEnd`.
6. **El Orbe depende del DOM de otros módulos.** `orbe.js` busca modales con el selector `.rc-modal, .ca-modal, .rl-modal, .cart-modal-content, .footer-about-modal` y los mide con `ResizeObserver`. Cualquier modal nuevo sin esa clase queda fuera. *En Next:* contexto de React donde cada modal se registra, sin selectores.
7. **Sin persistencia.** No hay `localStorage`: recargar la página pierde el pedido armado. Es lo más fácil de mejorar con el store nuevo.
8. **Sin tests.** Toda la matemática de precios y envío (curva cuadrática, mínimo, división entre tickets) no tiene ninguna prueba.
9. **Carga con `fetch` de 3 JSON en runtime**, sin manejo de error: si falla uno, la página queda en blanco. *En Next:* los JSON se importan en build (tipados, sin red).

### Seguridad
10. **Sí se escapa el texto del usuario** (`escapeHtml` para nombres de ticket en `cart.js`): bien. Pero con ~60 `innerHTML` basados en plantillas, alcanza con un descuido para abrir un XSS (la búsqueda, el barrio "Otro" y el nombre de ticket son entradas libres). *En Next:* JSX escapa por defecto.
11. El mensaje de WhatsApp usa `encodeURIComponent` correctamente (`cart.js:275`).

### Legibilidad del código
12. **`cards.js` (727) y `productList.js` (549) casi duplicados.** Cambiando los prefijos `rc-`/`rl-`, 326 líneas difieren de ~1 270: el resto es lógica copiada (modal de modo de venta, preparación, stepper). Cada arreglo hay que hacerlo dos veces. *En Next:* un solo `ProductItem` con variante grilla/lista.
13. **Archivos largos con muchas responsabilidades:** `cart.js` (625: barra, modal, tickets, barrios, WhatsApp), `calcularAsado.js` (522), `cards.js`. *En Next:* un componente por responsabilidad.
14. **Comentarios muy buenos pero que reemplazan al tipado.** Los contratos (ej. forma de `venta`, claves `"cat|nombre|modo|prep"`) viven en texto. *En Next:* TypeScript (`types.ts` ya escrito).
15. **Claves de líneas como string con `|`** (`"vacuno|Peceto|unidad|Sin manipular"`): frágil si un nombre contiene `|`. Ningún producto actual lo tiene, pero no está validado.
16. **Magic numbers** repartidos (`PAGE_SIZE_MOBILE = 3`, `SWIPE_THRESHOLD = 30`, `ELEVATE_MARGIN = 14`, `600px` y `640px` en distintos CSS). *En Next:* constantes y variables CSS únicas.
17. **Documentación de diseño en `docs/` (9 archivos)**: muy valiosa, hay que conservarla y actualizarla, no tirarla.

### Estilos y diseño
18. **Colores repetidos a mano:** `#fff` 35 veces, `#a53d57` 23, `#f7e8ec` 9 — aunque ya existen `--rosita-pink-dark` y `--rosita-pink-light` en `:root`. 5 `!important`.
19. **Breakpoints inconsistentes:** `600px` y `640px` conviven.
20. **Accesibilidad parcial:** hay `aria-label` en botones, pero solo 2 archivos CSS tienen `:focus`/`:focus-visible`, y los modales no atrapan el foco ni cierran con `Esc` (no se encontró manejo de teclado). `prefers-reduced-motion` sí está contemplado: bien.
21. **Tap targets chicos** (ya corregido parcialmente en esta rama: botones a 44 px).

## 3. Qué conservar tal cual
- Toda la lógica de negocio: `getSaleModes`, envío cuadrático, tickets y división en kg.
- Clases CSS y apariencia (se copia el CSS sin rediseñar para poder comparar lado a lado).
- Datos JSON y `docs/`.

## 4. Plan de migración con las mejoras incorporadas

| # | Paso | Mejora que entra de paso |
|---|---|---|
| 1 | Tipos + `pricing`, `preparation`, `cartStore` (hecho) | Tipado, store reactivo (hallazgos 2, 14) |
| 2 | Tests de la lógica de precios/envío/tickets con casos del estático | Hallazgo 8 |
| 3 | Layout, CSS global, header/intro/footer/toggles | Variables CSS en vez de colores sueltos (18) |
| 4 | `ProductItem` único (grilla/lista), buscador, filtros | Elimina duplicación (12) y el diff manual (4) |
| 5 | Carrito, tickets, modal de barrios, WhatsApp | Divide `cart.js` (13) |
| 6 | Contexto de modales + Orbe + nav | Sin selectores globales ni listeners colgados (3, 6) |
| 7 | Calcular asado | Port 1:1, luego revisar |
| 8 | Persistir pedido en `localStorage`; foco/Esc en modales; unificar breakpoints | Hallazgos 7, 19, 20 |
| 9 | Verificación mobile lado a lado contra el estático | — |

## 5. Riesgos
- **Orbe/modales y el modo Asado** son lo más acoplado: se migran en orden y se verifican en mobile en cada paso.
- **Animaciones de entrada/salida del buscador** hoy son manuales; en React se rehacen con `key` + clases CSS, y conviene aceptar una diferencia mínima de comportamiento.
- **Hidratación:** el carrito vive solo en el cliente (`useSyncExternalStore` con snapshot de servidor en 0), para que el HTML estático no choque con el estado.
