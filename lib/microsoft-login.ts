import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { graphConfigurado } from './microsoft-graph';

const DIEZ_MINUTOS = 10 * 60 * 1000;

export function microsoftLoginConfigurado(): boolean {
  return graphConfigurado();
}

/** URI que hay que registrar en Entra (plataforma Web). Entra rechaza http que no sea localhost. */
export function redirectDePeticion(req: Request): string {
  let host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  let proto = (req.headers.get('x-forwarded-proto') || new URL(req.url).protocol.replace(':', ''))
    .split(',')[0]
    .trim();
  if (!host) return 'http://localhost:3000/admin/login';
  if (host.endsWith(':80') && proto === 'http') host = host.slice(0, -3);
  if (host.endsWith(':443') && proto === 'https') host = host.slice(0, -4);
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  if (!local) proto = 'https';
  return `${proto}://${host}/admin/login`;
}

export function urlAutorizacion(req: Request): string {
  const tenant = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  if (!tenant || !clientId) throw new Error('El acceso con Microsoft aún no está configurado.');
  const redirectUri = redirectDePeticion(req);
  const url = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_mode', 'query');
  url.searchParams.set('scope', 'openid profile email User.Read');
  url.searchParams.set('state', firmarEstado(redirectUri));
  return url.toString();
}

export interface PerfilMicrosoft {
  nombre: string;
  correo: string;
}

export async function perfilDesdeCodigo(code: string, state: string): Promise<PerfilMicrosoft> {
  if (!code) throw new Error('Microsoft no devolvió el código de acceso. Intenta de nuevo.');
  const redirectUri = validarEstado(state);
  const accessToken = await intercambiarCodigo(code, redirectUri);
  return leerPerfil(accessToken);
}

function firmarEstado(redirectUri: string): string {
  const packed = `${Date.now()}.${Buffer.from(redirectUri).toString('base64url')}`;
  return `${packed}.${hmac(packed)}`;
}

function validarEstado(state: string): string {
  const partes = state.split('.');
  if (partes.length !== 3) throw new Error('Sesión de Microsoft inválida. Intenta de nuevo.');
  const [ts, b64, mac] = partes;
  const packed = `${ts}.${b64}`;
  const esperado = hmac(packed);
  const a = Buffer.from(mac);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error('Sesión de Microsoft inválida. Intenta de nuevo.');
  }
  const edad = Math.abs(Date.now() - Number(ts));
  if (!Number.isFinite(edad) || edad > DIEZ_MINUTOS) {
    throw new Error('El inicio de sesión expiró. Intenta de nuevo.');
  }
  return Buffer.from(b64, 'base64url').toString('utf8');
}

function hmac(valor: string): string {
  const secret = process.env.STAFF_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('El servidor no tiene configurada la sesión del personal.');
  return createHmac('sha256', secret).update(valor).digest('hex');
}

async function intercambiarCodigo(code: string, redirectUri: string): Promise<string> {
  const tenant = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;
  if (!tenant || !clientId || !clientSecret) {
    throw new Error('El acceso con Microsoft aún no está configurado.');
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    scope: 'openid profile email User.Read',
  });
  let res: Response;
  try {
    res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    });
  } catch {
    throw new Error('El servidor no alcanzó a Microsoft. Debe poder salir a login.microsoftonline.com.');
  }
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    const desc = (json.error_description || '').replace(/\s*Trace ID[\s\S]*$/i, '').trim();
    if (desc.includes('AADSTS50011')) {
      throw new Error(`En Entra falta esta URI (plataforma Web): ${redirectUri}`);
    }
    throw new Error(desc.slice(0, 180) || 'Microsoft rechazó el inicio de sesión.');
  }
  return json.access_token;
}

async function leerPerfil(accessToken: string): Promise<PerfilMicrosoft> {
  const res = await fetch('https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName', {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('No se pudo leer tu perfil de Microsoft.');
  const me = (await res.json()) as { displayName?: string; mail?: string; userPrincipalName?: string };
  const correo = (me.mail || me.userPrincipalName || '').trim().toLowerCase();
  if (!correo) throw new Error('Microsoft no devolvió un correo. Usa una cuenta institucional.');
  const nombre = (me.displayName || correo.split('@')[0] || 'Personal').trim();
  return { nombre, correo };
}
