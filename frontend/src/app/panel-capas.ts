import { Component, computed, inject } from '@angular/core';
import { Capa, Estado, Filtros, SIN_FILTROS } from './estado';
import { leerPoligono, MAX_BYTES } from './geojson';
import { Nivel, NIVELES, num, texto, TipoAmenaza } from './modelos';

@Component({
  selector: 'app-panel-capas',
  template: `
    @if (e.sesion.actual()) {
      <section>
        <h3>Registrar una zona</h3>
        @if (e.dibujando()) {
          <p class="chico">Haz clic en el mapa para marcar cada vértice. Cierra el polígono sobre el primer punto.</p>
          <button (click)="e.dibujando.set(false)">Cancelar dibujo</button>
        } @else {
          <div class="fila">
            <button class="principal" [disabled]="!!e.borrador()" (click)="e.seleccion.set(null); e.dibujando.set(true)">Dibujar polígono</button>
            <button [disabled]="!!e.borrador()" (click)="archivo.click()">Importar GeoJSON</button>
            <input #archivo type="file" hidden accept=".geojson,.json,application/geo+json" aria-label="Archivo GeoJSON" (change)="importar(archivo)" />
          </div>
        }
        @if (e.prioridadZonas().length) {
          <ol class="zonas" aria-label="Zonas registradas por prioridad">
            @for (z of e.prioridadZonas(); track z.zona.id) {
              <li><button [class.activa]="activa('zona', z.zona.id)" (click)="e.elegir({ tipo: 'zona', id: z.zona.id })">
                <b>{{ z.orden }}</b><span>{{ z.zona.nombre }}<small>{{ t(z.zona.tipo) }}, {{ f(z.zona.resumen.criticos) }} críticos</small></span></button></li>
            }
          </ol>
        }
      </section>
      <section class="filtros">
        <div class="titulo"><h3>Filtrar inmuebles</h3>@if (hayFiltros()) { <button class="enlace chico" (click)="e.filtros.set(sin)">Limpiar</button> }</div>
        <p class="chico tenue" aria-live="polite">{{ f(e.visibles().length) }} de {{ f(e.inmuebles().length) }} en el mapa</p>
        <input type="search" placeholder="Código o barrio" aria-label="Buscar por código o barrio" [value]="e.filtros().texto" (input)="poner('texto', $any($event.target).value)" />
        <div class="niveles">
          @for (n of niveles; track n) {
            <label class="check"><input type="checkbox" [checked]="e.filtros().niveles[n]" (change)="nivel(n)" /><span class="punto" [class]="n" aria-hidden="true">{{ t(n)[0] }}</span>{{ t(n) }}</label>
          }
        </div>
        <select aria-label="Amenaza" [value]="e.filtros().amenaza" (change)="poner('amenaza', $any($event.target).value)">
          <option value="">Todas las amenazas</option>
          @for (a of amenazas; track a) { <option [value]="a" [selected]="a === e.filtros().amenaza">{{ t(a) }}</option> }
        </select>
        <select aria-label="Localidad" (change)="localidad($any($event.target).value)">
          <option value="">Todas las localidades</option>
          @for (l of localidades(); track l) { <option [value]="l" [selected]="l === e.filtros().localidad">{{ l }}</option> }
        </select>
        <select aria-label="Barrio" (change)="poner('barrio', $any($event.target).value)">
          <option value="">Todos los barrios</option>
          @for (b of barrios(); track b) { <option [value]="b" [selected]="b === e.filtros().barrio">{{ b }}</option> }
        </select>
        <select aria-label="Zona de amenaza" (change)="poner('zona', $any($event.target).value)">
          <option value="">Todas las zonas de amenaza</option>
          @for (z of e.publicas(); track z.id) { <option [value]="z.id" [selected]="z.id === e.filtros().zona">{{ z.nombre }}</option> }
        </select>
      </section>
      <section>
        <h3>Capas</h3>
        @for (c of capas; track c.id) {
          <label class="check"><input type="checkbox" [checked]="e.capas()[c.id]" (change)="capa(c.id)" />{{ c.nombre }}</label>
        }
      </section>
    } @else {
      <section>
        <h3>Zonas de amenaza, por prioridad</h3>
        <p class="chico tenue">La consulta pública muestra solo totales por zona. La ubicación de inmuebles y los datos de hogares están reservados.</p>
        <ol class="zonas">
          @for (z of e.publicas(); track z.id) {
            <li><button [class.activa]="activa('amenaza', z.id)" (click)="e.elegir({ tipo: 'amenaza', id: z.id })"><b>{{ z.orden }}</b><span>{{ z.nombre }}<small>{{ t(z.tipoAmenaza) }}</small></span></button></li>
          }
        </ol>
      </section>
    }`,
  styles: `
    :host { display: block; overflow-y: auto; background: var(--papel); border-right: 1px solid var(--linea) }
    section { padding: 16px; border-bottom: 1px solid var(--linea); display: grid; gap: 10px }
    .titulo { display: flex; justify-content: space-between; align-items: baseline }
    .filtros p { margin-top: -8px }
    .niveles { display: grid; grid-template-columns: 1fr 1fr; gap: 6px }
    .check { display: flex; align-items: center; gap: 8px; font-weight: 400; font-size: 14px; cursor: pointer }
    .check input { width: 17px; height: 17px; margin: 0; accent-color: var(--accion) }
    .zonas { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px }
    .zonas button { display: flex; gap: 10px; width: 100%; text-align: left; font-weight: 500; border-color: transparent; padding: 6px 8px }
    .zonas button.activa { background: #e5ecfd; border-color: var(--accion) }
    .zonas b { min-width: 18px; text-align: right; font-variant-numeric: tabular-nums }
    .zonas small { display: block; color: var(--tenue); font-size: 13px; font-weight: 400 }`,
})
export class PanelCapas {
  readonly e = inject(Estado);
  readonly t = texto;
  readonly f = num;
  readonly sin = SIN_FILTROS;
  readonly niveles = NIVELES;
  readonly amenazas: TipoAmenaza[] = ['inundacion', 'deslizamiento', 'incendio_forestal'];
  readonly capas: { id: Capa; nombre: string }[] = [
    { id: 'inmuebles', nombre: 'Inmuebles por nivel de riesgo' }, { id: 'amenazas', nombre: 'Zonas de amenaza y cauces' },
    { id: 'zonas', nombre: 'Zonas registradas' }, { id: 'eventos', nombre: 'Eventos históricos' }];
  readonly localidades = computed(() => unicos(this.e.inmuebles().map((i) => i.properties.localidad)));
  readonly barrios = computed(() => {
    const l = this.e.filtros().localidad;
    return unicos(this.e.inmuebles().filter((i) => !l || i.properties.localidad === l).map((i) => i.properties.barrio));
  });
  readonly hayFiltros = computed(() => JSON.stringify(this.e.filtros()) !== JSON.stringify(SIN_FILTROS));

