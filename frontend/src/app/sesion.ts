import { Injectable, signal } from '@angular/core';

export type Rol = 'ADMIN' | 'INSPECTOR' | 'CIUDADANO';
export interface DatosSesion { token: string; usuario: string; expira: string; rol: Rol }
const CLAVE = 'civicsense.sesion';

/** sessionStorage: la sesión termina al cerrar la pestaña, adecuado para equipos compartidos. */
@Injectable({ providedIn: 'root' })
export class Sesion {
  readonly actual = signal<DatosSesion | null>(leer());

  abrir(s: DatosSesion) {
    sessionStorage.setItem(CLAVE, JSON.stringify(s));
    this.actual.set(s);
  }

  cerrar() {
    sessionStorage.removeItem(CLAVE);
    this.actual.set(null);
  }
}

function leer(): DatosSesion | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null') as DatosSesion | null;
    return s && (['ADMIN', 'INSPECTOR', 'CIUDADANO'].includes(s.rol)) && new Date(s.expira) > new Date() ? s : null;
  } catch {
    return null;
  }
}
