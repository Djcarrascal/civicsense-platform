import { NgTemplateOutlet } from '@angular/common';
import { Contexto } from './asistente';
import { Component, computed, effect, inject, output, signal, untracked } from '@angular/core';
import { Estado, mensajeError } from './estado';
import { Analisis, FACTORES, Ficha, num, Poligono, Prioridad, texto, TipoAmenaza, TipoZona } from './modelos';
import { ResumenZona } from './resumen-zona';

@Component({
  selector: 'app-panel-detalle',
  imports: [ResumenZona, NgTemplateOutlet],
  template: `
    @let s = e.seleccion();
    <ng-template #consulta>
      @if (contexto(); as c) {
        <button class="principal consultar" type="button" (click)="consultar.emit(c)">Pregúntale a Brisa</button>
      }
    </ng-template>
    @if (s?.tipo !== 'borrador') { <button class="cerrar" aria-label="Cerrar panel" (click)="e.seleccion.set(null)">×</button> }
    @if (error()) { <p class="error">{{ error() }}</p> }

    @if (s?.tipo === 'zona' && zona(); as z) {
      <h2>{{ z.properties.nombre }}</h2>
      <p class="chico tenue">Zona de {{ t(z.properties.tipo).toLowerCase() }}. {{ z.properties.fuente }}.</p>
      @if (z.properties.descripcion) { <p>{{ z.properties.descripcion }}</p> }
      <ng-container [ngTemplateOutlet]="consulta" />
      <div class="fila">
        @if (confirmando()) { <button class="peligro" (click)="archivar(z.id)">Sí, archivar</button><button (click)="confirmando.set(false)">No</button> }
        @else { <button (click)="confirmando.set(true)">Archivar</button> }
      </div>
    }

    @if (analisis(); as a) {
      @if (a.amenazas.length) {
        <p class="chico"><b>Amenazas que cruzan el área:</b>&ngsp;@for (c of cruces(); track c) { <span>{{ c }}{{ $last ? '.' : '; ' }}</span> }</p>
      } @else if (a.resumen.inmuebles) { <p class="chico">Ningún polígono de amenaza cruza esta área.</p> }
      <app-resumen-zona [resumen]="a.resumen" [areaHa]="a.areaHa" [ref]="refZona()" />
    }

    @if (s?.tipo === 'amenaza') {
      @if (puesto(); as p) {
        <h2>{{ p.zona.zona.nombre }}</h2>
        <p class="chico tenue">{{ t(p.zona.zona.tipoAmenaza) }}, {{ p.zona.zona.localidad }}. Puesto {{ p.orden }} de {{ e.plan()!.zonas.length }} en el plan, índice {{ f(p.indice) }}.</p>
        @if (riesgoZona(); as riesgo) {
          <p><span class="etiqueta" [class]="riesgo">Riesgo promedio {{ t(riesgo).toLowerCase() }}</span></p>
        } @else { <p class="chico tenue"><b>Sin datos de riesgo.</b> La falta de datos no confirma que esta zona sea segura.</p> }
        @if (p.zona.resumen.queHacer; as accion) { <div><h3>Qué hacer</h3><p>{{ accion }}</p></div> }
        <ng-container [ngTemplateOutlet]="consulta" />
        <app-resumen-zona [resumen]="p.zona.resumen" [areaHa]="p.zona.zona.areaHa" [ref]="refAmenaza()" />
      }
    }

    @if (s?.tipo === 'inmueble' && ficha(); as x) {
      <h2>{{ x.inmueble.id }}</h2>
      <p class="chico tenue">{{ x.inmueble.barrio }}, {{ x.inmueble.localidad }}</p>
      <div class="puntaje"><strong>{{ x.principal.puntaje }}</strong><div><span class="etiqueta" [class]="x.principal.nivel">{{ t(x.principal.nivel) }}</span><p class="chico">{{ t(x.principal.tipoAmenaza) }}, {{ x.principal.zona }}</p></div></div>
      <div class="fila acciones-inmueble">
        <ng-container [ngTemplateOutlet]="consulta" />
        <button type="button" class="contacto" aria-haspopup="dialog" (click)="simulada.set(false); contacto.showModal()">Contacto del habitante</button>
      </div>
      <dialog #contacto class="dialogo-contacto" aria-labelledby="titulo-contacto" aria-describedby="descripcion-contacto">
        <div class="contenido-contacto">
          <p class="subtitulo">Modo de prueba</p>
          <h3 id="titulo-contacto">Contacto del habitante</h3>
          <p class="chico tenue">{{ x.inmueble.id }} · {{ x.inmueble.barrio }}</p>
          <p id="descripcion-contacto">Puedes simular una solicitud de visita. El contacto y el envío de solicitudes están pendientes de implementación.</p>
          @if (simulada()) { <p class="nota" role="status">Simulación completada. No se creó una visita ni se notificó al habitante.</p> }
          <div class="fila">
            <button type="button" autofocus (click)="contacto.close()">Cerrar</button>
            @if (!simulada()) { <button type="button" class="principal" (click)="simulada.set(true)">Simular solicitud de visita</button> }
          </div>
        </div>
      </dialog>
      @for (a of x.advertencias; track a) { <p class="nota">{{ a }}.</p> }
      <section>
        <h3>Qué subió el puntaje</h3>
        @for (g of factores(); track g.factor) {
          <div class="factor">
            <div class="cab"><b>{{ t(g.factor) }}</b>@if (g.factor === x.principal.detalle.dominante) { <span class="chico">pesa más</span> }<b class="n">{{ f(g.aporte) }} pts</b></div>
            <div class="barra"><i [style.width.%]="(g.aporte / 40) * 100"></i></div>
            <dl>@for (v of g.variables; track v.variable) { <div><dt>{{ v.variable }}: {{ v.valor }}</dt><dd>{{ v.puntos > 0 ? '+' : '' }}{{ f(v.puntos) }}</dd></div> }</dl>
          </div>
        }
        <p class="chico tenue">Las variables suman de 0 a 100 en cada factor. El puntaje combina 40 % amenaza, 30 % vulnerabilidad física, 20 % social y 10 % exposición. Metodología {{ x.principal.metodologia }}.</p>
      </section>
      @if (x.inmueble.evaluaciones.length > 1) {
        <section><h3>Cada amenaza por separado</h3>
          @for (ev of x.inmueble.evaluaciones; track ev.idZona) { <p class="fila"><span class="etiqueta" [class]="ev.nivel">{{ ev.puntaje }}</span>{{ t(ev.tipoAmenaza) }}, {{ ev.zona }}</p> }
          <p class="chico tenue">El nivel consolidado es el mayor. Los puntajes no se suman.</p></section>
      }
      <section>
        <h3>Propuesta: {{ t(x.propuesta.medida).toLowerCase() }}</h3>
        <p class="chico">{{ x.propuesta.regla }}. Puntaje estimado después: {{ x.propuesta.puntajeDespues }}.</p>
      </section>
      <section class="datos">
        <h3>Datos del inmueble</h3>
        <dl>
          <div><dt>Hogares y personas</dt><dd>{{ x.inmueble.hogares }} y {{ x.inmueble.personas }}</dd></div>
          <div><dt>Uso y ocupación</dt><dd>{{ x.inmueble.uso }}, {{ x.inmueble.ocupacion.toLowerCase() }}</dd></div>
          <div><dt>Material y estado</dt><dd>{{ x.inmueble.material }}, {{ x.inmueble.estado.toLowerCase() }}</dd></div>
          <div><dt>Construcción</dt><dd>{{ x.inmueble.anioConstruccion ?? 'Sin dato' }}</dd></div>
          <div><dt>Última visita</dt><dd>{{ x.inmueble.ultimaVisita ?? 'Nunca' }}</dd></div>
          <div><dt>Información</dt><dd>{{ t(x.calidad) }}</dd></div>
        </dl>
      </section>
    }
    @if (cargando()) { <p class="tenue" aria-live="polite">Calculando…</p> }`,
  styles: `
    :host { position: relative; display: grid; grid-auto-rows: max-content; align-content: start; gap: 14px; overflow-y: auto; padding: 18px; background: var(--papel); border-left: 1px solid var(--linea) }
    .consultar { justify-self: start }
    .acciones-inmueble button, .contenido-contacto button { min-height: 44px }
    .contacto { color: var(--accion); border-color: #a8bce2 }
    .dialogo-contacto { width: min(420px, calc(100% - 28px)); max-height: calc(100dvh - 28px); padding: 0; border: 1px solid var(--linea); border-radius: 16px; color: var(--tinta); background: var(--papel); box-shadow: var(--sombra) }
    .dialogo-contacto::backdrop { background: #17263555 }
    .contenido-contacto { display: grid; gap: 10px; padding: clamp(16px, 4vw, 24px) }
    .contenido-contacto h3 { font-size: 22px }
    .contenido-contacto .subtitulo { margin: 0 }
    .cerrar { position: absolute; top: 12px; right: 12px; width: 36px; height: 36px; padding: 0; font-size: 22px; line-height: 1; border-color: transparent }
    h2 { padding-right: 40px; overflow-wrap: anywhere }
    form, section { display: grid; gap: 10px }
    section { padding-top: 14px; border-top: 1px solid var(--linea) }
    form { padding-bottom: 16px; border-bottom: 1px solid var(--linea) }
    .peligro { background: #a50d26; border-color: #a50d26; color: #fff }
    .puntaje { display: flex; gap: 14px; align-items: center }
    .puntaje strong { flex: none; font-size: 60px; line-height: 1; letter-spacing: -0.03em }
    .factor { display: grid; gap: 4px }
    .cab { display: flex; gap: 8px; align-items: baseline }
    .cab .n { margin-left: auto }
    .cab span { color: var(--accion); font-weight: 600 }
    .barra { height: 10px; background: var(--fondo); border-radius: 2px }
    .barra i { display: block; height: 100%; background: var(--tinta); border-radius: 2px }
    dl { margin: 0; font-size: 13px }
    dl div { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0 }
    dt { color: var(--tenue) }
    dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums }
    .datos dl { font-size: 14px }`,
})
export class PanelDetalle {
  readonly e = inject(Estado);
  readonly t = texto;
  readonly f = num;
  readonly amenazas: TipoAmenaza[] = ['inundacion', 'deslizamiento', 'incendio_forestal'];
  readonly prioridades: Prioridad[] = ['ALTA', 'MEDIA', 'BAJA'];

