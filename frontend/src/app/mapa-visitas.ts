import { BASES, BASES_MAPA, BaseMapa } from './bases-mapa';
import { BARRANQUILLA } from './encuadre-barranquilla';
import { AfterViewInit, Component, effect, ElementRef, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import L from 'leaflet';

export interface PuntoVisita {
  id: number;
  inmueble: string;
  estado: string;
  latitud: number;
  longitud: number;
}

@Component({
  selector: 'app-mapa-visitas',
  template: `
    <div #lienzo class="lienzo" aria-label="Mapa de mis visitas asignadas" role="region"></div>
    <select class="mapa-base" aria-label="Mapa base de visitas" [value]="baseElegida()" (change)="elegirBase($any($event.target).value)">
      @for (id of bases; track id) { <option [value]="id">{{ nombresBase[id].nombre }}</option> }
    </select>
    @if (sinBase()) {
      <p class="estado-mapa" role="status">El mapa base no está disponible. Los marcadores siguen activos.</p>
    }
  `,
  styles: `
    :host { display: block; position: relative; height: clamp(285px, 45vh, 440px) }
    .lienzo { position: absolute; inset: 0; z-index: 0; background: #e1ebe5 }
    .mapa-base { width: auto; position: absolute; top: 10px; left: 10px; box-shadow: var(--sombra) }
    .estado-mapa { position: absolute; top: 65px; left: 10px; right: 58px; z-index: 1; pointer-events: none;
      padding: 8px 10px; border: 1px solid var(--linea); border-radius: 8px; background: var(--papel); font-size: 13px }
  `,
})
export class MapaVisitas implements AfterViewInit, OnDestroy {
  readonly puntos = input.required<readonly PuntoVisita[]>();
  readonly abrir = output<number>();
  readonly sinBase = signal(false);
  readonly bases = BASES;
  readonly nombresBase = BASES_MAPA;
  readonly baseElegida = signal<BaseMapa>('calles');
  private capaBase?: L.TileLayer;

  private readonly lienzo = viewChild.required<ElementRef<HTMLDivElement>>('lienzo');
  private readonly mapa = signal<L.Map | null>(null);
  private readonly marcadores = L.featureGroup();
  private tamano?: ResizeObserver;
  private encuadre = '';

  constructor() {
    effect(() => {
      const mapa = this.mapa();
      const id = this.baseElegida();
      if (!mapa) return;
      this.capaBase?.remove();
      this.sinBase.set(false);
      const base = BASES_MAPA[id];
      const capa = L.tileLayer(base.url, { className: id === 'calles' ? 'base' : '',
        maxNativeZoom: base.maxZoom, maxZoom: 21, attribution: base.atribucion });
      capa.on('load', () => {
        if (this.capaBase === capa) this.sinBase.set(!capa.getContainer()?.querySelector('.leaflet-tile-loaded'));
      });
      this.capaBase = capa.addTo(mapa);
    });
    effect(() => {
      const mapa = this.mapa();
      if (mapa) this.pintar(mapa, this.puntos());
    });
  }

  ngAfterViewInit() {
    const elemento = this.lienzo().nativeElement;
    const mapa = L.map(elemento, { center: BARRANQUILLA.centro, zoom: 13,
      minZoom: BARRANQUILLA.zoomMinimo, maxBounds: L.latLngBounds(BARRANQUILLA.suroeste, BARRANQUILLA.noreste),
      maxBoundsViscosity: 0.7, scrollWheelZoom: false, zoomControl: false });
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar mapa de visitas', zoomOutTitle: 'Alejar mapa de visitas' }).addTo(mapa);
    this.marcadores.addTo(mapa);
    this.tamano = new ResizeObserver(() => mapa.invalidateSize());
    this.tamano.observe(elemento);
    this.mapa.set(mapa);
  }

  elegirBase(id: BaseMapa) {
    if (BASES.includes(id)) this.baseElegida.set(id);
  }

  ngOnDestroy() {
    this.tamano?.disconnect();
    this.mapa()?.remove();
  }

  private pintar(mapa: L.Map, puntos: readonly PuntoVisita[]) {
    this.marcadores.clearLayers();
    const lugares = new Map<string, PuntoVisita[]>();
    for (const visita of puntos) {
      const clave = `${visita.latitud},${visita.longitud}`;
      const grupo = lugares.get(clave);
      if (grupo) grupo.push(visita);
      else lugares.set(clave, [visita]);
    }
    for (const grupo of lugares.values()) this.marcar(grupo);
    const encuadre = [...lugares.keys()].sort().join('|');
    if (encuadre !== this.encuadre && lugares.size) {
      mapa.fitBounds(this.marcadores.getBounds(), { padding: [38, 38], maxZoom: 16, animate: false });
    }
    this.encuadre = encuadre;
  }

  private marcar(grupo: PuntoVisita[]) {
    const [primera] = grupo;
    const varias = grupo.length > 1;
    const rotulo = varias ? `Abrir ${grupo.length} visitas en esta ubicación` : `Abrir visita ${primera.id} · ${primera.inmueble} · ${primera.estado}`;
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'abrir-marca-visita';
    boton.textContent = varias ? String(grupo.length) : '●';
    boton.setAttribute('aria-label', rotulo);
    boton.title = rotulo;
    L.DomEvent.disableClickPropagation(boton);
    const marcador = L.marker([primera.latitud, primera.longitud], {
      keyboard: false,
      icon: L.divIcon({ className: 'marca-visita', html: boton, iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -19] }),
    }).addTo(this.marcadores);
    if (!varias) {
      boton.addEventListener('click', () => this.abrir.emit(primera.id));
      return;
    }
    const elegir = document.createElement('div');
    elegir.className = 'lista-marca-visita';
    for (const visita of grupo) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = `Visita ${visita.id} · ${visita.inmueble} · ${visita.estado}`;
      boton.addEventListener('click', () => {
        marcador.closePopup();
        this.abrir.emit(visita.id);
      });
      elegir.append(boton);
    }
    marcador.bindPopup(elegir);
    boton.addEventListener('click', () => marcador.isPopupOpen() ? marcador.closePopup() : marcador.openPopup());
  }
}
