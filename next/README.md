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

## Asistente con IA

- `src/ai/asistente.json` y `src/data/asesor.json` — comportamiento, formato de respuesta y bases del carnicero.
- `../functions/` — servidor (Cloud Function `asistente`): arma las instrucciones, limita el uso y llama a la
  API de Claude. La clave es un secreto del proyecto, nunca va en el código ni en la página.
- `src/lib/assistantClient.ts` — la página la consulta en `/api/asistente`, valida la respuesta y, si falla, sigue
  con las reglas fijas. En desarrollo no hay servidor: se usan las reglas.

Para ponerlo en marcha (proyecto `rosita-lista`, requiere el plan Blaze):

```
firebase functions:secrets:set ANTHROPIC_API_KEY
firebase deploy --only functions,firestore:rules
firebase deploy --only hosting
```

Opcionales (en `functions/.env`): `ASISTENTE_MODELO` (por defecto `claude-haiku-5-5`),
`ASISTENTE_LIMITE_POR_PERSONA` (40 por día) y `ASISTENTE_LIMITE_DIARIO` (500). Si cambian precios o productos,
hay que volver a publicar la función.

## Cuentas

Comprar no pide cuenta. Con cuenta: favoritos, historial de pedidos para repetir y recetas guardadas.

- `src/lib/account/` — datos (`data.ts`), estado (`store.ts`) y dos formas de guardarlos: Firebase y un modo de
  prueba local que solo existe en desarrollo.
- Para usar Firebase: copiar `.env.example` como `.env.local`, activar en la consola Authentication (correo y
  Google) y agregar el bloque de `firebase/firestore.rules` (ya publicado en `rosita-lista`).
- Las reglas del proyecto propio están en `firebase/firestore.rules`.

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

La configuración está en la raíz del repo (`firebase.json` y `.firebaserc`, proyecto `rosita-lista`).
Desde la raíz:

```
firebase hosting:channel:deploy prueba   # URL temporal, no toca el sitio publicado
firebase deploy --only hosting           # reemplaza el sitio publicado
```

Los dos corren antes los tests y el build, y publican `next/out`. La versión estática no se ve afectada.

El proyecto anterior (`rosita-b76eb`) tiene otra app publicada y no se toca.
