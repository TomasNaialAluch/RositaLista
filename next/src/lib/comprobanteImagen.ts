// Imagen vertical (1080 px de ancho) del comprobante de Rosita, para mandar por WhatsApp.
// El alto crece con la cantidad de líneas. La parte de medidas es pura (testeable); el dibujo usa canvas.
import type { Comprobante } from "./facturador";
import { money } from "./pricing";

const ANCHO = 1080;
const ALTO_MINIMO = 1920; // 9:16
const ROSA = "#c14f6b";
const ROSA_OSCURO = "#a53d57";
const ROSA_CLARO = "#fbe3e9";
const FONDO = "#f7e8ec";
const TEXTO = "#2b2224";
const APAGADO = "#7a6a6d";
const LINEA = "#e9c9d1";
const SERIF = "'Playfair Display', serif";
/** Letra del número del total: la misma que en los comprobantes de La Trinidad. Se carga en app/layout.tsx. */
const NUMERO_TOTAL = "Montserrat, Inter, sans-serif";
const SANS = "Inter, system-ui, sans-serif";

const MARGEN = 80;
const TARJETA = { x: 60, y: 260, w: 960, h: 473, r: 44 };
const PANEL_Y = 803;
const FILAS_Y = PANEL_Y + 72; // debajo del título "Detalle"
const ALTO_FILA = 138;
const ALTO_NOTA = 42;
const ALTO_PIE = 190;

export interface Fila {
  titulo: string;
  detalle: string;
  importe: string;
}

const kgTexto = (n: number) => `${n.toLocaleString("es-AR", { maximumFractionDigits: 3 })} kg`;

/** Filas a dibujar: una por línea, más el envío si lo hay. */
export function filasComprobante(c: Comprobante): Fila[] {
  const filas = c.lineas.map((l) => ({
    titulo: l.descripcion,
    detalle: `${kgTexto(l.kg)} × ${money(l.precioPorKg)}`,
    importe: money(l.importe),
  }));
  if (c.envio) filas.push({ titulo: c.envio.texto || "Envío", detalle: "", importe: c.envio.costo ? money(c.envio.costo) : "Gratis" });
  return filas;
}

/** Alto total de la imagen: nunca menos que 1920 (9:16), y crece con las filas y la nota. */
export function altoImagen(filas: number, renglonesNota = 0): number {
  const nota = renglonesNota ? 30 + renglonesNota * ALTO_NOTA : 0;
  return Math.max(ALTO_MINIMO, FILAS_Y + filas * ALTO_FILA + nota + ALTO_PIE);
}

const fechaCorta = (t: number) => new Date(t).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

