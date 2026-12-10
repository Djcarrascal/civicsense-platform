import { BARRANQUILLA } from './encuadre-barranquilla';
import { BASES, BASES_MAPA, BaseMapa } from './bases-mapa';
import type { FeatureCollection, GeoJsonObject } from 'geojson';
import {
  FullscreenControl, GeoJSONSource, LngLatBounds, Map as MapLibre, NavigationControl, ScaleControl,
  setWorkerUrl, type ExpressionSpecification, type LayerSpecification,
} from 'maplibre-gl';
import type { Capa, Seleccion } from './estado';
import { COLOR_AMENAZA, COLOR_NIVEL } from './modelos';

export interface Encuadre { centro: [number, number]; zoom: number }
export interface DatosMapa3d {
  amenazas: FeatureCollection | null;
  zonas: FeatureCollection;
  inmuebles: FeatureCollection;
  eventos: FeatureCollection | null;
}

const VACIO: FeatureCollection = { type: 'FeatureCollection', features: [] };
function coloresPor(campo: string, colores: Record<string, string>): ExpressionSpecification {
  const [[valor, color], ...resto] = Object.entries(colores);
  return ['match', ['get', campo], valor, color, ...resto.flat(), '#52647a'];
}
const poligono: ExpressionSpecification = ['==', ['get', 'elemento'], 'poligono'];
const AMENAZA = coloresPor('tipoAmenaza', COLOR_AMENAZA);
const CAPAS = {
  amenazas: ['volumen', 'cauces'], zonas: ['zonas'], inmuebles: ['inmuebles', 'concentracion'], eventos: ['eventos'],
} as const;

const capas: LayerSpecification[] = [
  { id: 'fondo', type: 'background', paint: { 'background-color': '#eae5d8' } },
  { id: 'concentracion', type: 'heatmap', source: 'inmuebles', layout: { visibility: 'none' }, paint: {
    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 11, 14, 18, 36],
    'heatmap-opacity': 0.72,
  } },
  { id: 'cauces', type: 'line', source: 'amenazas', filter: ['==', ['get', 'elemento'], 'cauce'],
    paint: { 'line-color': AMENAZA, 'line-width': 3 } },
  { id: 'zonas', type: 'line', source: 'zonas', paint: { 'line-color': '#102a43', 'line-width': 3, 'line-dasharray': [2, 2] } },
  { id: 'volumen', type: 'fill-extrusion', source: 'amenazas', filter: poligono, paint: {
    'fill-extrusion-color': ['coalesce', ['get', 'colorMapa'], AMENAZA],
    // Altura gráfica para distinguir categorías del sample, sin relación con alturas reales.
    'fill-extrusion-height': ['case', ['==', ['get', 'nivelAmenaza'], 'alta'], 120, 40],
    'fill-extrusion-opacity': 0.45,
  } },
  { id: 'inmuebles', type: 'circle', source: 'inmuebles', paint: {
    'circle-color': coloresPor('nivel', COLOR_NIVEL),
    'circle-radius': ['match', ['get', 'nivel'], 'CRITICO', 6, 'ALTO', 5, 4],
    'circle-stroke-color': '#102a43', 'circle-stroke-width': 1,
  } },
  { id: 'eventos', type: 'circle', source: 'eventos',
    paint: { 'circle-color': '#102a43', 'circle-radius': 4, 'circle-stroke-width': 1, 'circle-stroke-color': '#fff' } },
];

export class Mapa3d {
  private readonly mapa: MapLibre;
  private readonly espera: ReturnType<typeof setTimeout>;
  private readonly tamano: ResizeObserver;

