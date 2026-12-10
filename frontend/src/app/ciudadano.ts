import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, effect, ElementRef, inject, output, signal, untracked, viewChild } from '@angular/core';
import { AMENAZA, buscarBarrios, deCadaDiez, queSePropone } from './ciudadania';
import { Asistente, Contexto } from './asistente';
import { Estado } from './estado';
import { Mapa } from './mapa';
import { num, TipoAmenaza } from './modelos';

const AMENAZAS: TipoAmenaza[] = ['inundacion', 'deslizamiento', 'incendio_forestal'];
const PREFIJO = '#barrio/';

/** Vista pública, pensada para el teléfono: solo totales por barrio y por zona. */
@Component({
  selector: 'app-ciudadano',
  imports: [Mapa, Asistente, NgTemplateOutlet],
  template: `
    <ng-template #robot>
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M16 5v4M4 16h3m18 0h3"/>
        <circle cx="16" cy="4" r="1.3" fill="currentColor"/>
        <path d="M12 9h8a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5h-5l-5 4v-4a5 5 0 0 1-3-5v-5a5 5 0 0 1 5-5Z"/>
        <path d="M12 15v1m8-1v1m-6 3a3 3 0 0 0 4 0"/>
      </svg>
    </ng-template>

    <header>
      <a class="marca" href="#" (click)="$event.preventDefault(); ir(null)"><span>CivicSense<small>Barranquilla</small></span></a>
      @if (e.sesion.actual()) {
        <button class="ingreso" (click)="e.sesion.cerrar()">Salir</button>
      } @else {
        <button class="ingreso" (click)="ingresar.emit()">Iniciar sesión</button>
      }
      <a class="sos" href="tel:123">Emergencias <b>123</b></a>
    </header>
    @if (e.origenDatos() === 'sintetico') { <p class="origen">Datos de demostración. No muestran la situación real de los barrios.</p> }

    <main [class.en-barrio]="barrio()">
      <div class="arriba">
        @if (barrio(); as b) {
          <section class="portada ficha">
            <button class="volver" (click)="ir(null)">Ver todos los barrios</button>
            <h1 #titulo tabindex="-1">{{ b.barrio }}</h1>
            <p>Localidad {{ b.localidad }}</p>
          </section>
          <section class="bloque">
            @if (b.enRiesgoAlto !== null) {
            <div class="casas" aria-hidden="true">
              @for (i of diez; track i) { <svg viewBox="0 0 24 24" [class.si]="i <= proporcion()"><path d="M12 2.5 1.8 11.4h2.9V21.5h14.6V11.4h2.9z" /></svg> }
            </div>
            @if (b.enRiesgoAlto) {
              <p class="dato">Cerca de <b>{{ proporcion() }} de cada 10</b> inmuebles evaluados están en riesgo alto o crítico.</p>
            } @else { <p class="dato">Ningún inmueble evaluado está en riesgo alto o crítico.</p> }
            } @else { <p class="dato">Consulta las amenazas y recomendaciones de este barrio.</p> }
            @if (b.inmuebles !== null && b.personas !== null) {
              <p class="tenue">Se evaluaron {{ f(b.inmuebles) }} inmuebles dentro de zonas de amenaza, donde viven {{ f(b.personas) }} personas.</p>
            }
            @if (puedeCompartir) { <button class="compartir" (click)="compartir(b.barrio)">Compartir con mis vecinos</button> }
          </section>
        } @else {
          <section class="portada">
            <p class="subtitulo">Prevención en Barranquilla</p>
            <h1 #titulo tabindex="-1">¿Cómo está tu barrio?</h1>
            <p>Mira qué peligros naturales hay cerca y cómo cuidar a tu familia.</p>
            <form role="search" (submit)="$event.preventDefault(); primero()">
              <input type="search" aria-label="Escribe el nombre de tu barrio" placeholder="Escribe tu barrio" autocomplete="off" enterkeyhint="search" [value]="consulta()" (input)="consulta.set($any($event.target).value)" />
              <button>Buscar</button>
            </form>
            @if (consulta().trim()) {
              <div class="resultados" aria-live="polite">
                @for (b of hallados(); track b.barrio) {
                  <button (click)="ir(b.barrio)"><b>{{ b.barrio }}</b><span>{{ b.localidad }}</span></button>
                } @empty {
                  <p>No encontramos «{{ consulta().trim() }}». Aquí solo aparecen los {{ e.barrios().length }} barrios que ya se evaluaron. Que el tuyo no esté no significa que no tenga riesgo.</p>
                }
              </div>
            }
          </section>
          <figure class="paisaje" aria-label="Ilustración del paisaje ribereño de Barranquilla">
            <figcaption>Paisaje ribereño · Ilustración</figcaption>
          </figure>
        }
      </div>

      <aside class="recordatorio">
        <div><b>¿Tienes dudas sobre el riesgo en tu barrio?</b><p>Brisa te ayuda a consultar las amenazas y a prepararte.</p></div>
        <button type="button" (click)="abrirBrisa(null)">Pregúntale a Brisa</button>
      </aside>

      <section class="mapa" aria-labelledby="mapa-ciudadano-titulo">
        <header class="cab-mapa"><h2 id="mapa-ciudadano-titulo">Mapa de riesgo y amenazas</h2><p>Toca un polígono o elige una zona.<span class="dedos"> Usa dos dedos para mover el mapa.</span></p></header>
        <app-mapa [ciudadano]="true" [zonas]="barrio()?.zonas ?? ninguna" (consultar)="abrirBrisa($event)" />
      </section>

      <div class="abajo">
        @if (zonaTocada(); as z) {
          <section class="bloque tocada" aria-live="polite">
            <h2>Barrios de {{ z.nombre }}</h2>
            <div class="fila">@for (b of barriosDe(z.id); track b.barrio) { <button class="principal" (click)="ir(b.barrio)">{{ b.barrio }}</button> }</div>
          </section>
        }

        @if (barrio()) {
          <section class="bloque">
            <h2>Qué puede pasar aquí</h2>
            @for (z of zonasDelBarrio(); track z.id) {
              <article>
                <h3><i [class]="z.tipoAmenaza"></i>{{ amenaza[z.tipoAmenaza].nombre }}</h3>
                <p>{{ amenaza[z.tipoAmenaza].frase }}</p>
                <p class="propuesta"><b>Qué se propone hacer:</b> {{ queSePropone(z).toLowerCase() }}.</p>
              </article>
            }
            <p class="tenue">Son propuestas de planeación, no obras aprobadas. Un técnico debe evaluarlas primero.</p>
          </section>
        }

        <section class="bloque">
          <h2>Cómo cuidar a tu familia</h2>
          @for (a of consejos(); track a) {
            <details [open]="!!barrio()">
              <summary><i [class]="a"></i>{{ amenaza[a].nombre }}</summary>
              <h4>Desde hoy</h4>
              <ul>@for (c of amenaza[a].antes; track c) { <li>{{ c }}</li> }</ul>
              <h4>Si ya está pasando</h4>
              <ul>@for (c of amenaza[a].durante; track c) { <li>{{ c }}</li> }</ul>
            </details>
          }
          <a class="llamar" href="tel:123">Si hay peligro, llama al 123</a>
        </section>

        @if (!barrio()) {
          <section class="bloque">
            <h2>Barrios evaluados</h2>
            @for (l of porLocalidad(); track l.localidad) {
              <h3>{{ l.localidad }}</h3>
              <ul class="lista">@for (b of l.barrios; track b.barrio) { <li><button (click)="ir(b.barrio)">{{ b.barrio }}</button></li> }</ul>
            } @empty {
              @if (e.cargando()) { <p role="status">Cargando los barrios…</p> }
              @else { <p>No pudimos cargar los barrios.</p><button (click)="e.cargarPublico()">Intentar de nuevo</button> }
            }
          </section>
        }

        <footer>
          <button class="imprimir" (click)="imprimir()">Imprimir guía preventiva</button>
          <p>Esta página ayuda a prevenir y no envía alertas de emergencia. Muestra solo totales por barrio: las direcciones y los datos de las familias son reservados.</p>
          @if (e.sesion.actual()) {
            <button class="enlace" (click)="e.sesion.cerrar()">Salir</button>
          } @else {
            <button class="enlace" (click)="ingresar.emit()">Iniciar sesión</button>
          }
        </footer>
      </div>
    </main>
    <button type="button" class="flotante" aria-label="Abrir chat con Brisa" aria-haspopup="dialog"
      aria-controls="dialogo-brisa" [attr.aria-expanded]="brisaAbierta()" (click)="abrirBrisa()">
      <ng-container [ngTemplateOutlet]="robot" /><span>Brisa</span>
    </button>
    <dialog #dialogo id="dialogo-brisa" class="dialogo-brisa" aria-labelledby="brisa-titulo" (close)="brisaAbierta.set(false)">
      <header class="cab-brisa">
        <ng-container [ngTemplateOutlet]="robot" />
        <div><h2 id="brisa-titulo">Brisa</h2><p>Guía de prevención de Barranquilla</p></div>
        <button type="button" aria-label="Cerrar chat" autofocus (click)="dialogo.close()">×</button>
      </header>
      @if (brisaIniciada()) {
        <div class="contenido-brisa">
          @if (zonaBrisa()) {
            <button type="button" class="enlace cambiar-contexto" (click)="zonaBrisa.set(null)">Consultar por barrio</button>
          } @else if (!barrio()) {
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
          @if (barrio() || barrioBrisa() || zonaBrisa()) {
            <app-asistente modo="ciudadano" [barrio]="barrio() ?? barrioBrisa()" [contexto]="zonaBrisa()" [integrado]="true" />
          }
        </div>
      }
    </dialog>`,
  styles: `
    @media print { button, form, .mapa, .paisaje, .dialogo-brisa, .recordatorio { display: none !important } }
    :host { display: block; min-height: 100dvh; background: var(--fondo); font-size: 16px }
    :host > header { position: sticky; top: 0; z-index: 5; min-height: 68px; display: flex; align-items: center; gap: 12px; padding: 10px max(16px, calc((100vw - 1320px) / 2)); background: var(--papel); border-bottom: 1px solid var(--linea); border-top: 4px solid var(--accion) }
    .marca { margin-right: auto; display: flex; align-items: center; gap: 10px; color: var(--tinta); font-size: 22px; font-weight: 900; letter-spacing: -.045em; line-height: 1; text-decoration: none }
    .marca small { display: block; margin-top: 4px; color: var(--tenue); font-size: 12px; font-weight: 720; letter-spacing: 0 }
    .ingreso { display: none }
    .sos { display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 12px; border-radius: 9px; background: #f8eaeb; color: #8b2032; font-size: 13px; font-weight: 750; text-decoration: none }
    .sos b { font-size: 17px }
    .origen { padding: 7px max(16px, calc((100vw - 1320px) / 2)); color: #fff; background: var(--accion); font-size: 13px }
    main { max-width: 1370px; display: grid; gap: 16px; padding: clamp(14px, 2.3vw, 32px); margin: auto }
    .arriba { display: grid; gap: 0; background: #f9fbff; border: 1px solid var(--linea); border-radius: 20px; overflow: hidden }
    .portada { display: grid; align-content: center; gap: 12px; min-width: 0; padding: clamp(20px, 4vw, 56px) }
    h1 { max-width: 13ch; font-size: clamp(37px, 6vw, 76px); font-weight: 900; line-height: .99; letter-spacing: -.06em; text-wrap: balance }
    .portada > p:not(.subtitulo) { max-width: 37ch; font-size: clamp(16px, 2vw, 20px); color: var(--tenue) }
    .paisaje { min-height: 130px; position: relative; margin: 0; align-self: stretch; background: #294f4b url('/paisaje-barranquilla.webp') center 54% / cover no-repeat }
    figcaption { position: absolute; bottom: 10px; right: 12px; border-radius: 6px; padding: 4px 8px; color: #fff; background: #173531df; font-size: 11px }
    form { display: flex; gap: 8px; margin-top: 6px; max-width: 480px }
    form input { flex: 1; min-height: 50px; background: var(--papel); padding: 0 12px; font-size: 16px }
    form button { min-height: 50px; padding: 0 16px; background: var(--accion); border-color: var(--accion); color: #fff; font-weight: 800 }
    .resultados { display: grid; max-height: 280px; overflow-y: auto; max-width: 480px; background: var(--papel); color: var(--tinta); border: 1px solid var(--linea); border-radius: 10px; box-shadow: var(--sombra) }
    .resultados button { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 48px; padding: 8px 12px; border: 0; border-bottom: 1px solid var(--linea); border-radius: 0; text-align: left }
    .resultados button:last-child { border-bottom: 0 }
    .resultados button:hover { background: var(--acento) }
    .resultados :focus-visible { outline-offset: -3px }
    .resultados span { color: var(--tenue); font-size: 14px }
    .resultados p { padding: 12px }
    .ficha { gap: 12px }
    .ficha h1 { max-width: 19ch; font-size: clamp(36px, 5vw, 62px) }
    .volver { justify-self: start; min-height: 44px; padding: 0; border: 0; background: none; color: var(--accion); font-weight: 800; text-decoration: underline; text-underline-offset: 4px }
    .bloque { display: grid; gap: 12px; padding: clamp(16px, 2.4vw, 26px) }
    .bloque h3 { font-size: 17px; font-weight: 800 }
    .recordatorio { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; border: 1px solid #ceddf6; border-radius: 14px; padding: 12px 16px; background: #eef4ff }
    .recordatorio p { color: var(--tenue); font-size: 14px }
    .recordatorio button { color: var(--accion); border-color: #a8c1ee }
    .flotante { position: fixed; z-index: 6; bottom: max(16px, env(safe-area-inset-bottom)); right: max(16px, env(safe-area-inset-right)); display: flex; align-items: center; gap: 7px; min-height: 54px; padding: 8px 15px 8px 11px; border: 2px solid white; border-radius: 30px; background: var(--accion); color: white; font-weight: 850; box-shadow: 0 6px 24px #173e7460 }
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
    main { padding-bottom: 84px }
    @media (max-width: 540px) {
      .dialogo-brisa { inset-inline: 0; width: 100%; border-radius: 20px 20px 0 0 }
      .flotante { min-height: 48px; padding-block: 5px }
    }
    .abajo { display: grid; gap: 14px; align-content: start }
    .abajo > .bloque, footer, .mapa { background: var(--papel); border: 1px solid var(--linea); border-radius: 16px }
    .arriba > .bloque { background: var(--papel); border-top: 1px solid var(--linea) }
    .casas { display: flex; gap: 4px }
    .casas svg { display: block; flex: none; width: min(36px, 7.2vw); height: min(36px, 7.2vw) }
    .casas path { fill: #f5faf6; stroke: #a97a63; stroke-width: 1.5; stroke-linejoin: round }
    .casas .si path { fill: #e7b178; stroke: #82531e }
    .dato { font-size: 21px; line-height: 1.35 }
    .compartir { justify-self: start; min-height: 44px; color: var(--accion); font-weight: 800 }
    .mapa { display: grid; grid-template-rows: auto minmax(290px, 1fr); height: clamp(435px, 65svh, 650px); overflow: hidden }
    .cab-mapa { padding: 15px 18px; border-bottom: 1px solid var(--linea) }
    .cab-mapa h2 { font-size: 22px }
    .cab-mapa p { color: var(--tenue); font-size: 14px }
    .dedos { display: none }
    @media (pointer: coarse) { .dedos { display: inline } }
    article { display: grid; gap: 6px; padding-bottom: 9px }
    h3, summary { display: flex; align-items: center; gap: 9px }
    i { flex: none; width: 11px; height: 11px; border-radius: 50% }
    i.inundacion { background: #217b9f }
    i.deslizamiento { background: #8b5437 }
    i.incendio_forestal { background: #933c76 }
    .propuesta { padding-left: 12px; border-left: 3px solid var(--accion) }
    details { border-bottom: 1px solid var(--linea) }
    summary { min-height: 49px; font-weight: 800; cursor: pointer; list-style: none }
    summary::-webkit-details-marker { display: none }
    summary::after { content: '+'; margin-left: auto; color: var(--accion); font-size: 21px; line-height: 1 }
    details[open] summary::after { content: '−' }
    h4 { margin: 4px 0 6px; font-size: 16px }
    details ul { margin: 0 0 15px; padding-left: 20px; display: grid; gap: 7px }
    .llamar { display: grid; place-items: center; min-height: 46px; border: 1px solid #e8cbd0; border-radius: 8px; background: #fbefef; color: #8b2032; font-weight: 800; text-decoration: none }
    .lista { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; margin: 0 0 8px; padding: 0 }
    .lista button { width: 100%; min-height: 44px; border: 0; border-bottom: 1px solid var(--linea); border-radius: 0; background: none; color: var(--accion); text-align: left; padding: 6px 0 }
    footer { display: grid; justify-items: start; gap: 11px; padding: 18px; color: var(--tenue); font-size: 14px }
    footer button { min-height: 44px }
    @media (min-width: 900px) {
      .ingreso { display: block }
      main { grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); align-items: start }
      .arriba { grid-column: 1 / -1; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); min-height: 345px }
      .en-barrio .arriba { min-height: auto }
      .arriba > .bloque { border-top: 0; border-left: 1px solid var(--linea); align-content: center }
      .mapa { position: sticky; top: 84px }
      footer .enlace { display: none }
    }
    @media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto } }`,
})
export class Ciudadano {
  imprimir() { window.print(); }
  readonly e = inject(Estado);
  readonly ingresar = output();
  readonly brisaIniciada = signal(false);
  readonly brisaAbierta = signal(false);
  readonly zonaBrisa = signal<Contexto | null>(null);
  private readonly nombreBarrioBrisa = signal('');
  readonly barrioBrisa = computed(() => this.e.barrios().find(b => b.barrio === this.nombreBarrioBrisa()) ?? null);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  abrirBrisa(zona?: Contexto | null) {
    if (zona !== undefined) this.zonaBrisa.set(zona);
    this.brisaIniciada.set(true);
    this.dialogo().nativeElement.showModal();
    this.brisaAbierta.set(true);
  }

