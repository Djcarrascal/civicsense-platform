import { Component, computed, inject, input, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Estado, mensajeError } from './estado';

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
  template: `
    <section aria-labelledby="titulo-visitas">
      <h2 id="titulo-visitas">{{ admin() ? 'Inspecciones de campo' : 'Mis visitas asignadas' }}</h2>
      @if (admin()) {
        <form class="asignar" (submit)="$event.preventDefault(); asignar(inmueble.value, prioridad.value)">
          <label>Inmueble
            <select #inmueble required>
              <option value="">Seleccionar inmueble</option>
              @for (i of candidatos(); track i.id) {
                <option [value]="i.id">{{ i.id }} · {{ i.properties.barrio }} · {{ i.properties.puntaje }}/100</option>
              }
            </select>
          </label>
          <label>Prioridad<select #prioridad><option>ALTA</option><option>MEDIA</option><option>BAJA</option></select></label>
          <button class="principal" [disabled]="ocupado()">Asignar al inspector</button>
        </form>
      }
      <label class="filtro">Estado
        <select (change)="filtro.set($any($event.target).value)">
          <option value="">Todos los estados</option>
          @for (estado of estados; track estado) { <option [value]="estado">{{ nombres[estado] }}</option> }
        </select>
      </label>
      @if (cargando()) { <p role="status">Cargando inspecciones…</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }} <button (click)="cargar()">Actualizar lista</button></p> }
      @if (aviso()) { <p class="nota" role="status">{{ aviso() }}</p> }
      @for (v of visibles(); track v.id) {
        <article>
          <header class="fila"><h3>{{ v.inmueble }}</h3><span class="etiqueta">{{ nombres[v.estado] }}</span></header>
          <p>{{ v.barrio ?? 'Inmueble fuera de la base vigente' }} {{ v.localidad ? '· ' + v.localidad : '' }}</p>
          <p class="chico tenue">Prioridad {{ v.prioridad.toLowerCase() }} · Inspector {{ v.inspector }}</p>
          @if (v.latitud !== null && v.longitud !== null) {
            <a [href]="'https://www.openstreetmap.org/?mlat=' + v.latitud + '&mlon=' + v.longitud + '#map=16/' + v.latitud + '/' + v.longitud"
               target="_blank" rel="noopener noreferrer">Ver ubicación aproximada</a>
          }
          @if (v.hallazgos) { <p class="hallazgos">{{ v.hallazgos }}</p><p>Estado estructural {{ v.estructura?.toLowerCase()?.replace('_', ' ') }}</p> }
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
        @if (!cargando() && !error()) { <p>No hay inspecciones para este filtro.</p> }
      }
    </section>`,
  styles: `
    :host { display: block }
    section { display: grid; gap: 16px; max-width: 960px; margin: auto }
    article, form { display: grid; gap: 10px }
    article { padding: 16px; border: 1px solid var(--linea); border-radius: 8px; background: var(--papel) }
    .asignar { grid-template-columns: 2fr 1fr auto; align-items: end }
    .filtro { max-width: 280px }
    .hallazgos { white-space: pre-wrap; overflow-wrap: anywhere }
    button { justify-self: start }
    @media (max-width: 640px) { .asignar { grid-template-columns: 1fr } }
  `,
})
export class Inspecciones {
  readonly admin = input(false);
  private readonly http = inject(HttpClient);
  private readonly territorio = inject(Estado);
  readonly candidaturas = this.territorio.visibles;
  readonly candidatos = computed(() => [...this.candidaturas()].sort((a, b) => b.properties.puntaje - a.properties.puntaje));
  readonly estados: EstadoVisita[] = ['ASIGNADA', 'EN_PROGRESO', 'EN_REVISION', 'VALIDADA'];
  readonly nombres: Record<EstadoVisita, string> = { ASIGNADA: 'Asignada', EN_PROGRESO: 'En progreso', EN_REVISION: 'En revisión', VALIDADA: 'Validada' };
  readonly visitas = signal<Visita[]>([]);
  readonly filtro = signal('');
  readonly visibles = computed(() => this.visitas().filter(v => !this.filtro() || v.estado === this.filtro()));
  readonly error = signal('');
  readonly aviso = signal('');
  readonly cargando = signal(true);
  readonly ocupado = signal(false);

  constructor() { void this.cargar(); }

  async cargar() {
    this.cargando.set(true);
    this.error.set('');
    try {
      this.visitas.set(await firstValueFrom(this.http.get<Visita[]>('/api/inspecciones')));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  asignar(inmueble: string, prioridad: string) {
    return this.guardar(firstValueFrom(this.http.post('/api/inspecciones', { inmueble, prioridad })), 'Inspección asignada');
  }

  avanzar(id: number, estado: EstadoVisita, hallazgos?: string, estructura?: string) {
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
