import { BARRANQUILLA } from './encuadre-barranquilla';
import { AfterViewInit, Component, computed, effect, ElementRef, inject, input, OnDestroy, output, signal, untracked, viewChild } from '@angular/core';
import { Contexto } from './asistente';
import { BASES, BASES_MAPA, BaseMapa } from './bases-mapa';
import { AMENAZA } from './ciudadania';
import L from 'leaflet';
import { Estado, SIN_FILTROS } from './estado';
import type { Mapa3d } from './mapa-3d';
import { COLOR_AMENAZA, COLOR_NIVEL, Nivel, NIVELES, num, PropAmenaza, texto, TipoAmenaza, Zona } from './modelos';

const CENTRO = BARRANQUILLA.centro;
const TINTA = '#3b2925';
const SIN_DATO = '#87776c';
const AMENAZAS: TipoAmenaza[] = ['inundacion', 'deslizamiento', 'incendio_forestal'];
type ColorMapa = 'riesgo' | 'amenaza';
type NivelMapa = Nivel | 'SIN_DATO';
interface PropMapa extends PropAmenaza {
  nivelRiesgo: Nivel | null;
  promedio: number | null;
  colorMapa: string;
}

function nivelPromedio(puntaje: number): Nivel {
  const p = Math.round(puntaje);
  return p >= 75 ? 'CRITICO' : p >= 50 ? 'ALTO' : p >= 25 ? 'MEDIO' : 'BAJO';
}
const RADIO = { CRITICO: 7.5, ALTO: 5.5, MEDIO: 4.5, BAJO: 4 };

