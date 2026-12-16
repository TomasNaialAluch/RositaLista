# Panel admin y sitio corriendo en local

Este documento resume lo que se hizo para levantar Rosita (la versión de `next/`) en una
computadora local y ver el panel admin (`/admin`) sin tocar el proyecto real de Firebase.

**No se cambió código de la app.** Esta rama solo agrega este README y las capturas.

## Qué se hizo

1. Se clonó el repo, se instalaron las dependencias de `next/` y se levantó `npm run dev`
   (puerto 3100).
2. Para no usar el proyecto real, se usaron los **emuladores locales de Firebase**
   (Auth en el puerto 9099 y Firestore en el 8080) con un proyecto falso.
3. En el emulador de Auth se creó un usuario admin **de prueba**. El panel entra con el
   usuario `tomasaluch`, que por dentro corresponde al correo
   `tomasaluch@admin.rosita-lista.local` (ver `next/src/app/admin/page.tsx`). La contraseña
   de prueba solo existe en el emulador.
4. Se entró al sitio público y a `/admin` y se sacaron las capturas de abajo.

## Capturas

### Sitio público

![Sitio público](sitio-publico.png)

### Login del admin

![Login del admin](admin-login.png)

### Panel "Precios y catálogo"

Tiene los botones *Guardar cambios*, *Importar desde archivo* y *Salir*, el alta de
*Nueva categoría* y las tablas editables por categoría (precio por kilo y por unidad, pesos y
preparaciones).

![Panel admin](admin-panel.png)

Panel completo:

![Panel admin completo](admin-panel-full.png)

## Cómo repetirlo

Requisitos: Node 22+, `firebase-tools` (`npm install -g firebase-tools`) y Java (lo pide el
emulador de Firestore).

```bash
cd next
npm install
```

Crear `next/.env.local` (Git lo ignora) con valores de prueba:

```
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-rosita.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-rosita
NEXT_PUBLIC_FIREBASE_APP_ID=demo-app
NEXT_PUBLIC_CUENTAS=firebase
NEXT_PUBLIC_FIREBASE_EMULATOR=1
```

En otra terminal, desde la raíz del repo, levantar los emuladores:

```bash
firebase emulators:start --only auth,firestore --project demo-rosita
```

Crear el usuario admin de prueba en el emulador (elegí cualquier contraseña):

```bash
curl -s -X POST \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key" \
  -H "Content-Type: application/json" \
  -d '{"email":"tomasaluch@admin.rosita-lista.local","password":"UNA_CLAVE_DE_PRUEBA","returnSecureToken":true}'
```

Y levantar el sitio:

```bash
cd next
npm run dev
```

Abrir http://localhost:3100 (sitio) y http://localhost:3100/admin (panel).

## Limitaciones que encontramos

- **`/admin` no se conecta solo a los emuladores.** La conexión a los emuladores está en
  `next/src/lib/account/firebaseBackend.ts`, pero el panel usa `sharedApp()` directo
  (`next/src/app/admin/page.tsx` y `next/src/lib/catalog.ts`) sin pasar por ahí. Para las
  capturas, el navegador de prueba desvió los pedidos de Auth al emulador. Sin ese desvío,
  el login de `/admin` intenta ir al Firebase real.
- **"Todavía no hay catálogo en la base".** El Firestore local arranca vacío, así que el
  panel muestra los precios de `next/src/data/products.json`.
- **"Guardar cambios" no se probó**, porque Firestore no queda conectado al panel por lo
  mismo del primer punto.

Un arreglo posible (no hecho en esta rama) es llamar a `connectAuthEmulator` y
`connectFirestoreEmulator` también desde `sharedApp()` cuando
`NEXT_PUBLIC_FIREBASE_EMULATOR=1`, así `/admin` funciona entero en local.
