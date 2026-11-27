import { NextResponse } from 'next/server';
import { getOtpEmailHtml, sendMail } from '@/lib/mailer';
import {
  contarOtpPorDocumento,
  contarOtpPorIp,
  estudiantePorDocumento,
  insertarOtp,
  invalidarOtps,
} from '@/lib/repo';
import { generateOtp, getClientIp, hashOtp, maskEmail, normalizeDocumento } from '@/lib/utils';

const OTP_MINUTOS = 10;
const VENTANA_MIN = 15;
const MAX_POR_DOCUMENTO = 3;
const MAX_POR_IP = 10;

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { documento_identidad?: unknown };
    const documento = normalizeDocumento(body.documento_identidad);
    if (!/^[A-Za-z0-9]{4,30}$/.test(documento)) {
      return NextResponse.json({ error: 'Ingresa un número de documento válido.' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const desde = new Date(Date.now() - VENTANA_MIN * 60_000);

    const porIp = await contarOtpPorIp(ip, desde);
    if (porIp >= MAX_POR_IP) {
      return NextResponse.json(
        { error: `Demasiadas solicitudes desde tu conexión. Intenta de nuevo en ${VENTANA_MIN} minutos.` },
        { status: 429 },
      );
    }

    const student = await estudiantePorDocumento<{
      documento_identidad: string;
      nombre_completo: string;
      correo_personal: string;
    }>(documento, 'documento_identidad, nombre_completo, correo_personal');

    if (!student) {
      return NextResponse.json(
        {
          error:
            'No se encontraron credenciales para este documento. Si eres admitido(a), escribe a bienestar@uniempresarial.edu.co.',
        },
        { status: 404 },
      );
    }

    const porDoc = await contarOtpPorDocumento(documento, desde);
    if (porDoc >= MAX_POR_DOCUMENTO) {
      return NextResponse.json(
        {
          error: `Ya solicitaste ${MAX_POR_DOCUMENTO} códigos recientemente. Revisa tu bandeja de entrada y spam, o intenta en ${VENTANA_MIN} minutos.`,
        },
        { status: 429 },
      );
    }

    await invalidarOtps(documento);

    const codigo = generateOtp();
    await insertarOtp(documento, hashOtp(documento, codigo), ip, new Date(Date.now() + OTP_MINUTOS * 60_000));

    await sendMail(
      student.correo_personal,
      'Código de verificación - Credenciales Uniempresarial',
      getOtpEmailHtml(student.nombre_completo, codigo, OTP_MINUTOS),
    );

    return NextResponse.json({
      message: 'Código enviado',
      maskedEmail: maskEmail(student.correo_personal),
      expiraEnMinutos: OTP_MINUTOS,
    });
  } catch (error) {
    console.error('[request-otp]', error);
    return NextResponse.json(
      { error: 'No pudimos enviar el código en este momento. Intenta de nuevo en unos minutos.' },
      { status: 500 },
    );
  }
}
