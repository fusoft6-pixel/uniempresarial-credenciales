import { NextResponse } from 'next/server';
import { pingDb } from '@/lib/repo';

/** Lo usa el healthcheck de Docker. No expone datos. */
export async function GET() {
  try {
    await pingDb();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
