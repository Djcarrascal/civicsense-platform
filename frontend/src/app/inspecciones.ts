import { Component, computed, ElementRef, inject, input, OnInit, signal, viewChildren } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Estado, mensajeError } from './estado';
import { Asistente } from './asistente';
import { MapaVisitas, PuntoVisita } from './mapa-visitas';

type EstadoVisita = 'ASIGNADA' | 'EN_PROGRESO' | 'EN_REVISION' | 'VALIDADA';
interface Visita {
  id: number;
  inmueble: string;
  inspector: string;
  prioridad: 'ALTA' | 'MEDIA' | 'BAJA';
  estado: EstadoVisita;
  hallazgos: string | null;
  estructura: string | null;
  barrio: string | null;
  localidad: string | null;
  latitud: number | null;
  longitud: number | null;
}

@Component({
  selector: 'app-inspecciones',
  imports: [Asistente, MapaVisitas],
  template: `
    <section aria-labelledby="titulo-visitas">
      <h2 id="titulo-visitas">{{ admin() ? 'Inspecciones de campo' : 'Mis visitas asignadas' }}</h2>
      @if (!admin()) {
        <div class="estados" aria-label="Filtrar por estado">
          <button [attr.aria-pressed]="!filtro()" (click)="filtro.set('')"><strong>{{ visitas().length }}</strong><span>Todas</span></button>
          @for (estado of estados; track estado) {
            <button [attr.aria-pressed]="filtro() === estado" (click)="filtro.set(estado)">
              <strong>{{ totales()[estado] }}</strong><span>{{ nombres[estado] }}</span>
            </button>
          }
        </div>
      }
      @if (!admin() && visitas().length) {
        <button class="asistente-visitas" type="button" [attr.aria-expanded]="verAsistente()" (click)="verAsistente.update(v => !v)">
          {{ verAsistente() ? 'Ocultar asistente QVAC' : 'Consultar mis visitas con QVAC' }}
        </button>
        @if (verAsistente()) { <app-asistente modo="inspector" [visitas]="visitas()" /> }
      }
      @if (admin()) {
        <form class="asignar" (submit)="$event.preventDefault(); asignar(inmueble.value, prioridad.value, inspector.value)">
          <label>Inmueble
            <select #inmueble required>
              <option value="">Seleccionar inmueble</option>
              @for (i of candidatos(); track i.id) {
                <option [value]="i.id">{{ i.id }} · {{ i.properties.barrio }} · {{ i.properties.puntaje }}/100</option>
              }
            </select>
          </label>
          <label>Prioridad<select #prioridad><option>ALTA</option><option>MEDIA</option><option>BAJA</option></select></label>
          <label>Inspector
            <select #inspector required>
              <option value="">Seleccionar inspector</option>
              @for (cuenta of inspectores(); track cuenta.usuario) {
                <option [value]="cuenta.usuario">{{ cuenta.usuario }}</option>
              }
            </select>
          </label>
          <button class="principal" [disabled]="ocupado() || cargando() || !inspectores().length">Asignar visita</button>
        </form>
        @if (!cargando() && !error() && !inspectores().length) {
          <p>Para asignar visitas, crea una cuenta con rol INSPECTOR en Usuarios.</p>
        }
      }
      @if (admin()) { <label class="filtro">Estado
        <select (change)="filtro.set($any($event.target).value)">
          <option value="">Todos los estados</option>
          @for (estado of estados; track estado) { <option [value]="estado">{{ nombres[estado] }}</option> }
        </select>
      </label> }
      @if (cargando()) { <p role="status">Cargando inspecciones…</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }} <button (click)="cargar()">Actualizar lista</button></p> }
      @if (aviso()) { <p class="nota" role="status">{{ aviso() }}</p> }
      @if (!admin()) {
        <section class="panel-mapa" aria-labelledby="titulo-mapa-visitas">
          <header class="fila cab-mapa">
            <div><h3 id="titulo-mapa-visitas">Mapa de visitas</h3><p class="chico tenue">Ubicaciones aproximadas de tus asignaciones</p></div>
            <button type="button" [disabled]="cargando() || ocupado()" (click)="cargar()">Actualizar visitas</button>
          </header>
          @if (puntos().length) {
            <app-mapa-visitas [puntos]="puntos()" (abrir)="abrirVisita($event)" />
          } @else if (!cargando() && !error()) {
            <p class="mapa-vacio">No hay visitas con ubicación para este filtro.</p>
          }
          @if (visibles().length > puntos().length) {
            <p class="chico tenue mapa-vacio">Las visitas sin ubicación siguen disponibles en la lista.</p>
          }
        </section>
      }
      @for (v of visibles(); track v.id) {
        <article #tarjeta tabindex="-1" [attr.data-visita]="v.id" [attr.data-estado]="v.estado" [class.seleccionada]="seleccionada() === v.id">
          <header class="fila"><h3>{{ v.inmueble }}</h3><span class="etiqueta estado-visita">{{ nombres[v.estado] }}</span></header>
          <p>{{ v.barrio ?? 'Inmueble fuera de la base vigente' }} {{ v.localidad ? '· ' + v.localidad : '' }}</p>
          <p class="chico tenue">Prioridad {{ v.prioridad.toLowerCase() }} · Inspector {{ v.inspector }}</p>
          @if (v.latitud !== null && v.longitud !== null) {
            <a [href]="'https://www.openstreetmap.org/?mlat=' + v.latitud + '&mlon=' + v.longitud + '#map=16/' + v.latitud + '/' + v.longitud"
               target="_blank" rel="noopener noreferrer">Ver ubicación aproximada</a>
          }
          @if (!admin() && seleccionada() === v.id) {
            <button type="button" [attr.aria-expanded]="consultaVisita() === v.id"
              (click)="consultaVisita.set(consultaVisita() === v.id ? null : v.id)">Preguntar al modelo local</button>
            @if (consultaVisita() === v.id) {
              <app-asistente modo="inspector" [contexto]="{ clave: '' + v.id, nombre: v.inmueble, referencia: { visitaId: v.id } }" />
            }
          }
          @if (v.hallazgos) { <p class="hallazgos">{{ v.hallazgos }}</p><p>Estado estructural {{ v.estructura?.toLowerCase()?.replace('_', ' ') }}</p> }
          @if (admin() && (v.estado === 'ASIGNADA' || v.estado === 'EN_PROGRESO')) {
            <form class="reasignar" (submit)="$event.preventDefault(); reasignar(v.id, destino.value)">
              <label>Reasignar inspección {{ v.id }}
                <select #destino required>
                  <option value="">Elegir otro inspector</option>
                  @for (cuenta of inspectores(); track cuenta.usuario) {
                    @if (cuenta.usuario !== v.inspector) { <option [value]="cuenta.usuario">{{ cuenta.usuario }}</option> }
                  }
                </select>
              </label>
              <button [disabled]="ocupado()">Reasignar</button>
            </form>
          }
          @if (!admin() && v.estado === 'ASIGNADA') {
            <button class="principal" [disabled]="ocupado()" (click)="avanzar(v.id, 'EN_PROGRESO')">Iniciar visita</button>
          }
          @if (!admin() && v.estado === 'EN_PROGRESO') {
            <form (submit)="$event.preventDefault(); avanzar(v.id, 'EN_REVISION', hallazgos.value, estructura.value)">
              <label>Estado estructural<select #estructura required><option value="">Seleccionar</option>
                <option value="BUENA">Bueno</option><option value="REGULAR">Regular</option><option value="MALA">Malo</option><option value="SIN_DATO">Sin dato</option>
              </select></label>
              <label>Hallazgos<textarea #hallazgos required rows="3" maxlength="2000"></textarea></label>
              <button class="principal" [disabled]="ocupado()">Enviar a revisión</button>
            </form>
          }
          @if (admin() && v.estado === 'EN_REVISION') {
            <button class="principal" [disabled]="ocupado()" (click)="avanzar(v.id, 'VALIDADA')">Validar inspección</button>
          }
        </article>
      } @empty {
        @if (!cargando() && !error()) { <p class="vacio">No hay inspecciones para este filtro.</p> }
      }
    </section>`,
  styles: `
    :host { display: block }
    section { display: grid; gap: 16px; max-width: 1050px; margin: auto }
    article, form { display: grid; gap: 10px }
    article { padding: clamp(15px, 2vw, 24px); border: 1px solid var(--linea); border-radius: 14px; background: var(--papel) }
    article h3 { font-size: 19px; letter-spacing: -.02em }
    article a { color: var(--accion); justify-self: start; text-underline-offset: 3px }
    article .fila { justify-content: space-between }
    .estado-visita { background: #e5efeb; color: #264e45; border-radius: 999px; padding: 5px 10px }
    [data-estado="EN_PROGRESO"] .estado-visita { background: #e4eef9; color: #204d78 }
    [data-estado="EN_REVISION"] .estado-visita { background: #fff0d5; color: #734900 }
    [data-estado="VALIDADA"] .estado-visita { background: #d9efe0; color: #1c5c3f }
    .estados { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(99px, 100%), 1fr)); gap: 8px }
    .estados button { display: grid; gap: 2px; justify-self: stretch; text-align: left; padding: 10px 12px; border-color: var(--linea); border-radius: 11px }
    .estados button[aria-pressed="true"] { background: var(--acento); border-color: #9cb6e5 }
    .estados strong { font-size: 25px; line-height: 1; font-variant-numeric: tabular-nums }
    .estados span { font-size: 13px }
    .vacio { padding: 26px; text-align: center; border: 1px dashed #a9b7c8; border-radius: 14px; color: var(--tenue); background: var(--papel) }
    .asistente-visitas { min-height: 44px; color: var(--accion); background: var(--acento); border-color: #c2d3f2 }
    .panel-mapa { width: 100%; gap: 0; margin: 0; border: 1px solid var(--linea); border-radius: 14px; overflow: hidden; background: var(--papel) }
    .cab-mapa { padding: 13px 16px; justify-content: space-between }
    .cab-mapa h3 { font-size: 18px }
    .mapa-vacio { padding: 12px 16px; margin: 0; border-top: 1px solid var(--linea) }
    article.seleccionada { border-color: var(--accion); box-shadow: inset 4px 0 var(--accion) }
    .asignar { grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr)); align-items: end }
    .asignar { padding: 16px; border-radius: 14px; border: 1px solid var(--linea); background: var(--papel) }
    .reasignar { display: flex; flex-wrap: wrap; align-items: end }
    .filtro { max-width: 280px }
    .hallazgos { white-space: pre-wrap; overflow-wrap: anywhere }
    button { justify-self: start }
    @media (max-width: 640px) { .asignar { grid-template-columns: 1fr } }
  `,
})
export class Inspecciones implements OnInit {
  readonly consultaVisita = signal<number | null>(null);
  readonly admin = input(false);
  private readonly http = inject(HttpClient);
  private readonly territorio = inject(Estado);
  readonly candidaturas = this.territorio.visibles;
  readonly candidatos = computed(() => [...this.candidaturas()].sort((a, b) => b.properties.puntaje - a.properties.puntaje));
  readonly estados: EstadoVisita[] = ['ASIGNADA', 'EN_PROGRESO', 'EN_REVISION', 'VALIDADA'];
  readonly nombres: Record<EstadoVisita, string> = { ASIGNADA: 'Asignada', EN_PROGRESO: 'En progreso', EN_REVISION: 'En revisión', VALIDADA: 'Validada' };
  readonly visitas = signal<Visita[]>([]);
  readonly totales = computed(() => {
    const totales: Record<EstadoVisita, number> = { ASIGNADA: 0, EN_PROGRESO: 0, EN_REVISION: 0, VALIDADA: 0 };
    for (const visita of this.visitas()) totales[visita.estado]++;
    return totales;
  });
  readonly inspectores = signal<{ usuario: string }[]>([]);
  readonly filtro = signal('');
  readonly verAsistente = signal(false);
  readonly visibles = computed(() => this.visitas().filter(v => !this.filtro() || v.estado === this.filtro()));
  readonly puntos = computed<PuntoVisita[]>(() => this.visibles().flatMap(v =>
    v.latitud === null || v.longitud === null ? [] : [{
      id: v.id, inmueble: v.inmueble, estado: this.nombres[v.estado], latitud: v.latitud, longitud: v.longitud,
    }]));
  readonly seleccionada = signal<number | null>(null);
  private readonly tarjetas = viewChildren<ElementRef<HTMLElement>>('tarjeta');
  readonly error = signal('');
  readonly aviso = signal('');
  readonly cargando = signal(true);
  readonly ocupado = signal(false);

