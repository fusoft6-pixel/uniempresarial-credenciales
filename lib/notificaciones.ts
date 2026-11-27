import 'server-only';
import { ASUNTO_BIENVENIDA, ASUNTO_RECORDATORIO, getWelcomeEmailHtml, sendMail } from './mailer';
import { insertarLog, marcarCorreoEnviado, marcarCorreoError, type Destinatario } from './repo';
import { appUrl, errorMessage } from './utils';

export type { Destinatario };

export interface ResultadoEnvio {
  id: string;
  ok: boolean;
  error?: string;
}

/**
 * Envía el correo de bienvenida o un recordatorio y deja la trazabilidad
 * (estado, fechas, contador y registro en access_logs).
 */
export async function enviarCorreoEstudiante(
  student: Destinatario,
  tipo: 'bienvenida' | 'recordatorio',
  origen: string,
): Promise<ResultadoEnvio> {
  const esRecordatorio = tipo === 'recordatorio';

  try {
    await sendMail(
      student.correo_personal,
      esRecordatorio ? ASUNTO_RECORDATORIO : ASUNTO_BIENVENIDA,
      getWelcomeEmailHtml(student.nombre_completo, appUrl(), esRecordatorio),
    );

    await marcarCorreoEnviado(student.id, esRecordatorio);
    await insertarLog({
      studentId: student.id,
      accion: esRecordatorio ? 'recordatorio' : 'correo_bienvenida',
      detalle: `Enviado a ${student.correo_personal} (${origen})`,
    });
    return { id: student.id, ok: true };
  } catch (error) {
    const msg = errorMessage(error).slice(0, 500);
    await marcarCorreoError(student.id, msg);
    return { id: student.id, ok: false, error: msg };
  }
}
