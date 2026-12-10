import type { Feature, FeatureCollection, LineString, MultiPolygon, Point, Polygon } from 'geojson';

export type Nivel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
export type Factor = 'AMENAZA' | 'VULNERABILIDAD_FISICA' | 'VULNERABILIDAD_SOCIAL' | 'EXPOSICION';
export type Medida = 'MITIGAR' | 'REUBICAR' | 'VIGILAR' | 'COMUNICAR';
export type TipoAmenaza = 'inundacion' | 'deslizamiento' | 'incendio_forestal';
export type TipoZona = 'AMENAZA' | 'INTERVENCION' | 'SEGUIMIENTO';
export type Prioridad = 'ALTA' | 'MEDIA' | 'BAJA';
export type EstadoIntervencion = 'PROPUESTA' | 'APROBADA' | 'EN_EJECUCION' | 'TERMINADA' | 'DESCARTADA';
export type Poligono = Polygon | MultiPolygon;

export interface PropInmueble { barrio: string; localidad: string; puntaje: number; nivel: Nivel; amenazas: TipoAmenaza[]; zonas: string[]; personas: number; calidad: string }
export type Inmueble = Feature<Point, PropInmueble>;
export interface PropAmenaza { idZona: string; nombre: string; tipoAmenaza: TipoAmenaza; localidad: string; elemento: 'poligono' | 'cauce'; nivelAmenaza: 'alta' | 'media' | null; fuente: string }
export type Amenazas = FeatureCollection<Poligono | LineString, PropAmenaza>;
export interface PropZona { nombre: string; descripcion: string | null; tipo: TipoZona; tipoAmenaza: TipoAmenaza | null; prioridad: Prioridad | null; fuente: string; creadoPor: string; creadoEn: string; actualizadoEn: string }
export type Zona = Feature<MultiPolygon, PropZona> & { id: number };
export interface DatosZona { nombre: string; descripcion: string | null; tipo: TipoZona; tipoAmenaza: TipoAmenaza | null; prioridad: Prioridad | null; fuente: string | null; geometria: Poligono }

export interface GrupoMedida { medida: Medida; inmuebles: number; hogares: number; personas: number; costoCop: number; regla: string }
export interface Meta { criticosAntes: number; criticosDespues: number; criticosQueBajan: number; personasQueBajan: number; promedioAntes: number; promedioDespues: number }
export interface Resumen {
  inmuebles: number; hogares: number; personas: number; porNivel: Record<Nivel, { inmuebles: number; personas: number }>;
  riesgoPromedio: number; riesgoMaximo: number; criticos: number; vulnerablesCritico: { menores5: number; adultosMayores: number; discapacidad: number };
  vulnerablesAltoCritico: number; aportePromedio: Partial<Record<Factor, number>>; informacion: { sinVisita: number; datosFaltantes: number; construccionesNuevas: number };
  medidaPrincipal: Medida | null; reglaPrincipal: string; queHacer: string | null; medidas: GrupoMedida[]; costoTotalCop: number | null; meta: Meta;
}
export interface CruceAmenaza { idZona: string; nombre: string; tipoAmenaza: TipoAmenaza; nivelAmenaza: string; areaHa: number }
export interface Analisis { areaHa: number; amenazas: CruceAmenaza[]; resumen: Resumen }
export interface Escenario { nombre: string; inmueblesIntervenidos: number; criticosAntes: number; criticosDespues: number; promedioAntes: number; promedioDespues: number; reduccionPromedio: number; costoCop: number; inmueblesQueBajan: number; personasQueBajan: number }
export interface Escenarios { supuestos: string[]; escenarios: Escenario[] }
export interface ZonaAmenaza { id: string; nombre: string; tipoAmenaza: TipoAmenaza; localidad: string; umbralLluviaMmH: number | null; areaHa: number }
export interface PuestoPlan { orden: number; indice: number; zona: { zona: ZonaAmenaza; resumen: Resumen } }
export interface Plan { formulaPrioridad: string; supuestos: string[]; consolidado: Resumen; zonas: PuestoPlan[] }
export interface PuestoZona { orden: number; indice: number; zona: { id: number; nombre: string; tipo: TipoZona; prioridad: Prioridad | null; resumen: Resumen } }
export interface ZonaPublica { id: string; nombre: string; tipoAmenaza: TipoAmenaza; localidad: string; orden: number; medidaPrincipal: Medida | null; nivelRiesgo: Nivel | null }

export interface BarrioPublico { barrio: string; localidad: string; inmuebles: number | null; personas: number | null; enRiesgoAlto: number | null; zonas: string[] }

