import { NextResponse, type NextRequest } from 'next/server';
import { leerStaffToken, STAFF_COOKIE } from './lib/staff-token';

/**
 * Protege /admin: si no hay sesión del personal, manda al login.
 * Las rutas API responden 401 por sí mismas (requireStaff).
 */
export async function proxy(request: NextRequest) {
  const enLogin = request.nextUrl.pathname.startsWith('/admin/login');
  const esApi = request.nextUrl.pathname.startsWith('/api/');
  const staff = await leerStaffToken(request.cookies.get(STAFF_COOKIE)?.value);

  if (!staff && !enLogin && !esApi) {
    const url = request.nextUrl.clone();
    url.pathname = '/admin/login';
    url.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin', '/admin/:path*', '/api/ti/:path*', '/api/bienestar/:path*'],
};
