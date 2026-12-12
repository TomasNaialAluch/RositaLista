// Se puede entrar con un correo o con el número de WhatsApp. Firebase solo entiende correos, así que
// el número se guarda como un correo interno que no recibe mensajes. El número no se verifica.
export const PHONE_DOMAIN = "wa.rosita-lista.local";

/** Deja el número en 10 dígitos (código de área + número), sin 54, 9, 0 ni 15. */
export function normalizePhone(text: string): string | null {
  if (!/^[\d\s()+.-]+$/.test(text.trim())) return null;
  let d = text.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("54")) d = d.slice(2);
  if (d.length > 10 && d.startsWith("9")) d = d.slice(1);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 12 && d.startsWith("1115")) d = "11" + d.slice(4);
  return d.length === 10 && !d.startsWith("15") && !d.startsWith("0") ? d : null;
}

/** El correo con el que se guarda la cuenta, o null si lo escrito no es un correo ni un número. */
export function loginEmail(identifier: string): string | null {
  const text = identifier.trim();
  if (text.includes("@")) return /^\S+@\S+\.\S+$/.test(text) ? text.toLowerCase() : null;
  const phone = normalizePhone(text);
  return phone && `${phone}@${PHONE_DOMAIN}`;
}

export const isPhoneEmail = (email: string) => email.endsWith(`@${PHONE_DOMAIN}`);

/** Lo que se le muestra a la persona en su perfil. */
export const contactLabel = (email: string) =>
  isPhoneEmail(email) ? `WhatsApp ${email.split("@")[0]}` : email;