  readonly simulada = signal(false);
  readonly ficha = signal<Ficha | null>(null);
  readonly analisis = signal<Analisis | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly errorForm = signal('');
  readonly ocupado = signal(false);
  readonly confirmando = signal(false);
  readonly tipoZona = signal<TipoZona>('INTERVENCION');
  private turno = 0;

  private idSel = computed(() => { const s = this.e.seleccion(); return s && 'id' in s ? s.id : null; });
  readonly zona = computed(() => this.e.zonas().find((z) => z.id === this.idSel()) ?? null);
  readonly puesto = computed(() => this.e.plan()?.zonas.find((z) => z.zona.zona.id === this.idSel()) ?? null);
  readonly consultar = output<Contexto>();
  readonly contexto = computed<Contexto | null>(() => {
    const s = this.e.seleccion();
    if (s?.tipo === 'zona') return { clave: 'zona:' + s.id, nombre: this.zona()?.properties.nombre ?? 'Zona registrada', referencia: { zonaId: s.id } };
    if (s?.tipo === 'amenaza' && this.puesto()) return { clave: 'amenaza:' + s.id, nombre: this.puesto()!.zona.zona.nombre, referencia: { idZonaAmenaza: s.id } };
    if (s?.tipo === 'inmueble') return { clave: 'inmueble:' + s.id, nombre: s.id, referencia: { idInmueble: s.id } };
    return null;
  });
  readonly riesgoZona = computed(() => {
    const resumen = this.puesto()?.zona.resumen;
    if (!resumen || !resumen.inmuebles) return null;
    const p = Math.round(resumen.riesgoPromedio);
    return p >= 75 ? 'CRITICO' : p >= 50 ? 'ALTO' : p >= 25 ? 'MEDIO' : 'BAJO';
  });
  readonly refZona = computed(() => (this.e.seleccion()?.tipo === 'zona' ? { zonaId: Number(this.idSel()) } : null));
  readonly refAmenaza = computed(() => ({ idZonaAmenaza: String(this.idSel()) }));
  readonly cruces = computed(() => {
    const porZona = new Map<string, string>();
    for (const c of this.analisis()?.amenazas ?? []) porZona.set(c.idZona, `${texto(c.tipoAmenaza).toLowerCase()} (${c.nombre})`);
    return [...porZona.values()];
  });
  readonly factores = computed(() => {
    const d = this.ficha()?.principal.detalle;
    return d ? FACTORES.map((factor) => ({ factor, aporte: d.aportes[factor], variables: d.variables.filter((v) => v.factor === factor) })).sort((a, b) => b.aporte - a.aporte) : [];
  });

