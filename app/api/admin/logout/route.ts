import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { STAFF_COOKIE } from '@/lib/staff-token';

export async function POST() {
  const store = await cookies();
  store.delete(STAFF_COOKIE);
  return NextResponse.json({ ok: true });
}
