import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Ciudadano } from './ciudadano';
import { Estado, mensajeError, Vista } from './estado';
import { Hoja } from './hoja';
import { Inspecciones } from './inspecciones';
import { Mapa } from './mapa';
import { PanelCapas } from './panel-capas';
import { PanelDetalle } from './panel-detalle';

@Component({
  selector: 'app-root',
  imports: [Ciudadano, Mapa, PanelCapas, PanelDetalle, Hoja, Inspecciones],
  template: `
    @let s = e.sesion.actual();
    @if (s && s.rol !== "CIUDADANO") {
    <div class="trabajo">
    <header>
      <div class="marca"><h1>CivicSense</h1><span>{{ s.rol === "ADMIN" ? "Planeación territorial" : "Trabajo de campo" }}</span></div>
      @if (s.rol === "ADMIN") {
      <button class="menu" [attr.aria-expanded]="izquierda()" (click)="izquierda.set(!izquierda())">Capas y filtros</button>
        <nav aria-label="Vistas">
          <button [attr.aria-pressed]="e.vista() === null" (click)="e.vista.set(null)">Mapa territorial</button>
          @for (v of vistas; track v.id) { <button [attr.aria-pressed]="e.vista() === v.id" (click)="e.vista.set(e.vista() === v.id ? null : v.id)">{{ v.nombre }}</button> }
        </nav>
      }
        <button (click)="e.sesion.cerrar()" [title]="'Sesión de ' + s.usuario">Salir</button>
    </header>
    @if (e.origenDatos() !== 'oficial') { <p class="origen">Datos sintéticos de demostración</p> }
    @if (s.rol === 'INSPECTOR') {
      <div class="portal-campo"><app-inspecciones /></div>
    } @else {
    <main [class.sin-izq]="!izquierda()" [class.con-der]="e.seleccion()" [class.con-hoja]="e.vista()">
      @if (izquierda()) { <app-panel-capas /> }
      <app-mapa />
      @if (e.vista()) { <app-hoja /> }
      @if (e.seleccion()) { <app-panel-detalle /> }
      @if (e.cargando()) { <p class="cargando" role="status">Cargando el territorio…</p> }
    </main>
    }
    </div>
    } @else { <app-ciudadano (ingresar)="abrir()" /> }
    @if (e.aviso(); as a) { <p class="aviso" [class.mal]="a.error" role="status">{{ a.texto }}</p> }

    <dialog #dialogo aria-labelledby="titulo-ingreso">
      <form (submit)="$event.preventDefault(); entrar(usuario.value, clave)">
        <h2 id="titulo-ingreso">Ingreso a CivicSense</h2>
        <label>Usuario<input #usuario required autocomplete="username" /></label>
        <label>Contraseña<input #clave type="password" required autocomplete="current-password" /></label>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div class="fila"><button class="principal" [disabled]="entrando()">{{ entrando() ? 'Ingresando…' : 'Ingresar' }}</button><button type="button" (click)="dialogo.close()">Cancelar</button></div>
      </form>
    </dialog>`,
  styles: `
    .trabajo { display: grid; grid-template-rows: auto auto minmax(0, 1fr); height: 100dvh }
    header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 16px; background: var(--tinta); color: #fff }
    .marca { display: grid; line-height: 1.15; margin-right: 8px }
    .marca span { font-size: 12px; color: #c2d4e8; margin-top: 3px }
    .portal-campo { grid-row: 3; overflow: auto; padding: clamp(16px, 3vw, 40px) }
    h1 { font-size: 20px; letter-spacing: -0.02em; margin-right: 8px }
    header button { background: transparent; border-color: #56657b; color: #fff; padding: 6px 12px; min-height: 42px }
    header button:hover { border-color: #fff }
    header button:focus-visible { outline-color: #fff }
    nav { display: flex; flex-wrap: wrap; gap: 6px; margin-right: auto }
    nav button[aria-pressed='true'] { background: #fff; color: var(--tinta); border-color: #fff }
    .origen { padding: 5px 16px; background: #fff6dc; font-size: 13px; border-bottom: 1px solid #e4d399 }
    main { position: relative; display: grid; grid-template-columns: 290px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); grid-row: 3 }
    main.con-der { grid-template-columns: 290px minmax(0, 1fr) 400px }
    main.sin-izq { grid-template-columns: minmax(0, 1fr) }
    main.sin-izq.con-der { grid-template-columns: minmax(0, 1fr) 400px }
    main.con-hoja { grid-template-rows: minmax(0, 1fr) minmax(0, 1fr) }
    app-panel-capas { grid-column: 1; grid-row: 1 / -1 }
    app-mapa { grid-column: 2; grid-row: 1 }
    app-hoja { grid-column: 2; grid-row: 2 }
    app-panel-detalle { grid-column: 3; grid-row: 1 / -1 }
    .sin-izq app-mapa, .sin-izq app-hoja { grid-column: 1 }
    .sin-izq app-panel-detalle { grid-column: 2 }
    .cargando { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); padding: 8px 14px; background: var(--papel); border: 1px solid var(--linea); border-radius: 6px }
    .aviso { position: fixed; z-index: 10; bottom: 24px; left: 50%; transform: translateX(-50%); max-width: min(560px, 92vw); padding: 11px 18px; background: var(--tinta); color: #fff; border-radius: 6px }
    .aviso.mal { background: #a50d26 }
    dialog { width: min(380px, 92vw); padding: 24px; border: 0; border-radius: 8px; color: var(--tinta) }
    dialog::backdrop { background: rgb(20 35 52 / 0.55) }
    dialog form { display: grid; gap: 14px }
    @media (max-width: 1000px) {
      main, main.con-der, main.sin-izq, main.sin-izq.con-der { grid-template-columns: minmax(0, 1fr) }
      main app-mapa, main app-hoja { grid-column: 1 }
      app-panel-capas { position: absolute; inset: 0 auto 0 0; width: min(300px, 86vw); z-index: 3 }
      main app-panel-detalle { grid-column: 1; position: absolute; inset: auto 0 0 auto; width: min(420px, 100%); height: 62%; z-index: 2; border-top: 1px solid var(--linea) }
    }
    @media (max-width: 700px) { main app-panel-capas { inset: auto 0 0; width: 100%; max-height: 66%; border-radius: 16px 16px 0 0; box-shadow: 0 -4px 20px #102a4329 } }
    @media (max-width: 600px) { nav { order: 5; width: 100%; flex-wrap: nowrap; overflow-x: auto } nav button { flex: none } }`,
})
export class App {
  readonly e = inject(Estado);
  readonly izquierda = signal(matchMedia('(min-width: 1001px)').matches);
  readonly vistas: { id: Vista; nombre: string }[] = [
    { id: 'resumen', nombre: 'Resumen general' }, { id: 'plan', nombre: 'Plan de prevención' }, { id: 'inmuebles', nombre: 'Inmuebles prioritarios' }, { id: 'simulador', nombre: 'Simulador de impacto' }, { id: 'intervenciones', nombre: 'Intervenciones' }, { id: 'inspecciones', nombre: 'Inspecciones' }, { id: 'usuarios', nombre: 'Usuarios' }, { id: 'calidad', nombre: 'Calidad de datos' }, { id: 'carga', nombre: 'Actualizar datos' }];
  readonly entrando = signal(false);
  readonly error = signal('');
  private dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  abrir() {
    this.error.set('');
    this.dialogo().nativeElement.showModal();
  }

  async entrar(usuario: string, clave: HTMLInputElement) {
    this.entrando.set(true);
    this.error.set('');
    try {
      await this.e.entrar(usuario, clave.value);
      this.dialogo().nativeElement.close();
    } catch (err) {
      this.error.set(err instanceof HttpErrorResponse && err.status === 401 ? 'Usuario o contraseña incorrectos' : mensajeError(err));
    } finally {
      clave.value = '';
      this.entrando.set(false);
    }
  }
}