  ngOnInit() { void this.cargar(); }

  abrirVisita(id: number) {
    const tarjeta = this.tarjetas().find(t => t.nativeElement.dataset['visita'] === String(id))?.nativeElement;
    if (!tarjeta) return;
    this.seleccionada.set(id);
    tarjeta.focus({ preventScroll: true });
    tarjeta.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  async cargar() {
    this.cargando.set(true);
    this.error.set('');
    try {
      const [visitas, inspectores] = await Promise.all([
        firstValueFrom(this.http.get<Visita[]>('/api/inspecciones')),
        this.admin() ? firstValueFrom(this.http.get<{ usuario: string }[]>('/api/usuarios/inspectores')) : Promise.resolve([]),
      ]);
      this.visitas.set(visitas);
      if (!visitas.some(v => v.id === this.seleccionada())) this.seleccionada.set(null);
      this.inspectores.set(inspectores);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  asignar(inmueble: string, prioridad: string, inspector: string) {
    if (this.ocupado()) return;
    return this.guardar(firstValueFrom(this.http.post('/api/inspecciones', { inmueble, prioridad, inspector })), 'Inspección asignada');
  }

  reasignar(id: number, inspector: string) {
    if (this.ocupado()) return;
    return this.guardar(firstValueFrom(this.http.patch('/api/inspecciones/' + id + '/inspector', { inspector })), 'Inspección reasignada');
  }

  avanzar(id: number, estado: EstadoVisita, hallazgos?: string, estructura?: string) {
    if (this.ocupado()) return;
    return this.guardar(firstValueFrom(this.http.patch('/api/inspecciones/' + id, { estado, hallazgos, estructura })), 'Inspección actualizada');
  }

  private async guardar(peticion: Promise<unknown>, confirmacion: string) {
    this.error.set('');
    this.aviso.set('');
    this.ocupado.set(true);
    try {
      await peticion;
      await this.cargar();
      this.aviso.set(confirmacion);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.ocupado.set(false);
    }
  }
}
