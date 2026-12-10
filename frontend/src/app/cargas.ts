import { ComparacionCarga, num, ReporteCarga } from './modelos';

/** Textos y comprobaciones de la carga de datos. Sin Angular, para probarlos solos. */
export const MAX_MB = 20;
const EXTENSIONES = ['.xlsx', '.csv', '.geojson', '.json', '.zip'];

export const NOMBRE_TABLA: Record<string, string> = {
  inmuebles: 'Inmuebles', hogares: 'Hogares', eventos_historicos: 'Eventos históricos', estaciones_lluvia: 'Estaciones de lluvia',
  lluvia_horaria_sep2026: 'Lluvia por hora', costos_referencia: 'Costos de referencia', zonas_amenaza: 'Zonas de amenaza',
};

export function revisarSeleccion(archivos: { name: string; size: number }[]): string[] {
  const p = archivos.filter((a) => !EXTENSIONES.some((x) => a.name.toLowerCase().endsWith(x)))
    .map((a) => `${a.name}: este tipo de archivo no se puede leer.${a.name.toLowerCase().endsWith('.xls') ? ' Ábrelo en Excel y guárdalo como .xlsx.' : ''}`);
  p.push(...archivos.filter((a) => !a.size).map((a) => `${a.name}: está vacío.`));
  if (archivos.reduce((s, a) => s + a.size, 0) > MAX_MB * 1024 * 1024) p.push(`Los archivos suman más de ${MAX_MB} MB.`);
  return p;
}

/** Solo lo que pasó: una corrección con cero casos no se menciona. */
export function correcciones(r: ReporteCarga): string[] {
  const nuevas = new Set(r.carga.archivos.map((a) => a.tabla));
  const lista = Object.entries(r.tablas).filter(([t, v]) => nuevas.has(t) && v.duplicados_eliminados)
    .map(([t, v]) => `${num(v.duplicados_eliminados)} ${v.duplicados_eliminados === 1 ? 'registro repetido eliminado' : 'registros repetidos eliminados'} en ${NOMBRE_TABLA[t].toLowerCase()}`);
  if (nuevas.has('inmuebles')) {
    const l = r.limpieza_inmuebles;
    const casos: [string, string][] = [
      ['coordenadas_invertidas_corregidas', 'con la latitud y la longitud invertidas: se corrigieron'],
      ['barrios_normalizados', 'con el nombre del barrio unificado'],
      ['estado_estructural_sin_dato', 'sin estado estructural: quedan como «Sin dato»'],
      ['material_predominante_sin_dato', 'sin material: quedan como «Sin dato»'],
      ['sin_visita_tecnica', 'sin visita técnica, por verificar'],
      ['construcciones_nuevas_2026', 'de construcción en 2026, por verificar'],
    ];
    lista.push(...casos.filter(([k]) => l[k]).map(([k, t]) => `${num(l[k])} ${l[k] === 1 ? 'inmueble' : 'inmuebles'} ${t}`));
  }
  return [...lista, ...r.carga.ajustes];
}

export function cambios(c: ComparacionCarga) {
  const filas: [string, keyof ComparacionCarga['antes']][] = [['Inmuebles', 'inmuebles'], ['Inmuebles críticos', 'criticos'], ['Hogares', 'hogares'],
    ['Personas', 'personas'], ['Barrios', 'barrios'], ['Zonas de amenaza', 'zonas']];
  return filas.map(([nombre, k]) => ({ nombre, antes: c.antes[k], despues: c.despues[k] }));
}