@Component({
  selector: 'app-mapa',
  template: `
    <div #lienzo class="lienzo" [class.oculto]="modo3d()" [attr.inert]="modo3d() ? '' : null"
      role="application" aria-label="Mapa de riesgo de Barranquilla"></div>
    @if (!ciudadano()) {
      <div #lienzo3d class="lienzo" [class.oculto]="!modo3d()" [attr.inert]="modo3d() ? null : ''"></div>
      @if (cargando3d()) { <p class="estado-3d" role="status">Cargando mapa 3D…</p> }
      @if (error3d()) { <p class="estado-3d" role="status">Mapa 3D no disponible. Estás en el mapa 2D.</p> }
      @if (modo3d()) { <p class="nota-3d">Volumen simbólico de amenaza. Altura sin escala física.</p> }
    }
    <div class="explorador">
      <div class="controles">
        <select aria-label="Mapa base" [value]="baseElegida()" (change)="elegirBase($any($event.target).value)">
          @for (id of bases; track id) { <option [value]="id">{{ nombresBase[id].nombre }}</option> }
        </select>
        <button type="button" (click)="ciudadano() ? centrarPublico() : restablecer()">{{ ciudadano() ? 'Centrar mapa' : 'Restablecer vista' }}</button>
        @if (!ciudadano()) {
          <button [attr.aria-pressed]="modo3d()" (click)="alternar3d()">
            {{ modo3d() || cargando3d() ? 'Mapa 2D' : 'Mapa 3D' }}
          </button>
          <button [attr.aria-pressed]="concentracion()" (click)="concentracion.set(!concentracion())">Concentración</button>
        }
      </div>
      <div class="modos" role="group" aria-label="Color de las zonas">
        <button type="button" [attr.aria-pressed]="colorMapa() === 'riesgo'" (click)="cambiarColor('riesgo')">Por riesgo</button>
        <button type="button" [attr.aria-pressed]="colorMapa() === 'amenaza'" (click)="cambiarColor('amenaza')">Por amenaza</button>
      </div>
      <select aria-label="Explorar zonas en el mapa" [value]="zonaActiva()" (change)="explorar($any($event.target).value)">
        <option value="">Explorar zonas</option>
        @for (z of zonasExplorables(); track z.id) {
          <option [value]="z.id" [selected]="z.id === zonaActiva()">{{ z.nombre }}</option>
        }
      </select>
    </div>
    <details class="leyenda" [hidden]="fichaPublica() || avisoFondo()" [class.publica]="ciudadano()" [open]="!compacto" aria-label="Leyenda">
      <summary>{{ colorMapa() === 'riesgo' ? 'Riesgo promedio de la zona' : 'Tipos de amenaza' }}</summary>
      @if (colorMapa() === 'riesgo') {
        <p class="criterio">Verde: riesgo bajo en zonas evaluadas.</p>
        <ul aria-label="Filtrar polígonos por nivel">
          @for (n of nivelesMapa; track n) {
            <li><button type="button" (click)="filtrarNivel(n)" [attr.aria-pressed]="filtroNivel() === n"
              [attr.aria-label]="'Filtrar zonas: ' + etiquetaNivel(n)">
              <i [style.background]="n === 'SIN_DATO' ? sinDato : coloresRiesgo[n]" aria-hidden="true"></i>{{ etiquetaNivel(n) }}
            </button></li>
          }
        </ul>
      } @else {
        <ul aria-label="Filtrar polígonos por amenaza">
          @for (a of amenazas; track a) {
            <li><button type="button" (click)="filtrarAmenaza(a)" [attr.aria-pressed]="filtroAmenaza() === a"
              [attr.aria-label]="'Filtrar zonas: ' + t(a)">
              <i [style.background]="coloresAmenaza[a]" aria-hidden="true"></i>{{ t(a) }}
            </button></li>
          }
        </ul>
      }
      <p><b>Zonas sin color de riesgo:</b> el mapa no muestra datos de riesgo para esas áreas. La falta de datos no confirma que sean seguras.</p>
      @if (hayCapasOcultas()) { <p>Hay filtros o capas ocultas que pueden quitar el color de zonas evaluadas.</p> }
      @if (!ciudadano() && concentracion()) {
        <p>{{ modo3d() ? 'El color más intenso indica mayor densidad de inmuebles.' : 'Las celdas más opacas agrupan más inmuebles.' }}</p>
      }
    </details>
    @if (fichaPublica(); as z) {
      <aside class="ficha-publica" aria-labelledby="titulo-ficha-mapa">
        <button class="cerrar-ficha" type="button" aria-label="Cerrar ficha" (click)="explorar('')">×</button>
        <h3 id="titulo-ficha-mapa">{{ z.nombre }}</h3>
        @if (z.nivelRiesgo; as nivel) {
          <p><span class="etiqueta" [class]="nivel">Riesgo promedio {{ etiquetaNivel(nivel).toLowerCase() }}</span></p>
        } @else {
          <p><b>Sin datos de riesgo</b></p>
          <p>No hay una clasificación para esta zona. La falta de datos no confirma que sea segura.</p>
        }
        <p><b>Amenaza</b> · {{ consejos[z.tipoAmenaza].nombre }}</p>
        <div><h3>Qué hacer</h3><p>{{ consejos[z.tipoAmenaza].antes[0] }}</p></div>
        @if (contextoPublico(); as contexto) {
          <button class="principal" type="button" (click)="consultar.emit(contexto)">Pregúntale a Brisa</button>
        }
      </aside>
    }
    @if (avisoFondo()) {
      <aside class="ficha-publica" aria-labelledby="titulo-sin-datos">
        <button class="cerrar-ficha" type="button" aria-label="Cerrar aviso" (click)="avisoFondo.set(false)">×</button>
        <h3 id="titulo-sin-datos">{{ hayCapasOcultas() ? 'Sin datos visibles de riesgo' : 'Sin datos de riesgo' }}</h3>
        <p role="status">{{ hayCapasOcultas()
          ? 'Los filtros o capas ocultas pueden estar ocultando datos de esta ubicación.'
          : 'El mapa no muestra una clasificación de riesgo para esta ubicación. La falta de datos no confirma que sea segura.' }}</p>
      </aside>
    }
    @if (!fichaPublica() && !avisoFondo() && (modo3d() ? sinBase3d() : sinMapaBase())) { <p class="sin-base" role="status">No se pudo cargar el mapa base. Las capas de riesgo siguen disponibles.</p> }`,
  styles: `
    .ficha-publica { position: absolute; bottom: 20px; left: 12px; z-index: 3; width: min(440px, calc(100% - 24px)); max-height: 74%; overflow: auto; overscroll-behavior: contain; display: grid; gap: 8px; padding: 14px; background: var(--papel); border: 1px solid var(--linea); border-top: 3px solid var(--accion); border-radius: 12px; box-shadow: var(--sombra) }
    .ficha-publica > h3 { padding-right: 48px; font-size: 18px }
    .ficha-publica > .principal { justify-self: start }
    .cerrar-ficha { position: absolute; top: 5px; right: 5px; width: 44px; height: 44px; padding: 0; border: 0; font-size: 24px }
    .leyenda[hidden] { display: none }

    :host { position: relative; display: block; min-height: 0 }
    .lienzo { position: absolute; inset: 0; background: #e6ebef; z-index: 0 }
    .oculto { visibility: hidden }
    .controles { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 5px }
    .explorador .controles select { width: auto; background: var(--papel); font-weight: 650 }
    .controles button { pointer-events: auto; box-shadow: 0 2px 8px #17263524; font-size: 13px; padding: 7px 9px }
    .controles button[aria-pressed='true'], .modos button[aria-pressed='true'] { background: var(--accion); color: #fff; border-color: var(--accion) }
    .explorador { position: absolute; top: 12px; left: 14px; right: 58px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; z-index: 2; pointer-events: none }
    .explorador select { width: min(285px, 100%); font-size: 13px; pointer-events: auto; box-shadow: var(--sombra) }
    .modos { display: flex; gap: 3px; padding: 3px; border: 1px solid var(--linea); border-radius: 11px; background: var(--papel); pointer-events: auto; box-shadow: var(--sombra) }
    .modos button { border-color: transparent; padding: 6px 10px; font-size: 13px }
    .estado-3d, .nota-3d { position: absolute; left: 12px; z-index: 1; max-width: calc(100% - 68px); padding: 6px 9px; background: var(--papel); border-radius: 6px; font-size: 13px }
    .estado-3d { top: auto; bottom: 63px }
    .nota-3d { bottom: 24px }
    :host:fullscreen { background: var(--papel) }
    .nota-3d ~ .leyenda { bottom: 63px }
    .leyenda { position: absolute; left: 14px; bottom: 19px; z-index: 1; max-width: calc(100% - 84px); background: var(--papel); border: 1px solid var(--linea); border-radius: 12px; box-shadow: var(--sombra); padding: 9px 11px; font-size: 13px; }
    summary { font-weight: 850; cursor: pointer; color: var(--tinta) }
    ul { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px }
    .leyenda button { display: flex; align-items: center; gap: 5px; padding: 4px 7px; font-size: 12px; border: 1px solid transparent; background: #f7f9fc; }
    .leyenda button[aria-pressed='true'] { border-color: var(--accion); background: var(--acento) }
    .leyenda i { width: 10px; height: 10px; flex: none; border-radius: 3px; border: 1px solid #3b292540 }
    .leyenda p { margin-top: 5px; color: var(--tenue) }
    .leyenda .criterio { font-size: 12px }
    .sin-base { position: absolute; right: 12px; bottom: 44px; max-width: calc(100% - 68px); z-index: 1; margin: 0; padding: 8px 12px; background: var(--tinta); color: #fff; border-radius: 6px; font-size: 14px; pointer-events: none }
    @media (max-width: 700px) {
      .explorador select { width: min(216px, 100%) }
      .leyenda { max-width: calc(100% - 70px) }
    }`,
})
export class Mapa implements AfterViewInit, OnDestroy {
  readonly e = inject(Estado);
  /** Vista pública: el mapa no roba el desplazamiento de la página y resalta las zonas del barrio. */
  readonly ciudadano = input(false);
  readonly zonas = input<string[]>([]);
  readonly nivelesMapa: NivelMapa[] = [...NIVELES, 'SIN_DATO'];
  readonly t = texto;
  readonly amenazas = AMENAZAS;
  readonly coloresRiesgo = COLOR_NIVEL;
  readonly coloresAmenaza = COLOR_AMENAZA;
  readonly sinDato = SIN_DATO;
  readonly compacto = matchMedia('(max-width: 700px)').matches;
  readonly colorMapa = signal<ColorMapa>('riesgo');
  readonly filtroNivel = signal<NivelMapa | null>(null);
  readonly filtroAmenaza = signal<TipoAmenaza | null>(null);
  readonly avisoFondo = signal(false);
  readonly hayCapasOcultas = computed(() => !!this.filtroNivel() || !!this.filtroAmenaza()
    || (!this.ciudadano() && !this.e.capas().amenazas));
  readonly consejos = AMENAZA;
  readonly consultar = output<Contexto>();
  readonly bases = BASES;
  readonly nombresBase = BASES_MAPA;
  readonly baseElegida = signal<BaseMapa>('calles');
  private capaBase?: L.TileLayer;
  readonly fichaPublica = computed(() => this.ciudadano()
    ? this.e.publicas().find(z => z.id === this.zonaActiva()) ?? null : null);
  readonly contextoPublico = computed<Contexto | null>(() => {
    const z = this.fichaPublica();
    return z ? { clave: z.id, nombre: z.nombre, referencia: { idZona: z.id } } : null;
  });
  readonly zonaActiva = computed(() => {
    const s = this.e.seleccion();
    return s?.tipo === 'amenaza' ? s.id : '';
  });

