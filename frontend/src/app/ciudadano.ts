import { Component, computed, DestroyRef, effect, ElementRef, inject, output, signal, untracked, viewChild } from '@angular/core';
import { AMENAZA, buscarBarrios, deCadaDiez, queSePropone } from './ciudadania';
import { Estado } from './estado';
import { Mapa } from './mapa';
import { num, TipoAmenaza } from './modelos';

const AMENAZAS: TipoAmenaza[] = ['inundacion', 'deslizamiento', 'incendio_forestal'];
const PREFIJO = '#barrio/';

/** Vista pública, pensada para el teléfono: solo totales por barrio y por zona. */
@Component({
  selector: 'app-ciudadano',
  imports: [Mapa],
  template: `
    <header>
      <a class="marca" href="#" (click)="$event.preventDefault(); ir(null)">CivicSense<small>Barranquilla</small></a>
      @if (e.sesion.actual()) {
        <button class="ingreso" (click)="e.sesion.cerrar()">Salir</button>
      } @else {
        <button class="ingreso" (click)="ingresar.emit()">Iniciar sesión</button>
      }
      <a class="sos" href="tel:123">Emergencias <b>123</b></a>
    </header>
    @if (e.origenDatos() && e.origenDatos() !== 'oficial') { <p class="origen">Datos de demostración. No muestran la situación real de los barrios.</p> }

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
        }
      </div>

      <div class="mapa">
        <app-mapa [ciudadano]="true" [zonas]="barrio()?.zonas ?? ninguna" />
      </div>

      <div class="abajo">
        @if (zonaTocada(); as z) {
          <section class="bloque tocada" aria-live="polite">
            <h2>{{ amenaza[z.tipoAmenaza].nombre }}</h2>
            <p>{{ amenaza[z.tipoAmenaza].frase }} Elige tu barrio para saber más:</p>
            <div class="fila">@for (b of barriosDe(z.id); track b.barrio) { <button class="principal" (click)="ir(b.barrio)">{{ b.barrio }}</button> }</div>
          </section>
        } @else { <p class="pista">Toca una zona de color para ver sus barrios.<span class="dedos"> Usa dos dedos para mover el mapa.</span></p> }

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
    </main>`,
  styles: `
    @media print { button, form, app-mapa { display: none !important } }
    :host { display: block; min-height: 100dvh; background: var(--papel); font-size: 17px }
    header { position: sticky; top: 0; z-index: 5; height: 60px; display: flex; align-items: center; gap: 12px; padding: 0 16px; background: #fff; border-bottom: 1px solid var(--linea) }
    .marca { margin-right: auto; color: var(--accion); font-size: 22px; font-weight: 900; letter-spacing: -0.02em; line-height: 1; text-decoration: none }
    .marca small { display: block; margin-top: 3px; color: var(--tinta); font-size: 13px; font-weight: 600; letter-spacing: 0 }
    .ingreso { display: none }
    .sos { display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; border-radius: 6px; background: #b00d28; color: #fff; font-size: 15px; font-weight: 700; text-decoration: none }
    .sos b { font-size: 19px; font-weight: 900 }
    .origen { padding: 7px 16px; background: #fff3c4; font-size: 14px }

    .portada { display: grid; gap: 12px; padding: 28px 16px 30px; background: var(--accion); color: #fff }
    h1 { font-size: clamp(34px, 10vw, 46px); font-weight: 900; line-height: 1.02; letter-spacing: -0.025em; text-wrap: balance }
    h1:focus { outline: 0 }
    .portada p { max-width: 34ch; font-size: 18px; line-height: 1.4 }
    form { display: flex; margin-top: 6px }
    form input { -webkit-appearance: none; appearance: none; flex: 1; height: 54px; padding: 0 14px; border: 0; border-radius: 6px 0 0 6px; font-size: 18px; color: var(--tinta) }
    form input::placeholder { color: var(--tenue); opacity: 1 }
    form button { height: 54px; padding: 0 20px; border: 0; border-radius: 0 6px 6px 0; background: var(--acento); color: var(--tinta); font-size: 17px; font-weight: 800 }
    .portada :focus-visible { outline-color: #fff }
    .portada form :focus-visible { outline: 3px solid var(--tinta); outline-offset: -3px }
    .resultados { display: grid; max-height: 320px; overflow-y: auto; background: #fff; color: var(--tinta); border-radius: 6px }
    .resultados button { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 52px; padding: 8px 14px; border: 0; border-bottom: 1px solid var(--linea); border-radius: 0; background: none; text-align: left; font-weight: 400 }
    .resultados button:last-child { border-bottom: 0 }
    .resultados button:hover { background: #edf2fd }
    .resultados :focus-visible { outline: 3px solid var(--accion); outline-offset: -3px }
    .resultados span { color: var(--tenue); font-size: 15px }
    .resultados p { padding: 14px; max-width: none; font-size: 16px }
    .ficha { gap: 4px; padding-top: 12px }
    .volver { justify-self: start; min-height: 44px; padding: 0; border: 0; background: none; color: #fff; font-weight: 700; text-decoration: underline; text-underline-offset: 4px }

    .bloque { display: grid; gap: 12px; padding: 26px 16px }
    .bloque h2 { font-size: 25px; font-weight: 800 }
    .bloque h3 { font-size: 18px; font-weight: 800 }
    .abajo > .bloque + .bloque, footer { border-top: 1px solid var(--linea) }
    .casas { display: flex; gap: 4px }
    /* Ancho y alto explícitos: Safari no deduce el tamaño de un SVG que solo trae viewBox. */
    .casas svg { display: block; flex: none; width: min(36px, 7.6vw); height: min(36px, 7.6vw) }
    .casas path { fill: #fff; stroke: #8792a5; stroke-width: 1.5; stroke-linejoin: round }
    .casas .si path { fill: var(--alto); stroke: #9c4a00 }
    .dato { font-size: 22px; line-height: 1.3 }
    .dato b { font-weight: 900 }
    .tenue, .pista { font-size: 16px }
    .compartir { justify-self: start; min-height: 46px; border: 2px solid var(--accion); color: var(--accion); font-weight: 800 }

    .mapa { height: 58vh; min-height: 320px; max-height: 520px }
    app-mapa { height: 100% }
    .pista { padding: 10px 16px; background: var(--fondo); color: var(--tenue) }
    .dedos { display: none }
    @media (pointer: coarse) { .dedos { display: inline } }
    .tocada { background: #edf2fd }
    .tocada button { min-height: 46px }

    article { display: grid; gap: 6px; padding-bottom: 8px }
    h3, summary { display: flex; align-items: center; gap: 10px }
    i { flex: none; width: 16px; height: 16px; border-radius: 3px }
    i.inundacion { background: #1f5fbf }
    i.deslizamiento { background: #7a4a21 }
    i.incendio_forestal { background: #a02c86 }
    .propuesta { padding-left: 12px; border-left: 4px solid var(--acento) }
    details { border-bottom: 1px solid var(--linea) }
    summary { min-height: 54px; font-size: 18px; font-weight: 800; cursor: pointer; list-style: none }
    summary::-webkit-details-marker { display: none }
    summary::after { content: '+'; margin-left: auto; color: var(--accion); font-size: 28px; font-weight: 400; line-height: 1 }
    details[open] summary::after { content: '−' }
    h4 { margin: 4px 0 6px; font-size: 16px }
    details ul { margin: 0 0 16px; padding-left: 20px; display: grid; gap: 7px }
    .llamar { display: grid; place-items: center; min-height: 54px; margin-top: 6px; border-radius: 6px; background: #b00d28; color: #fff; font-weight: 800; font-size: 18px; text-decoration: none }
    .lista { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; margin: 0 0 12px; padding: 0 }
    .lista button { width: 100%; min-height: 48px; padding: 6px 0; border: 0; border-bottom: 1px solid var(--linea); border-radius: 0; background: none; color: var(--accion); text-align: left; font-weight: 700 }
    .lista button:hover { border-color: var(--accion) }
    footer { display: grid; justify-items: start; gap: 12px; padding: 24px 16px 40px; background: var(--fondo); font-size: 15px }
    footer button { min-height: 44px }

    @media (min-width: 900px) {
      header { padding: 0 28px }
      .ingreso { display: block }
      main { display: grid; grid-template-columns: minmax(400px, 500px) minmax(0, 1fr); grid-template-rows: auto 1fr }
      .arriba, .abajo { grid-column: 1 }
      .mapa { grid-column: 2; grid-row: 1 / -1; position: sticky; top: 60px; height: calc(100dvh - 96px); max-height: none }
      .portada, .bloque, footer { padding-left: 28px; padding-right: 28px }
      .pista { padding-left: 28px; padding-right: 28px }
      footer .enlace { display: none }
    }`,
})
export class Ciudadano {
  imprimir() { window.print(); }
  readonly e = inject(Estado);
  readonly ingresar = output();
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
