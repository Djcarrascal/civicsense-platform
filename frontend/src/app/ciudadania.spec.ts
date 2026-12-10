import { describe, expect, it } from 'vitest';
import { buscarBarrios, deCadaDiez, queSePropone } from './ciudadania';
import { BarrioPublico, ZonaPublica } from './modelos';

const barrio = (nombre: string) => ({ barrio: nombre, localidad: 'Centro', inmuebles: 1, personas: 1, enRiesgoAlto: 0, zonas: [] }) as BarrioPublico;

describe('vista ciudadana', () => {
  it('encuentra el barrio sin tildes ni mayúsculas y pone primero los que empiezan igual', () => {
    const b = [barrio('El Carmen'), barrio('Santa Inés'), barrio('Carmelo')];
    expect(buscarBarrios(b, ' santa ines ').map((x) => x.barrio)).toEqual(['Santa Inés']);
    expect(buscarBarrios(b, 'CARM').map((x) => x.barrio)).toEqual(['Carmelo', 'El Carmen']);
    expect(buscarBarrios(b, '  ')).toEqual([]);
  });
  it('no redondea a ninguno ni a todos cuando no es cierto', () => {
    expect([deCadaDiez(0, 50), deCadaDiez(1, 50), deCadaDiez(25, 50), deCadaDiez(49, 50), deCadaDiez(50, 50), deCadaDiez(0, 0)]).toEqual([0, 1, 5, 9, 10, 0]);
  });
  it('explica la obra según la amenaza', () => {
    expect(queSePropone({ medidaPrincipal: 'MITIGAR', tipoAmenaza: 'deslizamiento' } as ZonaPublica)).toContain('ladera');
    expect(queSePropone({ medidaPrincipal: 'VIGILAR', tipoAmenaza: 'incendio_forestal' } as ZonaPublica)).toContain('Visitar');
  });
});
