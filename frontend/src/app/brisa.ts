import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Asistente, Contexto, VisitaAsistente } from './asistente';
import { Estado } from './estado';
import { BarrioPublico } from './modelos';

@Component({
  selector: 'app-brisa',
  imports: [Asistente, NgTemplateOutlet],
  template: `
    <ng-template #robot>
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M16 5v4M4 16h3m18 0h3"/>
        <circle cx="16" cy="4" r="1.3" fill="currentColor"/>
        <path d="M12 9h8a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5h-5l-5 4v-4a5 5 0 0 1-3-5v-5a5 5 0 0 1 5-5Z"/>
        <path d="M12 15v1m8-1v1m-6 3a3 3 0 0 0 4 0"/>
      </svg>
    </ng-template>

    <button type="button" class="flotante" #flotante [class.oculto]="ocultarBoton() || brisaAbierta()" aria-label="Abrir chat con Brisa" aria-haspopup="dialog"
      aria-controls="dialogo-brisa" [attr.aria-expanded]="brisaAbierta()" (click)="abrirDesdeBoton()">
      <ng-container [ngTemplateOutlet]="robot" /><span>Brisa</span>
    </button>
    <dialog #dialogo id="dialogo-brisa" class="dialogo-brisa" aria-labelledby="brisa-titulo" (close)="alCerrar()">
      <header class="cab-brisa">
        <ng-container [ngTemplateOutlet]="robot" />
        <div><h2 id="brisa-titulo">Brisa</h2><p>{{ subtitulo() }}</p></div>
        <button type="button" aria-label="Cerrar chat" autofocus (click)="dialogo.close()">×</button>
      </header>
      @if (brisaIniciada()) {
        <div class="contenido-brisa">
          @if (modo() === 'ciudadano' && zonaBrisa()) {
            <button type="button" class="enlace cambiar-contexto" (click)="zonaBrisa.set(null)">Consultar por barrio</button>
          } @else if (modo() === 'ciudadano' && !barrio()) {
            @if (!barrioBrisa()) { <p class="bienvenida">Hola, soy Brisa. Elige un barrio para conversar sobre sus riesgos y cómo prepararte.</p> }
            <label class="barrio-chat">Barrio de consulta
              <select [value]="barrioBrisa()?.barrio ?? ''" (change)="elegirBarrioBrisa($any($event.target).value)">
                <option value="">Selecciona un barrio</option>
                @for (grupo of porLocalidad(); track grupo.localidad) {
                  <optgroup [label]="grupo.localidad">
                    @for (b of grupo.barrios; track b.barrio) { <option [value]="b.barrio">{{ b.barrio }}</option> }
                  </optgroup>
                }
              </select>
            </label>
          }
          @if (modo() !== 'ciudadano' && zonaBrisa()) {
            <button type="button" class="enlace cambiar-contexto" (click)="limpiarContexto()">
              {{ modo() === 'admin' ? 'Consultar otra zona' : 'Consultar otra visita' }}
            </button>
          }
          @if (modo() !== 'ciudadano' || barrio() || barrioBrisa() || zonaBrisa()) {
            <app-asistente [modo]="modo()" [visitas]="visitas()" [barrio]="barrio() ?? barrioBrisa()" [contexto]="zonaBrisa()" [integrado]="true" />
          }
        </div>
      }
    </dialog>`,
  styles: `
    :host { display: contents }
    @media print { :host { display: none } }
    .flotante { position: fixed; z-index: 6; bottom: max(16px, env(safe-area-inset-bottom)); right: max(16px, env(safe-area-inset-right)); display: flex; align-items: center; gap: 7px; min-height: 54px; padding: 8px 15px 8px 11px; border: 2px solid white; border-radius: 30px; background: var(--accion); color: white; font-weight: 850; box-shadow: 0 6px 24px #173e7460 }
    .flotante.oculto { visibility: hidden }
    .flotante svg, .cab-brisa svg { width: 30px; height: 30px; flex: none }
    .dialogo-brisa { width: min(430px, calc(100% - 24px)); max-width: none; max-height: min(720px, calc(100dvh - 24px)); inset: auto max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) auto; margin: 0; padding: 0; overflow: hidden; border: 1px solid var(--linea); border-radius: 20px; color: var(--tinta); background: var(--papel); box-shadow: 0 18px 44px #17263540 }
    .dialogo-brisa[open] { display: flex; flex-direction: column }
    .dialogo-brisa::backdrop { background: #17263536 }
    .cab-brisa { display: flex; flex: none; align-items: center; gap: 12px; padding: 12px 15px; color: #fff; background: var(--accion) }
    .cab-brisa h2 { font-size: 23px }
    .cab-brisa p { font-size: 13px; color: #ebf2ff }
    .cab-brisa button { flex: none; margin-left: auto; min-width: 44px; min-height: 44px; padding: 0; font-size: 24px; line-height: 1; color: #fff; background: transparent; border-color: #8caee9 }
    .cab-brisa button:focus-visible { outline-color: #fff }
    .contenido-brisa { overflow: auto; overscroll-behavior: contain }
    .bienvenida { padding: 16px 16px 0; color: var(--tenue) }
    .barrio-chat { padding: 12px 16px }
    .cambiar-contexto { margin: 6px 16px 0 }
    @media (max-width: 540px) {
      .dialogo-brisa { inset-inline: 0; width: 100%; border-radius: 20px 20px 0 0 }
      .flotante { min-height: 48px; padding-block: 5px }
    }
`,
})
export class Brisa {
  readonly ocultarBoton = input(false);
  readonly modo = input<'ciudadano' | 'admin' | 'inspector'>('ciudadano');
  readonly barrio = input<BarrioPublico | null>(null);
  readonly porLocalidad = input<readonly { localidad: string; barrios: readonly BarrioPublico[] }[]>([]);
  readonly visitas = input<readonly VisitaAsistente[]>([]);
  readonly subtitulo = computed(() => ({
    ciudadano: 'Guía de prevención de Barranquilla',
    admin: 'Asistente de planeación territorial',
    inspector: 'Asistente de tus visitas asignadas',
  })[this.modo()]);
  private readonly e = inject(Estado);
  readonly brisaIniciada = signal(false);
  readonly brisaAbierta = signal(false);
  readonly zonaBrisa = signal<Contexto | null>(null);
  private readonly nombreBarrioBrisa = signal('');
  readonly barrioBrisa = computed(() => this.e.barrios().find(b => b.barrio === this.nombreBarrioBrisa()) ?? null);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  private readonly flotante = viewChild.required<ElementRef<HTMLButtonElement>>('flotante');
  private desdeBoton = false;

  abrirDesdeBoton() {
    this.desdeBoton = true;
    this.abrir();
  }

  alCerrar() {
    this.brisaAbierta.set(false);
    if (this.desdeBoton && !this.ocultarBoton()) requestAnimationFrame(() => this.flotante()?.nativeElement.focus());
    this.desdeBoton = false;
  }

  abrir(zona?: Contexto | null) {
    if (zona !== undefined) this.zonaBrisa.set(zona);
    this.brisaIniciada.set(true);
    if (!this.dialogo().nativeElement.open) this.dialogo().nativeElement.showModal();
    this.brisaAbierta.set(true);
  }

  limpiarContexto() { this.zonaBrisa.set(null); }

  elegirBarrioBrisa(nombre: string) { this.nombreBarrioBrisa.set(nombre); }
}
