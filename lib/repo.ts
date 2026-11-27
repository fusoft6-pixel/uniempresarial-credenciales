import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import { execute, placeholders, query, queryOne, withTransaction } from './db';
import type { StudentInput } from './excel';
import { sanitizeSearch } from './utils';
import type { AccessLog, ResumenBienestar, StudentCredenciales, StudentTrazabilidad, UploadBatch } from './types';

const CHUNK = 500;

export const COLUMNAS_TRAZABILIDAD = `id, fecha_registro, documento_identidad, nombre_completo, programa_academico, modalidad, correo_personal, correo_institucional, usuario_glpi, firma_recibido, estado_correo, fecha_envio_correo, fecha_ultimo_recordatorio, cantidad_recordatorios, ultimo_error_correo, ha_ingresado, fecha_primer_ingreso, fecha_ultimo_ingreso, ha_cambiado_password, lote_id, created_at, updated_at`;

export const COLUMNAS_DESTINATARIO =
  'id, nombre_completo, correo_personal, estado_correo, cantidad_recordatorios, fecha_envio_correo';

export const COLUMNAS_CREDENCIALES =
  'documento_identidad, nombre_completo, programa_academico, modalidad, correo_institucional, usuario_glpi, password_inicial';

const ORDENES = new Set([
  'nombre_completo',
  'documento_identidad',
  'fecha_primer_ingreso',
  'fecha_ultimo_ingreso',
  'created_at',
]);

export interface Destinatario {
  id: string;
  nombre_completo: string;
  correo_personal: string;
  estado_correo: string;
  cantidad_recordatorios: number;
  fecha_envio_correo: string | null;
}

export interface OtpVigente {
  id: string;
  codigo_hash: string;
  intentos: number;
}

export interface LogInput {
  studentId: string;
  accion: string;
  ip?: string | null;
  userAgent?: string | null;
  detalle?: string | null;
  ciudad?: string | null;
  region?: string | null;
  pais?: string | null;
}

function usuarioGlpi(correo: string): string {
  return correo.split('@')[0] ?? correo;
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const row = await queryOne<{ n: number | string }>(sql, params);
  return Number(row?.n ?? 0);
}

export async function pingDb(): Promise<void> {
  await queryOne('SELECT 1 AS ok');
}

export async function contarOtpPorIp(ip: string, desde: Date): Promise<number> {
  return count('SELECT COUNT(*) AS n FROM otp_verifications WHERE ip_address = ? AND created_at >= ?', [ip, desde]);
}

export async function contarOtpPorDocumento(documento: string, desde: Date): Promise<number> {
  return count(
    'SELECT COUNT(*) AS n FROM otp_verifications WHERE documento_identidad = ? AND created_at >= ?',
    [documento, desde],
  );
}

export async function estudiantePorDocumento<T>(documento: string, columnas: string): Promise<T | null> {
  return queryOne<T>(`SELECT ${columnas} FROM students_credentials WHERE documento_identidad = ?`, [documento]);
}

export async function credencialesPorId(id: string): Promise<(StudentCredenciales & { id: string }) | null> {
  return queryOne(`SELECT id, ${COLUMNAS_CREDENCIALES} FROM students_credentials WHERE id = ?`, [id]);
}

export async function invalidarOtps(documento: string): Promise<void> {
  await execute(
    'UPDATE otp_verifications SET usado = 1 WHERE documento_identidad = ? AND usado = 0',
    [documento],
  );
}

export async function insertarOtp(documento: string, codigoHash: string, ip: string, expira: Date): Promise<void> {
  await execute(
    `INSERT INTO otp_verifications (id, documento_identidad, codigo_hash, ip_address, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [randomUUID(), documento, codigoHash, ip, expira],
  );
}

export async function otpVigente(documento: string): Promise<OtpVigente | null> {
  const row = await queryOne<OtpVigente>(
    `SELECT id, codigo_hash, intentos
     FROM otp_verifications
     WHERE documento_identidad = ? AND usado = 0 AND expires_at > UTC_TIMESTAMP(3)
     ORDER BY created_at DESC
     LIMIT 1`,
    [documento],
  );
  if (!row) return null;
  return { ...row, intentos: Number(row.intentos) };
}

export async function registrarIntentoOtp(id: string, intentos: number, usado: boolean): Promise<void> {
  await execute('UPDATE otp_verifications SET intentos = ?, usado = ? WHERE id = ?', [intentos, usado ? 1 : 0, id]);
}

export async function marcarIngreso(id: string): Promise<void> {
  await execute(
    `UPDATE students_credentials
     SET ha_ingresado = 1,
         fecha_primer_ingreso = COALESCE(fecha_primer_ingreso, UTC_TIMESTAMP(3)),
         fecha_ultimo_ingreso = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [id],
  );
}

