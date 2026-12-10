import { AfterViewInit, Component, effect, ElementRef, inject, input, OnDestroy, signal, viewChild } from '@angular/core';
import L from 'leaflet';
import { Estado, SIN_FILTROS } from './estado';
import type { Mapa3d } from './mapa-3d';
import { COLOR_AMENAZA, COLOR_NIVEL, NIVELES, num, PropAmenaza, texto, Zona } from './modelos';

const CENTRO: L.LatLngTuple = [10.972, -74.815];
const TINTA = '#142334';
const RADIO = { CRITICO: 7.5, ALTO: 5.5, MEDIO: 4.5, BAJO: 4 };

@Component({
  selector: 'app-mapa',
  template: `
    <div #lienzo class="lienzo" [class.oculto]="modo3d()" [attr.inert]="modo3d() ? '' : null"
      role="application" aria-label="Mapa de riesgo de Barranquilla"></div>
    @if (!ciudadano()) {
      <div #lienzo3d class="lienzo" [class.oculto]="!modo3d()" [attr.inert]="modo3d() ? null : ''"></div>
      <div class="controles">
        <button [attr.aria-pressed]="modo3d()" (click)="alternar3d()">
          {{ modo3d() || cargando3d() ? 'Mapa 2D' : 'Mapa 3D' }}
        </button>
        <button (click)="restablecer()">Restablecer vista</button>
        <button [attr.aria-pressed]="concentracion()" (click)="concentracion.set(!concentracion())">Concentración</button>
      </div>
      @if (cargando3d()) { <p class="estado-3d" role="status">Cargando mapa 3D…</p> }
      @if (error3d()) { <p class="estado-3d" role="status">Mapa 3D no disponible. Estás en el mapa 2D.</p> }
      @if (modo3d()) { <p class="nota-3d">Volumen simbólico de amenaza. Altura sin escala física.</p> }
    }
    <div class="leyenda" [class.publica]="ciudadano()" aria-label="Leyenda">
      @if (!ciudadano()) {
        @if (concentracion()) {
          <strong>Concentración de inmuebles</strong>
          <p>{{ modo3d() ? 'Los colores más intensos indican mayor densidad.' : 'Mayor opacidad indica más inmuebles por celda.' }}</p>
        } @else {
        <strong>Riesgo del inmueble</strong>
        <ul>
          @for (n of niveles; track n) {
            <li><span class="punto" [class]="n" aria-hidden="true">{{ t(n)[0] }}</span>{{ t(n) }} <small>{{ rango[n] }}</small></li>
          }
        </ul>
        }
      }
      @if (!ciudadano()) { <strong>Amenaza</strong> }
      <ul>
        <li><i style="border-color:#1f5fbf"></i>Inundación</li>
        <li><i style="border-color:#7a4a21"></i>Deslizamiento</li>
        <li><i style="border-color:#a02c86"></i>Incendio</li>
      </ul>
    </div>
    @if (modo3d() ? sinBase3d() : sinMapaBase()) { <p class="sin-base" role="status">No se pudo cargar el mapa base. Las capas de riesgo siguen disponibles.</p> }`,
  styles: `
    :host { position: relative; display: block; min-height: 0 }
    .lienzo { position: absolute; inset: 0; background: #e1ebe5; z-index: 0 }
    .oculto { visibility: hidden }
    .controles { position: absolute; top: 15px; left: 15px; right: 56px; display: flex; flex-wrap: wrap; gap: 6px; z-index: 2; pointer-events: none }
    .controles button { pointer-events: auto; box-shadow: 0 2px 8px #132e321a }
    .controles button[aria-pressed='true'] { background: var(--accion); color: var(--papel) }
    .estado-3d, .nota-3d { position: absolute; left: 12px; z-index: 1; max-width: calc(100% - 68px); padding: 6px 9px; background: var(--papel); border-radius: 6px; font-size: 13px }
    .estado-3d { top: 100px }
    .nota-3d { bottom: 24px }
    :host:fullscreen { background: var(--papel) }
    .nota-3d ~ .leyenda { bottom: 66px }
    .leyenda { position: absolute; left: 15px; bottom: 18px; z-index: 1; background: var(--papel); border: 1px solid var(--linea); border-radius: 11px; box-shadow: var(--sombra); padding: 10px 13px; font-size: 13px }
    ul { list-style: none; margin: 4px 0 8px; padding: 0; display: grid; gap: 3px }
    ul:last-child { margin-bottom: 0 }
    li { display: flex; align-items: center; gap: 7px }
    small { color: var(--tenue); margin-left: auto; padding-left: 10px }
    i { width: 18px; height: 11px; border: 2px solid; border-radius: 2px }
    .sin-base { position: absolute; left: 12px; top: 148px; max-width: calc(100% - 68px); z-index: 1; margin: 0; padding: 8px 12px; background: var(--tinta); color: #fff; border-radius: 6px; font-size: 14px; pointer-events: none }
    @media (max-width: 700px) { .leyenda:not(.publica) { display: none } }
    .publica { bottom: auto; top: 10px; left: 10px; max-width: calc(100% - 70px); padding: 7px 10px; font-size: 13px; font-weight: 600 }
    .publica li { gap: 5px }
    .publica ul { display: flex; flex-wrap: wrap; gap: 2px 10px; margin: 0 }`,
})
export class Mapa implements AfterViewInit, OnDestroy {
  readonly e = inject(Estado);
  /** Vista pública: el mapa no roba el desplazamiento de la página y resalta las zonas del barrio. */
  readonly ciudadano = input(false);
  readonly zonas = input<string[]>([]);
  readonly niveles = NIVELES;
  readonly t = texto;
  readonly rango = { CRITICO: '75–100', ALTO: '50–74', MEDIO: '25–49', BAJO: '0–24' };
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