  private readonly informacionZonas = computed(() => {
    const publicas = this.e.publicas();
    const plan = this.ciudadano() ? null : this.e.plan();
    const resumen = new Map(plan?.zonas.map(p => [p.zona.zona.id, p.zona.resumen]) ?? []);
    return publicas.map(z => {
      const r = resumen.get(z.id);
      const promedio = r?.inmuebles ? r.riesgoPromedio : null;
      return { ...z, promedio, nivelRiesgo: promedio === null ? z.nivelRiesgo ?? null : nivelPromedio(promedio) };
    });
  });

  readonly zonasExplorables = computed(() => this.informacionZonas().filter(z =>
    this.coincide(z.nivelRiesgo, z.tipoAmenaza)));

  private readonly amenazasMapa = computed(() => {
    const fc = this.e.amenazas();
    if (!fc) return null;
    const zonas = new Map(this.informacionZonas().map(z => [z.id, z]));
    const riesgo = this.colorMapa() === 'riesgo';
    const features = fc.features.flatMap(f => {
      const z = zonas.get(f.properties.idZona);
      const nivelRiesgo = z?.nivelRiesgo ?? null;
      if (!this.coincide(nivelRiesgo, f.properties.tipoAmenaza)) return [];
      const colorMapa = riesgo && f.properties.elemento !== 'cauce'
        ? nivelRiesgo ? COLOR_NIVEL[nivelRiesgo] : SIN_DATO
        : COLOR_AMENAZA[f.properties.tipoAmenaza];
      return [{ ...f, properties: { ...f.properties, nivelRiesgo, promedio: z?.promedio ?? null, colorMapa } }];
    });
    return { ...fc, features };
  });

