import { Brisa } from './brisa';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Ciudadano } from './ciudadano';
import { Estado, mensajeError, Vista } from './estado';
import { Hoja } from './hoja';
import { Inspecciones } from './inspecciones';
import { Mapa } from './mapa';
import { PanelCapas } from './panel-capas';
import { PanelDetalle } from './panel-detalle';

@Component({
  selector: 'app-root',
  imports: [Ciudadano, Mapa, PanelCapas, PanelDetalle, Hoja, Inspecciones, Brisa],
  template: `
    @let s = e.sesion.actual();
    @if (s && s.rol !== "CIUDADANO") {
    <div class="trabajo" [class.campo]="s.rol === 'INSPECTOR'">
      @if (s.rol === 'ADMIN') {
        <aside class="lateral" id="navegacion-admin" [class.abierto]="menuAbierto()" (keydown.escape)="cerrarMenu()">
          <div class="marca"><div><strong>CivicSense</strong><small>Planeación territorial</small></div></div>
          <nav aria-label="Vistas">
            <p>Territorio</p>
            <button #primerDestino [attr.aria-pressed]="e.vista() === null" (click)="navegar(null)">Mapa territorial</button>
            @for (v of vistasTerritorio; track v.id) {
              <button [attr.aria-pressed]="e.vista() === v.id" (click)="navegar(v.id)">{{ v.nombre }}</button>
            }
            <p>Gestión</p>
            @for (v of vistasGestion; track v.id) {
              <button [attr.aria-pressed]="e.vista() === v.id" (click)="navegar(v.id)">{{ v.nombre }}</button>
            }
          </nav>
          <div class="cuenta"><span class="avatar" aria-hidden="true">{{ s.usuario[0].toUpperCase() }}</span><div><strong>{{ s.usuario }}</strong><small>Administrador</small></div></div>
        </aside>
        @if (menuAbierto()) { <button class="velo" aria-label="Cerrar navegación" (click)="cerrarMenu()"></button> }
      }
      <header class="cabecera">
        @if (s.rol === 'ADMIN') {
          <button #botonMenu class="menu" aria-controls="navegacion-admin" [attr.aria-expanded]="menuAbierto()" (click)="abrirMenu()">Menú</button>
          <div class="titulo-vista"><small>Centro de operaciones</small><h1>{{ tituloVista() }}</h1></div>
        } @else {
          <div class="marca"><div><strong>CivicSense</strong><small>Trabajo de campo</small></div></div>
        }
        <div class="acciones">
          @if (s.rol === 'ADMIN' && !e.vista()) {
            <button class="capas" [attr.aria-expanded]="izquierda()" (click)="izquierda.set(!izquierda())">Capas y filtros</button>
          }
          <button (click)="e.sesion.cerrar()" [title]="'Sesión de ' + s.usuario">Salir</button>
        </div>
      </header>
      @if (s.rol === 'INSPECTOR') {
        <main class="portal-campo">
          <div class="encabezado-campo"><div><p class="subtitulo">Operación en territorio</p><h1>Trabajo de campo</h1></div><span class="identidad">{{ s.usuario }}</span></div>
          <app-inspecciones />
        </main>
      } @else {
        <main class="espacio" [class.sin-izq]="!izquierda()" [class.con-der]="e.seleccion()" [class.con-hoja]="e.vista()">
          <div class="mapa-trabajo" [class.fuera-vista]="e.vista()" [attr.inert]="e.vista() ? '' : null">
            <app-mapa />
          </div>
          @if (izquierda() && !e.vista()) { <app-panel-capas /> }
          @if (e.vista()) { <app-hoja /> }
          @if (e.seleccion()) { <app-panel-detalle (consultar)="brisaAdmin.abrir($event)" /> }
          <app-brisa #brisaAdmin modo="admin" [ocultarBoton]="!!e.seleccion() && e.seleccion()?.tipo !== 'borrador'" />
          @if (e.cargando()) { <p class="cargando" role="status">Cargando el territorio…</p> }
        </main>
      }
      @if (e.origenDatos() !== 'oficial') { <p class="origen">Datos sintéticos de demostración</p> }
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
    .trabajo { display: grid; grid-template-columns: 226px minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; height: 100dvh }
    .lateral { grid-row: 1 / -1; display: flex; flex-direction: column; background: #172635; color: #fff; overflow: auto; padding: 22px 14px 14px }
    .marca, .cuenta { display: flex; gap: 10px; align-items: center; line-height: 1.2 }
    .marca { padding: 0 6px; margin-bottom: 24px }
    .marca strong { font-size: 21px; letter-spacing: -.04em }
    .marca small, .cuenta small { display: block; color: #c8d7ea; padding-top: 4px }
    .cuenta { margin-top: auto; padding: 16px 6px 0; border-top: 1px solid #40556b; overflow-wrap: anywhere }
    .avatar { display: grid; place-items: center; border-radius: 50%; width: 34px; height: 34px; flex: none; background: #e8effd; color: #172635; font-weight: 800 }
    nav { display: grid; gap: 3px; margin-bottom: 20px }
    nav p { padding: 11px 10px 2px; color: #c0d2eb; font-size: 12px; font-weight: 750; letter-spacing: .07em; text-transform: uppercase }
    nav button { background: transparent; border: 1px solid transparent; color: #fff; text-align: left; min-height: 39px; padding: 7px 11px; font-size: 14px; font-weight: 650 }
    nav button:hover { background: #263b53; border-color: #536a87 }
    nav button[aria-pressed='true'] { color: #fff; background: #174bb6; border-color: #174bb6 }
    .lateral :focus-visible { outline-color: #afceff }
    .cabecera { grid-column: 2; display: flex; align-items: center; gap: 12px; padding: 14px clamp(12px, 2.2vw, 32px); background: var(--papel); border-bottom: 1px solid var(--linea) }
    .titulo-vista { flex: 1 }
    .titulo-vista small { display: block; color: var(--tenue); font-weight: 680 }
    .titulo-vista h1 { font-size: clamp(21px, 2.2vw, 29px); line-height: 1.13; letter-spacing: -.04em }
    .acciones { display: flex; gap: 8px; margin-left: auto }
    .menu, .velo { display: none }
    .origen { grid-column: 2; padding: 5px 16px; color: var(--tenue); background: var(--papel); font-size: 12px; border-top: 1px solid var(--linea) }
    .espacio { grid-column: 2; position: relative; display: grid; grid-template-columns: minmax(205px, 235px) minmax(0, 1fr); min-height: 0; overflow: hidden }
    .espacio.con-der { grid-template-columns: minmax(205px, 235px) minmax(0, 1fr) minmax(265px, 345px) }
    .espacio.sin-izq, .espacio.con-hoja { grid-template-columns: minmax(0, 1fr) }
    .espacio.sin-izq.con-der, .espacio.con-hoja.con-der { grid-template-columns: minmax(0, 1fr) minmax(265px, 345px) }
    .mapa-trabajo { position: relative; grid-column: 2; grid-row: 1; min-height: 0 }
    .sin-izq .mapa-trabajo { grid-column: 1 }
    .mapa-trabajo > app-mapa { height: 100% }
    .mapa-trabajo.fuera-vista { position: absolute; inset: 0; visibility: hidden; pointer-events: none }
    app-panel-capas { grid-column: 1; grid-row: 1 }
    app-panel-detalle { grid-column: -2; grid-row: 1 }
    app-hoja { grid-column: 1; grid-row: 1; min-height: 0 }
    .campo { grid-template-columns: minmax(0, 1fr) }
    .campo .cabecera, .campo .origen { grid-column: 1 }
    .campo .cabecera .marca { margin: 0 }
    .campo .cabecera small { color: var(--tenue) }
    .portal-campo { overflow: auto; padding: clamp(16px, 3vw, 44px); padding-bottom: 90px; background: var(--fondo) }
    .encabezado-campo { max-width: 1050px; margin: 0 auto 24px; padding: clamp(20px, 4vw, 42px); border-radius: 18px; background: #172635; color: #fff; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px }
    .encabezado-campo h1 { font-size: clamp(29px, 5vw, 48px); letter-spacing: -.045em; line-height: 1.08 }
    .encabezado-campo .subtitulo { color: #c5d9ff }
    .identidad { border: 1px solid #7590ae; padding: 6px 12px; border-radius: 999px; overflow-wrap: anywhere }
    .cargando { position: absolute; bottom: 26px; left: 50%; transform: translateX(-50%); z-index: 2; pointer-events: none; padding: 8px 14px; background: var(--papel); border: 1px solid var(--linea); border-radius: 9px }
    .aviso { position: fixed; z-index: 10; bottom: 24px; left: 50%; transform: translateX(-50%); max-width: min(560px, 92vw); padding: 11px 18px; background: var(--tinta); color: #fff; border-radius: 9px }
    .aviso.mal { background: #a50d26 }
    dialog { width: min(410px, 92vw); padding: 26px; border: 1px solid var(--linea); border-radius: 16px; color: var(--tinta); box-shadow: var(--sombra) }
    dialog::backdrop { background: rgb(15 37 35 / .65) }
    dialog form { display: grid; gap: 15px }
    @media (max-width: 1200px) {
      .espacio, .espacio.con-der, .espacio.sin-izq.con-der, .espacio.con-hoja.con-der { grid-template-columns: minmax(0, 1fr) }
      .espacio .mapa-trabajo { grid-column: 1 }
      app-panel-capas { position: absolute; inset: 0 auto 0 0; width: min(245px, 78vw); z-index: 3; box-shadow: var(--sombra) }
      app-panel-detalle { position: absolute; inset: auto 0 0 auto; width: min(420px, 94%); height: min(72%, 620px); z-index: 2; border-radius: 16px 0 0 0; box-shadow: var(--sombra) }
    }
    @media (max-width: 1023px) {
      .trabajo { grid-template-columns: minmax(0, 1fr) }
      .cabecera, .espacio, .origen { grid-column: 1 }
      .menu { display: inline-block }
      .lateral { display: none; position: fixed; inset: 0 auto 0 0; width: min(272px, 85vw); z-index: 20 }
      .lateral.abierto { display: flex }
      .velo { display: block; position: fixed; inset: 0; z-index: 19; border: 0; background: #172635a0; border-radius: 0 }
    }
    @media (max-width: 600px) {
      .cabecera { flex-wrap: wrap; gap: 8px }
      .acciones { gap: 5px }
      .acciones button, .menu { padding-inline: 9px; font-size: 13px }
      .titulo-vista small { display: none }
      app-panel-capas { inset: auto 0 0; width: 100%; max-height: 72%; border-radius: 16px 16px 0 0 }
      app-panel-detalle { width: 100%; border-radius: 16px 16px 0 0 }
    }`,
})
export class App {
  readonly e = inject(Estado);
  readonly izquierda = signal(matchMedia('(min-width: 1201px)').matches);
  readonly menuAbierto = signal(false);
  readonly vistasTerritorio: { id: Vista; nombre: string }[] = [
    { id: 'resumen', nombre: 'Resumen general' }, { id: 'inmuebles', nombre: 'Inmuebles prioritarios' },
    { id: 'plan', nombre: 'Plan de prevención' }, { id: 'simulador', nombre: 'Simulador de impacto' },
  ];
  readonly vistasGestion: { id: Vista; nombre: string }[] = [
    { id: 'intervenciones', nombre: 'Intervenciones' }, { id: 'inspecciones', nombre: 'Inspecciones' },
    { id: 'usuarios', nombre: 'Usuarios' }, { id: 'calidad', nombre: 'Calidad de datos' }, { id: 'carga', nombre: 'Actualizar datos' },
  ];
  readonly tituloVista = computed(() =>
    [...this.vistasTerritorio, ...this.vistasGestion].find(v => v.id === this.e.vista())?.nombre ?? 'Mapa territorial');
  private readonly primerDestino = viewChild<ElementRef<HTMLButtonElement>>('primerDestino');
  private readonly botonMenu = viewChild<ElementRef<HTMLButtonElement>>('botonMenu');

  abrirMenu() {
    if (this.menuAbierto()) {
      this.cerrarMenu();
      return;
    }
    this.menuAbierto.set(true);
    requestAnimationFrame(() => this.primerDestino()?.nativeElement.focus());
  }

  cerrarMenu() {
    if (this.menuAbierto()) this.botonMenu()?.nativeElement.focus();
    this.menuAbierto.set(false);
  }

  navegar(vista: Vista | null) {
    this.e.vista.set(vista);
    this.e.elegir(null);
    this.cerrarMenu();
  }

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
