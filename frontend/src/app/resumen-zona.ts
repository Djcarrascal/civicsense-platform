import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Asistente } from './asistente';
import { Distribucion } from './comparte';
import { Estado, mensajeError } from './estado';
import { Escenarios, FACTORES, Medida, millones, Nivel, NIVELES, num, Prioridad, Resumen, texto } from './modelos';

@Component({
  selector: 'app-resumen-zona',
  imports: [Asistente, Distribucion],
  template: `
    @let r = resumen();
    @if (!r.inmuebles) {
      <p class="nota">No hay inmuebles evaluados dentro de esta área. Amplía el polígono o elige otra zona.</p>
    } @else {
      <dl class="cifras">
        <div class="grande"><dt>Inmuebles críticos</dt><dd>{{ f(r.criticos) }}</dd></div>
        <div><dt>Inmuebles</dt><dd>{{ f(r.inmuebles) }}</dd></div>
        <div><dt>Hogares</dt><dd>{{ f(r.hogares) }}</dd></div>
        <div><dt>Personas</dt><dd>{{ f(r.personas) }}</dd></div>
        <div><dt>Riesgo promedio</dt><dd>{{ f(r.riesgoPromedio) }}</dd></div>
        <div><dt>Riesgo máximo</dt><dd>{{ f(r.riesgoMaximo) }}</dd></div>
        @if (areaHa() !== null) { <div><dt>Área</dt><dd>{{ f(areaHa()) }} ha</dd></div> }
      </dl>
      <app-distribucion [conteos]="conteos()" />
      @if (r.criticos) {
        <p class="chico">En los inmuebles críticos viven {{ f(r.vulnerablesCritico.menores5) }} menores de 5 años, {{ f(r.vulnerablesCritico.adultosMayores) }} adultos mayores y {{ f(r.vulnerablesCritico.discapacidad) }} personas con discapacidad.</p>
      }

      <section>
        <h3>Qué explica el riesgo</h3>
        <p class="chico tenue">Puntos que aporta cada factor al promedio de {{ f(r.riesgoPromedio) }}</p>
        @for (x of factores(); track x.factor) {
          <div class="aporte"><span>{{ t(x.factor) }}</span><div><i [style.width.%]="(x.puntos / 40) * 100"></i></div><b>{{ f(x.puntos) }}</b></div>
        }
      </section>

      <section>
        <h3>Medida principal: {{ t(r.medidaPrincipal).toLowerCase() }}</h3>
        <p>{{ r.queHacer }}.</p>
        <p class="chico tenue">Por qué: {{ r.reglaPrincipal }}.</p>
        <table>
          <thead><tr><th>Medida</th><th class="n">Inmuebles</th><th class="n">Personas</th><th class="n">Costo ref.</th></tr></thead>
          <tbody>@for (m of r.medidas; track m.medida) {
            <tr><td [title]="m.regla">{{ t(m.medida) }}</td><td class="n">{{ f(m.inmuebles) }}</td><td class="n">{{ f(m.personas) }}</td><td class="n">{{ m.costoCop ? $(m.costoCop) : 'Sin referencia' }}</td></tr>
          }</tbody>
        </table>
        <p class="chico tenue">Propuestas sujetas a evaluación técnica y decisión humana. Costos de referencia sintéticos.</p>
      </section>

      <section>
        <h3>Si se ejecuta la propuesta</h3>
        <div class="meta"><span>Inmuebles críticos</span><b>{{ f(r.meta.criticosAntes) }}</b><i aria-label="a">→</i><b>{{ f(r.meta.criticosDespues) }}</b></div>
        <div class="meta"><span>Riesgo promedio</span><b>{{ f(r.meta.promedioAntes) }}</b><i aria-label="a">→</i><b>{{ f(r.meta.promedioDespues) }}</b></div>
        <p class="chico tenue">Escenario hipotético, no una predicción.</p>
        @if (ref()) {
          @if (escenarios(); as es) {
            <div class="desliza"><table>
              <thead><tr><th>Escenario</th><th class="n">Críticos</th><th class="n">Baja</th><th class="n">Costo</th></tr></thead>
              <tbody>@for (x of es.escenarios; track x.nombre) { <tr><td>{{ x.nombre }}</td><td class="n">{{ x.criticosAntes }} → {{ x.criticosDespues }}</td><td class="n">{{ f(x.reduccionPromedio) }} pts</td><td class="n">{{ $(x.costoCop) }}</td></tr> }</tbody>
            </table></div>
            <ul class="chico tenue">@for (s of es.supuestos; track s) { <li>{{ s }}</li> }</ul>
          } @else { <button (click)="comparar()">Comparar mitigar y reubicar</button> }
        }
      </section>

      @if (r.informacion.sinVisita || r.informacion.datosFaltantes || r.informacion.construccionesNuevas) {
        <section class="nota">
          <h3>Antes de decidir</h3>
          <p>{{ f(r.informacion.sinVisita) }} inmuebles sin visita técnica, {{ f(r.informacion.datosFaltantes) }} sin material o estado estructural y {{ f(r.informacion.construccionesNuevas) }} construcciones de 2026 por verificar.</p>
        </section>
      }

      @if (ref(); as z) {
        <section>
          @if (registrando()) {
            <form class="alta" (submit)="$event.preventDefault(); guardar(medida.value, prioridad.value, justificacion.value)">
              <h3>Registrar intervención</h3>
              <label>Medida<select #medida (change)="medidaElegida.set($any(medida.value))">@for (m of medidas; track m) { <option [value]="m" [selected]="m === medidaElegida()">{{ t(m) }}</option> }</select></label>
              <label>Prioridad<select #prioridad>@for (p of prioridades; track p) { <option [value]="p">{{ t(p) }}</option> }</select></label>
              <label>Justificación<textarea #justificacion rows="4" maxlength="2000" required [value]="r.queHacer + '. ' + r.reglaPrincipal + '.'"></textarea></label>
              <p class="chico">Costo de referencia: <b>{{ $(costo()) }}</b></p>
              @if (error()) { <p class="error">{{ error() }}</p> }
              <div class="fila"><button class="principal" [disabled]="ocupado() || !justificacion.value.trim()">Registrar</button><button type="button" (click)="registrando.set(false)">Cancelar</button></div>
            </form>
          } @else { <button class="principal" (click)="abrir()">Registrar intervención</button> }
        </section>
        <section><app-asistente [zona]="z" /></section>
      }
    }`,
  styles: `
    :host { display: grid; gap: 16px }
    section { display: grid; gap: 8px; padding-top: 16px; border-top: 1px solid var(--linea) }
    section.nota { border-top: 0; padding: 12px }
    .cifras { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px 14px; margin: 0 }
    dt { font-size: 13px; color: var(--tenue) }
    dd { margin: 0; font-size: 20px; font-weight: 700; line-height: 1.2; white-space: nowrap }
    .grande { grid-column: 1 / -1 }
    .grande dd { font-size: 48px; letter-spacing: -0.03em; line-height: 1; color: var(--critico) }
    .aporte { display: grid; grid-template-columns: 148px 1fr 36px; gap: 8px; align-items: center; font-size: 14px }
    .aporte div { background: var(--fondo); height: 12px; border-radius: 2px }
    .aporte i { display: block; height: 100%; background: var(--tinta); border-radius: 2px }
    .aporte b { text-align: right; font-variant-numeric: tabular-nums }
    th, td { padding: 6px 4px }
    .meta { display: grid; grid-template-columns: 1fr auto 20px auto; gap: 8px; align-items: baseline }
    .meta b { font-size: 22px; line-height: 1.2 }
    .meta i { font-style: normal; color: var(--tenue); text-align: center }
    .alta { display: grid; gap: 10px }
    ul { margin: 0; padding-left: 18px }`,
})
export class ResumenZona {
  private e = inject(Estado);
  readonly resumen = input.required<Resumen>();
  readonly areaHa = input<number | null>(null);
  /** Zona guardada a la que se refiere el resumen; null mientras es un borrador. */
  readonly ref = input<{ zonaId?: number; idZonaAmenaza?: string } | null>(null);