  readonly sinMapaBase = signal(false);
  readonly concentracion = signal(false);
  readonly modo3d = signal(false);
  readonly cargando3d = signal(false);
  readonly error3d = signal(false);
  readonly sinBase3d = signal(false);
  private lienzo = viewChild.required<ElementRef<HTMLDivElement>>('lienzo');
  private lienzo3d = viewChild<ElementRef<HTMLDivElement>>('lienzo3d');
  private mapa = signal<L.Map | null>(null);
  private mapa3d?: Mapa3d;
  private intento3d = 0;
  /** Puntos más pequeños al alejarse, para que no tapen las zonas. */
  private escala = signal(0.6);
  private tamano?: ResizeObserver;
  private capas = {
    amenazas: L.featureGroup(), zonas: L.featureGroup(), inmuebles: L.featureGroup(), eventos: L.featureGroup(), foco: L.featureGroup(),
  };

  private saltoAnterior = 0;

  constructor() {
    effect(() => {
      if (this.e.seleccion()) this.avisoFondo.set(false);
    });
    effect(() => {
      if (!this.e.saltoMapa()) return;
      this.filtroNivel.set(null);
      this.filtroAmenaza.set(null);
      if (untracked(() => this.e.seleccion()?.tipo) === 'inmueble') this.concentracion.set(false);
    });
    const pintar = (f: (m: L.Map) => void) => effect(() => { const m = this.mapa(); if (m) f(m); });
    pintar(m => this.pintarBase(m, this.baseElegida()));
    pintar(() => this.pintarAmenazas());
    pintar(() => this.pintarZonas());
    pintar(() => this.pintarInmuebles());
    pintar(() => this.pintarEventos());
    pintar((m) => this.enfocar(m));
    pintar((m) => {
      const c = this.e.capas();
      for (const k of ['amenazas', 'zonas', 'inmuebles', 'eventos'] as const) {
        if (this.ciudadano() ? k === 'amenazas' : c[k]) this.capas[k].addTo(m); else this.capas[k].remove();
      }
    });
    effect(() => {
      if (!this.modo3d()) return;
      this.mapa3d?.actualizar({
        amenazas: this.amenazasMapa(),
        inmuebles: { type: 'FeatureCollection', features: this.e.visibles() },
        zonas: { type: 'FeatureCollection', features: this.e.zonas() },
        eventos: this.e.eventos(),
      });
    });
    effect(() => {
      if (this.modo3d()) this.mapa3d?.mostrar(this.e.capas(), this.concentracion());
    });
    effect(() => {
      if (!this.modo3d()) return;
      const s = this.e.seleccion();
      const geo = s?.tipo === 'inmueble' ? this.e.inmuebles().find((f) => String(f.id) === s.id)
        : s?.tipo === 'zona' ? this.e.zonas().find((f) => f.id === s.id)
        : s?.tipo === 'amenaza' ? this.e.amenazas()?.features.find((f) =>
          f.properties.idZona === s.id && f.properties.elemento === 'poligono' && f.properties.nivelAmenaza !== 'alta')
        : undefined;
      if (geo) this.mapa3d?.enfocar(geo.geometry);
    });
  }

