import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { Estado, mensajeError } from './estado';
import { RespuestaIa } from './modelos';

@Component({
  selector: 'app-asistente',
  template: `
    <h3>Preguntar sobre esta zona</h3>
    <p class="chico tenue">
      @if (e.ia()?.disponible) { QVAC responde en este equipo con el modelo {{ e.ia()?.modelo }}. Solo recibe totales de la zona. }
      @else { {{ e.ia()?.detalle ?? 'Servicio de inteligencia artificial no disponible' }}. Se usará la respuesta por reglas. }
    </p>
    <div class="sugeridas">@for (s of sugeridas; track s) { <button [disabled]="esperando()" (click)="preguntar(s)">{{ s }}</button> }</div>
    <form class="fila" (submit)="$event.preventDefault(); preguntar(caja.value)">
      <input #caja maxlength="400" placeholder="Escribe otra pregunta" aria-label="Pregunta sobre la zona" /><button class="principal" [disabled]="esperando()">Preguntar</button>
    </form>
    <div aria-live="polite">
      @if (esperando()) { <p class="tenue">Consultando los datos de la zona…</p> }
      @if (error()) { <p class="error">{{ error() }}</p> }
      @if (respuesta(); as r) {
        <article>
          <p class="chico"><b>{{ pregunta() }}</b></p>
          <p>{{ r.texto }}</p>
          <p class="chico origen" [class.ia]="r.origen === 'QVAC'">
            @if (r.origen === 'QVAC') { Generada con QVAC ({{ r.modelo }}). Verifica con los indicadores antes de decidir. } @else { Respuesta por reglas, sin inteligencia artificial. {{ r.motivo }}. }
          </p>
          @if (r.hechos.length) { <details class="chico"><summary>Datos usados</summary><ul>@for (h of r.hechos; track h) { <li>{{ h }}</li> }</ul></details> }
        </article>
      }
    </div>`,
  styles: `
    :host { display: grid; gap: 10px }
    .sugeridas { display: flex; flex-wrap: wrap; gap: 6px }
    .sugeridas button { font-weight: 500; font-size: 13px; padding: 5px 10px; text-align: left }
    form input { flex: 1 }
    article { display: grid; gap: 8px; padding: 12px; background: var(--fondo); border-radius: 6px }
    .origen { border-top: 1px solid var(--linea); padding-top: 8px; color: var(--tenue) }
    .ia { color: var(--accion) }
    summary { cursor: pointer; color: var(--tenue) }
    ul { margin: 6px 0 0; padding-left: 18px }`,
})
export class Asistente {
  readonly e = inject(Estado);
  readonly zona = input.required<{ zonaId?: number; idZonaAmenaza?: string }>();
  readonly sugeridas = ['¿Por qué esta zona es prioritaria?', '¿Cuáles son los principales factores de riesgo?', '¿Qué medidas preventivas podrían considerarse?', '¿Qué información adicional se necesita?'];
  readonly pregunta = signal('');
  readonly respuesta = signal<RespuestaIa | null>(null);
  readonly esperando = signal(false);
  readonly error = signal('');
  private turno = 0;

  constructor() {
    effect(() => {
      this.zona();
      untracked(() => { this.turno++; this.respuesta.set(null); this.error.set(''); this.esperando.set(false); });
    });
  }

  async preguntar(q: string) {
    if (!q.trim()) return;
    const turno = ++this.turno;
    this.pregunta.set(q.trim());
    this.respuesta.set(null);
    this.error.set('');
    this.esperando.set(true);
    try {
      const r = await this.e.preguntar(this.zona(), q.trim());
      if (turno === this.turno) this.respuesta.set(r);
    } catch (err) {
      if (turno === this.turno) this.error.set(mensajeError(err));
    } finally {
      if (turno === this.turno) this.esperando.set(false);
      void this.e.refrescarIa();
    }
  }
}
