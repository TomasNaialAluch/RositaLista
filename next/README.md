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