  ngAfterViewInit() {
    const m = L.map(this.lienzo().nativeElement, { center: CENTRO, zoom: 13, minZoom: BARRANQUILLA.zoomMinimo, maxBounds: L.latLngBounds(BARRANQUILLA.suroeste, BARRANQUILLA.noreste), maxBoundsViscosity: 0.7, zoomControl: false, preferCanvas: false,
      zoomSnap: this.ciudadano() ? 0.25 : 1, scrollWheelZoom: !this.ciudadano(), dragging: !(this.ciudadano() && matchMedia('(pointer: coarse)').matches) });
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(m);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(m);
    // Orden de pintado: amenazas, zonas, puntos. El lienzo de puntos deja pasar clics donde no hay ninguno.
    for (const [nombre, z] of [['amenazas', 410], ['zonas', 420], ['puntos', 430]] as const) m.createPane(nombre).style.zIndex = String(z);
    m.on('click', () => this.mostrarAvisoFondo());
    m.on('zoomend', () => this.escala.set(m.getZoom() >= 15 ? 1 : m.getZoom() >= 14 ? 0.8 : 0.6));
    this.capas.foco.addTo(m);
    this.tamano = new ResizeObserver(() => m.invalidateSize());
    this.tamano.observe(this.lienzo().nativeElement);
    this.mapa.set(m);
  }

  ngOnDestroy() {
    this.intento3d++;
    this.mapa3d?.destruir();
    this.tamano?.disconnect();
    this.mapa()?.remove();
  }

