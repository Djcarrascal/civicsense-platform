import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { FeatureCollection, Point } from 'geojson';
import { firstValueFrom, Observable } from 'rxjs';
import {
  Amenazas, Analisis, BarrioPublico, DatosZona, Escenarios, EstadoIntervencion, Ficha, Inmueble, Intervencion, Nivel, Plan, Poligono, PreviaCarga, PropEvento,
  PuestoZona, Resumen, TipoAmenaza, Zona, ZonaPublica,
} from './modelos';
import { DatosSesion, Sesion } from './sesion';

export type Seleccion = { tipo: 'inmueble'; id: string } | { tipo: 'amenaza'; id: string } | { tipo: 'zona'; id: number } | { tipo: 'borrador' };
export interface Borrador { geometria: Poligono; nombre: string; fuente: string | null; editando: Zona | null }
export type Vista = 'asistente' | 'usuarios' | 'simulador' | 'resumen' | 'inspecciones' | 'plan' | 'inmuebles' | 'intervenciones' | 'calidad' | 'carga';
export interface Filtros { texto: string; localidad: string; barrio: string; zona: string; amenaza: TipoAmenaza | ''; niveles: Record<Nivel, boolean> }
export type Capa = 'inmuebles' | 'amenazas' | 'zonas' | 'eventos';

export const SIN_FILTROS: Filtros = { texto: '', localidad: '', barrio: '', zona: '', amenaza: '', niveles: { CRITICO: true, ALTO: true, MEDIO: true, BAJO: true } };

export function filtrar(inmuebles: Inmueble[], f: Filtros): Inmueble[] {
  const q = f.texto.trim().toLowerCase();
  return inmuebles.filter(({ id, properties: p }) =>
    f.niveles[p.nivel] && (!f.localidad || p.localidad === f.localidad) && (!f.barrio || p.barrio === f.barrio)
    && (!f.zona || p.zonas.includes(f.zona)) && (!f.amenaza || p.amenazas.includes(f.amenaza))
    && (!q || String(id).toLowerCase().includes(q) || p.barrio.toLowerCase().includes(q)));
}

@Injectable({ providedIn: 'root' })
export class Estado {
  private http = inject(HttpClient);
  readonly sesion = inject(Sesion);

  readonly amenazas = signal<Amenazas | null>(null);
  readonly publicas = signal<ZonaPublica[]>([]);
  readonly barrios = signal<BarrioPublico[]>([]);
  readonly origenDatos = signal<string | null>(null);
  readonly inmuebles = signal<Inmueble[]>([]);
  readonly eventos = signal<FeatureCollection<Point, PropEvento> | null>(null);
  readonly plan = signal<Plan | null>(null);
  readonly zonas = signal<Zona[]>([]);
  readonly prioridadZonas = signal<PuestoZona[]>([]);
  readonly intervenciones = signal<Intervencion[]>([]);

  readonly filtros = signal<Filtros>(SIN_FILTROS);
  readonly visibles = computed(() => filtrar(this.inmuebles(), this.filtros()));
  readonly capas = signal<Record<Capa, boolean>>({ inmuebles: true, amenazas: true, zonas: true, eventos: false });
  readonly saltoMapa = signal(0);
  readonly vista = signal<Vista | null>(null);
  readonly seleccion = signal<Seleccion | null>(null);
  readonly borrador = signal<Borrador | null>(null);
  readonly dibujando = signal(false);
  readonly cargando = signal(true);
  /** Sube cada vez que cambia la base: las vistas abiertas descartan lo que tenían. */
  readonly version = signal(0);
  readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  private relojAviso?: ReturnType<typeof setTimeout>;

  constructor() {
    void this.cargarPublico();
    effect(() => {
      const s = this.sesion.actual();
      untracked(() => {
        this.limpiar();
        if (s?.rol === "ADMIN") void this.cargarFuncionario();
      });
    });
  }