  constructor(lienzo: HTMLElement, encuadre: Encuadre, base: BaseMapa, acciones: {
    listo(): void; error(): void; base(id: BaseMapa, visible: boolean): void; elegir(seleccion: Seleccion): void; fondo(): void;
  }) {
    setWorkerUrl(new URL('/maplibre/maplibre-gl-worker.mjs', location.origin).href);
    this.mapa = new MapLibre({
      container: lienzo, center: encuadre.centro, zoom: encuadre.zoom,
      pitch: 50, bearing: -18, minZoom: BARRANQUILLA.zoomMinimo - 1,
      maxBounds: [[BARRANQUILLA.suroeste.lng, BARRANQUILLA.suroeste.lat], [BARRANQUILLA.noreste.lng, BARRANQUILLA.noreste.lat]],
      maxZoom: 21, maxPitch: 65,
      style: {
        version: 8,
        sources: {
          ...Object.fromEntries(BASES.map(id => {
            const config = BASES_MAPA[id];
            return ['base-' + id, { type: 'raster', tiles: [config.url], tileSize: 256,
              maxzoom: config.maxZoom, attribution: config.atribucion } as const];
          })),
          amenazas: { type: 'geojson', data: VACIO },
          zonas: { type: 'geojson', data: VACIO, promoteId: 'identificador' },
          inmuebles: { type: 'geojson', data: VACIO, promoteId: 'identificador' },
          eventos: { type: 'geojson', data: VACIO },
        },
        layers: [capas[0], ...BASES.map((id): LayerSpecification => ({
          id: 'base-' + id, source: 'base-' + id, type: 'raster',
          layout: { visibility: id === base ? 'visible' : 'none' },
        })), ...capas.slice(1)],
      },
      locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar',
        'NavigationControl.ResetBearing': 'Orientar al norte', 'FullscreenControl.Enter': 'Pantalla completa',
        'FullscreenControl.Exit': 'Salir de pantalla completa', 'AttributionControl.ToggleAttribution': 'Atribución' },
    });
    this.espera = setTimeout(acciones.error, 12000);
    this.mapa.on('load', () => {
      clearTimeout(this.espera);
      acciones.listo();
    });
    this.mapa.on('webglcontextlost', () => queueMicrotask(acciones.error));
    this.mapa.on('error', (evento) => {
      const id = BASES.find(id => 'sourceId' in evento && evento.sourceId === 'base-' + id);
      if (id) acciones.base(id, false);
      else queueMicrotask(acciones.error);
    });
    this.mapa.on('sourcedata', evento => {
      if (evento.sourceDataType !== 'content' || !evento.tile) return;
      const id = BASES.find(id => evento.sourceId === 'base-' + id);
      if (id) acciones.base(id, true);
    });
    this.mapa.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    this.mapa.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-right');
    if (document.fullscreenEnabled) this.mapa.addControl(new FullscreenControl({ container: lienzo.parentElement! }), 'top-right');
    this.mapa.getCanvas().setAttribute('aria-label', 'Mapa territorial en 3D');
    this.mapa.on('click', (evento) => {
      const f = this.mapa.queryRenderedFeatures(evento.point, { layers: ['inmuebles', 'zonas', 'volumen', 'cauces'] })[0];
      if (!f) { acciones.fondo(); return; }
      if (f.source === 'inmuebles' && f.id != null) acciones.elegir({ tipo: 'inmueble', id: String(f.id) });
      if (f.source === 'zonas' && f.id != null) acciones.elegir({ tipo: 'zona', id: Number(f.id) });
      if (f.source === 'amenazas') acciones.elegir({ tipo: 'amenaza', id: String(f.properties['idZona']) });
    });
    this.tamano = new ResizeObserver(() => this.mapa.resize());
    this.tamano.observe(lienzo);
  }

  mostrarBase(activa: BaseMapa) {
    for (const id of BASES) this.mapa.setLayoutProperty('base-' + id, 'visibility', id === activa ? 'visible' : 'none');
  }

  actualizar(datos: DatosMapa3d) {
    this.mapa.getSource<GeoJSONSource>('amenazas')?.setData(datos.amenazas ?? VACIO);
    this.mapa.getSource<GeoJSONSource>('eventos')?.setData(datos.eventos ?? VACIO);
    for (const clave of ['zonas', 'inmuebles'] as const) {
      const features = datos[clave].features.map((f) => ({ ...f, properties: { ...f.properties, identificador: f.id } }));
      this.mapa.getSource<GeoJSONSource>(clave)?.setData({ type: 'FeatureCollection', features });
    }
  }

  mostrar(visibles: Record<Capa, boolean>, concentracion: boolean) {
    for (const clave of Object.keys(CAPAS) as Capa[]) {
      for (const capa of CAPAS[clave]) {
        const activa = visibles[clave] && (clave !== 'inmuebles' || (capa === 'concentracion') === concentracion);
        this.mapa.setLayoutProperty(capa, 'visibility', activa ? 'visible' : 'none');
      }
    }
  }

  enfocar(geo: GeoJsonObject) {
    const limites = new LngLatBounds();
    const extender = (coords: unknown): void => {
      if (!Array.isArray(coords)) return;
      if (typeof coords[0] === 'number' && typeof coords[1] === 'number') limites.extend([coords[0], coords[1]]);
      else coords.forEach(extender);
    };
    if ('coordinates' in geo) extender(geo.coordinates);
    if (!limites.isEmpty()) this.mapa.fitBounds(limites, { padding: 55, maxZoom: 16, linear: true });
  }

  encuadre(): Encuadre {
    const { lng, lat } = this.mapa.getCenter();
    return { centro: [lng, lat], zoom: this.mapa.getZoom() + 1 };
  }

  restablecer(centro: [number, number]) {
    this.mapa.jumpTo({ center: centro, zoom: 12, pitch: 50, bearing: 0 });
  }

  destruir() {
    clearTimeout(this.espera);
    this.tamano.disconnect();
    this.mapa.remove();
  }
}
