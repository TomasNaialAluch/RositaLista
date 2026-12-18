// Quién puede entrar al panel /admin. Tiene que coincidir con `isAdmin()` en firebase/firestore.rules:
// las reglas son la defensa real; esto solo decide qué pantalla se muestra.
export const ADMIN_EMAILS = ["tomasaluch.ar@gmail.com"];

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export type AdminStatus = "admin" | "sin-verificar" | "otra-cuenta" | "sin-sesion";

/** Qué pantalla corresponde. Las reglas exigen correo verificado: las cuentas de Google ya vienen verificadas. */
export function adminStatus(user: { email?: string | null; emailVerified?: boolean } | null | undefined): AdminStatus {
  if (!user) return "sin-sesion";
  if (!isAdminEmail(user.email)) return "otra-cuenta";
  return user.emailVerified ? "admin" : "sin-verificar";
}
