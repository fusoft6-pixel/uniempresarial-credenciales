// Carga un Excel de admitidos directo a MySQL (misma validación que el panel TI).
// Uso: npm run cargar -- pruebas/admitidos-prueba.xlsx
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseExcel } from '../lib/excel';
import { crearLote, documentosExistentes, upsertEstudiantes } from '../lib/repo';

async function main() {
  const ruta = process.argv[2];
  if (!ruta) throw new Error('Indica el archivo: npm run cargar -- ruta/al/archivo.xlsx');

  const buf = readFileSync(ruta);
  const r = parseExcel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  const conError = r.filas.filter((f) => f.errores.length);
  conError.forEach((f) => console.warn(`  fila ${f.fila}: ${f.errores.join(' · ')}`));
  if (!r.validas.length) throw new Error('No hay filas válidas.');

  const ya = await documentosExistentes(r.validas.map((v) => v.documento_identidad));
  const loteId = await crearLote({
    nombreArchivo: basename(ruta),
    totalFilas: r.filas.length,
    insertados: r.validas.filter((v) => !ya.has(v.documento_identidad)).length,
    actualizados: r.validas.filter((v) => ya.has(v.documento_identidad)).length,
    cargadoPor: 'script cargar-excel',
  });

  const n = await upsertEstudiantes(r.validas.map((v) => ({ ...v, lote_id: loteId })));
  console.log(`✓ ${n} estudiantes cargados (${conError.length} filas con error omitidas). Lote ${loteId}`);
}

main().catch((e) => {
  console.error('✗', e.message ?? e);
  process.exit(1);
});
