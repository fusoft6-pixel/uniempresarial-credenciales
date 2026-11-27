import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { perfilDesdeCodigo } from '@/lib/microsoft-login';
import { personaPermitida } from '@/lib/personal-permitido';
import { firmarStaff, STAFF_COOKIE, STAFF_SESSION_HOURS, staffSecretConfigurado } from '@/lib/staff-token';

/**
 * Microsoft devuelve el código al login. El navegador lo entrega aquí.
 * Solo abre sesión si el correo está autorizado.
 */
export async function POST(req: Request) {
  try {
    if (!staffSecretConfigurado()) {
      return NextResponse.json({ error: 'El servidor no tiene configurada la sesión del personal.' }, { status: 500 });
    }
    const body = (await req.json().catch(() => ({}))) as { code?: unknown; state?: unknown };
    const perfil = await perfilDesdeCodigo(String(body.code ?? ''), String(body.state ?? ''));
    const permitido = personaPermitida(perfil.correo);
    if (!permitido) {
      return NextResponse.json(
        { error: 'Tu correo institucional no tiene acceso a Credenciales.' },
        { status: 403 },
      );
    }

    const token = await firmarStaff({
      userId: permitido.email,
      email: permitido.email,
      nombre: perfil.nombre,
      rol: permitido.rol,
    });
    const store = await cookies();
    store.set(STAFF_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: STAFF_SESSION_HOURS * 3600,
    });
    return NextResponse.json({ ok: true, rol: permitido.rol });
  } catch (error) {
    console.error('[admin/microsoft]', error);
    const message = error instanceof Error ? error.message : 'No se pudo entrar con Microsoft.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