  readonly t = texto;
  readonly f = num;
  readonly $ = millones;
  readonly medidas: Medida[] = ['MITIGAR', 'REUBICAR', 'VIGILAR', 'COMUNICAR'];
  readonly prioridades: Prioridad[] = ['ALTA', 'MEDIA', 'BAJA'];
  readonly conteos = computed(() => Object.fromEntries(NIVELES.map((n) => [n, this.resumen().porNivel[n].inmuebles])) as Record<Nivel, number>);
  readonly factores = computed(() => FACTORES.map((factor) => ({ factor, puntos: this.resumen().aportePromedio[factor] ?? 0 })).sort((a, b) => b.puntos - a.puntos));
  readonly escenarios = signal<Escenarios | null>(null);
  readonly registrando = signal(false);
  readonly medidaElegida = signal<Medida>('MITIGAR');
  readonly ocupado = signal(false);
  readonly error = signal('');
  /** Solo hay costo para los grupos que calculó el backend; para otra medida no se inventa uno. */
  readonly costo = computed(() => this.resumen().medidas.find((m) => m.medida === this.medidaElegida())?.costoCop ?? null);

  constructor() {
    effect(() => {
      this.ref();
      untracked(() => { this.escenarios.set(null); this.registrando.set(false); });
    });
  }

  async comparar() {
    const z = this.ref()!;
    try {
      const es = await this.e.escenarios(z);
      if (z === this.ref()) this.escenarios.set(es);
    } catch (err) { this.e.fallo(err); }
  }

  abrir() {
    this.medidaElegida.set(this.resumen().medidaPrincipal ?? 'MITIGAR');
    this.error.set('');
    this.registrando.set(true);
  }

  async guardar(medida: string, prioridad: string, justificacion: string) {
    this.ocupado.set(true);
    this.error.set('');
    try {
      await this.e.registrarIntervencion({ ...this.ref()!, medida: medida as Medida, prioridad: prioridad as Prioridad, justificacion, costoEstimadoCop: this.costo() });
      this.registrando.set(false);
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.ocupado.set(false);
    }
  }
}
