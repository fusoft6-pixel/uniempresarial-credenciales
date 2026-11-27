import 'server-only';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { leerStaffToken, STAFF_COOKIE, type Staff } from './staff-token';
import type { RolStaff } from './types';

export type { Staff };

export async function getStaff(): Promise<Staff | null> {
  const store = await cookies();
  return leerStaffToken(store.get(STAFF_COOKIE)?.value);
}

/**
 * Para rutas API: valida sesión y rol. `admin` tiene acceso a todo.
 * Uso: const auth = await requireStaff(['ti']); if (auth instanceof NextResponse) return auth;
 */
export async function requireStaff(roles: RolStaff[]): Promise<Staff | NextResponse> {
  const staff = await getStaff();
  if (!staff) {
    return NextResponse.json({ error: 'Sesión no válida. Inicia sesión de nuevo.' }, { status: 401 });
  }
  if (staff.rol !== 'admin' && !roles.includes(staff.rol)) {
    return NextResponse.json({ error: 'No tienes permiso para esta acción.' }, { status: 403 });
  }
  return staff;
}
