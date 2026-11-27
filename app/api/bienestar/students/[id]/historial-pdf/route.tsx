import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { requireStaff } from '@/lib/auth';
import { listarLogs, trazabilidadPorId } from '@/lib/repo';
import { HistorialPdf } from '@/lib/pdf/HistorialPdf';
import { errorMessage } from '@/lib/utils';

/** Historial del estudiante en PDF, con el mismo diseño y colores del panel. */
export async function GET(_req: Request, ctx: RouteContext<'/api/bienestar/students/[id]/historial-pdf'>) {
  const auth = await requireStaff(['bienestar']);
  if (auth instanceof NextResponse) return auth;

  try {
    const { id } = await ctx.params;
    const [student, logs] = await Promise.all([trazabilidadPorId(id), listarLogs(id, 500)]);
    if (!student) return NextResponse.json({ error: 'Estudiante no encontrado' }, { status: 404 });

    const logo = await readFile(join(process.cwd(), 'public', 'logo-uniempresarial.png'));
    const pdf = await renderToBuffer(
      <HistorialPdf student={student} logs={logs} logo={logo} generadoPor={auth.nombre || auth.email} />,
    );

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Historial-${student.documento_identidad}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
