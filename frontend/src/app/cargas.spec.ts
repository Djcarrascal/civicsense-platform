import { describe, expect, it } from 'vitest';
import { cambios, correcciones, revisarSeleccion } from './cargas';
import { ReporteCarga } from './modelos';

const reporte = (tablas: string[]) => ({
  tablas: { inmuebles: { filas_antes: 915, filas_despues: 910, duplicados_eliminados: 5 }, hogares: { filas_antes: 2, filas_despues: 1, duplicados_eliminados: 1 } },
  limpieza_inmuebles: { coordenadas_invertidas_corregidas: 3, barrios_normalizados: 0, sin_visita_tecnica: 1 },
  carga: { archivos: tablas.map((tabla) => ({ nombre: 'x', tabla })), conservadas: [], ajustes: ['2 fechas'] },
}) as unknown as ReporteCarga;

describe('carga de datos', () => {
  it('rechaza tipos que no se leen, vacíos y exceso de tamaño', () => {
    expect(revisarSeleccion([{ name: 'Base.XLSX', size: 10 }, { name: 'zonas.geojson', size: 10 }])).toEqual([]);
    expect(revisarSeleccion([{ name: 'viejo.xls', size: 1 }])[0]).toContain('guárdalo como .xlsx');
    expect(revisarSeleccion([{ name: 'a.csv', size: 0 }, { name: 'b.csv', size: 21 * 1024 * 1024 }])).toHaveLength(2);
  });
  it('cuenta solo las correcciones de las tablas subidas y omite los ceros', () => {
    expect(correcciones(reporte(['hogares']))).toEqual(['1 registro repetido eliminado en hogares', '2 fechas']);
    const todo = correcciones(reporte(['inmuebles']));
    expect(todo).toHaveLength(4);
    expect(todo[2]).toBe('1 inmueble sin visita técnica, por verificar');
  });
  it('compara antes y después', () => {
    const foto = { inmuebles: 1, hogares: 2, personas: 3, criticos: 4, zonas: 5, barrios: 6 };
    expect(cambios({ antes: foto, despues: { ...foto, criticos: 9 }, intervencionesSinZona: 0 }).find((x) => x.nombre === 'Inmuebles críticos')).toEqual({ nombre: 'Inmuebles críticos', antes: 4, despues: 9 });
  });
});
