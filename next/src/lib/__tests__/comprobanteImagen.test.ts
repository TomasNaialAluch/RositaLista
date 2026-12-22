import { describe, expect, it } from "vitest";
import type { Comprobante } from "../facturador";
import { altoImagen, filasComprobante } from "../comprobanteImagen";

const base: Comprobante = {
  id: "1", numero: "0001-00000001", fecha: 0, cliente: { nombre: "Ana", documento: "", direccion: "", telefono: "" },
  lineas: [{ descripcion: "Nalga", kg: 8.4, precioPorKg: 10500, importe: 88200 }],
  envio: null, total: 88200, nota: "", estado: "emitido",
};

describe("comprobanteImagen", () => {
  it("una fila por línea, más el envío", () => {
    expect(filasComprobante(base)).toHaveLength(1);
    expect(filasComprobante({ ...base, envio: { texto: "Envío", costo: 0 } }).at(-1)?.importe).toBe("Gratis");
  });
  it("mantiene 9:16 con pocas líneas y se alarga con muchas", () => {
    expect(altoImagen(3)).toBe(1920);
    expect(altoImagen(6)).toBe(1920);
    expect(altoImagen(7)).toBeGreaterThan(1920);
    expect(altoImagen(20) - altoImagen(19)).toBe(altoImagen(8) - altoImagen(7));
    expect(altoImagen(10, 3)).toBeGreaterThan(altoImagen(10));
  });
});
