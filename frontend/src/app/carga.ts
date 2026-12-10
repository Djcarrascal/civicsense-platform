import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, ElementRef, inject, signal } from '@angular/core';
import { Estado, mensajeError } from './estado';
import { cambios, correcciones, MAX_MB, NOMBRE_TABLA, revisarSeleccion } from './cargas';
import { PreviaCarga, RegistroCarga, num } from './modelos';

/** Subir una base en dos pasos: revisar lo que se corrigió y, solo entonces, reemplazar los datos. */
@Component({
  selector: 'app-carga',
  template: `
    <h2>Actualizar datos</h2>

    @if (previa(); as p) {
      <p class="estado">Revisión lista. <b>Todavía no ha cambiado nada.</b></p>
      <div class="columnas">
        <section>
          <h3>Qué trae tu carga</h3>
          <ul>@for (a of p.reporte.carga.archivos; track a.tabla) { <li><b>{{ tabla(a.tabla) }}</b>: {{ a.nombre }}</li> }</ul>
          @if (p.reporte.carga.conservadas.length) { <p class="chico tenue">Se mantiene lo actual en: {{ conservadas(p) }}.</p> }
        </section>
        <section>
          <h3>Qué se corrigió o marcó</h3>
          <ul>@for (c of corregido(); track c) { <li>{{ c }}</li> } @empty { <li>Nada: los archivos llegaron limpios.</li> }</ul>
        </section>
        <section>
          <h3>Qué cambiaría</h3>
          <table>
            <thead><tr><th></th><th class="n">Ahora</th><th class="n">Con tu carga</th></tr></thead>
            <tbody>@for (c of comparacion(); track c.nombre) { <tr [class.cambia]="c.antes !== c.despues"><td>{{ c.nombre }}</td><td class="n">{{ f(c.antes) }}</td><td class="n">{{ f(c.despues) }}</td></tr> }</tbody>
          </table>
        </section>
      </div>
      @if (p.reporte.advertencias.length || p.comparacion.intervencionesSinZona) {
        <div class="nota"><b>Por revisar</b>
          <ul>
            @if (p.comparacion.intervencionesSinZona; as n) { <li>{{ n }} {{ n === 1 ? 'intervención abierta quedaría' : 'intervenciones abiertas quedarían' }} sin su zona de amenaza, porque no viene en estos datos.</li> }
            @for (a of p.reporte.advertencias; track a) { <li>{{ a }}</li> }
          </ul>
        </div>
      }
      <p>{{ p.origenDatos === 'oficial' ? 'Marcaste estos datos como oficiales: la página pública dejará de avisar que son de demostración.' : 'La página pública seguirá avisando que son datos de demostración.' }} Las zonas e intervenciones que registraste se conservan.</p>
      <div class="fila">
        <button class="principal" [disabled]="!!ocupado()" (click)="aplicar(p)">{{ ocupado() || 'Reemplazar los datos actuales' }}</button>
        <button [disabled]="!!ocupado()" (click)="descartar(p)">Descartar</button>
      </div>
    } @else {
      <p>Sube una base en Excel o CSV. El sistema corrige lo que pueda, te muestra el resultado y tú decides si reemplaza los datos actuales.</p>
      <label class="soltar" [class.encima]="encima()" (dragover)="$event.preventDefault(); encima.set(true)" (dragleave)="encima.set(false)" (drop)="$event.preventDefault(); encima.set(false); agregar($event.dataTransfer?.files)">
        <input #entrada type="file" multiple accept=".xlsx,.csv,.geojson,.json,.zip" [disabled]="!!ocupado()" (change)="agregar(entrada.files); entrada.value = ''" />
        <b>Elegir archivos</b><span>o arrástralos aquí. Excel, CSV, GeoJSON o ZIP, máximo {{ maxMb }} MB en total.</span>
      </label>
      @if (archivos().length) {
        <ul class="archivos">@for (a of archivos(); track a) { <li>{{ a.name }} <small>{{ f(a.size / 1024) }} KB</small><button class="enlace" [disabled]="!!ocupado()" (click)="quitar(a)">Quitar</button></li> }</ul>
        <fieldset>
          <legend>¿Qué son estos datos?</legend>
          <label><input type="radio" name="origen" [checked]="origen() === 'sintetico'" (change)="origen.set('sintetico')" />De prueba o inventados</label>
          <label><input type="radio" name="origen" [checked]="origen() === 'oficial'" (change)="origen.set('oficial')" />Oficiales de la entidad</label>
        </fieldset>
        <div class="fila"><button class="principal" [disabled]="!!ocupado()" (click)="revisar()">{{ ocupado() || 'Revisar archivos' }}</button>
          @if (ocupado()) { <span class="chico tenue" role="status">Suele tardar menos de un minuto.</span> }</div>
      }
      @if (problemas().length) {
        <div class="problemas" role="alert"><b>{{ titulo() }}</b><ul>@for (p of problemas(); track p) { <li>{{ p }}</li> }</ul></div>
      }
      <details>
        <summary>Qué archivos puedo subir</summary>
        <p>Puedes subir todas las tablas o solo una: lo que falte se completa con los datos actuales. El nombre del archivo no importa, se reconoce por sus columnas. En Excel, cada tabla va en su propia hoja con los títulos en la primera fila.</p>
        <table>
          <thead><tr><th>Tabla</th><th>Se reconoce por</th><th>Contenido</th></tr></thead>
          <tbody>
            <tr><td>Inmuebles</td><td>id_inmueble</td><td>Ubicación, zona, materiales y estado</td></tr>
            <tr><td>Hogares</td><td>id_hogar</td><td>Personas por hogar. Nombres y teléfonos se descartan</td></tr>
            <tr><td>Eventos históricos</td><td>id_evento</td><td>Emergencias anteriores</td></tr>
            <tr><td>Estaciones de lluvia</td><td>id_estacion</td><td>Ubicación y zonas que cubre</td></tr>
            <tr><td>Lluvia por hora</td><td>id_estacion y lluvia_mm</td><td>Serie de lluvia</td></tr>
            <tr><td>Costos de referencia</td><td>costo_referencia_cop</td><td>Valor de cada tipo de obra</td></tr>
            <tr><td>Zonas de amenaza</td><td>archivo GeoJSON</td><td>Polígonos, cauces y umbrales</td></tr>
          </tbody>
        </table>
      </details>

      @if (historial().length) {
        <h3>Cargas anteriores</h3>
        <table class="historial">
          <thead><tr><th>Fecha</th><th>Archivos</th><th>Origen</th><th class="usuario">Usuario</th><th>Estado</th></tr></thead>
          <tbody>@for (h of historial(); track h.id) { <tr><td>{{ fecha(h.aplicadoEn) }}</td><td class="nombres">{{ nombres(h) }}</td><td>{{ h.origenDatos === 'oficial' ? 'Oficial' : 'De prueba' }}</td><td class="usuario">{{ h.creadoPor }}</td><td>{{ h.estado === 'VIGENTE' ? 'En uso' : 'Reemplazada' }}</td></tr> }</tbody>
        </table>
        @if (historial()[0].estado === 'VIGENTE') {
          <div class="fila">
            @if (confirmando()) { <span>Se quitará la base que está en uso. ¿Seguro?</span><button class="principal" [disabled]="!!ocupado()" (click)="restaurar()">{{ ocupado() || 'Sí, volver a los originales' }}</button><button [disabled]="!!ocupado()" (click)="confirmando.set(false)">No</button> }
            @else { <button (click)="confirmando.set(true)">Volver a los datos originales</button> }
          </div>
        }
      }
    }`,
  styles: `
    :host { display: grid; gap: 14px; justify-items: start }
    :host > * { max-width: 100% }
    p { max-width: 80ch }
    ul { margin: 0; padding-left: 20px; display: grid; gap: 4px }
    .columnas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr)); gap: 20px 32px; width: 100% }
    section { display: grid; gap: 8px; align-content: start }
    .cambia td { font-weight: 800 }
    .soltar { position: relative; width: 100%; max-width: 720px; padding: 24px 18px; border: 2px dashed #8792a5; border-radius: 6px; cursor: pointer; font-weight: 400 }
    .soltar:hover, .soltar.encima, .soltar:focus-within { border-color: var(--accion); background: #edf2fd }
    .soltar:focus-within { outline: 3px solid var(--accion); outline-offset: 2px }
    .soltar b { color: var(--accion); font-size: 18px }
    .soltar input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer }
    .archivos { list-style: none; padding: 0; width: 100%; max-width: 720px }
    .archivos li { display: flex; gap: 10px; align-items: baseline; padding: 6px 0; border-bottom: 1px solid var(--linea); overflow-wrap: anywhere }
    .archivos button { margin-left: auto; flex: none }
    small { color: var(--tenue); white-space: nowrap }
    fieldset { display: flex; flex-wrap: wrap; gap: 6px 22px; margin: 0; padding: 0; border: 0 }
    legend { padding: 0; margin-bottom: 6px; font-weight: 700 }
    fieldset label { display: flex; align-items: center; gap: 8px; min-height: 32px; font-weight: 400; font-size: 15px }
    fieldset input { width: 18px; height: 18px; margin: 0; accent-color: var(--accion) }
    .problemas { display: grid; gap: 8px; max-width: 90ch; padding: 12px 14px; background: #fdecee; border-left: 4px solid #b00d28; overflow-wrap: anywhere }
    .nombres { overflow-wrap: anywhere }
    @media (max-width: 600px) { .historial, details table { font-size: 14px } .historial :is(th, td), details :is(th, td) { white-space: normal; padding-inline: 4px } details td:nth-child(2) { overflow-wrap: anywhere } .usuario { display: none } }
    details { width: 100%; max-width: 860px }
    summary { min-height: 36px; color: var(--accion); font-weight: 700; cursor: pointer }
    details p { margin-bottom: 8px }`,
})
export class Carga {
  private e = inject(Estado);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly f = num;
  readonly maxMb = MAX_MB;
  readonly archivos = signal<File[]>([]);
  readonly origen = signal<'sintetico' | 'oficial'>('sintetico');
  readonly encima = signal(false);
  /** Texto de lo que está en curso; vacío cuando no hay nada. */
  readonly ocupado = signal('');
  readonly titulo = signal('');
  readonly problemas = signal<string[]>([]);
  readonly previa = signal<PreviaCarga | null>(null);
  readonly historial = signal<RegistroCarga[]>([]);
  readonly confirmando = signal(false);
  readonly corregido = computed(() => { const p = this.previa(); return p ? correcciones(p.reporte) : []; });
  readonly comparacion = computed(() => { const p = this.previa(); return p ? cambios(p.comparacion) : []; });