  elegirBarrioBrisa(nombre: string) { this.nombreBarrioBrisa.set(nombre); }
  readonly amenaza = AMENAZA;
  readonly queSePropone = queSePropone;
  readonly f = num;
  readonly diez = Array.from({ length: 10 }, (_, i) => i + 1);
  readonly ninguna: string[] = [];
  readonly puedeCompartir = 'share' in navigator || 'clipboard' in navigator;
  private titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  readonly consulta = signal('');
  readonly hallados = computed(() => buscarBarrios(this.e.barrios(), this.consulta()));
  /** El barrio vive en la dirección: así funcionan el botón atrás del teléfono y los enlaces compartidos. */
  private elegido = signal(leerBarrio());
  readonly barrio = computed(() => this.e.barrios().find((b) => b.barrio === this.elegido()) ?? null);
  readonly proporcion = computed(() => { const b = this.barrio(); return b ? deCadaDiez(b.enRiesgoAlto ?? 0, b.inmuebles ?? 0) : 0; });
  readonly zonasDelBarrio = computed(() => { const b = this.barrio(); return b ? this.e.publicas().filter((z) => b.zonas.includes(z.id)) : []; });
  readonly consejos = computed(() => (this.barrio() ? AMENAZAS.filter((a) => this.zonasDelBarrio().some((z) => z.tipoAmenaza === a)) : AMENAZAS));
  readonly zonaTocada = computed(() => { const s = this.e.seleccion(); return s?.tipo === 'amenaza' ? (this.e.publicas().find((z) => z.id === s.id) ?? null) : null; });
  readonly porLocalidad = computed(() => {
    const grupos = new Map<string, { localidad: string; barrios: ReturnType<Estado['barrios']> }>();
    for (const b of this.e.barrios()) {
      if (!grupos.has(b.localidad)) grupos.set(b.localidad, { localidad: b.localidad, barrios: [] });
      grupos.get(b.localidad)!.barrios.push(b);
    }
    return [...grupos.values()];
  });