export async function insertarLog(log: LogInput): Promise<void> {
  await execute(
    `INSERT INTO access_logs (id, student_id, accion, ip_address, user_agent, detalle, ciudad, region, pais)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      log.studentId,
      log.accion,
      log.ip ?? null,
      log.userAgent ?? null,
      log.detalle ?? null,
      log.ciudad ?? null,
      log.region ?? null,
      log.pais ?? null,
    ],
  );
}

export async function contarCambiosPassword(studentId: string, desde: Date): Promise<number> {
  return count(
    `SELECT COUNT(*) AS n FROM access_logs
     WHERE student_id = ? AND accion = 'cambio_password' AND created_at >= ?`,
    [studentId, desde],
  );
}

export async function guardarPasswordNueva(id: string, password: string): Promise<void> {
  await execute(
    'UPDATE students_credentials SET password_inicial = ?, ha_cambiado_password = 1 WHERE id = ?',
    [password, id],
  );
}

export async function marcarCorreoEnviado(studentId: string, esRecordatorio: boolean): Promise<void> {
  if (esRecordatorio) {
    await execute(
      `UPDATE students_credentials
       SET estado_correo = 'recordatorio_enviado',
           fecha_ultimo_recordatorio = UTC_TIMESTAMP(3),
           cantidad_recordatorios = cantidad_recordatorios + 1,
           fecha_envio_correo = COALESCE(fecha_envio_correo, UTC_TIMESTAMP(3)),
           ultimo_error_correo = NULL
       WHERE id = ?`,
      [studentId],
    );
    return;
  }
  await execute(
    `UPDATE students_credentials
     SET estado_correo = 'enviado', fecha_envio_correo = UTC_TIMESTAMP(3), ultimo_error_correo = NULL
     WHERE id = ?`,
    [studentId],
  );
}

export async function marcarCorreoError(studentId: string, mensaje: string): Promise<void> {
  await execute(
    `UPDATE students_credentials SET estado_correo = 'error', ultimo_error_correo = ? WHERE id = ?`,
    [mensaje.slice(0, 500), studentId],
  );
}

export async function candidatosRecordatorio(horas: number, maximo: number, limite: number): Promise<Destinatario[]> {
  const desde = new Date(Date.now() - horas * 3600_000);
  const rows = await query<Destinatario>(
    `SELECT ${COLUMNAS_DESTINATARIO}
     FROM students_credentials
     WHERE ha_ingresado = 0
       AND estado_correo IN ('enviado', 'recordatorio_enviado')
       AND cantidad_recordatorios < ?
       AND (
         fecha_ultimo_recordatorio < ?
         OR (fecha_ultimo_recordatorio IS NULL AND fecha_envio_correo < ?)
       )
     ORDER BY fecha_envio_correo ASC
     LIMIT ?`,
    [maximo, desde, desde, limite],
  );
  return rows.map((row) => ({ ...row, cantidad_recordatorios: Number(row.cantidad_recordatorios) }));
}

export async function tandaBienvenida(estados: string[], limite: number): Promise<Destinatario[]> {
  const rows = await query<Destinatario>(
    `SELECT ${COLUMNAS_DESTINATARIO}
     FROM students_credentials
     WHERE estado_correo IN (${placeholders(estados.length)})
       AND fecha_envio_correo IS NULL
     ORDER BY created_at ASC
     LIMIT ?`,
    [...estados, limite],
  );
  return rows.map((row) => ({ ...row, cantidad_recordatorios: Number(row.cantidad_recordatorios) }));
}

export async function contarPendientesEnvio(): Promise<number> {
  return count(`SELECT COUNT(*) AS n FROM students_credentials WHERE estado_correo = 'pendiente'`);
}

export async function destinatarioPorId(id: string): Promise<Destinatario | null> {
  const row = await queryOne<Destinatario>(
    `SELECT ${COLUMNAS_DESTINATARIO} FROM students_credentials WHERE id = ?`,
    [id],
  );
  if (!row) return null;
  return { ...row, cantidad_recordatorios: Number(row.cantidad_recordatorios) };
}

function filtros(params: URLSearchParams): { where: string; values: unknown[] } {
  const clauses: string[] = [];
  const values: unknown[] = [];
  const q = sanitizeSearch(params.get('q') || '');
  if (q) {
    clauses.push(
      '(documento_identidad LIKE ? OR nombre_completo LIKE ? OR correo_institucional LIKE ? OR correo_personal LIKE ?)',
    );
    const like = `%${q}%`;
    values.push(like, like, like, like);
  }
  const programa = params.get('programa');
  if (programa) {
    clauses.push('programa_academico = ?');
    values.push(programa);
  }
  const modalidad = params.get('modalidad');
  if (modalidad) {
    clauses.push('modalidad = ?');
    values.push(modalidad);
  }
  const ingreso = params.get('ingreso');
  if (ingreso === 'si') clauses.push('ha_ingresado = 1');
  if (ingreso === 'no') clauses.push('ha_ingresado = 0');
  const estado = params.get('estado');
  if (estado) {
    clauses.push('estado_correo = ?');
    values.push(estado);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export async function listarTrazabilidad(
  params: URLSearchParams,
  opts: { orden?: string; dir?: 'asc' | 'desc'; limit: number; offset: number; count?: boolean },
): Promise<{ rows: StudentTrazabilidad[]; total?: number }> {
  const { where, values } = filtros(params);
  const orden = opts.orden && ORDENES.has(opts.orden) ? opts.orden : 'created_at';
  const dir = opts.dir === 'asc' ? 'ASC' : 'DESC';
  const rows = await query<StudentTrazabilidad>(
    `SELECT ${COLUMNAS_TRAZABILIDAD}
     FROM students_credentials
     ${where}
     ORDER BY ${orden} IS NULL, ${orden} ${dir}
     LIMIT ? OFFSET ?`,
    [...values, opts.limit, opts.offset],
  );
  if (!opts.count) return { rows };
  const total = await count(`SELECT COUNT(*) AS n FROM students_credentials ${where}`, values);
  return { rows, total };
}

export async function resumenBienestar(): Promise<ResumenBienestar> {
  const row = await queryOne<{
    total: number | string;
    enviados: number | string | null;
    pendientes_envio: number | string | null;
    errores: number | string | null;
    ingresaron: number | string | null;
    sin_ingresar: number | string | null;
  }>(
    `SELECT
       COUNT(*) AS total,
       SUM(estado_correo IN ('enviado', 'recordatorio_enviado')) AS enviados,
       SUM(estado_correo = 'pendiente') AS pendientes_envio,
       SUM(estado_correo = 'error') AS errores,
       SUM(ha_ingresado = 1) AS ingresaron,
       SUM(ha_ingresado = 0) AS sin_ingresar
     FROM students_credentials`,
  );
  const programas = await query<{ programa_academico: string }>(
    'SELECT DISTINCT programa_academico FROM students_credentials ORDER BY programa_academico',
  );
  const modalidades = await query<{ modalidad: string }>(
    `SELECT DISTINCT modalidad FROM students_credentials
     WHERE modalidad IS NOT NULL AND modalidad <> ''
     ORDER BY modalidad`,
  );
  const n = (value: number | string | null | undefined) => Number(value ?? 0);
  return {
    total: n(row?.total),
    enviados: n(row?.enviados),
    pendientes_envio: n(row?.pendientes_envio),
    errores: n(row?.errores),
    ingresaron: n(row?.ingresaron),
    sin_ingresar: n(row?.sin_ingresar),
    programas: programas.map((p) => p.programa_academico),
    modalidades: modalidades.map((m) => m.modalidad),
  };
}

export async function trazabilidadPorId(id: string): Promise<StudentTrazabilidad | null> {
  return queryOne(`SELECT ${COLUMNAS_TRAZABILIDAD} FROM students_credentials WHERE id = ?`, [id]);
}

export async function listarLogs(studentId: string, limite: number): Promise<AccessLog[]> {
  return query(
    `SELECT id, accion, ciudad, region, pais, user_agent, detalle, created_at
     FROM access_logs
     WHERE student_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
    [studentId, limite],
  );
}

