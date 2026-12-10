import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Asistente } from './asistente';
import { Carga } from './carga';
import { Simulador } from './simulador';
import { Inspecciones } from './inspecciones';
import { GestionUsuarios } from './usuarios';
import { Estado } from './estado';
import { AlertaLluvia, Calidad, EstadoIntervencion, millones, NIVELES, num, Prioritario, Resumen, texto } from './modelos';

/** Vistas de tabla: se abren sobre la parte baja del mapa para no perderlo de vista. */
@Component({
  selector: 'app-hoja',
  imports: [Asistente, Carga, Inspecciones, Simulador, GestionUsuarios],
  template: `
    <button class="cerrar" aria-label="Cerrar vista" (click)="e.vista.set(null)">×</button>
    @switch (e.vista()) {
      @case ('asistente') { <app-asistente /> }
      @case ('simulador') { <app-simulador /> }
      @case ('usuarios') { <app-usuarios /> }
      @case ('inspecciones') { <app-inspecciones [admin]="true" /> }
      @case ('resumen') {
        <h2>Resumen territorial</h2>
        @if (e.plan(); as p) {
          @let r = p.consolidado;
          <dl class="indicadores">
            <div><dt>Inmuebles evaluados</dt><dd>{{ f(r.inmuebles) }}</dd></div>
            <div><dt>Personas evaluadas</dt><dd>{{ f(r.personas) }}</dd></div>
            <div><dt>Zonas de amenaza</dt><dd>{{ f(p.zonas.length) }}</dd></div>
            <div><dt>Críticos tras el plan</dt><dd>{{ r.meta.criticosAntes }} → {{ r.meta.criticosDespues }}</dd></div>
          </dl>
          <div class="paneles-resumen">
            <section class="panel-resumen">
              <h3>Distribución del riesgo</h3>
              @for (n of niveles; track n) {
                <div class="distribucion">
                  <span>{{ t(n) }}</span>
                  <div class="pista-riesgo" aria-hidden="true"><span [class]="n" [style.width.%]="100 * r.porNivel[n].inmuebles / (r.inmuebles || 1)"></span></div>
                  <b>{{ f(r.porNivel[n].inmuebles) }}</b>
                </div>
              }
            </section>
            <section class="panel-resumen">
              <h3>Primeras zonas por atender</h3>
              <ol class="ranking">
                @for (z of p.zonas.slice(0, 4); track z.zona.zona.id) {
                  <li><button class="enlace" (click)="e.elegir({ tipo: 'amenaza', id: z.zona.zona.id })">{{ z.zona.zona.nombre }}</button>
                    <span>{{ f(z.zona.resumen.criticos) }} críticos</span></li>
                }
              </ol>
            </section>
          </div>
          <p>{{ f(r.porNivel.CRITICO.personas) }} personas en inmuebles críticos. Población vulnerable en este nivel:
          {{ f(r.vulnerablesCritico.menores5) }} menores de cinco años, {{ f(r.vulnerablesCritico.adultosMayores) }} adultos mayores
          y {{ f(r.vulnerablesCritico.discapacidad) }} personas con discapacidad. Las categorías pueden coincidir.</p>
          <p class="tenue">La meta es una proyección bajo los supuestos del plan de prevención.</p>
        }
      }
      @case ('plan') {
        @if (e.plan(); as p) {
          <div class="cab"><h2>Plan de prevención</h2><button (click)="descargar('/api/plan.csv', 'plan_prevencion.csv')">Descargar plan (CSV)</button></div>
          <p>Si se ejecuta todo el plan, los inmuebles críticos pasarían de <b>{{ f(p.consolidado.meta.criticosAntes) }}</b> a <b>{{ f(p.consolidado.meta.criticosDespues) }}</b>, con {{ f(p.consolidado.meta.personasQueBajan) }} personas beneficiadas y un costo de referencia de {{ $(p.consolidado.costoTotalCop) }}. Es un escenario con supuestos, no una predicción.</p>
          <div class="desliza"><table>
            <thead><tr><th class="n">Orden</th><th>Zona</th><th>Amenaza</th><th>Medida principal</th><th>Qué hacer y por qué</th><th class="n">Críticos</th><th class="n">Inmuebles</th><th class="n">Personas</th><th class="n">Riesgo prom.</th><th class="n">Costo ref.</th><th class="n">Índice</th></tr></thead>
            <tbody>@for (z of p.zonas; track z.zona.zona.id) {
              @let r = z.zona.resumen;
              <tr><td class="n"><b>{{ z.orden }}</b></td><td><button class="enlace" (click)="e.elegir({ tipo: 'amenaza', id: z.zona.zona.id })">{{ z.zona.zona.nombre }}</button><button class="en-mapa" type="button" (click)="e.mostrarEnMapa({ tipo: 'amenaza', id: z.zona.zona.id })">Mostrar en mapa</button></td><td>{{ t(z.zona.zona.tipoAmenaza) }}</td><td><b>{{ t(r.medidaPrincipal) }}</b></td><td class="regla plan">{{ r.queHacer }}.<br><span class="chico tenue">{{ r.reglaPrincipal }}.</span></td>
                <td class="n">{{ r.meta.criticosAntes }} → {{ r.meta.criticosDespues }}</td><td class="n">{{ f(r.inmuebles) }}</td><td class="n">{{ f(r.personas) }}</td><td class="n">{{ f(r.riesgoPromedio) }}</td><td class="n">{{ $(r.costoTotalCop) }}</td><td class="n">{{ f(z.indice) }}</td></tr>
            }</tbody></table></div>
          <p class="chico tenue">Índice de prioridad: {{ p.formulaPrioridad }}. Un inmueble expuesto a dos amenazas aparece en ambas zonas, pero cuenta una sola vez en el total.</p>
        }
        @if (e.prioridadZonas().length) {
          <h3>Zonas registradas por el equipo</h3>
          <div class="desliza"><table>
            <thead><tr><th class="n">Orden</th><th>Zona</th><th>Tipo</th><th>Medida principal</th><th class="n">Críticos</th><th class="n">Inmuebles</th><th class="n">Personas</th><th class="n">Costo ref.</th><th class="n">Índice</th></tr></thead>
            <tbody>@for (z of e.prioridadZonas(); track z.zona.id) {
              <tr><td class="n"><b>{{ z.orden }}</b></td><td><button class="enlace" (click)="e.elegir({ tipo: 'zona', id: z.zona.id })">{{ z.zona.nombre }}</button><button class="en-mapa" type="button" (click)="e.mostrarEnMapa({ tipo: 'zona', id: z.zona.id })">Mostrar en mapa</button></td><td>{{ t(z.zona.tipo) }}</td><td>{{ z.zona.resumen.medidaPrincipal ? t(z.zona.resumen.medidaPrincipal) : 'Sin inmuebles' }}</td><td class="n">{{ z.zona.resumen.criticos }}</td><td class="n">{{ f(z.zona.resumen.inmuebles) }}</td><td class="n">{{ f(z.zona.resumen.personas) }}</td><td class="n">{{ $(z.zona.resumen.costoTotalCop) }}</td><td class="n">{{ f(z.indice) }}</td></tr>
            }</tbody></table></div>
          @if (union(); as u) { <p class="chico">En conjunto cubren <b>{{ f(u.inmuebles) }}</b> inmuebles únicos, {{ f(u.personas) }} personas y {{ f(u.criticos) }} críticos, sin contar dos veces los solapes.</p> }
        }
      }
      @case ('inmuebles') {
        <div class="cab"><h2>Inmuebles por atender primero</h2><button (click)="descargar()">Descargar resultados (CSV)</button></div>
        <p class="chico tenue">{{ f(lista().length) }} inmuebles con los filtros actuales. Empates: primero donde viven más niños, adultos mayores y personas con discapacidad.</p>
        <div class="desliza"><table>
          <thead><tr><th class="n">Posición</th><th>Inmueble</th><th>Barrio</th><th>Riesgo</th><th>Amenaza</th><th>Factor que más pesa</th><th class="n">Personas</th><th class="n">Vulnerables</th><th>Medida</th><th>Información</th></tr></thead>
          <tbody>@for (i of lista().slice(0, tope()); track i.id) {
            <tr><td class="n">{{ i.posicion }}</td><td><button class="enlace" (click)="e.elegir({ tipo: 'inmueble', id: i.id })">{{ i.id }}</button><button class="en-mapa" type="button" (click)="e.mostrarEnMapa({ tipo: 'inmueble', id: i.id })">Mostrar en mapa</button></td><td>{{ i.barrio }}</td><td><span class="etiqueta" [class]="i.nivel">{{ i.puntaje }} {{ t(i.nivel) }}</span></td><td>{{ t(i.tipoAmenaza) }}</td><td>{{ t(i.factorDominante) }}</td><td class="n">{{ i.personas }}</td><td class="n">{{ i.vulnerables }}</td><td>{{ t(i.medida) }}</td><td>{{ t(i.calidad) }}</td></tr>
          } @empty { <tr><td colspan="10">Ningún inmueble cumple los filtros.</td></tr> }</tbody></table></div>
        @if (lista().length > tope()) { <button (click)="tope.set(tope() + 100)">Mostrar 100 más</button> }
      }
      @case ('intervenciones') {
        <h2>Intervenciones registradas</h2>
        <div class="desliza"><table>
          <thead><tr><th>Zona</th><th>Medida</th><th>Prioridad</th><th>Justificación</th><th class="n">Costo ref.</th><th>Registro</th><th>Estado</th></tr></thead>
          <tbody>@for (i of e.intervenciones(); track i.id) {
            <tr><td>{{ nombreZona(i.zonaId, i.idZonaAmenaza) }}</td><td><b>{{ t(i.medida) }}</b></td><td>{{ t(i.prioridad) }}</td><td class="regla">{{ i.justificacion }}</td><td class="n">{{ $(i.costoEstimadoCop) }}</td><td>{{ i.creadoPor }}, {{ fecha(i.creadoEn) }}</td>
              <td><select [attr.aria-label]="'Estado de la intervención ' + i.id" (change)="cambiar(i.id, $any($event.target).value)">@for (s of estados; track s) { <option [value]="s" [selected]="s === i.estado">{{ t(s) }}</option> }</select></td></tr>
          } @empty { <tr><td colspan="7">Aún no hay intervenciones. Elige una zona en el mapa y usa «Registrar intervención».</td></tr> }</tbody></table></div>
      }
      @case ('carga') { <app-carga /> }
      @case ('calidad') {
        <h2>Calidad de los datos</h2>
        @if (calidad(); as c) {
          @if (c.origen_datos === 'oficial') { <p class="nota">Un funcionario marcó estos datos como oficiales al subirlos.</p> }
          @else { <p class="nota">Son datos de demostración: barrios, zonas, inmuebles, hogares, lluvia y costos son inventados.</p> }
          @if (c.advertencias?.length) { <div class="nota"><b>Por revisar</b><ul>@for (a of c.advertencias; track a) { <li>{{ a }}</li> }</ul></div> }
          <div class="doble">
            <div class="desliza"><table><thead><tr><th>Tabla</th><th class="n">Antes</th><th class="n">Después</th></tr></thead><tbody>@for (x of pares(c.tablas); track x[0]) { <tr><td>{{ legible(x[0]) }}</td><td class="n">{{ f(x[1].filas_antes) }}</td><td class="n">{{ f(x[1].filas_despues) }}</td></tr> }</tbody></table></div>
            <div class="desliza"><table><thead><tr><th>Tratamiento de inmuebles</th><th class="n">Registros</th></tr></thead><tbody>@for (x of pares(c.limpieza_inmuebles); track x[0]) { <tr><td>{{ legible(x[0]) }}</td><td class="n">{{ f(x[1]) }}</td></tr> }</tbody></table></div>
            <div class="desliza"><table><thead><tr><th>Validación</th><th>Resultado</th></tr></thead><tbody>@for (x of pares(c.validaciones); track x[0]) { <tr><td>{{ legible(x[0]) }}</td><td>{{ x[1] ? 'Aprobada' : 'Fallida' }}</td></tr> }</tbody></table></div>
          </div>
        }
        <h3>Simulación de lluvia, septiembre de 2026</h3>
        <p class="chico tenue">Hora más lluviosa en la estación que cubre la zona, frente al umbral de esa zona. No es meteorología en tiempo real.</p>
        <div class="desliza"><table><thead><tr><th>Zona</th><th>Estación</th><th class="n">Hora más lluviosa</th><th class="n">Umbral</th><th>Momento</th><th>Resultado</th></tr></thead>
          <tbody>@for (a of lluvia(); track a.idZona) { <tr><td>{{ a.zona }}</td><td>{{ a.estacion }}</td><td class="n">{{ f(a.maximoMmH) }} mm/h</td><td class="n">{{ f(a.umbralMmH) }} mm/h</td><td>{{ a.momento.slice(0, 16) }}</td><td>@if (a.supera) { <b class="error">Superó el umbral en {{ a.horasSobreUmbral }} {{ a.horasSobreUmbral === 1 ? "hora" : "horas" }}</b> } @else { Bajo el umbral }</td></tr> } @empty { <tr><td colspan="6">Faltan los umbrales de lluvia por zona, que vienen en zonas_amenaza.geojson.</td></tr> }</tbody></table></div>
      }
    }`,
  styles: `
    .en-mapa { display: block; margin-top: 6px; color: var(--accion); white-space: nowrap }
    .indicadores { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 8px; margin: 0 }
    .indicadores div { padding: 18px; border: 1px solid var(--linea); border-radius: 14px; background: var(--papel) }
    .indicadores dt { color: var(--tenue); font-weight: 700 }
    .indicadores dd { font-size: clamp(1.4rem, 4vw, 2.2rem); font-weight: 750; margin: 0 }
    .paneles-resumen { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 12px }
    .panel-resumen { display: grid; gap: 12px; align-content: start; background: var(--papel); padding: 18px; border-radius: 14px; border: 1px solid var(--linea) }
    .panel-resumen h3 { font-size: 18px; margin: 0 }
    .distribucion { display: grid; grid-template-columns: 55px minmax(0, 1fr) 42px; gap: 8px; align-items: center }
    .distribucion b { text-align: right; font-variant-numeric: tabular-nums }
    .pista-riesgo { height: 10px; background: #efe4d8; border-radius: 999px; overflow: hidden }
    .pista-riesgo span { display: block; height: 100%; border-radius: inherit }
    .ranking { display: grid; gap: 8px; padding-left: 20px; margin: 0 }
    .ranking li { border-bottom: 1px solid var(--linea); padding-bottom: 6px }
    .ranking li span { display: block; color: var(--tenue); font-size: 13px }
    :host { position: relative; display: grid; grid-auto-rows: max-content; align-content: start; gap: 16px; overflow-y: auto; padding: clamp(18px, 3vw, 42px); background: var(--fondo) }
    .cerrar { position: absolute; top: 12px; right: 14px; width: 36px; height: 36px; padding: 0; font-size: 22px; line-height: 1; border-color: transparent }
    h2 { padding-right: 48px }
    h3 { margin-top: 10px }
    p { max-width: 90ch }
    .cab { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; padding-right: 48px }
    .cab h2 { padding: 0 }
    .regla { min-width: 240px }
    .regla.plan { min-width: 340px }
    td select { width: auto; padding: 4px 8px }
    .doble { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; align-items: start }
    td .enlace { text-align: left; white-space: nowrap }`,
})
export class Hoja {
  readonly e = inject(Estado);
  readonly niveles = NIVELES;
  readonly t = texto;
  readonly f = num;
  readonly $ = millones;
  readonly estados: EstadoIntervencion[] = ['PROPUESTA', 'APROBADA', 'EN_EJECUCION', 'TERMINADA', 'DESCARTADA'];
  readonly tope = signal(100);
  readonly calidad = signal<Calidad | null>(null);
  readonly lluvia = signal<AlertaLluvia[]>([]);
  readonly union = signal<Resumen | null>(null);
  private versionVista = this.e.version();
  private prioritarios = signal<Prioritario[]>([]);
  /** La posición es la global; los filtros del mapa solo reducen la lista. */
  readonly lista = computed(() => {
    const ids = new Set(this.e.visibles().map((i) => i.id));
    return this.prioritarios().filter((p) => ids.has(p.id));
  });