  activa(tipo: string, id: string | number) {
    const s = this.e.seleccion();
    return s?.tipo === tipo && 'id' in s && s.id === id;
  }
  poner<K extends keyof Filtros>(k: K, v: Filtros[K]) { this.e.filtros.update((f) => ({ ...f, [k]: v })); }
  localidad(l: string) { this.e.filtros.update((f) => ({ ...f, localidad: l, barrio: '' })); }
  nivel(n: Nivel) { this.e.filtros.update((f) => ({ ...f, niveles: { ...f.niveles, [n]: !f.niveles[n] } })); }
  capa(c: Capa) { this.e.capas.update((x) => ({ ...x, [c]: !x[c] })); }

  async importar(entrada: HTMLInputElement) {
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) return;
    try {
      if (archivo.size > MAX_BYTES) throw new Error('El archivo supera 1 MB');
      const { geometria, nombre } = leerPoligono(await archivo.text());
      await this.e.analizar(geometria); // valida en el servidor antes de mostrarlo
      this.e.proponer({ geometria, nombre, fuente: `Importado de ${archivo.name}`.slice(0, 120), editando: null });
    } catch (err) {
      this.e.fallo(err);
    }
  }
}

const unicos = (v: string[]) => [...new Set(v)].sort((a, b) => a.localeCompare(b, 'es'));
