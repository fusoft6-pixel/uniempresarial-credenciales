import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/auth';
import { listarLogs } from '@/lib/repo';

/** Historial exacto de accesos y envíos de un estudiante (para atender reclamos). */
export async function GET(_req: Request, ctx: RouteContext<'/api/bienestar/students/[id]/logs'>) {
  const auth = await requireStaff(['bienestar']);
  if (auth instanceof NextResponse) return auth;

  try {
    const { id } = await ctx.params;
    const logs = await listarLogs(id, 200);
    return NextResponse.json({ logs });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer el historial';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
