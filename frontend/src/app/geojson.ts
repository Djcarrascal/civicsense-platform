import type { Feature, GeoJSON } from 'geojson';
import { Poligono } from './modelos';

export const MAX_BYTES = 1_000_000;

/** Extrae el único polígono de un archivo GeoJSON. La validación topológica definitiva la hace el backend. */
export function leerPoligono(contenido: string): { geometria: Poligono; nombre: string } {
  let g: GeoJSON;
  try {
    g = JSON.parse(contenido) as GeoJSON;
  } catch {
    throw new Error('El archivo no es un JSON válido');
  }
  const features: Feature[] =
    g?.type === 'FeatureCollection' ? (Array.isArray(g.features) ? g.features : [])
      : g?.type === 'Feature' ? [g]
        : g && 'coordinates' in g ? [{ type: 'Feature', properties: {}, geometry: g }] : [];
  const poligonos = features.filter((f) => f?.geometry?.type === 'Polygon' || f?.geometry?.type === 'MultiPolygon');
  if (!poligonos.length) throw new Error('El archivo no contiene ningún Polygon o MultiPolygon');
  if (poligonos.length > 1) throw new Error(`El archivo trae ${poligonos.length} polígonos: importa uno por archivo`);
  const nombre = poligonos[0].properties?.['nombre'] ?? poligonos[0].properties?.['name'];
  return { geometria: poligonos[0].geometry as Poligono, nombre: typeof nombre === 'string' ? nombre.slice(0, 120) : '' };
}
