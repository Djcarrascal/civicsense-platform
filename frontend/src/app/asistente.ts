import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Estado, mensajeError } from './estado';
import { EstadoIa, RespuestaIa } from './modelos';

interface Contexto {
  clave: string;
  nombre: string;
  referencia: { zonaId: number } | { idZonaAmenaza: string };
}

interface Turno { id: number; pregunta: string; respuesta?: RespuestaIa; error?: string }

@Component({
  selector: 'app-asistente',
  template: `
    <section class="asistente" aria-label="Asistente territorial">
      <div class="cabecera-chat">
        <div>
          <h2>Consulta por zona</h2>
          <p class="tenue">Pregunta por prioridades, factores de riesgo o medidas del plan.</p>
        </div>
        <div class="conexion">
          <span role="status" [class.conectado]="estado()?.disponible">{{ etiquetaModelo() }}</span>
          <button type="button" [disabled]="comprobando()" (click)="comprobar()">Comprobar estado</button>
        </div>
      </div>

      <label class="zona">Zona de consulta
        <select [value]="seleccion()?.clave ?? ''" [disabled]="ocupado()" (change)="elegir($any($event.target).value)">
          <option value="">Elige una zona</option>
          @for (z of contextos(); track z.clave) {
            <option [value]="z.clave">{{ z.nombre }}</option>
          }
        </select>
      </label>

      @if (seleccion()) {
        <div class="sugerencias" aria-label="Preguntas sugeridas">
          @for (s of sugerencias; track s) {
            <button type="button" [disabled]="ocupado() || deshabilitado()" (click)="preguntar(s)">{{ s }}</button>
          }
        </div>
      } @else {
        <p class="nota">Selecciona una zona para empezar.</p>
      }

      @if (turnos().length) {
        <div class="conversacion" role="log" aria-label="Consultas y respuestas" aria-live="polite">
          @for (turno of turnos(); track turno.id) {
            <article class="pregunta"><p class="subtitulo">Tu consulta</p><p>{{ turno.pregunta }}</p></article>
            @if (turno.respuesta; as r) {
              <article class="respuesta">
                <p class="subtitulo">{{ r.origen === 'QVAC' ? 'QVAC local' : 'Respuesta por reglas' }}</p>
                <p class="texto">{{ r.texto }}</p>
                @if (r.motivo) { <p class="chico tenue">{{ r.motivo }}</p> }
                @if (r.hechos.length) {
                  <details><summary>Ver datos utilizados</summary>
                    <ul>@for (h of r.hechos; track $index) { <li>{{ h }}</li> }</ul>
                  </details>
                }
              </article>
            } @else if (turno.error) {
              <p class="error" role="alert">{{ turno.error }}</p>
            } @else {
              <p role="status" class="chico tenue">Generando respuesta…</p>
            }
          }
        </div>
      }

      <form (submit)="$event.preventDefault(); preguntar(campo.value, campo)">
        <label>Tu pregunta
          <textarea #campo required maxlength="400" rows="3" placeholder="Por ejemplo, ¿qué explica el riesgo de esta zona?"
            [disabled]="ocupado() || !seleccion() || deshabilitado()"></textarea>
        </label>
        <div class="fila">
          <button type="submit" class="principal" [disabled]="ocupado() || !seleccion() || deshabilitado()">Enviar pregunta</button>
          @if (turnos().length && !ocupado()) {
            <button type="button" (click)="turnos.set([])">Limpiar consultas</button>
          }
        </div>
      </form>
    </section>`,
  styles: `
    :host { display: block }
    .asistente { display: grid; gap: 16px; max-width: 850px }
    .cabecera-chat { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: start; gap: 12px }
    .cabecera-chat h2 { padding-right: 20px }
    .cabecera-chat p { margin-top: 5px }
    .conexion, .sugerencias { display: flex; gap: 6px; flex-wrap: wrap; align-items: center }
    .conexion span { border-radius: 999px; background: #f9ead7; color: #65421b; padding: 6px 11px; font-size: 13px; font-weight: 750 }
    .conexion span.conectado { background: #d9ede0; color: #205747 }
    .conexion button, .sugerencias button { font-size: 13px; min-height: 38px }
    .zona { max-width: 520px }
    .conversacion { display: grid; gap: 9px }
    article { padding: 13px 16px; border-radius: 13px; border: 1px solid var(--linea); display: grid; gap: 5px; overflow-wrap: anywhere }
    article .subtitulo { margin: 0 }
    .pregunta { justify-self: end; max-width: 90%; background: #deede3 }
    .respuesta { background: var(--papel) }
    .texto { white-space: pre-wrap }
    summary { cursor: pointer; color: var(--accion); font-weight: 750; padding-block: 4px }
    details ul { margin: 6px 0; padding-left: 22px; font-size: 14px }
    form { display: grid; gap: 8px }
  `,
})
export class Asistente {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly territorio = inject(Estado);
  readonly estado = signal<EstadoIa | null>(null);
  readonly comprobando = signal(false);
  readonly deshabilitado = signal(false);
  readonly ocupado = signal(false);
  readonly turnos = signal<Turno[]>([]);
  readonly sugerencias = [
    '¿Cuál es la prioridad de esta zona?',
    '¿Qué factores explican el riesgo?',
    '¿Qué medida propone el plan?',
    '¿Qué cambiaría si se ejecuta el plan?',
  ];
  private readonly zona = signal('');
  private consulta = 0;
  private version = this.territorio.version();

