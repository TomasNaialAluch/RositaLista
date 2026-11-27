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

## Asistente con IA (Gemini)

- `src/ai/asistente.json` y `src/data/asesor.json` — comportamiento, formato de respuesta y bases del carnicero.
- `src/lib/gemini.ts` — llama a Gemini (`gemini-3.5-flash-lite`) con Firebase AI Logic: sin servidor propio,
  sin clave en la página y sin tarjeta (plan Spark, dentro del cupo gratis).
- `src/lib/assistantClient.ts` — valida cada respuesta contra el catálogo; si la IA falla, sigue con las reglas.

Plan gratis: Google usa lo que se escribe para mejorar sus productos y puede revisarlo una persona, así que al
chat no se le mandan datos personales (nombre y dirección van solo en el checkout). Condiciones:
https://ai.google.dev/gemini-api/terms#unpaid-services

Lo que se anota en el chat entra directo al carrito (el mismo de las tarjetas) y minimizarlo no borra nada.

Qué carne va con cada plato está en `src/data/asesor.json` (`guia`); las recetas de la casa, en
`src/data/recetario.json`, ordenadas por corte. La IA recibe solo los nombres y la página completa los pasos.
La forma de contestar está en `src/ai/asistente.json`.

Qué lee la IA en cada consulta sale de un árbol (`src/data/arbol.json` y `lib/routing.ts`): rama → tipo de
plato → cortes y recetas. La página elige la rama; si duda, una primera consulta corta la elige.

Las cuentas del asado (`lib/asadoChat.ts`) y los pedidos con nombre (`lib/ticketChat.ts`) los resuelve la
página sin consultar a la IA. Nada se saca del carrito sin que el cliente lo confirme.

Topes de uso (en `src/data/limitesChat.json`): consultas por pedido, seguidas sin avanzar, fuera de tema y por
día en cada navegador. Al llegar a uno, el chat deja de consultar a la IA y solo anota cortes y cantidades. Es un
freno en la página, no del servidor.

Para activarlo en el proyecto `rosita-lista`:

1. Consola → AI Services → AI Logic → "Get started" → **Gemini Developer API**.
2. Consola → App Check: registrar la app web con **reCAPTCHA Enterprise**.
3. En `.env.production`: `NEXT_PUBLIC_ASISTENTE=gemini` y `NEXT_PUBLIC_RECAPTCHA_SITE_KEY=...`.
4. `firebase deploy --only hosting`.

Para probar en la computadora, copiar esas dos variables a `.env.local` (junto con las de Firebase) y registrar
en App Check el token de depuración que aparece en la consola del navegador.

## Cuentas

Comprar no pide cuenta. Con cuenta: favoritos, historial de pedidos para repetir y recetas guardadas.

- `src/lib/account/` — datos (`data.ts`), estado (`store.ts`) y dos formas de guardarlos: Firebase y un modo de
  prueba local que solo existe en desarrollo.
- Para usar Firebase: copiar `.env.example` como `.env.local`, activar en la consola Authentication (correo y
  Google) y agregar el bloque de `firebase/firestore.rules` (ya publicado en `rosita-lista`).
- Las reglas del proyecto propio están en `firebase/firestore.rules`.

## Diseño

El oficial es **La caja** (tarjetas en forma de caja de rosas). Las otras propuestas quedan para consulta
agregando `?estilo=a` (Florería), `b` (Póster), `c` (App), `d` (La abuela) o `actual` (la de antes) a la
dirección. Están en `src/styles/temas/temas.css`; las portadas de B y D, en `components/chrome/StyleSwitcher.tsx`.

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

La configuración está en la raíz del repo (`firebase.json` y `.firebaserc`, proyecto `rosita-lista`).
Desde la raíz:

```
firebase hosting:channel:deploy prueba   # URL temporal, no toca el sitio publicado
firebase deploy --only hosting           # reemplaza el sitio publicado
```

Los dos corren antes los tests y el build, y publican `next/out`. La versión estática no se ve afectada.

El proyecto anterior (`rosita-b76eb`) tiene otra app publicada y no se toca.
