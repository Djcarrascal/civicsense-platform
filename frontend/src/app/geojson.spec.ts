import { leerPoligono } from './geojson';

const poli = { type: 'Polygon', coordinates: [[[-74.8, 10.95], [-74.79, 10.95], [-74.79, 10.96], [-74.8, 10.95]]] };
const feature = (geometry: unknown, properties = {}) => ({ type: 'Feature', properties, geometry });

describe('leerPoligono', () => {
  it('acepta geometría suelta, Feature y FeatureCollection', () => {
    for (const g of [poli, feature(poli), { type: 'FeatureCollection', features: [feature(poli)] }]) {
      expect(leerPoligono(JSON.stringify(g)).geometria).toEqual(poli);
    }
    expect(leerPoligono(JSON.stringify(feature(poli, { nombre: 'Frente sur' }))).nombre).toBe('Frente sur');
  });

  it('explica por qué rechaza un archivo', () => {
    expect(() => leerPoligono('{')).toThrow('JSON válido');
    for (const g of [null, {}, feature(null), { type: 'FeatureCollection' }, { type: 'Point', coordinates: [0, 0] }]) {
      expect(() => leerPoligono(JSON.stringify(g))).toThrow('no contiene');
    }
    expect(() => leerPoligono(JSON.stringify({ type: 'FeatureCollection', features: [feature(poli), feature(poli)] }))).toThrow('2 polígonos');
  });
});
