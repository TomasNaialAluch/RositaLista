# Guía: modal de promociones (tipo advertising)

Esta guía explica cómo armar un modal que aparezca al entrar a la página mostrando una promoción (ej: "2x1 en Chorizo", "Descuento en Vacío esta semana"), siguiendo el mismo patrón de componentes que ya usa el proyecto. No es código ya aplicado — es la receta para implementarlo cuando se necesite.

## Dónde va

Nuevo componente: `js/components/chrome/promoModal.js` (junto a `header.js`, `footer.js`, etc. — es "cáscara" de la página, no depende del catálogo). Se basa en el mismo patrón que `js/components/cart/splitModal.js`: un overlay + un modal, creados dinámicamente con JS, sin markup propio en `index.html`.

## Datos de la promo

No hardcodear el texto de la promo en el JS — igual que `products.json`/`config.json`, que sea data. Agregar a `data/config.json`:

```json
{
  "promo": {
    "activa": true,
    "titulo": "2x1 en Chorizo Puro Cerdo",
    "texto": "Esta semana, llevando 2kg pagás 1. Válido hasta el domingo.",
    "imagen": "assets/promo-chorizo.jpg",
    "cta": "Ver Embutidos"
  }
}
```

- `activa: false` apaga el modal sin tocar código — así se puede dejar la promo cargada y prenderla/apagarla cuando haga falta.
- `imagen` es opcional (el modal debe funcionar sin ella, solo con título + texto).

## El componente (`promoModal.js`)

```js
// Modal de promoción: se muestra una vez por visita (sessionStorage) al
// entrar a la página, si config.promo.activa es true. Patrón igual a
// SplitModal (overlay + modal armados en JS, sin markup propio).

const PromoModal = (function () {
  const SESSION_KEY = "rosita-promo-vista";

  function yaSeVio() {
    try {
      return sessionStorage.getItem(SESSION_KEY) === "1";
    } catch {
      return false; // si sessionStorage falla (ej. modo privado), mostrar igual
    }
  }

  function marcarVista() {
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* no-op */
    }
  }

  /**
   * @param {object} promo - config.promo de data/config.json
   * @param {() => void} onCta - qué hacer al tocar el botón (ej: goToCategory)
   */
  function show(promo, onCta) {
    if (!promo || !promo.activa || yaSeVio()) return;

    const overlay = document.createElement("div");
    overlay.className = "promo-modal-overlay";

    const modal = document.createElement("div");
    modal.className = "promo-modal";
    modal.innerHTML = `
      <button type="button" class="promo-modal-close" aria-label="Cerrar">✕</button>
      ${promo.imagen ? `<img class="promo-modal-img" src="${promo.imagen}" alt="">` : ""}
      <p class="promo-modal-title">${promo.titulo}</p>
      <p class="promo-modal-text">${promo.texto}</p>
      ${promo.cta ? `<button type="button" class="promo-modal-cta">${promo.cta}</button>` : ""}
    `;

    function close() {
      marcarVista();
      overlay.remove();
    }

    modal.querySelector(".promo-modal-close").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });

    const ctaBtn = modal.querySelector(".promo-modal-cta");
    if (ctaBtn) {
      ctaBtn.addEventListener("click", () => {
        close();
        if (onCta) onCta();
      });
    }

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }

  return { show };
})();
```

Puntos clave, iguales a los que ya sigue el resto del proyecto:

- **IIFE con objeto público mínimo** (`{ show }`), como todos los componentes.
- **Una vez por visita**: `sessionStorage` (no `localStorage`) para que vuelva a aparecer en la próxima visita, pero no se repita si el cliente navega entre categorías en la misma sesión.
- **Se puede cerrar de 3 formas**: botón ✕, click fuera del modal (en el overlay), y opcionalmente el CTA. Mismo patrón que `SplitModal.open()`.
- **CTA opcional**: si la promo "empuja" a una categoría (ej: Embutidos), `onCta` puede ser `() => goToCategory("embutidos")`, reusando la función que ya existe en `app.js`.

## CSS

Nuevo archivo `css/promoModal.css` (o un `<style>` inyectado por el propio componente al montarse — revisar cómo lo hacen `cards.js`/`productList.js` si se prefiere ese patrón). Ideas de estilo, consistentes con el resto:

- Overlay: fondo oscuro semi-transparente, `position: fixed`, cubre toda la pantalla, `z-index` por encima del carrito.
- Modal: centrado, `max-width` chico (parecido a `cart-split-modal`), bordes redondeados, imagen arriba si existe.
- Animación de entrada simple (fade + scale), respetando `prefers-reduced-motion` igual que hace `app.js` con `prefersReducedMotion()`.

## Dónde se engancha

En `index.html`, agregar el script **después de `footer.js`** y antes de `app.js`:

```html
<script src="js/components/chrome/promoModal.js"></script>
```

En `js/app.js`, dentro de `init()`, después de tener `config` cargado (ya se hace `fetch` de `data/config.json`):

```js
PromoModal.show(config.promo, () => goToCategory("embutidos"));
```

## Cómo probarlo

1. Poner `"activa": true` en `data/config.json` con un título/texto de prueba.
2. Abrir la página — debe aparecer el modal.
3. Cerrar y recargar (F5) — **no** debe volver a aparecer (mismo `sessionStorage`).
4. Cerrar la pestaña, abrir una nueva — **sí** debe volver a aparecer.
5. Probar sin `imagen` y sin `cta` en la config, para confirmar que el modal no se rompe con los campos opcionales ausentes.

## Para desactivarla

Solo cambiar `"activa": false` en `data/config.json` y hacer commit + push — no hace falta tocar código ni sacar el script.
