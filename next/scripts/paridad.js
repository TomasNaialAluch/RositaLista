// Escenario de paridad: se pega en la consola del navegador, en la versión estática y en la de Next,
// con el carrito vacío. Las dos deben devolver exactamente lo mismo (usan las mismas clases CSS).
(async () => {
  const w = (ms = 250) => new Promise((r) => setTimeout(r, ms));
  const click = async (el) => {
    el.click();
    await w();
  };
  const byText = (sel, text) => [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(text));
  const type = async (el, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await w(50);
  };
  const card = (name) => [...document.querySelectorAll(".rc-card")].find((c) => c.querySelector(".rc-name").textContent === name);
  const add = async (name, mode, prep, plus = 0) => {
    await click(card(name).querySelector(".rc-add-btn"));
    if (mode) await click(byText(".rc-modal-option", mode));
    if (prep) await click(byText(".rc-modal-option", prep));
    for (let i = 0; i < plus; i++) await click(document.querySelector(".rc-modal .rc-plus"));
    await click(byText(".rc-modal .rc-add-btn", "Agregar al carrito"));
  };

  await add("Colita de Cuadril");
  await add("Vacío", "Por Kilo", null, 1); // mínimo 3 kg + 1
  await add("Peceto", null, "Para milanesa", 1); // 2 piezas
  await add("Nalga", "Por Kilo", "Milanesa", 1); // total 11 kg: bajo el mínimo, paga envío

  await click(document.querySelector(".cart-btn-primary"));
  await click(document.querySelector(".cart-barrio-btn"));
  await click(byText(".barrio-option", "Belgrano"));
  const inputs = [...document.querySelectorAll(".cart-customer-fields input")];
  await type(inputs[0], "Prueba");
  await type(inputs[1], "Calle 123");

  const clean = (s) => s.replace(/\s+/g, " ").trim();
  return {
    barra: clean(document.querySelector(".cart-summary").textContent),
    aviso: clean(document.querySelector(".cart-min-warning").textContent),
    items: [...document.querySelectorAll(".cart-item-row")].map((r) => clean(r.textContent)),
    total: clean(document.querySelector(".cart-grand-total-row strong").textContent),
    mensaje: decodeURIComponent(document.querySelector(".cart-btn-whatsapp").href),
  };
})();