  async alternar3d() {
    if (this.modo3d() || this.cargando3d()) {
      this.cerrar3d();
      return;
    }
    const lienzo = this.lienzo3d()?.nativeElement;
    const mapa = this.mapa();
    if (!lienzo || !mapa || this.ciudadano()) return;
    const intento = ++this.intento3d;
    this.error3d.set(false);
    this.sinBase3d.set(false);
    this.cargando3d.set(true);
    const error = () => {
      if (this.intento3d === intento) this.cerrar3d(true);
    };
    try {
      const { Mapa3d } = await import('./mapa-3d');
      if (this.intento3d !== intento) return;
      const { lng, lat } = mapa.getCenter();
      this.mapa3d = new Mapa3d(lienzo, { centro: [lng, lat], zoom: mapa.getZoom() - 1 }, this.baseElegida(), {
        listo: () => {
          if (this.intento3d !== intento) return;
          this.mapa3d?.mostrarBase(this.baseElegida());
          this.cargando3d.set(false);
          this.modo3d.set(true);
        },
        error,
        base: (id, visible) => { if (id === this.baseElegida()) this.sinBase3d.set(!visible); },
        elegir: (s) => this.e.elegir(s),
        fondo: () => this.mostrarAvisoFondo(),
      });
    } catch {
      error();
    }
  }

  private cerrar3d(error = false) {
    this.intento3d++;
    const encuadre = this.modo3d() ? this.mapa3d?.encuadre() : undefined;
    this.mapa3d?.destruir();
    this.mapa3d = undefined;
    this.lienzo3d()?.nativeElement.replaceChildren();
    this.modo3d.set(false);
    this.cargando3d.set(false);
    this.error3d.set(error);
    if (encuadre) this.mapa()?.setView([encuadre.centro[1], encuadre.centro[0]], encuadre.zoom, { animate: false });
  }

  private pintarBase(m: L.Map, id: BaseMapa) {
    this.capaBase?.remove();
    const base = BASES_MAPA[id];
    this.sinMapaBase.set(false);
    const capa = L.tileLayer(base.url, {
      maxNativeZoom: base.maxZoom, maxZoom: 21, attribution: base.atribucion,
      className: id === 'calles' ? 'base' : '',
    });
    capa.on('load', () => {
      if (this.capaBase === capa) this.sinMapaBase.set(!capa.getContainer()?.querySelector('.leaflet-tile-loaded'));
    });
    this.capaBase = capa.addTo(m);
  }

  elegirBase(id: BaseMapa) {
    if (!BASES.includes(id)) return;
    this.baseElegida.set(id);
    if (this.modo3d()) {
      this.sinBase3d.set(false);
      this.mapa3d?.mostrarBase(id);
    }
  }

  centrarPublico() {
    this.e.elegir(null);
    const mapa = this.mapa();
    if (mapa) this.enfocarPublico(mapa, this.capas.foco.clearLayers(), this.zonas());
  }

  private mostrarAvisoFondo() {
    if (this.e.dibujando() || this.e.borrador()) return;
    this.e.elegir(null);
    this.avisoFondo.set(true);
  }

  etiquetaNivel(n: NivelMapa) { return n === 'SIN_DATO' ? 'Sin datos de riesgo' : texto(n); }

  cambiarColor(modo: ColorMapa) {
    this.colorMapa.set(modo);
    this.filtroNivel.set(null);
    this.filtroAmenaza.set(null);
  }

  filtrarNivel(nivel: NivelMapa) {
    this.filtroNivel.update(actual => actual === nivel ? null : nivel);
    this.e.elegir(null);
  }

  filtrarAmenaza(amenaza: TipoAmenaza) {
    this.filtroAmenaza.update(actual => actual === amenaza ? null : amenaza);
    this.e.elegir(null);
  }

  explorar(id: string) {
    this.avisoFondo.set(false);
    this.e.elegir(id ? { tipo: 'amenaza', id } : null);
  }

  private coincide(nivel: Nivel | null, amenaza: TipoAmenaza) {
    const nivelFiltrado = this.filtroNivel();
    const amenazaFiltrada = this.filtroAmenaza();
    return (!nivelFiltrado || nivelFiltrado === (nivel ?? 'SIN_DATO')) && (!amenazaFiltrada || amenazaFiltrada === amenaza);
  }

