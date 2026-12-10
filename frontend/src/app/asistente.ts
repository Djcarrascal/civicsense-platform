import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterRenderEffect, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Estado, mensajeError } from './estado';
import { BarrioPublico, EstadoIa, RespuestaIa } from './modelos';

export interface Contexto {
  clave: string;
  nombre: string;
  referencia: { idInmueble: string } | { idZona: string } | { zonaId: number } | { idZonaAmenaza: string } | { visitaId: number } | { barrio: string; localidad: string };
}

type Modo = 'admin' | 'inspector' | 'ciudadano';
export interface VisitaAsistente { id: number; inmueble: string }

interface Turno { id: number; pregunta: string; respuesta?: RespuestaIa; error?: string }

@Component({
  selector: 'app-asistente',
  template: `
    <section class="asistente" [class.integrado]="integrado()" aria-label="Conversación con Brisa">
      @if (!integrado()) { <header class="cabecera-chat">
        <div class="marca-chat">
          <div><h2>{{ titulo() }}</h2>@if (!contexto()) { <p>{{ introduccion() }}</p> }</div>
        </div>
        <div class="conexion">
          <span role="status" [class.conectado]="estado()?.disponible">{{ etiquetaModelo() }}</span>
          <button type="button" [disabled]="comprobando()" (click)="comprobar()">Comprobar estado</button>
        </div>
      </header> }

      <div class="panel-chat">
        @if (contexto(); as fijo) {
          <p class="contexto"><b>{{ fijo.nombre }}</b><span>{{ modo() === 'ciudadano' ? 'Datos públicos de la zona' : 'Elemento seleccionado en el mapa' }}</span></p>
        } @else if (modo() !== 'ciudadano') {
          <label class="zona">{{ modo() === 'admin' ? 'Zona de consulta' : 'Visita asignada' }}
            <select [value]="seleccion()?.clave ?? ''" [disabled]="ocupado()" (change)="elegir($any($event.target).value)">
              <option value="">{{ modo() === 'admin' ? 'Elige una zona' : 'Elige una de tus visitas' }}</option>
              @for (z of contextos(); track z.clave) { <option [value]="z.clave">{{ z.nombre }}</option> }
            </select>
          </label>
        } @else if (seleccion(); as lugar) {
          <p class="contexto"><b>{{ lugar.nombre }}</b><span>Datos públicos del barrio</span></p>
        }

        @if (seleccion() && (!integrado() || !turnos().length)) {
          <div class="sugerencias" aria-label="Preguntas sugeridas">
            @for (s of sugerencias(); track s.pregunta) {
              <button type="button" [disabled]="ocupado() || deshabilitado()" (click)="preguntar(s.pregunta, undefined, s.tema)">
                <span aria-hidden="true">↗</span>{{ s.pregunta }}
              </button>
            }
          </div>
        } @else if (!seleccion()) {
          <p class="tenue">{{ modo() === 'inspector' ? 'Selecciona una visita asignada para empezar.' : 'Selecciona una zona para empezar.' }}</p>
        }
      @if (turnos().length) {
        <div #conversacion class="conversacion" role="log" aria-label="Consultas y respuestas" aria-live="polite">
          @for (turno of turnos(); track turno.id) {
            <article class="pregunta"><p class="subtitulo">Tu consulta</p><p>{{ turno.pregunta }}</p></article>
            @if (turno.respuesta; as r) {
              <article class="respuesta">
                <p class="subtitulo">{{ r.origen === 'QVAC' ? 'QVAC local' : r.origen === 'ORIENTACION' ? 'Asistente' : 'Respuesta por reglas' }}</p>
                <p class="texto">{{ r.texto }}</p>
                @if (r.motivo) { <p class="chico tenue">{{ r.motivo }}</p> }
                @if (r.hechos.length) {
                  <details><summary>Ver datos utilizados</summary>
                    <ul>@for (h of r.hechos; track $index) { <li>{{ h }}</li> }</ul>
                  </details>
                }
              </article>
            } @else if (turno.error) {
              <p class="error" role="alert">{{ turno.error }}</p>
            } @else {
              <p role="status" class="chico tenue">Generando respuesta…</p>
            }
          }
        </div>
      }

      <form (submit)="$event.preventDefault(); preguntar(campo.value, campo)">
        <label>Tu pregunta
          <textarea #campo required maxlength="400" rows="3" [placeholder]="contexto() ? '¿Qué puedo hacer aquí?' : ejemplo()"
            [disabled]="ocupado() || !seleccion() || deshabilitado()"></textarea>
        </label>
        @if (modo() !== 'admin') { <p class="tenue chico">{{ alcance() }}</p> }
        <div class="fila">
          <button type="submit" class="principal" [disabled]="ocupado() || !seleccion() || deshabilitado()">Enviar pregunta</button>
          @if (turnos().length && !ocupado()) {
            <button type="button" (click)="turnos.set([])">Limpiar consultas</button>
          }
        </div>
      </form>
      </div>
    </section>`,
  styles: `
    :host { display: block }
    .asistente { max-width: 900px; border: 1px solid var(--linea); border-radius: 19px; overflow: hidden; background: var(--papel); box-shadow: var(--sombra) }
    .cabecera-chat { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: start; gap: 18px; padding: clamp(18px, 4vw, 28px); background: #172635; color: #fff }
    .asistente.integrado { border: 0; border-radius: 0; box-shadow: none }
    .integrado .panel-chat { gap: 12px; padding: 14px }
    .integrado textarea { font-size: 16px }
    .integrado .conversacion { max-height: min(32dvh, 260px); overflow-y: auto; overscroll-behavior: contain }
    .marca-chat { display: flex; gap: 13px; align-items: flex-start }
    .cabecera-chat h2 { font-size: clamp(24px, 3vw, 34px) }
    .cabecera-chat h2 + p { margin-top: 6px; color: #d9e4f5; font-size: 14px }
    .conexion, .sugerencias { display: flex; gap: 8px; flex-wrap: wrap; align-items: center }
    .conexion span { border-radius: 999px; background: #eef3fd; color: #203f72; padding: 6px 11px; font-size: 13px; font-weight: 750 }
    .conexion span.conectado { background: #e5f5ed; color: #205747 }
    .conexion button { background: var(--accion); color: #fff; border-color: #6490e0; font-size: 13px; min-height: 40px }
    .panel-chat { display: grid; gap: 16px; padding: clamp(16px, 3vw, 26px); background: #f6f8fc }
    .zona { width: min(100%, 520px) }
    .contexto { display: grid; border-left: 3px solid var(--accion); padding: 6px 10px; background: var(--acento); border-radius: 0 8px 8px 0 }
    .contexto span { color: var(--tenue); font-size: 13px }
    .sugerencias button { display: inline-flex; align-items: center; gap: 7px; text-align: left; min-height: 42px; color: var(--accion); border-color: #c4d3ed; font-size: 14px }
    .sugerencias button span { font-weight: 800; color: var(--accion) }
    .conversacion { display: grid; gap: 9px }
    article { padding: 13px 16px; border-radius: 13px; border: 1px solid var(--linea); display: grid; gap: 5px; overflow-wrap: anywhere }
    article .subtitulo { margin: 0 }
    .pregunta { justify-self: end; max-width: 90%; background: var(--acento) }
    .respuesta { background: var(--papel) }
    .texto { white-space: pre-wrap }
    summary { cursor: pointer; color: var(--accion); font-weight: 750; padding-block: 4px }
    details ul { margin: 6px 0; padding-left: 22px; font-size: 14px }
    form { display: grid; gap: 8px }
  `,
})
export class Asistente {
  readonly integrado = input(false);
  readonly modo = input<Modo>('admin');
  readonly contexto = input<Contexto | null>(null);
  readonly visitas = input<readonly VisitaAsistente[]>([]);
  readonly barrio = input<BarrioPublico | null>(null);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly territorio = inject(Estado);
  readonly estado = signal<EstadoIa | null>(null);
  readonly comprobando = signal(false);
  readonly deshabilitado = signal(false);
  readonly ocupado = signal(false);
  readonly turnos = signal<Turno[]>([]);
  readonly sugerencias = computed<{ pregunta: string; tema?: string }[]>(() => {
    if ('idInmueble' in (this.contexto()?.referencia ?? {})) return [
      { pregunta: '¿Qué explica su nivel de riesgo?' },
      { pregunta: '¿Cuál es la amenaza principal?' },
      { pregunta: '¿Qué medida se recomienda para este inmueble?' },
    ];
    switch (this.modo()) {
      case 'inspector': return [
        { pregunta: '¿En qué estado está la visita?', tema: 'ESTADO' },
        { pregunta: '¿Cuál es el próximo paso?', tema: 'PROXIMO_PASO' },
      ];
      case 'ciudadano': return [
        { pregunta: '¿Qué amenazas se identificaron?', tema: 'AMENAZAS' },
        { pregunta: '¿Cómo puedo prepararme?', tema: 'PREVENCION' },
        { pregunta: '¿Qué dice la evaluación pública?', tema: 'EVALUACION' },
      ];
      default: return [
        { pregunta: '¿Cuál es la prioridad de esta zona?' },
        { pregunta: '¿Qué factores explican el riesgo?' },
        { pregunta: '¿Qué medida propone el plan?' },
        { pregunta: '¿Qué cambiaría si se ejecuta el plan?' },
      ];
    }
  });
  private readonly zona = signal('');
  private consulta = 0;
  private version = this.territorio.version();
  private contextoActivo: string | undefined;

