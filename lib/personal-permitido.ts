import type { RolStaff } from './types';

/**
 * Quién puede entrar al panel. Microsoft solo demuestra la identidad;
 * si el correo no está aquí, no hay sesión.
 * También vale la cuenta @uniempresarial.onmicrosoft.com con el mismo usuario.
 */
const PERMITIDOS: { email: string; rol: RolStaff }[] = [
  { email: 'dcanass@uniempresarial.edu.co', rol: 'ti' },
  { email: 'lpenuela@uniempresarial.edu.co', rol: 'bienestar' },
  { email: 'bienestar@uniempresarial.edu.co', rol: 'bienestar' },
  { email: 'jchernandezo@uniempresarial.edu.co', rol: 'admin' },
];

const DOMINIOS = new Set(['uniempresarial.edu.co', 'uniempresarial.onmicrosoft.com']);

export function personaPermitida(correo: string): { email: string; rol: RolStaff } | null {
  const normal = correo.trim().toLowerCase();
  const at = normal.lastIndexOf('@');
  if (at < 1) return null;
  const local = normal.slice(0, at);
  const domain = normal.slice(at + 1);
  if (!DOMINIOS.has(domain)) return null;
  return PERMITIDOS.find((p) => p.email.slice(0, p.email.indexOf('@')) === local) ?? null;
}
