import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/auth';
import { limpiarFila, studentSchema } from '@/lib/excel';
import { duenoDeCorreo, estudianteGuardado, fichaPorDocumento, upsertEstudiantes } from '@/lib/repo';
import { errorMessage, normalizeDocumento } from '@/lib/utils';

/** Busca un estudiante por documento para editarlo. */
export async function GET(req: Request) {
  const auth = await requireStaff(['ti']);
  if (auth instanceof NextResponse) return auth;

  const documento = normalizeDocumento(new URL(req.url).searchParams.get('documento'));
  if (!documento) return NextResponse.json({ error: 'Documento requerido' }, { status: 400 });

  try {
    const student = await fichaPorDocumento(documento);
    if (!student) return NextResponse.json({ error: 'No existe un estudiante con ese documento' }, { status: 404 });
    return NextResponse.json({ student });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}

/** Crea o actualiza un estudiante individual. */
export async function POST(req: Request) {
  const auth = await requireStaff(['ti']);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const parsed = studentSchema.safeParse(limpiarFila(body));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join(' · ') },
        { status: 400 },
      );
    }
    const datos = parsed.data;
    const dueno = await duenoDeCorreo(datos.correo_institucional);
    if (dueno && dueno !== datos.documento_identidad) {
      return NextResponse.json(
        { error: `El correo institucional ya está asignado al documento ${dueno}` },
        { status: 409 },
      );
    }

    await upsertEstudiantes([{ ...datos, lote_id: null }]);
    const student = await estudianteGuardado(datos.documento_identidad);
    return NextResponse.json({ student });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