  constructor() {
    effect(() => {
      const s = this.e.seleccion();
      const geometria = s?.tipo === 'borrador' ? this.e.borrador()?.geometria : undefined;
      untracked(() => void this.cargar(s, geometria));
    });
    effect(() => {
      const id = this.e.borrador()?.editando?.id;
      const inicial = untracked(() => this.e.borrador()?.editando?.properties.tipo);
      if (id || !this.e.borrador()) this.tipoZona.set(inicial ?? 'INTERVENCION');
    });
  }

  private async cargar(s: ReturnType<Estado['seleccion']>, geometria?: Poligono) {
    const turno = ++this.turno;
    this.error.set('');
    this.confirmando.set(false);
    if (s?.tipo !== 'borrador') { this.errorForm.set(''); this.analisis.set(null); }
    this.ficha.set(null);
    if (!s || s.tipo === 'amenaza') { this.cargando.set(false); return; }
    this.cargando.set(true);
    try {
      if (s.tipo === 'inmueble') {
        const x = await this.e.ficha(s.id);
        if (turno === this.turno) this.ficha.set(x);
      } else {
        const a = s.tipo === 'zona' ? await this.e.analisisZona(s.id) : await this.e.analizar(geometria!);
        if (turno === this.turno) this.analisis.set(a);
      }
    } catch (err) {
      if (turno === this.turno) { this.analisis.set(null); this.error.set(mensajeError(err)); }
    } finally {
      if (turno === this.turno) this.cargando.set(false);
    }
  }

  editar() {
    const z = this.zona();
    if (z) this.e.proponer({ geometria: z.geometry, nombre: z.properties.nombre, fuente: z.properties.fuente, editando: z });
  }

  async archivar(id: number) {
    try { await this.e.archivarZona(id); } catch (err) { this.e.fallo(err); }
  }

  async guardar(nombre: string, tipo: string, amenaza: string, prioridad: string, descripcion: string) {
    const b = this.e.borrador();
    if (!b) return;
    if (!nombre.trim()) { this.errorForm.set('Escribe un nombre para la zona'); return; }
    this.ocupado.set(true);
    this.errorForm.set('');
    try {
      await this.e.guardarZona({
        nombre: nombre.trim(), tipo: tipo as TipoZona, tipoAmenaza: (amenaza || null) as TipoAmenaza | null, prioridad: (prioridad || null) as Prioridad | null,
        descripcion: descripcion.trim() || null, fuente: b.fuente, geometria: b.geometria,
      });
    } catch (err) {
      this.errorForm.set(mensajeError(err));
    } finally {
      this.ocupado.set(false);
    }
  }
}
