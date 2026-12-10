import { Component, effect, inject, signal } from '@angular/core';
import { Estado, mensajeError } from './estado';
import { Escenarios, millones, num } from './modelos';

@Component({
  selector: 'app-simulador',
  template: `
    <h2>Simulador de impacto preventivo</h2>
    <label>Zona de amenaza
      <select [value]="zona()" (change)="seleccionar($any($event.target).value)">
        <option value="">Selecciona una zona</option>
        @for (p of territorio.plan()?.zonas ?? []; track p.zona.zona.id) {
          <option [value]="p.zona.zona.id">{{ p.zona.zona.nombre }}</option>
        }
      </select>
    </label>
    @if (cargando()) { <p role="status">Comparando escenarios…</p> }
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (resultado(); as r) {
      <p>Riesgo promedio de referencia: <strong>{{ f(r.escenarios[0]?.promedioAntes) }} de 100</strong>.</p>
      <div class="escenarios">
        @for (x of r.escenarios; track x.nombre) {
          <article>
            <h3>{{ x.nombre }}</h3>
            <p>Riesgo proyectado <b>{{ f(x.promedioDespues) }}</b> de 100</p>
            <meter min="0" max="100" [value]="x.promedioDespues" [attr.aria-label]="x.nombre + ': riesgo proyectado'"></meter>
            <dl>
              <div><dt>Inmuebles críticos</dt><dd>{{ f(x.criticosAntes) }} → {{ f(x.criticosDespues) }}</dd></div>
              <div><dt>Inmuebles que bajan de nivel</dt><dd>{{ f(x.inmueblesQueBajan) }}</dd></div>
              <div><dt>Personas en inmuebles que bajan</dt><dd>{{ f(x.personasQueBajan) }}</dd></div>
              <div><dt>Costo de referencia</dt><dd>{{ moneda(x.costoCop) }}</dd></div>
            </dl>
          </article>
        }
      </div>
      <details><summary>Supuestos de la proyección</summary>
        <ul>@for (supuesto of r.supuestos; track supuesto) { <li>{{ supuesto }}</li> }</ul>
      </details>
    }
  `,
  styles: `
    :host { display: grid; gap: 12px }
    h2 { padding-right: 38px }
    label { max-width: 420px }
    .escenarios { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 8px }
    article { padding: 14px; border: 1px solid var(--linea); border-radius: 8px; background: var(--fondo) }
    article h3 { margin-bottom: 10px }
    meter { width: 100% }
    dl { margin: 6px 0 0; font-size: 14px }
    dl div { display: flex; justify-content: space-between; gap: 8px; border-top: 1px solid var(--linea); padding: 5px 0 }
    dd { margin: 0; text-align: right; font-weight: 700 }
  `,
})
export class Simulador {
  readonly territorio = inject(Estado);
  readonly zona = signal('');
  readonly resultado = signal<Escenarios | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly f = num;
  readonly moneda = millones;
  private turno = 0;

  constructor() {
    effect(() => {
      this.territorio.version();
      this.turno++;
      this.zona.set('');
      this.resultado.set(null);
      this.error.set('');
      this.cargando.set(false);
    });
  }

  async seleccionar(id: string) {
    const turno = ++this.turno;
    this.zona.set(id);
    this.resultado.set(null);
    this.error.set('');
    this.cargando.set(!!id);
    if (!id) return;
    try {
      const resultado = await this.territorio.escenarios({ idZonaAmenaza: id });
      if (turno === this.turno) this.resultado.set(resultado);
    } catch (e) {
      if (turno === this.turno) this.error.set(mensajeError(e));
    } finally {
      if (turno === this.turno) this.cargando.set(false);
    }
  }
}
