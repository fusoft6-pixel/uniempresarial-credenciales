import 'server-only';
import { credencialesPorId } from './repo';
import { getStudentSession } from './student-session';
import type { StudentCredenciales } from './types';

/** Estudiante de la sesión actual (cookie firmada tras el OTP) o null. */
export async function getStudentFromSession(): Promise<(StudentCredenciales & { id: string }) | null> {
  const id = await getStudentSession();
  if (!id) return null;
  return credencialesPorId(id);
}