  readonly contextos = computed<Contexto[]>(() => {
    if (this.modo() === 'inspector') return this.visitas().map(v => ({
      clave: String(v.id), nombre: `Visita ${v.id} · ${v.inmueble}`, referencia: { visitaId: v.id },
    }));
    if (this.modo() === 'ciudadano') return [];
    return [
      ...this.territorio.publicas().map(z => ({ clave: 'amenaza:' + z.id, nombre: z.nombre, referencia: { idZonaAmenaza: z.id } })),
      ...this.territorio.zonas().map(z => ({ clave: 'registrada:' + z.id, nombre: z.properties.nombre + ' · Registrada', referencia: { zonaId: z.id } })),
    ];
  });
  readonly seleccion = computed<Contexto | null>(() => {
    const fijo = this.contexto();
    if (fijo) return fijo;
    if (this.modo() !== 'ciudadano') return this.contextos().find(z => z.clave === this.zona()) ?? null;
    const b = this.barrio();
    return b ? { clave: b.localidad + '/' + b.barrio, nombre: b.barrio, referencia: { barrio: b.barrio, localidad: b.localidad } } : null;
  });
  readonly titulo = computed(() => this.contexto() ? 'Brisa · Consulta del mapa' : ({ admin: 'Brisa · Asistente territorial', inspector: 'Brisa · Asistente de visitas', ciudadano: 'Brisa · Asistente de tu barrio' })[this.modo()]);
  readonly ejemplo = computed(() => ({
    admin: '¿Qué explica el riesgo de esta zona?',
    inspector: '¿Cómo va esta visita? ¿Qué hago después?',
    ciudadano: '¿Qué riesgos hay en mi barrio? ¿Cómo puedo prepararme?',
  })[this.modo()]);
  readonly alcance = computed(() => this.modo() === 'inspector'
    ? 'Puedes preguntar por la visita que elegiste.'
    : 'Puedes preguntar por las amenazas, la prevención y los datos públicos de ' + (this.contexto() ? 'esta zona.' : 'este barrio.'));
  readonly introduccion = computed(() => ({
    admin: 'Explora prioridades, factores de riesgo y medidas del plan por zona.',
    inspector: 'Consulta el estado y el siguiente paso de tus asignaciones.',
    ciudadano: 'Explora las amenazas y las medidas de prevención de tu barrio.',
  })[this.modo()]);
  readonly etiquetaModelo = computed(() => {
    if (this.comprobando()) return 'Comprobando QVAC…';
    if (this.deshabilitado()) return 'Asistente deshabilitado';
    if (this.estado()?.disponible) return 'QVAC local listo';
    return this.estado()?.detalle ?? 'Solo respuestas por reglas';
  });