async function cargarRosa(color: string): Promise<HTMLImageElement> {
  const res = await fetch("/rosa.svg");
  if (!res.ok) throw new Error("No se pudo cargar la rosa");
  // Con ancho y alto explícitos: Firefox no dibuja en canvas un SVG que solo tiene viewBox.
  const svg = (await res.text()).replace("<svg ", '<svg width="1055" height="985" ').replace(/#c04f67/gi, color);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

type Ctx = CanvasRenderingContext2D;

function renglones(ctx: Ctx, texto: string, ancho: number): string[] {
  const out: string[] = [];
  for (const parrafo of texto.split("\n")) {
    let actual = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (actual && ctx.measureText(prueba).width > ancho) {
        out.push(actual);
        actual = palabra;
      } else actual = prueba;
    }
    if (actual) out.push(actual);
  }
  return out;
}

/** Escribe en una sola línea: si no entra achica la letra hasta `min` y, si aun así no entra, corta con "…". */
function textoAjustado(ctx: Ctx, texto: string, x: number, y: number, ancho: number, peso: number, px: number, min: number, familia: string) {
  let t = texto;
  ctx.font = `${peso} ${px}px ${familia}`;
  while (px > min && ctx.measureText(t).width > ancho) ctx.font = `${peso} ${(px -= 2)}px ${familia}`;
  while (t.length > 1 && ctx.measureText(t).width > ancho) t = `${t.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
  ctx.fillText(t, x, y);
}

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Mayúsculas espaciadas ("TOTAL A PAGAR"), letra por letra porque Safari viejo no tiene letterSpacing en canvas. */
function espaciado(ctx: Ctx, texto: string, x: number, y: number, espacio: number, derecha = false) {
  const letras = [...texto];
  const anchos = letras.map((l) => ctx.measureText(l).width + espacio);
  let cx = derecha ? x - anchos.reduce((a, b) => a + b, -espacio) : x;
  ctx.textAlign = "left";
  letras.forEach((l, i) => {
    ctx.fillText(l, cx, y);
    cx += anchos[i];
  });
}

function sombra(ctx: Ctx, color: string, desenfoque: number, dy: number) {
  ctx.shadowColor = color;
  ctx.shadowBlur = desenfoque;
  ctx.shadowOffsetY = dy;
}

function dibujarTarjeta(ctx: Ctx, c: Comprobante, rosaBlanca: HTMLImageElement) {
  const { x, y, w, h, r } = TARJETA;

  // Las dos tarjetas que asoman detrás.
  ctx.fillStyle = "#e4bcc7";
  rect(ctx, x + 44, y + 60, w - 88, h - 30, r);
  ctx.fill();
  ctx.fillStyle = "#cd879b";
  rect(ctx, x + 22, y + 60, w - 44, h - 44, r);
  ctx.fill();

  // Tarjeta principal, con la sombra abajo.
  const fondo = ctx.createLinearGradient(x + w * 0.35, y, x + w * 0.65, y + h);
  fondo.addColorStop(0, "#cf5a77");
  fondo.addColorStop(0.6, "#b0425e");
  fondo.addColorStop(1, "#9a3650");
  ctx.save();
  sombra(ctx, "rgba(90, 20, 40, 0.45)", 50, 26);
  ctx.fillStyle = fondo;
  rect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  // Rosa de fondo, brillo y filo iluminado, recortados a la tarjeta.
  ctx.save();
  rect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.globalAlpha = 0.16;
  ctx.drawImage(rosaBlanca, x + w - 360, y + h - 310, 450, 420);
  ctx.globalAlpha = 1;
  const brillo = ctx.createLinearGradient(0, y, 0, y + h * 0.46);
  brillo.addColorStop(0, "rgba(255, 255, 255, 0.24)");
  brillo.addColorStop(1, "rgba(255, 255, 255, 0.03)");
  ctx.fillStyle = brillo;
  ctx.fillRect(x, y, w, h * 0.46);
  const filo = ctx.createLinearGradient(0, y, 0, y + r);
  filo.addColorStop(0, "rgba(255, 255, 255, 0.55)");
  filo.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.strokeStyle = filo;
  ctx.lineWidth = 6;
  rect(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.restore();

  const tx = x + 64;
  const ancho = w - 128;
  ctx.fillStyle = ROSA_CLARO;
  ctx.font = `600 26px ${SANS}`;
  espaciado(ctx, c.estado === "anulado" ? "COMPROBANTE ANULADO" : "TOTAL A PAGAR", tx, y + 80, 9);
  ctx.fillStyle = "#fff";
  textoAjustado(ctx, c.cliente.nombre, tx, y + 160, ancho, 600, 54, 38, SERIF);
  ctx.save();
  sombra(ctx, "rgba(90, 20, 40, 0.35)", 14, 6);
  ctx.letterSpacing = "-3px"; // los navegadores viejos lo ignoran
  textoAjustado(ctx, money(c.total), tx, y + 345, ancho, 700, 170, 90, NUMERO_TOTAL);
  ctx.restore();
  ctx.fillStyle = ROSA_CLARO;
  textoAjustado(ctx, c.cliente.direccion, tx, y + 410, ancho, 400, 30, 24, SANS);
}

/** Dibuja el comprobante y devuelve el PNG. Solo corre en el navegador. */
export async function comprobanteComoPng(c: Comprobante): Promise<Blob> {
  const [rosa, rosaBlanca] = await Promise.all([
    cargarRosa(ROSA),
    cargarRosa("#ffffff"),
    ...["600 54px 'Playfair Display'", "700 70px 'Playfair Display'", "700 170px Montserrat", "400 30px Inter", "600 44px Inter"].map((f) => document.fonts.load(f)),
  ] as [Promise<HTMLImageElement>, Promise<HTMLImageElement>]);

  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede dibujar la imagen");
  const filas = filasComprobante(c);
  ctx.font = `400 30px ${SANS}`;
  const nota = renglones(ctx, c.nota, ANCHO - 2 * MARGEN);
  const alto = altoImagen(filas.length, nota.length);
  cv.width = ANCHO;
  cv.height = alto;

  ctx.fillStyle = FONDO;
  ctx.fillRect(0, 0, ANCHO, alto);
  ctx.fillStyle = ROSA;
  ctx.fillRect(0, 0, ANCHO, 14);

  // Cabecera
  const derecha = ANCHO - MARGEN;
  ctx.drawImage(rosa, MARGEN, 80, 118, 110);
  ctx.fillStyle = ROSA_OSCURO;
  ctx.font = `700 70px ${SERIF}`;
  ctx.fillText("Rosita", MARGEN + 144, 163);
  ctx.fillStyle = TEXTO;
  ctx.font = `600 26px ${SANS}`;
  espaciado(ctx, "COMPROBANTE DE VENTA", derecha, 99, 5, true);
  ctx.fillStyle = APAGADO;
  ctx.font = `400 30px ${SANS}`;
  ctx.textAlign = "right";
  ctx.fillText(`N° ${c.numero}`, derecha, 142);
  ctx.fillText(fechaCorta(c.fecha), derecha, 187);
  ctx.textAlign = "left";

  dibujarTarjeta(ctx, c, rosaBlanca);

  // Panel blanco con el detalle
  const { x: px, w: pw } = TARJETA;
  ctx.save();
  sombra(ctx, "rgba(165, 61, 87, 0.28)", 40, 16);
  ctx.fillStyle = "#fff";
  rect(ctx, px, PANEL_Y, pw, FILAS_Y - PANEL_Y + filas.length * ALTO_FILA, 36);
  ctx.fill();
  ctx.restore();
  const izq = px + 40;
  const der = px + pw - 40;
  ctx.fillStyle = ROSA_OSCURO;
  ctx.font = `600 26px ${SANS}`;
  espaciado(ctx, "DETALLE", izq, PANEL_Y + 59, 9);
  filas.forEach((f, i) => {
    const y = FILAS_Y + i * ALTO_FILA;
    const base = f.detalle ? y + 57 : y + 82;
    ctx.fillStyle = TEXTO;
    ctx.font = `600 44px ${SANS}`;
    const anchoImporte = ctx.measureText(f.importe).width;
    ctx.fillText(f.importe, der - anchoImporte, base);
    textoAjustado(ctx, f.titulo, izq, base, der - izq - anchoImporte - 30, 600, 44, 30, SANS);
    ctx.fillStyle = APAGADO;
    ctx.font = `400 30px ${SANS}`;
    ctx.fillText(f.detalle, izq, y + 103);
    if (i < filas.length - 1) {
      ctx.fillStyle = LINEA;
      ctx.fillRect(izq, y + ALTO_FILA - 2, der - izq, 2);
    }
  });

  ctx.fillStyle = APAGADO;
  ctx.font = `400 30px ${SANS}`;
  const notaY = FILAS_Y + filas.length * ALTO_FILA + 60;
  nota.forEach((l, i) => ctx.fillText(l, MARGEN, notaY + i * ALTO_NOTA));

  // Pie
  ctx.font = `400 28px ${SANS}`;
  ctx.fillText("No válido como factura", MARGEN, alto - 56);
  ctx.fillStyle = ROSA_OSCURO;
  ctx.font = `600 28px ${SANS}`;
  ctx.textAlign = "right";
  ctx.fillText("Gracias por elegirnos", derecha, alto - 56);

  return new Promise<Blob>((ok, mal) => cv.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo crear el PNG"))), "image/png"));
}