  // ---------- carga ----------
  async cargarPublico() {
    this.cargando.set(true);
    try {
      const [amenazas, publicas, barrios] = await Promise.all([
        this.get<Amenazas>('/api/amenazas'), this.get<ZonaPublica[]>('/api/publico/zonas'),
        firstValueFrom(this.http.get<BarrioPublico[]>('/api/publico/barrios', { observe: 'response' }))]);
      this.amenazas.set(amenazas);
      this.publicas.set(publicas);
      this.barrios.set(barrios.body ?? []);
      this.origenDatos.set(barrios.headers.get('X-Data-Source'));
    } catch (e) {
      this.fallo(e);
    } finally {
      if (this.sesion.actual()?.rol !== 'ADMIN') this.cargando.set(false);
    }
  }

  private async cargarFuncionario() {
    const sesion = this.sesion.actual();
    this.cargando.set(true);
    try {
      const [inmuebles, plan, eventos, estado] = await Promise.all([
        this.get<{ features: Inmueble[] }>('/api/inmuebles'), this.get<Plan>('/api/plan'),
        this.get<FeatureCollection<Point, PropEvento>>('/api/eventos'), this.get<{ origenDatos: string }>('/api/estado'), this.refrescarZonas(), this.refrescarIntervenciones()]);
      if (this.sesion.actual() !== sesion) return;
      this.origenDatos.set(estado.origenDatos);
      this.inmuebles.set(inmuebles.features);
      this.plan.set(plan);
      this.eventos.set(eventos);
    } catch (e) {
      this.fallo(e);
    } finally {
      this.cargando.set(false);
    }
  }

  private limpiar() {
    for (const s of [this.inmuebles, this.zonas, this.prioridadZonas, this.intervenciones]) (s as { set(v: never[]): void }).set([]);
    this.plan.set(null);
    this.eventos.set(null);
    this.borrador.set(null);
    this.dibujando.set(false);
    this.vista.set(null);
    this.seleccion.set(null);
  }

  private async refrescarZonas() {
    const sesion = this.sesion.actual();
    const [z, p] = await Promise.all([this.get<{ features: Zona[] }>('/api/zonas'), this.get<PuestoZona[]>('/api/zonas/prioridades')]);
    if (this.sesion.actual() !== sesion) return;
    this.zonas.set(z.features);
    this.prioridadZonas.set(p);
  }

  private async refrescarIntervenciones() {
    const sesion = this.sesion.actual();
    const intervenciones = await this.get<Intervencion[]>('/api/intervenciones');
    if (this.sesion.actual() === sesion) this.intervenciones.set(intervenciones);
  }

  // ---------- acciones ----------
  async entrar(usuario: string, clave: string) {
    this.sesion.abrir(await firstValueFrom(this.http.post<DatosSesion>('/api/auth/login', { usuario, clave })));
    this.seleccion.set(null);
  }

  proponer(b: Borrador) {
    this.dibujando.set(false);
    this.borrador.set(b);
    this.seleccion.set({ tipo: 'borrador' });
  }

  descartar() {
    const z = this.borrador()?.editando;
    this.borrador.set(null);
    this.dibujando.set(false);
    this.seleccion.set(z ? { tipo: 'zona', id: z.id } : null);
  }

  elegir(s: Seleccion | null) {
    if (this.dibujando() || this.borrador()) return; // no perder un dibujo por un clic en el mapa
    this.seleccion.set(s);
  }

  mostrarEnMapa(s: Exclude<Seleccion, { tipo: 'borrador' }>) {
    if (this.dibujando() || this.borrador()) return;
    const capa = s.tipo === 'inmueble' ? 'inmuebles' : s.tipo === 'zona' ? 'zonas' : 'amenazas';
    this.capas.update(capas => ({ ...capas, [capa]: true }));
    this.vista.set(null);
    this.elegir(s);
    this.saltoMapa.update(n => n + 1);
  }

