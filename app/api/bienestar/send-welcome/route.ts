import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/auth';
import { enviarCorreoEstudiante } from '@/lib/notificaciones';
import { contarPendientesEnvio, tandaBienvenida } from '@/lib/repo';
import { errorMessage } from '@/lib/utils';

export const maxDuration = 60;

const TANDA = 20;

/**
 * Envía el correo de bienvenida a una tanda de estudiantes en estado `pendiente`
 * (o con `error` si reintentarErrores=true). El panel llama en bucle hasta que
 * `restantes` sea 0, así ninguna petición excede el tiempo máximo del servidor.
 */
export async function POST(req: Request) {
  const auth = await requireStaff(['bienestar']);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => ({}))) as { reintentarErrores?: boolean };
    const estados = body.reintentarErrores ? ['pendiente', 'error'] : ['pendiente'];
    const tanda = await tandaBienvenida(estados, TANDA);

    const resultados = [];
    for (const student of tanda) {
      resultados.push(await enviarCorreoEstudiante(student, 'bienvenida', `masivo por ${auth.nombre}`));
    }

    const restantes = await contarPendientesEnvio();
    return NextResponse.json({
      enviados: resultados.filter((r) => r.ok).length,
      errores: resultados.filter((r) => !r.ok),
      restantes,
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
