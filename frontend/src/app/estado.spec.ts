import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Estado, filtrar, SIN_FILTROS } from './estado';
import { Inmueble, Nivel, Zona } from './modelos';

const inm = (id: string, nivel: Nivel, extra = {}): Inmueble => ({
  type: 'Feature', id, geometry: { type: 'Point', coordinates: [-74.8, 10.95] },
  properties: { barrio: 'Loma Seca', localidad: 'Suroccidente', puntaje: 60, nivel, amenazas: ['deslizamiento'], zonas: ['ZD-01'], personas: 4, calidad: 'SUFICIENTE', ...extra },
});

describe('filtrar', () => {
  const todos = [inm('CS-1', 'CRITICO'), inm('CS-2', 'BAJO', { barrio: 'La Marea', amenazas: ['inundacion'], zonas: ['ZI-07'] }), inm('CS-3', 'ALTO', { amenazas: ['deslizamiento', 'incendio_forestal'], zonas: ['ZD-01', 'ZF-01'] })];
  const ids = (f: object) => filtrar(todos, { ...SIN_FILTROS, ...f }).map((i) => i.id);

  it('combina nivel, amenaza, zona y texto', () => {
    expect(ids({})).toEqual(['CS-1', 'CS-2', 'CS-3']);
    expect(ids({ niveles: { ...SIN_FILTROS.niveles, BAJO: false } })).toEqual(['CS-1', 'CS-3']);
    expect(ids({ amenaza: 'incendio_forestal' })).toEqual(['CS-3']);
    expect(ids({ zona: 'ZD-01', texto: 'cs-1' })).toEqual(['CS-1']);
    expect(ids({ texto: ' marea ' })).toEqual(['CS-2']);
  });
});

describe('Estado', () => {
  const poligono = { type: 'Polygon' as const, coordinates: [] };
  let estado: Estado;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    estado = TestBed.inject(Estado);
    http = TestBed.inject(HttpTestingController);
  });

  it('sin sesión solo pide información pública', () => {
    TestBed.tick();
    expect(http.match(() => true).map((r) => r.request.url).sort()).toEqual(['/api/amenazas', '/api/estado', '/api/publico/barrios', '/api/publico/zonas']);
  });

  it('un clic en el mapa no descarta un borrador', () => {
    estado.proponer({ geometria: poligono, nombre: '', fuente: null, editando: null });
    estado.elegir({ tipo: 'inmueble', id: 'CS-1' });
    expect(estado.seleccion()).toEqual({ tipo: 'borrador' });
    estado.descartar();
    expect(estado.seleccion()).toBeNull();
  });

  it('cancelar una edición vuelve a la zona original', () => {
    estado.proponer({ geometria: poligono, nombre: 'x', fuente: null, editando: { id: 7 } as Zona });
    estado.descartar();
    expect(estado.seleccion()).toEqual({ tipo: 'zona', id: 7 });
  });
});
