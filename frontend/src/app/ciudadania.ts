import { BarrioPublico, Medida, TipoAmenaza, ZonaPublica } from './modelos';

/** Textos y cálculos de la vista ciudadana. Sin Angular, para probarlos solos. */

export const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Primero los barrios que empiezan por lo escrito, luego los que lo contienen. Ignora tildes y mayúsculas. */
export function buscarBarrios(barrios: BarrioPublico[], consulta: string): BarrioPublico[] {
  const q = normalizar(consulta);
  if (!q) return [];
  return barrios.map((b) => ({ b, en: normalizar(b.barrio).indexOf(q) })).filter((x) => x.en >= 0)
    .sort((x, y) => Number(x.en > 0) - Number(y.en > 0) || x.b.barrio.localeCompare(y.b.barrio, 'es')).map((x) => x.b);
}

/** Cuántos de cada diez, sin redondear a «ninguno» ni a «todos» cuando no es cierto. */
export function deCadaDiez(parte: number, total: number): number {
  if (!total || !parte) return 0;
  return parte === total ? 10 : Math.min(9, Math.max(1, Math.round((parte / total) * 10)));
}

export const AMENAZA: Record<TipoAmenaza, { nombre: string; frase: string; antes: string[]; durante: string[] }> = {
  inundacion: {
    nombre: 'Inundación y arroyos',
    frase: 'El agua del arroyo puede subir cuando llueve fuerte.',
    antes: [
      'No botes basura ni escombros al arroyo: tapan el paso del agua.',
      'Guarda los documentos y las medicinas en una bolsa impermeable, en un lugar alto.',
      'Acuerda con tu familia a dónde ir si el agua sube.',
    ],
    durante: [
      'No cruces el arroyo a pie, en moto ni en carro.',
      'Corta la luz solo si puedes hacerlo sin pisar ni tocar agua.',
      'Ve a un lugar alto y espera a que baje la corriente.',
    ],
  },
  deslizamiento: {
    nombre: 'Deslizamiento de ladera',
    frase: 'El terreno inclinado puede moverse, sobre todo después de llover.',
    antes: [
      'No cortes la ladera ni le quites las plantas.',
      'No dejes que el agua de la casa corra hacia la ladera.',
      'Vigila las señales: grietas nuevas, puertas que se traban, árboles o postes que se inclinan.',
    ],
    durante: [
      'Si ves esas señales o escuchas crujidos, sal de la casa con tu familia.',
      'Aléjate de la ladera hacia los lados, no hacia abajo.',
      'No vuelvas a entrar hasta que revisen el lugar.',
    ],
  },
  incendio_forestal: {
    nombre: 'Incendio de vegetación',
    frase: 'La vegetación seca cerca de las casas puede prenderse.',
    antes: [
      'No quemes basura ni hagas fogatas cerca de la vegetación.',
      'Mantén sin maleza seca el espacio alrededor de tu casa.',
      'Recoge los vidrios y la basura de los lotes cercanos.',
    ],
    durante: [
      'Aléjate del humo y del fuego, y avisa a tus vecinos.',
      'Cúbrete la nariz y la boca con una tela húmeda.',
      'No intentes apagar un fuego grande por tu cuenta.',
    ],
  },
};

const OBRA: Record<TipoAmenaza, string> = {
  inundacion: 'Limpiar y controlar el cauce del arroyo',
  deslizamiento: 'Construir muros de contención y drenajes en la ladera',
  incendio_forestal: 'Abrir una franja sin vegetación que frene el fuego',
};
const ACCION: Record<Exclude<Medida, 'MITIGAR'>, string> = {
  REUBICAR: 'Acompañar el traslado de las familias con mayor peligro',
  VIGILAR: 'Visitar las casas para revisar su estado y controlar nuevas construcciones',
  COMUNICAR: 'Informar y preparar a las familias',
};

export function queSePropone(z: ZonaPublica): string {
  if (!z.medidaPrincipal) return 'Aún no hay una propuesta para esta zona';
  return z.medidaPrincipal === 'MITIGAR' ? OBRA[z.tipoAmenaza] : ACCION[z.medidaPrincipal];
}