  private pintarAmenazas() {
    const g = this.capas.amenazas.clearLayers();
    const fc = this.amenazasMapa();
    if (!fc) return;
    const porRiesgo = this.colorMapa() === 'riesgo';
    L.geoJSON(fc, {
      pane: 'amenazas',
      bubblingMouseEvents: false,
      style: (f) => {
        const p = f!.properties as PropMapa;
        if (p.elemento === 'cauce') return { color: p.colorMapa, weight: 2.5, opacity: 0.86, dashArray: '6 4' };
        return { color: p.colorMapa, weight: 2, opacity: 1, fillColor: p.colorMapa,
          fillOpacity: p.nivelAmenaza === 'alta' ? 0.48 : 0.32, dashArray: porRiesgo && !p.nivelRiesgo ? '5 5' : undefined };
      },
      onEachFeature: (f, capa) => {
        const p = f.properties as PropMapa;
        const riesgo = p.nivelRiesgo ? `Riesgo promedio ${texto(p.nivelRiesgo).toLowerCase()}` : 'Riesgo promedio sin clasificación';
        const puntaje = p.promedio === null ? '' : ` · ${num(p.promedio)} / 100`;
        const detalle = p.elemento === 'cauce' ? `${texto(p.tipoAmenaza)} · Cauce`
          : `${riesgo}${puntaje} · ${texto(p.tipoAmenaza)}`;
        capa.bindTooltip(this.rotulo(p.nombre, detalle), { sticky: true });
        capa.on('click', () => { capa.closeTooltip(); this.explorar(p.idZona); });
        if (capa instanceof L.Path) {
          capa.on('mouseover', () => capa.setStyle({ weight: 4 }));
          capa.on('mouseout', () => capa.setStyle({ weight: p.elemento === 'cauce' ? 2.5 : 2 }));
        }
      },
    }).addTo(g);
  }

  private pintarZonas() {
    const g = this.capas.zonas.clearLayers();
    for (const z of this.e.zonas()) {
      L.geoJSON(z, { pane: 'zonas', bubblingMouseEvents: false, style: { color: TINTA, weight: 2.5, dashArray: z.properties.tipo === 'SEGUIMIENTO' ? '2 6' : '9 5', fillColor: TINTA, fillOpacity: 0.05 } })
        .bindTooltip(this.rotulo(z.properties.nombre, `Zona de ${texto(z.properties.tipo).toLowerCase()}`), { sticky: true })
        .on('click', () => this.e.elegir({ tipo: 'zona', id: z.id })).addTo(g);
    }
  }

  private pintarInmuebles() {
    const g = this.capas.inmuebles.clearLayers();
    if (this.ciudadano()) return;
    if (this.concentracion()) {
      this.pintarConcentracion(g);
      return;
    }
    // Los críticos se pintan al final para que queden encima.
    const k = this.escala();
    const orden = [...this.e.visibles()].sort((a, b) => a.properties.puntaje - b.properties.puntaje);
    for (const i of orden) {
      const p = i.properties;
      const critico = p.nivel === 'CRITICO';
      const [lon, lat] = i.geometry.coordinates;
      L.circleMarker([lat, lon], { pane: 'puntos', bubblingMouseEvents: false, radius: RADIO[p.nivel] * k, color: critico ? TINTA : '#fff', weight: (critico ? 1.8 : 1) * k, fillColor: COLOR_NIVEL[p.nivel], fillOpacity: 0.95 })
        .bindTooltip(this.rotulo(`${texto(p.nivel)} · ${p.puntaje} de 100`, `${p.barrio} · ${num(p.personas)} personas`))
        .on('click', () => this.e.elegir({ tipo: 'inmueble', id: String(i.id) })).addTo(g);
    }
  }

  private pintarConcentracion(capa: L.FeatureGroup) {
    const paso = 0.0025;
    const celdas = new Map<string, { lat: number; lon: number; total: number }>();
    for (const inmueble of this.e.visibles()) {
      const [x, y] = inmueble.geometry.coordinates;
      const lat = Math.floor(y / paso) * paso;
      const lon = Math.floor(x / paso) * paso;
      const id = lat + ',' + lon;
      const celda = celdas.get(id) ?? { lat, lon, total: 0 };
      celda.total++;
      celdas.set(id, celda);
    }
    const maximo = Math.max(1, ...Array.from(celdas.values(), (c) => c.total));
    for (const { lat, lon, total } of celdas.values()) {
      L.rectangle([[lat, lon], [lat + paso, lon + paso]], {
        pane: 'puntos', color: '#6d28d9', weight: 1, fillOpacity: 0.12 + 0.62 * total / maximo,
      }).bindTooltip(num(total) + ' inmuebles en la celda').addTo(capa);
    }
  }