export async function documentosExistentes(documentos: string[]): Promise<Set<string>> {
  const set = new Set<string>();
  for (let i = 0; i < documentos.length; i += CHUNK) {
    const slice = documentos.slice(i, i + CHUNK);
    if (!slice.length) continue;
    const rows = await query<{ documento_identidad: string }>(
      `SELECT documento_identidad FROM students_credentials WHERE documento_identidad IN (${placeholders(slice.length)})`,
      slice,
    );
    rows.forEach((row) => set.add(row.documento_identidad));
  }
  return set;
}

export async function duenosPorCorreo(correos: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let i = 0; i < correos.length; i += CHUNK) {
    const slice = correos.slice(i, i + CHUNK);
    if (!slice.length) continue;
    const rows = await query<{ documento_identidad: string; correo_institucional: string }>(
      `SELECT documento_identidad, correo_institucional FROM students_credentials
       WHERE correo_institucional IN (${placeholders(slice.length)})`,
      slice,
    );
    rows.forEach((row) => map.set(row.correo_institucional, row.documento_identidad));
  }
  return map;
}

export async function duenoDeCorreo(correo: string): Promise<string | null> {
  const row = await queryOne<{ documento_identidad: string }>(
    'SELECT documento_identidad FROM students_credentials WHERE correo_institucional = ?',
    [correo],
  );
  return row?.documento_identidad ?? null;
}