export interface Evaluacion {
  idZona: string; zona: string; tipoAmenaza: TipoAmenaza; nivelAmenaza: string; puntaje: number; nivel: Nivel; metodologia: string;
  factores: { amenaza: number; vulnerabilidadFisica: number; vulnerabilidadSocial: number; exposicion: number };
  detalle: { aportes: Record<Factor, number>; dominante: Factor; variables: { factor: Factor; variable: string; valor: string; puntos: number }[] };
}
export interface Ficha {
  inmueble: { id: string; barrio: string; localidad: string; uso: string; ocupacion: string; material: string; estado: string; anioConstruccion: number | null; ultimaVisita: string | null; hogares: number; personas: number; evaluaciones: Evaluacion[] };
  principal: Evaluacion; calidad: string; advertencias: string[]; propuesta: { medida: Medida; regla: string; puntajeDespues: number };
}
export interface Prioritario { posicion: number; id: string; barrio: string; localidad: string; puntaje: number; nivel: Nivel; tipoAmenaza: TipoAmenaza; idZona: string; personas: number; vulnerables: number; factorDominante: Factor; medida: Medida; calidad: string }
export interface Intervencion { id: number; zonaId: number | null; idZonaAmenaza: string | null; medida: Medida; justificacion: string; prioridad: Prioridad; costoEstimadoCop: number | null; estado: EstadoIntervencion; creadoPor: string; creadoEn: string }
export interface RespuestaIa { origen: 'QVAC' | 'RESPALDO_DETERMINISTA' | 'ORIENTACION'; texto: string; modelo: string | null; motivo: string | null; hechos: string[]; tema?: string | null }
export interface EstadoIa { disponible: boolean; modelo: string | null; detalle: string }
export interface AlertaLluvia { idZona: string; zona: string; umbralMmH: number; estacion: string; maximoMmH: number; momento: string; horasSobreUmbral: number; supera: boolean }
export interface Calidad { generado_utc: string; origen_datos: string; tablas: Record<string, { filas_antes: number; filas_despues: number; duplicados_eliminados: number }>; limpieza_inmuebles: Record<string, number>; validaciones: Record<string, boolean>; advertencias?: string[] }
export interface ReporteCarga extends Calidad { advertencias: string[]; carga: { archivos: { nombre: string; tabla: string }[]; conservadas: string[]; ajustes: string[] } }
export interface FotoCarga { inmuebles: number; hogares: number; personas: number; criticos: number; zonas: number; barrios: number }
export interface ComparacionCarga { antes: FotoCarga; despues: FotoCarga; intervencionesSinZona: number }
export interface PreviaCarga { id: number; origenDatos: string; reporte: ReporteCarga; comparacion: ComparacionCarga }
export interface RegistroCarga { id: number; estado: 'VIGENTE' | 'REEMPLAZADA'; archivos: { nombre: string; tabla: string }[]; origenDatos: string; creadoPor: string; creadoEn: string; aplicadoEn: string }
export type PropEvento = { fecha: string; tipoAmenaza: TipoAmenaza; idZona: string; viviendasAfectadas: number; personasAfectadas: number };

export const NIVELES: readonly Nivel[] = ['CRITICO', 'ALTO', 'MEDIO', 'BAJO'];
export const FACTORES: readonly Factor[] = ['AMENAZA', 'VULNERABILIDAD_FISICA', 'VULNERABILIDAD_SOCIAL', 'EXPOSICION'];
export const COLOR_NIVEL: Record<Nivel, string> = { CRITICO: '#a62946', ALTO: '#da6830', MEDIO: '#e5ae33', BAJO: '#2f805d' };
export const COLOR_AMENAZA: Record<TipoAmenaza, string> = { inundacion: '#217b9f', deslizamiento: '#8b5437', incendio_forestal: '#933c76' };
export const TEXTO: Record<string, string> = {
  CRITICO: 'Crítico', ALTO: 'Alto', MEDIO: 'Medio', BAJO: 'Bajo',
  inundacion: 'Inundación', deslizamiento: 'Deslizamiento', incendio_forestal: 'Incendio de cobertura vegetal',
  AMENAZA: 'Amenaza', VULNERABILIDAD_FISICA: 'Vulnerabilidad física', VULNERABILIDAD_SOCIAL: 'Vulnerabilidad social', EXPOSICION: 'Exposición',
  MITIGAR: 'Mitigar', REUBICAR: 'Reubicar', VIGILAR: 'Vigilar', COMUNICAR: 'Comunicar',
  INTERVENCION: 'Intervención', SEGUIMIENTO: 'Seguimiento', ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja', alta: 'alta', media: 'media', baja: 'baja',
  PROPUESTA: 'Propuesta', APROBADA: 'Aprobada', EN_EJECUCION: 'En ejecución', TERMINADA: 'Terminada', DESCARTADA: 'Descartada',
  SUFICIENTE: 'Suficiente', PARCIAL: 'Parcial', INSUFICIENTE: 'Insuficiente',
};
export const texto = (k: string | null | undefined) => (k ? (TEXTO[k] ?? k) : 'Sin dato');
const entero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
export const num = (n: number | null | undefined) => (n == null ? 'Sin dato' : entero.format(n));
export const millones = (cop: number | null | undefined) => (cop == null ? 'Sin estimar' : `$ ${entero.format(Math.round(cop / 100_000) / 10)} millones`);
