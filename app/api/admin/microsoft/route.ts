import { NextResponse } from 'next/server';
import { microsoftLoginConfigurado, redirectDePeticion, urlAutorizacion } from '@/lib/microsoft-login';

/** Empieza el inicio de sesión: manda el navegador a Microsoft Entra. */
export async function GET(req: Request) {
  const login = new URL(redirectDePeticion(req));
  if (!microsoftLoginConfigurado()) {
    login.searchParams.set('error', 'El acceso con Microsoft aún no está configurado.');
    return NextResponse.redirect(login);
  }
  try {
    return NextResponse.redirect(urlAutorizacion(req));
  } catch (error) {
    login.searchParams.set('error', error instanceof Error ? error.message : 'No se pudo entrar con Microsoft.');
    return NextResponse.redirect(login);
  }
}