  restablecer() {
    this.e.filtros.set(SIN_FILTROS);
    this.filtroNivel.set(null);
    this.filtroAmenaza.set(null);
    this.e.elegir(null);
    this.mapa()?.setView(CENTRO, 13, { animate: false });
    this.mapa3d?.restablecer([CENTRO.lng, CENTRO.lat]);
  }

  private pintarEventos() {
    const g = this.capas.eventos.clearLayers();
    for (const f of this.e.eventos()?.features ?? []) {
      const [lon, lat] = f.geometry.coordinates;
      L.marker([lat, lon], { pane: 'puntos', icon: L.divIcon({ className: 'evento', iconSize: [12, 12] }), keyboard: false })
        .bindTooltip(this.rotulo(`${texto(f.properties.tipoAmenaza)}, ${f.properties.fecha}`, `${f.properties.viviendasAfectadas} viviendas afectadas`)).addTo(g);
    }
  }

  private enfocar(m: L.Map) {
    const g = this.capas.foco.clearLayers();
    const s = this.e.seleccion();
    if (this.ciudadano()) return this.enfocarPublico(m, g, s?.tipo === 'amenaza' ? [s.id] : this.zonas());
    if (!s || s.tipo === 'borrador') return;
    const salto = this.e.saltoMapa();
    const reenfocar = salto !== this.saltoAnterior;
    this.saltoAnterior = salto;
    if (reenfocar) m.invalidateSize({ pan: false });
    let limites: L.LatLngBounds | undefined;
    const halo: L.PathOptions = { color: '#172635', weight: 4, fill: false, interactive: false };
    if (s.tipo === 'inmueble') {
      const i = this.e.inmuebles().find((x) => x.id === s.id);
      if (!i) return;
      const [lon, lat] = i.geometry.coordinates;
      L.circleMarker([lat, lon], { ...halo, radius: 13 }).addTo(g);
      limites = L.latLng(lat, lon).toBounds(500);
    } else {
      const geo = s.tipo === 'zona' ? this.e.zonas().find((z: Zona) => z.id === s.id)
        : this.e.amenazas()?.features.find((f) => f.properties.idZona === s.id && f.properties.elemento === 'poligono' && f.properties.nivelAmenaza !== 'alta');
      if (!geo) return;
      limites = L.geoJSON(geo, { style: halo, interactive: false }).addTo(g).getBounds();
    }
    if (reenfocar || !m.getBounds().contains(limites) || m.getZoom() < 14) m.flyToBounds(limites, { padding: [50, 50], maxZoom: 17, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.6 });
  }

  private enfocarPublico(m: L.Map, g: L.FeatureGroup, ids: string[]) {
    const f = this.e.amenazas()?.features.filter((x) => x.properties.elemento === 'poligono' && (!ids.length || ids.includes(x.properties.idZona))) ?? [];
    if (!f.length) return;
    const halo: L.PathOptions = { color: TINTA, weight: 3, fill: false, opacity: ids.length ? 1 : 0, interactive: false };
    const bordes = L.geoJSON(f.filter((x) => !ids.length || x.properties.nivelAmenaza !== 'alta'), { style: halo, interactive: false });
    if (ids.length) bordes.addTo(g);
    m.fitBounds(bordes.getBounds(), { paddingTopLeft: [18, 142], paddingBottomRight: [14, 28], maxZoom: 15, animate: false });
  }

  /** Nodos de texto, nunca HTML: los nombres los escriben personas. */
  private rotulo(titulo: string, detalle: string) {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('strong'), { textContent: titulo }), document.createElement('br'), detalle);
    return d;
  }
}
