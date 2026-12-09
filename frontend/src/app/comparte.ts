import { Component, computed, input } from '@angular/core';
import { NIVELES, Nivel, num, texto } from './modelos';

/** Distribución por nivel: barra proporcional con conteos directos. */
@Component({
  selector: 'app-distribucion',
  template: `
    <div class="barra" aria-hidden="true">
      @for (n of partes(); track n.nivel) { @if (n.cantidad) { <span [class]="n.nivel" [style.flex-grow]="n.cantidad"></span> } }
    </div>
    <ul>
      @for (n of partes(); track n.nivel) { <li><span class="punto" [class]="n.nivel" aria-hidden="true">{{ t(n.nivel)[0] }}</span>{{ t(n.nivel) }} <b>{{ f(n.cantidad) }}</b></li> }
    </ul>`,
  styles: `
    :host { display: block }
    .barra { display: flex; gap: 2px; height: 16px; border-radius: 3px; overflow: hidden; background: var(--fondo) }
    .barra span { flex-basis: 0; min-width: 3px }
    ul { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 8px 0 0; padding: 0; font-size: 14px }
    li { display: flex; align-items: center; gap: 5px }`,
})
export class Distribucion {
  readonly conteos = input.required<Record<Nivel, number>>();
  readonly partes = computed(() => NIVELES.map((nivel) => ({ nivel, cantidad: this.conteos()[nivel] ?? 0 })));
  readonly t = texto;
  readonly f = num;
}