  private readonly conversacion = viewChild<ElementRef<HTMLDivElement>>('conversacion');

  constructor() {
    afterRenderEffect({
      write: () => {
        const conversaciones = this.turnos();
        const registro = this.conversacion()?.nativeElement;
        if (conversaciones.length && registro) registro.scrollTop = registro.scrollHeight;
      },
    });
    effect(() => {
      const version = this.territorio.version();
      const contexto = this.seleccion()?.clave;
      if (version !== this.version) {
        this.version = version;
        this.elegir('');
      } else if (contexto !== this.contextoActivo) {
        this.contextoActivo = contexto;
        this.reiniciar();
      }
    });
    void this.comprobar();
  }

  elegir(clave: string) {
    this.zona.set(clave);
    this.reiniciar();
  }

  private reiniciar() {
    this.consulta++;
    this.turnos.set([]);
    this.ocupado.set(false);
  }

  async comprobar() {
    if (this.comprobando()) return;
    this.comprobando.set(true);
    try {
      this.estado.set(await firstValueFrom(this.http.get<EstadoIa>('/api/qvac/estado').pipe(takeUntilDestroyed(this.destroy))));
      this.deshabilitado.set(false);
    } catch (err) {
      this.estado.set(null);
      this.deshabilitado.set(err instanceof HttpErrorResponse && err.status === 404);
    } finally {
      this.comprobando.set(false);
    }
  }

  async preguntar(texto: string, campo?: HTMLTextAreaElement, tema?: string) {
    const pregunta = texto.trim();
    const zona = this.seleccion();
    if (!zona || !pregunta || pregunta.length > 400 || this.ocupado() || this.deshabilitado()) return;
    this.ocupado.set(true);
    const id = ++this.consulta;
    const temaAnterior = this.turnos().filter(t => t.respuesta?.tema).at(-1)?.respuesta?.tema;
    if (campo) campo.value = '';
    this.turnos.update(t => [...t.slice(-19), { id, pregunta }]);
    try {
      const modo = this.modo();
      const ruta = 'idInmueble' in zona.referencia ? '/api/qvac/inmueble/consulta'
        : 'idZona' in zona.referencia ? '/api/qvac/ciudadano/zona/consulta'
        : modo === 'admin' ? '/api/qvac/consulta' : '/api/qvac/' + modo + '/consulta';
      const entrada = tema ? { tema } : { pregunta, temaAnterior };
      const respuesta = await firstValueFrom(this.http.post<RespuestaIa>(ruta, {
        ...zona.referencia, ...(modo === 'admin' ? { pregunta } : entrada),
      }).pipe(takeUntilDestroyed(this.destroy)));
      if (id === this.consulta && this.seleccion()?.clave === zona.clave) this.turnos.update(t => t.map(x => x.id === id ? { ...x, respuesta } : x));
    } catch (err) {
      if (id === this.consulta) this.turnos.update(t => t.map(x => x.id === id ? { ...x, error: mensajeError(err) } : x));
    } finally {
      if (id === this.consulta) this.ocupado.set(false);
    }
  }
}
