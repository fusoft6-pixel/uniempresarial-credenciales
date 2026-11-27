import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { COLUMNAS_CREDENCIALES, estudiantePorDocumento, insertarLog, marcarIngreso, otpVigente, registrarIntentoOtp } from '@/lib/repo';
import { createStudentSession } from '@/lib/student-session';
import { getClientIp, getUbicacion, getUserAgent, hashOtp, normalizeDocumento } from '@/lib/utils';

const MAX_INTENTOS = 5;

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { documento_identidad?: unknown; codigo_otp?: unknown };
    const documento = normalizeDocumento(body.documento_identidad);
    const codigo = String(body.codigo_otp ?? '').replace(/\D/g, '');
    if (!documento || codigo.length !== 6) {
      return NextResponse.json({ error: 'Ingresa el código de 6 dígitos.' }, { status: 400 });
    }

    const otp = await otpVigente(documento);
    if (!otp) {
      return NextResponse.json({ error: 'Código inválido o expirado. Solicita uno nuevo.' }, { status: 401 });
    }

    const esperado = Buffer.from(otp.codigo_hash, 'hex');
    const recibido = Buffer.from(hashOtp(documento, codigo), 'hex');
    const coincide = esperado.length === recibido.length && timingSafeEqual(esperado, recibido);

    if (!coincide) {
      const intentos = otp.intentos + 1;
      await registrarIntentoOtp(otp.id, intentos, intentos >= MAX_INTENTOS);
      const restantes = MAX_INTENTOS - intentos;
      return NextResponse.json(
        {
          error:
            restantes > 0
              ? `Código incorrecto. Te quedan ${restantes} intento(s).`
              : 'Superaste el número de intentos. Solicita un código nuevo.',
        },
        { status: 401 },
      );
    }

    await registrarIntentoOtp(otp.id, otp.intentos, true);

    const student = await estudiantePorDocumento<{ id: string } & Record<string, string>>(
      documento,
      `id, ${COLUMNAS_CREDENCIALES}`,
    );
    if (!student) throw new Error('Estudiante no encontrado');

    const { id, ...credenciales } = student;
    await marcarIngreso(id);
    const ubicacion = getUbicacion(req);
    await insertarLog({
      studentId: id,
      accion: 'consulta_credenciales',
      ip: getClientIp(req),
      ciudad: ubicacion.ciudad,
      region: ubicacion.region,
      pais: ubicacion.pais,
      userAgent: getUserAgent(req),
    });

    await createStudentSession(id);
    return NextResponse.json({ student: credenciales });
  } catch (error) {
    console.error('[verify-otp]', error);
    return NextResponse.json({ error: 'No pudimos validar el código.' }, { status: 500 });
  }
}