  constructor() {
    const pintar = (f: (m: L.Map) => void) => effect(() => { const m = this.mapa(); if (m) f(m); });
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
        amenazas: this.e.amenazas(),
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
    const m = L.map(this.lienzo().nativeElement, { center: CENTRO, zoom: 13, minZoom: 11, zoomControl: false, preferCanvas: false,
      zoomSnap: this.ciudadano() ? 0.25 : 1, scrollWheelZoom: !this.ciudadano(), dragging: !(this.ciudadano() && matchMedia('(pointer: coarse)').matches) });
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(m);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(m);
    // Teselas públicas de OSM: aptas para la demostración; en producción usar un servicio propio o contratado.
    const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, className: 'base', attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    base.on('tileerror', () => this.sinMapaBase.set(true)).on('tileload', () => this.sinMapaBase.set(false));
    // Orden de pintado: amenazas, zonas, puntos. El lienzo de puntos deja pasar clics donde no hay ninguno.
    for (const [nombre, z] of [['amenazas', 410], ['zonas', 420], ['puntos', 430]] as const) m.createPane(nombre).style.zIndex = String(z);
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
      this.mapa3d = new Mapa3d(lienzo, { centro: [lng, lat], zoom: mapa.getZoom() - 1 }, {
        listo: () => {
          if (this.intento3d !== intento) return;
          this.cargando3d.set(false);
          this.modo3d.set(true);
        },
        error,
        base: (visible) => this.sinBase3d.set(!visible),
        elegir: (s) => this.e.elegir(s),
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

  private pintarAmenazas() {
    const g = this.capas.amenazas.clearLayers();
    const fc = this.e.amenazas();
    if (!fc) return;
    L.geoJSON(fc, {
      pane: 'amenazas',
      style: (f) => {
        const p = f!.properties as PropAmenaza;
        const color = COLOR_AMENAZA[p.tipoAmenaza];
        return p.elemento === 'cauce' ? { color, weight: 3, opacity: 0.9 }
          : { color, weight: p.nivelAmenaza === 'alta' ? 1.5 : 1, opacity: 0.8, fillOpacity: p.nivelAmenaza === 'alta' ? 0.2 : 0.09 };
      },
      onEachFeature: (f, capa) => {
        const p = f.properties as PropAmenaza;
        capa.bindTooltip(this.rotulo(p.nombre, `${texto(p.tipoAmenaza)}${p.nivelAmenaza ? ` · amenaza ${p.nivelAmenaza}` : p.elemento === 'cauce' ? ' · cauce' : ' · contorno aproximado'}`), { sticky: true });
        capa.on('click', () => this.e.elegir({ tipo: 'amenaza', id: p.idZona }));
      },
    }).addTo(g);
  }

  private pintarZonas() {
    const g = this.capas.zonas.clearLayers();
    for (const z of this.e.zonas()) {
      L.geoJSON(z, { pane: 'zonas', style: { color: TINTA, weight: 2.5, dashArray: z.properties.tipo === 'SEGUIMIENTO' ? '2 6' : '9 5', fillColor: TINTA, fillOpacity: 0.05 } })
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
      L.circleMarker([lat, lon], { pane: 'puntos', radius: RADIO[p.nivel] * k, color: critico ? TINTA : '#fff', weight: (critico ? 1.8 : 1) * k, fillColor: COLOR_NIVEL[p.nivel], fillOpacity: 0.95 })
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
    this.e.elegir(null);
    this.mapa()?.setView(CENTRO, 13, { animate: false });
    this.mapa3d?.restablecer([CENTRO[1], CENTRO[0]]);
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
    let limites: L.LatLngBounds | undefined;
    const halo: L.PathOptions = { color: '#0943b5', weight: 4, fill: false, interactive: false };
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
    if (!m.getBounds().contains(limites) || m.getZoom() < 14) m.flyToBounds(limites, { padding: [50, 50], maxZoom: 17, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.6 });
  }

  private enfocarPublico(m: L.Map, g: L.FeatureGroup, ids: string[]) {
    const f = this.e.amenazas()?.features.filter((x) => x.properties.elemento === 'poligono' && (!ids.length || ids.includes(x.properties.idZona))) ?? [];
    if (!f.length) return;
    const halo: L.PathOptions = { color: TINTA, weight: 3, fill: false, opacity: ids.length ? 1 : 0, interactive: false };
    const bordes = L.geoJSON(f.filter((x) => !ids.length || x.properties.nivelAmenaza !== 'alta'), { style: halo, interactive: false });
    if (ids.length) bordes.addTo(g);
    m.fitBounds(bordes.getBounds(), { paddingTopLeft: [14, 66], paddingBottomRight: [14, 28], maxZoom: 15, animate: false });
  }

  /** Nodos de texto, nunca HTML: los nombres los escriben personas. */
  private rotulo(titulo: string, detalle: string) {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('strong'), { textContent: titulo }), document.createElement('br'), detalle);
    return d;
  }
}
