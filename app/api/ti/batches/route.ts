import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/auth';
import { listarLotes } from '@/lib/repo';
import { errorMessage } from '@/lib/utils';

/** Lotes cargados recientemente. */
export async function GET() {
  const auth = await requireStaff(['ti']);
  if (auth instanceof NextResponse) return auth;

  try {
    const lotes = await listarLotes();
    return NextResponse.json({ lotes });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