  readonly contextos = computed<Contexto[]>(() => [
    ...this.territorio.publicas().map(z => ({ clave: 'amenaza:' + z.id, nombre: z.nombre, referencia: { idZonaAmenaza: z.id } })),
    ...this.territorio.zonas().map(z => ({ clave: 'registrada:' + z.id, nombre: z.properties.nombre + ' · Registrada', referencia: { zonaId: z.id } })),
  ]);
  readonly seleccion = computed(() => this.contextos().find(z => z.clave === this.zona()) ?? null);
  readonly etiquetaModelo = computed(() => {
    if (this.comprobando()) return 'Comprobando QVAC…';
    if (this.deshabilitado()) return 'Asistente deshabilitado';
    if (this.estado()?.disponible) return 'QVAC local listo';
    return this.estado()?.detalle ?? 'Solo respuestas por reglas';
  });

  constructor() {
    effect(() => {
      const version = this.territorio.version();
      if (version !== this.version) {
        this.version = version;
        this.elegir('');
      }
    });
    void this.comprobar();
  }

  elegir(clave: string) {
    this.consulta++;
    this.zona.set(clave);
    this.turnos.set([]);
    this.ocupado.set(false);
  }

  async comprobar() {
    if (this.comprobando()) return;
    this.comprobando.set(true);
    try {
      this.estado.set(await firstValueFrom(this.http.get<EstadoIa>('/api/qvac/estado').pipe(takeUntilDestroyed(this.destroy))));
      this.deshabilitado.set(false);
    } catch (err) {
      this.estado.set(null);
      this.deshabilitado.set(err instanceof HttpErrorResponse && err.status === 404);
    } finally {
      this.comprobando.set(false);
    }
  }

  async preguntar(texto: string, campo?: HTMLTextAreaElement) {
    const pregunta = texto.trim();
    const zona = this.seleccion();
    if (!zona || !pregunta || pregunta.length > 400 || this.ocupado() || this.deshabilitado()) return;
    this.ocupado.set(true);
    const id = ++this.consulta;
    if (campo) campo.value = '';
    this.turnos.update(t => [...t.slice(-19), { id, pregunta }]);
    try {
      const respuesta = await firstValueFrom(this.http.post<RespuestaIa>('/api/qvac/consulta', {
        ...zona.referencia, pregunta,
      }).pipe(takeUntilDestroyed(this.destroy)));
      if (id === this.consulta) this.turnos.update(t => t.map(x => x.id === id ? { ...x, respuesta } : x));
    } catch (err) {
      if (id === this.consulta) this.turnos.update(t => t.map(x => x.id === id ? { ...x, error: mensajeError(err) } : x));
    } finally {
      if (id === this.consulta) this.ocupado.set(false);
    }
  }
}
