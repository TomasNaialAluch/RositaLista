# Contexto para el proyecto de Claude — Rosita y otros repos

Estado al 10/12/2026.

## Instrucciones sugeridas (pegar en "Instrucciones" del proyecto)

```
Trabajamos en los repos de Tomás. El primero es RositaLista (lista de precios y pedidos de
Rosita Carnicería Premium). Respondé en español rioplatense.
Antes de proponer cambios, leé el contexto del repo y verificá contra el código: este
documento puede estar desactualizado.
No publiques (firebase deploy, git push) ni toques datos reales sin que yo lo pida.
El proyecto Firebase rosita-b76eb tiene otra app publicada: no se toca.
```

El resto de este archivo va en "Conocimiento" del proyecto.

---

## Repo 1: RositaLista

### Qué es
Tienda online de una carnicería familiar. El cliente ve precios, arma el pedido y lo manda por
**WhatsApp** (+54 9 11 6624-6009). No hay pagos en línea ni backend propio.

- GitHub: https://github.com/TomasNaialAluch/RositaLista
- Sitio actual (Next): https://rosita-lista.web.app/ (Firebase Hosting, proyecto `rosita-lista`)
- Panel de precios: https://rosita-lista.web.app/admin
- Sitio anterior (estático): https://tomasnaialaluch.github.io/RositaLista/ (GitHub Pages)

### Dos versiones en el mismo repo
| Carpeta | Qué es |
|---|---|
| `next/` | **La actual.** Next 16, React 19, TypeScript, export estático |
| raíz (`index.html`, `js/`, `css/`, `data/`) | La anterior, HTML/CSS/JS sin build |

Los datos están duplicados (`data/` y `next/src/data/`) y **ya difieren**.

### Funciones
- Catálogo vacuno / cerdo / pollo, en grilla o lista, con buscador.
- Venta por kilo o por pieza, con mínimos y opciones de preparación.
- Carrito con tickets (varias bolsas, un solo pago), dividir líneas, envío por barrio.
- "Calcular asado": porciones por persona y extras.
- Chat que toma pedidos y aconseja: reglas fijas más Gemini (`gemini-3.5-flash-lite`) por Firebase AI Logic, con App Check y topes de uso.
- Cuentas opcionales: favoritos, historial y recetas guardadas.
- Panel `/admin` para editar precios y catálogo en Firestore.
- Diseño oficial: "La caja" (tarjetas como caja de rosas). Alternativas con `?estilo=a|b|c|d|actual`.

### Dónde está cada cosa (dentro de `next/src/`)
| Cambiar | Archivo |
|---|---|
| Precios y productos | ver "Precios", abajo |
| Envío, mínimo (15 kg), barrios, WhatsApp, "quiénes somos" | `data/config.json` |
| Comportamiento del chat | `ai/asistente.json`, `data/asesor.json` |
| Recetas y árbol de consultas | `data/recetario.json`, `data/arbol.json` |
| Topes de la IA | `data/limitesChat.json` |
| Orden del modo asado | `data/asadoOrder.json` |
| Lógica y tests | `lib/` y `lib/__tests__/` |
| Pantallas y estilos | `components/`, `styles/` |
| Reglas de Firestore | `../firebase/firestore.rules` |

Los nombres de cortes en `asesor.json` tienen que ser iguales a los de `products.json`.

### Precios (ojo)
La página arranca con `next/src/data/products.json` y **lo reemplaza con lo que haya en Firestore**
(`catalogo/productos`), si ese documento existe. En ese caso, editar el JSON no cambia lo que ve
el cliente: hay que usar `/admin`. Los README todavía dicen que se editan en el JSON.

### Firebase
- Proyecto propio: `rosita-lista` (plan gratis Spark).
- Colecciones: `catalogo` (lectura pública, escribe el admin), `listaUsuarios` (cada uno la suya),
  `facturaClientes`, `facturaPrecios`, `facturaComprobantes`, `facturaContadores` (solo admin;
  son de una app de facturación mayorista aparte).
- `firebase deploy --only hosting` no publica las reglas; van con `firebase deploy --only firestore:rules`.
- En el plan gratis de Gemini, Google puede usar y revisar lo que se escribe: no mandar datos personales al chat.

### Correrlo
Node 22 o más nuevo.

```
git clone https://github.com/TomasNaialAluch/RositaLista.git
cd RositaLista/next
npm install
npm run dev      # http://localhost:3100
npm test
npm run build    # genera next/out
```

Sin `next/.env.local`, las cuentas andan en modo de prueba y el chat sin IA. Para usar el proyecto
real, copiar las variables de `next/.env.production` y registrar el token de App Check de esa máquina.

### Publicar (desde la raíz)

```
firebase hosting:channel:deploy prueba   # URL temporal
firebase deploy --only hosting           # reemplaza el sitio
```

Los dos corren antes tests y build.

### Estado actual
- Rama de trabajo: `main`. La rama `Next` quedó vieja.
- Tests: 158 de 158 pasan (16 archivos).
- 1 commit local sin subir: `0804474` (reglas de las colecciones de facturación). Quien clone no lo tiene.
- Sin versionar: `docs/promo-modal-guia.md` (receta de un modal de promos, sin implementar, pensada
  para la versión estática), `logo-rosita.svg`, `logo-rosita-preview.png`, `next/public/logo-rosita.svg`
  y este archivo.

### Documentación en el repo (útil para subir también)
`README.md`, `next/README.md`, `docs/relevamiento-migracion-next.md` y los `docs/rediseno-*.md`
(specs históricas).

---

## Otros repos (completar)

Copiar este bloque por cada uno:

```
## Repo: <nombre>
- Qué es / para quién:
- GitHub:
- Publicado en:
- Tecnologías:
- Cómo correrlo y publicarlo:
- Qué no se debe tocar:
- Estado actual y próximos pasos:
- Relación con otros repos:
```