  async guardarZona(d: DatosZona) {
    const id = this.borrador()?.editando?.id;
    const z = await firstValueFrom(id ? this.http.put<Zona>(`/api/zonas/${id}`, d) : this.http.post<Zona>('/api/zonas', d));
    await this.refrescarZonas();
    this.borrador.set(null);
    this.seleccion.set({ tipo: 'zona', id: z.id });
    this.avisar(id ? 'Zona actualizada' : `Zona «${z.properties.nombre}» registrada`);
  }

  async archivarZona(id: number) {
    await firstValueFrom(this.http.delete(`/api/zonas/${id}`));
    this.seleccion.set(null);
    await this.refrescarZonas();
    this.avisar('Zona archivada. Sus intervenciones se conservan');
  }

  async registrarIntervencion(i: Partial<Intervencion>) {
    await firstValueFrom(this.http.post('/api/intervenciones', i));
    await this.refrescarIntervenciones();
    this.avisar('Intervención registrada como propuesta');
  }

  async cambiarIntervencion(id: number, estado: EstadoIntervencion) {
    await firstValueFrom(this.http.patch(`/api/intervenciones/${id}`, { estado }));
    await this.refrescarIntervenciones();
  }

  subirBase(archivos: File[], origen: string) {
    const f = new FormData();
    for (const a of archivos) f.append('archivos', a, a.name);
    f.append('origen', origen);
    return firstValueFrom(this.http.post<PreviaCarga>('/api/cargas', f));
  }
  descartarBase(id: number) { return firstValueFrom(this.http.delete(`/api/cargas/${id}`)); }
  async aplicarBase(id: number) {
    await firstValueFrom(this.http.post(`/api/cargas/${id}/aplicar`, null));
    await this.recargar();
    this.avisar('Datos reemplazados. El riesgo y el plan ya usan la base nueva');
  }
  async restaurarBase() {
    await firstValueFrom(this.http.post('/api/cargas/restaurar', null));
    await this.recargar();
    this.avisar('Volviste a los datos originales');
  }
  private async recargar() {
    this.seleccion.set(null);
    this.filtros.set(SIN_FILTROS);
    this.version.update((v) => v + 1);
    await Promise.all([this.cargarPublico(), this.cargarFuncionario()]);
  }

  // ---------- consultas ----------
  ficha(id: string) { return this.get<Ficha>(`/api/inmuebles/${encodeURIComponent(id)}`); }
  analizar(geometria: Poligono) { return firstValueFrom(this.http.post<Analisis>('/api/zonas/analizar', { geometria })); }
  analisisZona(id: number) { return this.get<Analisis>(`/api/zonas/${id}/resumen`); }
  consolidar(ids: number[]) { return firstValueFrom(this.http.post<Resumen>('/api/zonas/consolidado', { ids })); }
  escenarios(z: { zonaId?: number; idZonaAmenaza?: string }) {
    return this.get<Escenarios>(z.zonaId ? `/api/zonas/${z.zonaId}/escenarios` : `/api/plan/${z.idZonaAmenaza}/escenarios`);
  }
  get<T>(url: string) { return firstValueFrom(this.http.get<T>(url)); }
  blob(url: string) { return firstValueFrom(this.http.get(url, { responseType: 'blob' }) as Observable<Blob>); }

  // ---------- avisos ----------
  avisar(t: string, error = false) {
    clearTimeout(this.relojAviso);
    this.aviso.set({ texto: t, error });
    this.relojAviso = setTimeout(() => this.aviso.set(null), error ? 8000 : 4000);
  }
  fallo(e: unknown) {
    if (e instanceof HttpErrorResponse && e.status === 401) return;
    this.avisar(mensajeError(e), true);
  }
}

export function mensajeError(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    const propio = (e.error as { mensaje?: string } | null)?.mensaje;
    if (propio) return propio;
    if (e.status === 413) return 'Los archivos superan el límite de 20 MB';
    if (e.status === 0 || e.status === 502 || e.status === 504) return 'No hay conexión con el servidor. Revisa que el backend esté activo';
    return `El servidor respondió con un error (${e.status})`;
  }
  return e instanceof Error ? e.message : 'Ocurrió un error inesperado';
}
