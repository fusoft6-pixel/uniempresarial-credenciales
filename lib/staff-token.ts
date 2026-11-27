import { SignJWT, jwtVerify } from 'jose';
import type { RolStaff } from './types';

export const STAFF_COOKIE = 'ue_staff';
export const STAFF_SESSION_HOURS = 12;

export interface Staff {
  userId: string;
  email: string;
  nombre: string;
  rol: RolStaff;
}

function secret(): Uint8Array | null {
  const value = process.env.STAFF_SESSION_SECRET;
  if (!value || value.length < 32) return null;
  return new TextEncoder().encode(value);
}

export function staffSecretConfigurado(): boolean {
  return secret() !== null;
}

const ROLES: readonly RolStaff[] = ['ti', 'bienestar', 'admin'];

function esRol(value: unknown): value is RolStaff {
  return typeof value === 'string' && ROLES.includes(value as RolStaff);
}

export async function firmarStaff(staff: Staff): Promise<string> {
  const key = secret();
  if (!key) throw new Error('STAFF_SESSION_SECRET debe tener al menos 32 caracteres.');
  return new SignJWT({ typ: 'staff', email: staff.email, nombre: staff.nombre, rol: staff.rol })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(staff.userId)
    .setIssuedAt()
    .setExpirationTime(`${STAFF_SESSION_HOURS}h`)
    .sign(key);
}

export async function leerStaffToken(token: string | undefined): Promise<Staff | null> {
  if (!token) return null;
  const key = secret();
  if (!key) return null;
  try {
    const { payload } = await jwtVerify(token, key);
    if (payload.typ !== 'staff' || !esRol(payload.rol) || typeof payload.sub !== 'string') return null;
    return {
      userId: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      nombre: typeof payload.nombre === 'string' ? payload.nombre : '',
      rol: payload.rol,
    };
  } catch {
    return null;
  }
}