export async function crearLote(input: {
  nombreArchivo: string;
  totalFilas: number;
  insertados: number;
  actualizados: number;
  cargadoPor: string;
}): Promise<string> {
  const id = randomUUID();
  await execute(
    `INSERT INTO upload_batches (id, nombre_archivo, total_filas, insertados, actualizados, cargado_por)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, input.nombreArchivo, input.totalFilas, input.insertados, input.actualizados, input.cargadoPor],
  );
  return id;
}

async function upsertChunk(conn: PoolConnection, rows: (StudentInput & { lote_id: string | null })[]): Promise<void> {
  const sql = `INSERT INTO students_credentials (
      id, documento_identidad, nombre_completo, programa_academico, modalidad,
      correo_personal, correo_institucional, usuario_glpi, password_inicial,
      fecha_registro, firma_recibido, lote_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AS nuevo
    ON DUPLICATE KEY UPDATE
      nombre_completo = nuevo.nombre_completo,
      programa_academico = nuevo.programa_academico,
      modalidad = nuevo.modalidad,
      correo_personal = nuevo.correo_personal,
      correo_institucional = nuevo.correo_institucional,
      usuario_glpi = nuevo.usuario_glpi,
      password_inicial = nuevo.password_inicial,
      fecha_registro = COALESCE(nuevo.fecha_registro, students_credentials.fecha_registro),
      firma_recibido = COALESCE(nuevo.firma_recibido, students_credentials.firma_recibido),
      lote_id = COALESCE(nuevo.lote_id, students_credentials.lote_id)`;

  for (const row of rows) {
    await conn.query(sql, [
      randomUUID(),
      row.documento_identidad,
      row.nombre_completo,
      row.programa_academico,
      row.modalidad,
      row.correo_personal,
      row.correo_institucional,
      usuarioGlpi(row.correo_institucional),
      row.password_inicial,
      row.fecha_registro ?? null,
      row.firma_recibido ?? null,
      row.lote_id,
    ]);
  }
}

export async function upsertEstudiantes(rows: (StudentInput & { lote_id: string | null })[]): Promise<number> {
  let procesados = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    await withTransaction(async (conn) => {
      await upsertChunk(conn, slice);
    });
    procesados += slice.length;
  }
  return procesados;
}

export async function fichaPorDocumento(documento: string) {
  return queryOne<{
    fecha_registro: string | null;
    documento_identidad: string;
    nombre_completo: string;
    programa_academico: string;
    modalidad: string;
    correo_personal: string;
    correo_institucional: string;
    usuario_glpi: string;
    password_inicial: string;
    firma_recibido: string | null;
    estado_correo: string;
    ha_ingresado: boolean;
  }>(
    `SELECT fecha_registro, documento_identidad, nombre_completo, programa_academico, modalidad,
            correo_personal, correo_institucional, usuario_glpi, password_inicial, firma_recibido,
            estado_correo, ha_ingresado
     FROM students_credentials WHERE documento_identidad = ?`,
    [documento],
  );
}

export async function estudianteGuardado(documento: string) {
  return queryOne<{ documento_identidad: string; nombre_completo: string; usuario_glpi: string }>(
    'SELECT documento_identidad, nombre_completo, usuario_glpi FROM students_credentials WHERE documento_identidad = ?',
    [documento],
  );
}

export async function listarLotes(): Promise<UploadBatch[]> {
  return query(
    `SELECT id, nombre_archivo, total_filas, insertados, actualizados, cargado_por, created_at
     FROM upload_batches
     ORDER BY created_at DESC
     LIMIT 25`,
  );
}
