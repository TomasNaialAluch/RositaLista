# Panel admin y sitio corriendo en local

Este documento resume lo que se hizo para levantar Rosita (la versión de `next/`) en una
computadora local y ver el panel admin (`/admin`) sin tocar el proyecto real de Firebase.

## Qué se hizo

1. Se clonó el repo, se instalaron las dependencias de `next/` y se levantó `npm run dev`
   (puerto 3100).
2. Para no usar el proyecto real, se usaron los **emuladores locales de Firebase**
   (Auth en el puerto 9099 y Firestore en el 8080) con un proyecto falso.
3. En el emulador de Auth se creó un usuario admin **de prueba**. El panel entra con el
   **correo real del admin**, `tomasaluch.ar@gmail.com`, y con el correo verificado (ver
   `next/src/lib/adminAccess.ts` y `next/firebase/firestore.rules`). La contraseña de prueba
   solo existe en el emulador. En producción también se puede entrar con el botón
   "Ingresar con Google".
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
  -d '{"email":"tomasaluch.ar@gmail.com","password":"UNA_CLAVE_DE_PRUEBA","returnSecureToken":true}'
```

El emulador crea la cuenta sin verificar y las reglas exigen correo verificado, así que hay que
marcarla (con el `localId` que devolvió el comando anterior):

```bash
curl -s -X POST \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-rosita/accounts:update" \
  -H "Authorization: Bearer owner" -H "Content-Type: application/json" \
  -d '{"localId":"EL_LOCALID","emailVerified":true}'
```

Y levantar el sitio:

```bash
cd next
npm run dev
```

Abrir http://localhost:3100 (sitio) y http://localhost:3100/admin (panel).

## Limitaciones

- **"Todavía no hay catálogo en la base".** El Firestore local arranca vacío, así que el
  panel parte de los precios de `next/src/data/products.json`; hay que tocar *Guardar* para
  cargarlos en el emulador.
- Los emuladores de Firebase piden **Java 25 o superior**.
- El emulador no manda mails: "Olvidé mi contraseña" solo funciona en producción.
- Las capturas de esta carpeta son de la primera versión del panel; el panel actual tiene
  cortes en tarjetas, ajuste masivo de precios y la pestaña "Envíos y tienda".
- Con `NEXT_PUBLIC_FIREBASE_EMULATOR=1`, `sharedApp()` conecta Auth y Firestore a los
  emuladores, así que `/admin` (login y guardado) funciona entero en local sin tocar el
  Firebase real. Esto reemplaza el desvío manual que se usó para las capturas, que muestran
  la versión anterior del panel.