  constructor() { void this.refrescar(); }

  private async refrescar() {
    try { this.historial.set(await this.e.get<RegistroCarga[]>('/api/cargas')); } catch (err) { this.e.fallo(err); }
  }

  agregar(nuevos: FileList | null | undefined) {
    if (this.ocupado() || !nuevos?.length) return;
    const todos = [...this.archivos().filter((a) => ![...nuevos].some((n) => n.name === a.name)), ...nuevos];
    this.archivos.set(todos);
    this.mostrar('Revisa los archivos elegidos', revisarSeleccion(todos));
  }
  quitar(a: File) {
    this.archivos.update((x) => x.filter((y) => y !== a));
    this.mostrar('Revisa los archivos elegidos', revisarSeleccion(this.archivos()));
  }
  private mostrar(titulo: string, problemas: string[]) {
    this.titulo.set(titulo);
    this.problemas.set(problemas);
    if (problemas.length) this.verEn('.problemas', 'nearest');
  }
  /** El panel es bajo: lleva a la vista el resultado, que puede quedar fuera de ella. */
  private verEn(selector: string, block: ScrollLogicalPosition) {
    setTimeout(() => this.host.nativeElement.querySelector(selector)?.scrollIntoView({ block }));
  }

  async revisar() {
    const malos = revisarSeleccion(this.archivos());
    this.mostrar('Revisa los archivos elegidos', malos);
    if (malos.length) return;
    await this.hacer('Limpiando y revisando…', async () => { this.previa.set(await this.e.subirBase(this.archivos(), this.origen())); this.verEn('h2', 'start'); });
  }
  async aplicar(p: PreviaCarga) {
    await this.hacer('Reemplazando…', async () => {
      await this.e.aplicarBase(p.id);
      this.archivos.set([]);
      this.previa.set(null);
      await this.refrescar();
      this.verEn('h2', 'start');
    });
  }
  async descartar(p: PreviaCarga) {
    await this.hacer('Descartando…', async () => { await this.e.descartarBase(p.id); this.previa.set(null); });
  }
  async restaurar() {
    await this.hacer('Restaurando…', async () => { await this.e.restaurarBase(); this.confirmando.set(false); await this.refrescar(); });
  }

  private async hacer(texto: string, tarea: () => Promise<void>) {
    this.ocupado.set(texto);
    this.problemas.set([]);
    try { await tarea(); } catch (err) {
      const detalle = err instanceof HttpErrorResponse ? (err.error as { problemas?: string[] } | null)?.problemas : undefined;
      if (err instanceof HttpErrorResponse && err.status === 409) this.previa.set(null);
      this.mostrar(detalle ? 'No se cambió nada. Corrige esto en tus archivos y vuelve a subirlos:' : 'No se pudo completar', detalle ?? [mensajeError(err)]);
      if (this.previa()) this.e.avisar(mensajeError(err), true); // la lista de problemas no está a la vista
    } finally { this.ocupado.set(''); }
  }

  tabla(t: string) { return NOMBRE_TABLA[t] ?? t; }
  conservadas(p: PreviaCarga) { return p.reporte.carga.conservadas.map((t) => this.tabla(t).toLowerCase()).join(', '); }
  nombres(h: RegistroCarga) { return h.archivos.map((a) => a.nombre).join(', '); }
  fecha(iso: string) { return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }); }
}