  constructor() {
    effect(() => {
      const v = this.e.vista();
      const ids = this.e.prioridadZonas().map((z) => z.zona.id);
      const version = this.e.version();
      untracked(() => {
        if (version !== this.versionVista) { this.versionVista = version; this.calidad.set(null); this.lluvia.set([]); this.prioritarios.set([]); }
        void this.cargar(v, ids);
      });
    });
  }

  private async cargar(v: string | null, ids: number[]) {
    try {
      if (v === 'plan') this.union.set(ids.length > 1 ? await this.e.consolidar(ids) : null);
      if (v === 'inmuebles' && !this.prioritarios().length) this.prioritarios.set((await this.e.get<{ elementos: Prioritario[] }>('/api/prioridades/inmuebles?limite=1000')).elementos);
      if (v === 'calidad' && !this.calidad()) {
        const [c, l] = await Promise.all([this.e.get<Calidad>('/api/calidad'), this.e.get<AlertaLluvia[]>('/api/lluvia/simulacion')]);
        this.calidad.set(c);
        this.lluvia.set(l);
      }
    } catch (err) { this.e.fallo(err); }
  }

  async cambiar(id: number, estado: EstadoIntervencion) {
    try { await this.e.cambiarIntervencion(id, estado); } catch (err) { this.e.fallo(err); }
  }

  async descargar(ruta = '/api/prioridades/inmuebles.csv', archivo = 'resultados_riesgo.csv') {
    try {
      const url = URL.createObjectURL(await this.e.blob(ruta));
      Object.assign(document.createElement('a'), { href: url, download: archivo }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) { this.e.fallo(err); }
  }

  nombreZona(id: number | null, idAmenaza: string | null) {
    return id ? (this.e.zonas().find((z) => z.id === id)?.properties.nombre ?? `Zona ${id} (archivada)`) : (this.e.publicas().find((z) => z.id === idAmenaza)?.nombre ?? idAmenaza);
  }
  fecha(iso: string) { return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }); }
  pares<T>(o: Record<string, T>) { return Object.entries(o); }
  legible(k: string) { const s = k.replaceAll('_', ' '); return s[0].toUpperCase() + s.slice(1); }
}
