import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { mensajeError } from './estado';
import { Rol, Sesion } from './sesion';

interface Cuenta { usuario: string; rol: Rol }

@Component({
  selector: 'app-usuarios',
  template: `
    <h2>Gestión de usuarios</h2>
    <form class="alta" (submit)="$event.preventDefault(); crear(usuario.value, clave, rol.value)">
      <label>Usuario
        <input #usuario required minlength="3" maxlength="120" pattern="[A-Za-z0-9._\\-]{3,120}" autocomplete="off" />
        <small>Letras, números, puntos, guiones o guiones bajos.</small>
      </label>
      <label>Contraseña
        <input #clave type="password" required minlength="12" maxlength="256" autocomplete="new-password" />
        <small>Al menos 12 caracteres.</small>
      </label>
      <label>Rol inicial
        <select #rol required>
          <option value="">Selecciona un rol</option>
          @for (r of roles; track r) { <option [value]="r">{{ r }}</option> }
        </select>
      </label>
      <button class="principal" [disabled]="ocupado()">Crear usuario</button>
    </form>
    @if (error()) { <p role="alert" class="error">{{ error() }}</p> }
    @if (aviso()) { <p role="status" class="nota">{{ aviso() }}</p> }
    @if (cargando()) { <p role="status">Cargando usuarios…</p> }
    <ul>
      @for (cuenta of cuentas(); track cuenta.usuario) {
        <li>
          <b>{{ cuenta.usuario }}</b>
          @if (cuenta.usuario === sesion.actual()?.usuario) {
            <span>{{ cuenta.rol }} · Tu cuenta</span>
          } @else {
            <form class="editar" (submit)="$event.preventDefault(); cambiar(cuenta.usuario, nuevo.value)">
              <select #nuevo [attr.aria-label]="'Rol de ' + cuenta.usuario">
                @for (r of roles; track r) { <option [value]="r" [selected]="r === cuenta.rol">{{ r }}</option> }
              </select>
              <button [disabled]="ocupado()">Guardar rol</button>
            </form>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: grid; gap: 12px }
    .alta { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr)); align-items: start; gap: 12px }
    .alta button { justify-self: start; margin-top: 24px }
    small { color: var(--tenue); font-weight: normal }
    ul { padding: 0; margin: 0; list-style: none; display: grid; gap: 8px }
    li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 10px 12px; border: 1px solid var(--linea); border-radius: 6px }
    li b { flex: 1 1 120px; overflow-wrap: anywhere }
    .editar { display: flex; flex-wrap: wrap; gap: 8px }
    .editar select { width: auto }
  `,
})
export class GestionUsuarios {
  readonly sesion = inject(Sesion);
  private readonly http = inject(HttpClient);
  readonly roles: Rol[] = ['ADMIN', 'INSPECTOR', 'CIUDADANO'];
  readonly cuentas = signal<Cuenta[]>([]);
  readonly cargando = signal(true);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');

  constructor() { void this.cargar(); }

  private async cargar() {
    try {
      this.cuentas.set(await firstValueFrom(this.http.get<Cuenta[]>('/api/usuarios')));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  async crear(usuario: string, campoClave: HTMLInputElement, rol: string) {
    if (this.ocupado()) return;
    const clave = campoClave.value;
    campoClave.value = '';
    await this.guardar(firstValueFrom(this.http.post<Cuenta>('/api/usuarios', { usuario, clave, rol })), 'Usuario creado');
  }

  async cambiar(usuario: string, rol: string) {
    if (this.ocupado()) return;
    await this.guardar(firstValueFrom(this.http.patch<Cuenta>('/api/usuarios/' + encodeURIComponent(usuario) + '/rol', { rol })), 'Rol guardado');
  }

  private async guardar(peticion: Promise<Cuenta>, mensaje: string) {
    this.ocupado.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const cuenta = await peticion;
      this.cuentas.update(cuentas => [...cuentas.filter(c => c.usuario !== cuenta.usuario), cuenta]
        .sort((a, b) => a.usuario.localeCompare(b.usuario)));
      this.aviso.set(mensaje + ' · ' + cuenta.usuario);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.ocupado.set(false);
    }
  }
}
