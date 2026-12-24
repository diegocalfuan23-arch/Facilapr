/**
 * Cada pantalla de este grupo (registro, recuperar clave, nueva clave, invitación)
 * se envuelve en su propio <AccesoShell>, el mismo marco del login.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
