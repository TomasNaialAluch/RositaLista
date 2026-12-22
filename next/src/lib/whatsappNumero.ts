// Deja un número de teléfono como lo pide wa.me (solo dígitos, con código de país). Pensado para Argentina:
// acepta "11 5555-4444", "011 15 5555-4444", "+54 9 11 5555 4444", etc. Devuelve null si no parece un número.
export function numeroWhatsApp(raw: string): string | null {
  const internacional = raw.trim().startsWith("+") || raw.trim().startsWith("00");
  let d = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("00")) d = d.slice(2);
  if (!d) return null;

  if (internacional && !d.startsWith("54")) return d.length >= 8 && d.length <= 15 ? d : null;

  if (d.startsWith("54")) d = d.slice(2);
  d = d.replace(/^0+/, "");
  // Los celulares argentinos llevan un 9 después del 54.
  if (d.startsWith("9") && d.length === 11) d = d.slice(1);
  // "15" del celular, escrito después del código de área (2, 3 o 4 dígitos): se saca.
  if (d.length === 12) {
    for (const area of [2, 3, 4]) {
      if (d.slice(area, area + 2) === "15") {
        d = d.slice(0, area) + d.slice(area + 2);
        break;
      }
    }
  }
  return d.length === 10 ? `549${d}` : null;
}

export const enlaceWhatsApp = (numero: string, texto?: string) =>
  `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
