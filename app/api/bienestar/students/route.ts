import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/auth';
import { listarTrazabilidad, resumenBienestar } from '@/lib/repo';
import { errorMessage } from '@/lib/utils';

const ORDENES = ['nombre_completo', 'documento_identidad', 'fecha_primer_ingreso', 'fecha_ultimo_ingreso', 'created_at'];

/** Tabla de trazabilidad paginada + KPIs y catálogos para filtros. */
export async function GET(req: Request) {
  const auth = await requireStaff(['bienestar']);
  if (auth instanceof NextResponse) return auth;

  try {
    const params = new URL(req.url).searchParams;
    const page = Math.max(1, Number(params.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(params.get('pageSize')) || 25));
    const orden = ORDENES.includes(params.get('orden') || '') ? params.get('orden')! : 'created_at';
    const asc = params.get('dir') === 'asc';

    const [lista, resumen] = await Promise.all([
      listarTrazabilidad(params, {
        orden,
        dir: asc ? 'asc' : 'desc',
        limit: pageSize,
        offset: (page - 1) * pageSize,
        count: true,
      }),
      resumenBienestar(),
    ]);

    return NextResponse.json({
      students: lista.rows,
      total: lista.total ?? 0,
      page,
      pageSize,
      resumen,
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
