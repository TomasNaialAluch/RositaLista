// Quién puede entrar al panel /admin. Tiene que coincidir con `isAdmin()` en firebase/firestore.rules:
// las reglas son la defensa real; esto solo decide qué pantalla se muestra.
export const ADMIN_EMAILS = ["tomasaluch.ar@gmail.com"];

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && ADMIN_EMAILS.includes(email.trim().toLowerCase());
}