  constructor() {
    const alNavegar = () => {
      this.elegido.set(leerBarrio());
      this.consulta.set('');
      this.zonaBrisa.set(null);
      this.e.seleccion.set(null);
      scrollTo(0, 0);
      setTimeout(() => this.titulo()?.nativeElement.focus({ preventScroll: true }));
    };
    addEventListener('hashchange', alNavegar);
    inject(DestroyRef).onDestroy(() => { removeEventListener('hashchange', alNavegar); document.title = 'CivicSense'; });
    effect(() => { const b = this.barrio(); document.title = b ? `${b.barrio} | CivicSense` : 'CivicSense'; });
    effect(() => {
      // Enlace a un barrio que no está en los datos: volver a la portada en vez de quedar a medias.
      if (this.e.barrios().length && this.elegido() && !this.barrio()) untracked(() => this.ir(null));
    });
  }

  ir(barrio: string | null) { location.hash = barrio ? PREFIJO + encodeURIComponent(barrio) : ''; }
  primero() { const b = this.hallados()[0]; if (b) this.ir(b.barrio); }
  barriosDe(idZona: string) { return this.e.barrios().filter((b) => b.zonas.includes(idZona)); }

  async compartir(barrio: string) {
    try {
      if ('share' in navigator) await navigator.share({ title: `${barrio} | CivicSense`, text: `Mira los riesgos de ${barrio} y cómo prepararnos.`, url: location.href });
      else { await (navigator as Navigator).clipboard.writeText(location.href); this.e.avisar('Enlace copiado'); }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') this.e.avisar('No se pudo compartir. Copia la dirección de la página', true);
    }
  }
}

function leerBarrio(): string | null {
  if (!location.hash.startsWith(PREFIJO)) return null;
  try { return decodeURIComponent(location.hash.slice(PREFIJO.length)); } catch { return null; }
}
