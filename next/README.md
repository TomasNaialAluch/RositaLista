# Rosita — versión Next

Port de la lista de precios estática (raíz del repo) a Next.js + TypeScript, exportada como sitio estático.

## Comandos (dentro de `next/`)

```
npm install
npm run dev     # http://localhost:3100
npm test        # lógica de precios, envío, tickets, asado, WhatsApp y guardado
npm run build   # genera next/out
```

## Estructura

- `src/lib/` — lógica sin UI (precios, carrito, asado, búsqueda, WhatsApp, guardado), con tests en `__tests__/`.
- `src/components/` — `catalog/`, `cart/`, `nav/`, `asado/`, `chrome/`.
- `src/styles/` — CSS copiado de la versión estática, un archivo por componente.
- `src/data/` — precios y configuración. **Hoy son una copia de `../data/`**: si se cambian precios en la
  versión estática, hay que copiarlos acá hasta que Next reemplace al estático.

## Comparar con la versión estática

Pegar `scripts/paridad.js` en la consola de cada versión (carrito vacío): los ítems, el total y el mensaje
de WhatsApp tienen que coincidir.

## Pedido por chat

Al entrar aparece un popup para elegir entre el chat y la lista. El chat (`components/chat/`) interpreta lo
escrito con reglas fijas (`lib/orderParser.ts`), sin servidor ni IA: lo ambiguo se pregunta y, al confirmar,
el pedido se carga en el carrito. Las formas cortas de nombrar cortes ("colita", "pechuga") están en
`SHORT_NAMES`; si se agrega un producto o un apodo, se suma ahí.

El mismo chat hace de carnicero (`lib/advisor.ts`): calcula cuánto llevar según las personas, da recetas cortas,
sugiere acompañamientos y pregunta si el pedido está completo. Porciones, margen y recetas se editan en
`src/data/asesor.json`. Las cantidades nunca bajan de lo que se puede vender y nada se agrega sin confirmar.

## Asistente con IA (todavía sin conectar)

- `src/ai/asistente.json` — instrucciones, límites, esquema de respuesta, topes y ejemplos. Es lo que se edita
  para cambiar el comportamiento.
- `src/lib/aiAssistant.ts` — suma el catálogo (`buildSystemPrompt`, `buildResponseSchema`) y controla la
  respuesta antes de tocar el pedido (`readAssistantResponse`).

El esquema sigue el formato de salidas estructuradas de la API de Claude (`output_config.format`). Falta el
servidor que llame al modelo: la clave no puede ir en el sitio estático. Hoy el chat usa `orderParser.ts`.

## Cuentas

Comprar no pide cuenta. Con cuenta: favoritos, historial de pedidos para repetir y recetas guardadas.

- `src/lib/account/` — datos (`data.ts`), estado (`store.ts`) y dos formas de guardarlos: Firebase y un modo de
  prueba local que solo existe en desarrollo.
- Para usar Firebase: copiar `.env.example` como `.env.local`, activar en la consola Authentication (correo y
  Google) y agregar el bloque de `firebase/firestore.rules.fragmento` a las reglas del proyecto.
- Las reglas no están en `firebase.json` a propósito: publicarlas reemplazaría las de otras apps del proyecto.

## Propuestas de diseño

Agregando `?estilo=a` (Florería), `b` (Póster), `c` (App), `d` (La abuela) o `e` (La caja: A con tarjetas en forma de caja de rosas) a la dirección aparece un
selector para compararlas con la actual. Están en `src/styles/temas/temas.css`; las portadas de B y D, en
`components/chrome/StyleSwitcher.tsx`. Sin el parámetro, la página no cambia.

`public/rosa.svg` es la rosa del logo vectorizada; se regenera con `python scripts/rosa-a-svg.py` (requiere Pillow).

## Diferencias a propósito

- El pedido se guarda en el navegador (se descarta si cambian los precios).
- Los modales manejan foco, Tab y Esc.
- En el catálogo el precio por kilo va como titular y el de la pieza o el mínimo, abajo.
- La barra inferior muestra el total con envío apenas se elige barrio (en el estático quedaba desactualizada).
- Los extras de Calcular asado se suman siempre al Ticket Asado.
- La vista lista refleja las cantidades del carrito.
- Al buscar, los productos no tienen animación de salida.

## Publicación (Firebase Hosting)

La configuración está en la raíz del repo (`firebase.json` y `.firebaserc`, proyecto `rosita-b76eb`).
Desde la raíz:

```
firebase hosting:channel:deploy prueba   # URL temporal, no toca el sitio publicado
firebase deploy --only hosting           # reemplaza el sitio publicado
```

Los dos corren antes los tests y el build, y publican `next/out`. La versión estática no se ve afectada.

Ojo: al 27/11/2026 el sitio publicado en ese proyecto es otra app ("Rosita - Tienda Online", con inicio de
sesión). `firebase deploy` la reemplaza.
