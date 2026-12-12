import { describe, expect, it } from "vitest";
import { contactLabel, loginEmail, normalizePhone, PHONE_DOMAIN } from "../account/identifier";

describe("ingreso con WhatsApp o correo", () => {
  it("el mismo número escrito de distintas formas es la misma cuenta", () => {
    for (const text of ["11 2345 6789", "011 15 2345-6789", "+54 9 11 2345-6789", "5491123456789"]) {
      expect(normalizePhone(text), text).toBe("1123456789");
    }
  });

  it("no acepta números incompletos, con 15 sin área, ni texto", () => {
    for (const text of ["2345 6789", "15 2345 6789", "ana", "11 2345 678a"]) {
      expect(normalizePhone(text), text).toBeNull();
    }
  });

  it("arma el correo interno y respeta los correos", () => {
    expect(loginEmail("11 2345 6789")).toBe(`1123456789@${PHONE_DOMAIN}`);
    expect(loginEmail(" Ana@Correo.com ")).toBe("ana@correo.com");
    expect(loginEmail("ana@")).toBeNull();
    expect(contactLabel(`1123456789@${PHONE_DOMAIN}`)).toBe("WhatsApp 1123456789");
  });
});
