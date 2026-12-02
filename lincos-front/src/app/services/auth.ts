import { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, map, Observable, of, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { DatosLogin, RespuestaAuth, Usuario } from '../models/usuario';
import { ModalService } from './modal';

const CLAVE_TOKEN = 'lincos_token';

export type MotivoReingreso = 'expirada' | 'cerrada';

@Service()
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);
  private modal = inject(ModalService);
  private url = `${environment.apiUrl}/auth`;

  // Estado de la sesión
  private tokenActual = signal<string | null>(localStorage.getItem(CLAVE_TOKEN));
  readonly token = this.tokenActual.asReadonly();
  readonly usuario = signal<Usuario | null>(null);
  readonly estaLogueado = computed(() => this.usuario() !== null);
  readonly esAdmin = computed(() => this.usuario()?.perfil === 'administrador');

  // Por qué hay que volver a ingresar sin salir de la página (null = no hace falta):
  // 'expirada' → una petición devolvió 401 porque venció el token
  // 'cerrada'  → se cerró la sesión desde otra pestaña
  readonly reingreso = signal<MotivoReingreso | null>(null);

  constructor() {
    // Sincroniza las pestañas abiertas. El evento "storage" lo recibe cada pestaña cuando OTRA
    // cambia el localStorage: por ejemplo, si se inicia sesión o se extiende la sesión en otra pestaña.
    window.addEventListener('storage', (evento) => {
      if (evento.key !== CLAVE_TOKEN) return;

      this.tokenActual.set(evento.newValue); // las próximas peticiones ya usan el token nuevo
      if (!this.usuario()) return; // esta pestaña no tenía sesión en pantalla

      if (evento.newValue) {
        this.sincronizarUsuario(); // se inició o se extendió la sesión en otra pestaña
        return;
      }

      // Se borró el token en otra pestaña. Puede ser por dos motivos:
      // - el token ya estaba vencido: otra pestaña lo descartó al abrirse (pantalla de carga) → expiró
      // - el token seguía vigente: alguien cerró la sesión → se cerró
      const vencido = !evento.oldValue || this.estaVencido(evento.oldValue);
      this.pedirReingreso(vencido ? 'expirada' : 'cerrada');
    });
  }

  login(datos: DatosLogin): Observable<RespuestaAuth> {
    return this.http
      .post<RespuestaAuth>(`${this.url}/login`, datos)
      .pipe(tap((respuesta) => this.iniciarSesion(respuesta)));
  }

  registrar(datos: FormData): Observable<RespuestaAuth> {
    return this.http
      .post<RespuestaAuth>(`${this.url}/registro`, datos)
      .pipe(tap((respuesta) => this.iniciarSesion(respuesta)));
  }

  // Al abrir la app: si hay token guardado, el back confirma si sigue siendo válido
  restaurarSesion(): Observable<boolean> {
    if (!this.tokenActual()) return of(false);

    return this.http.post<Usuario>(`${this.url}/autorizar`, {}).pipe(
      tap((usuario) => this.usuario.set(usuario)),
      map(() => true),
      catchError(() => {
        this.guardarToken(null);
        return of(false);
      }),
    );
  }

  // Pide un token nuevo con 15 minutos más
  refrescar(): Observable<void> {
    return this.http.post<{ token: string }>(`${this.url}/refrescar`, {}).pipe(
      tap((respuesta) => this.guardarToken(respuesta.token)),
      map(() => undefined),
    );
  }

  // Botón "Cerrar sesión": pide confirmación con el modal propio
  confirmarCierreSesion() {
    this.modal
      .abrir({
        titulo: 'Cerrar sesión',
        mensaje: '¿Querés cerrar tu sesión en LINCOS?',
        textoAceptar: 'Cerrar sesión',
        tipo: 'peligro',
      })
      .subscribe((confirmado) => {
        if (confirmado) this.cerrarSesion();
      });
  }

  // Lo llama el interceptor ante un 401: no redirige al login, abre el modal para volver a ingresar.
  // El usuario sigue en la misma página.
  marcarSesionExpirada() {
    if (this.reingreso()) return; // el modal ya está abierto con su motivo: no se cambia el mensaje
    this.pedirReingreso('expirada');
  }

  // motivo: si se cierra por un problema, se le explica al usuario
  cerrarSesion(motivo?: string) {
    this.reingreso.set(null);
    this.guardarToken(null);
    this.usuario.set(null);
    this.router.navigate(['/login'], { replaceUrl: true });
    if (motivo) {
      this.modal.informar('Sesión finalizada', motivo);
    }
  }

  obtenerToken(): string | null {
    return this.tokenActual();
  }

  // Con el token que llegó de otra pestaña, pide los datos del usuario y cierra el modal de reingreso
  private sincronizarUsuario() {
    const idAnterior = this.usuario()?._id;

    this.http.post<Usuario>(`${this.url}/autorizar`, {}).subscribe({
      next: (usuario) => {
        this.usuario.set(usuario);
        this.reingreso.set(null);
        // Si en la otra pestaña entró otra cuenta, lo que se veía era de la anterior: se va al feed
        if (usuario._id !== idAnterior) {
          this.router.navigate(['/publicaciones'], { replaceUrl: true });
        }
      },
    });
  }

  private pedirReingreso(motivo: MotivoReingreso) {
    if (!this.usuario()) {
      this.cerrarSesion(); // no había sesión en pantalla: no hay nada que recuperar
      return;
    }
    this.modal.cerrar(); // si había otro modal abierto (por ejemplo, el aviso de vencimiento), se cierra
    this.reingreso.set(motivo);
  }

  // Lee el vencimiento (exp, en segundos) que trae el payload del JWT
  private estaVencido(token: string): boolean {
    try {
      const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(base64)).exp * 1000 <= Date.now();
    } catch {
      return true; // token ilegible: se trata como vencido
    }
  }

  private iniciarSesion(respuesta: RespuestaAuth) {
    this.guardarToken(respuesta.token);
    this.usuario.set(respuesta.usuario);
    this.reingreso.set(null); // si se volvió a ingresar desde el modal, se cierra
  }

  private guardarToken(token: string | null) {
    if (token) {
      localStorage.setItem(CLAVE_TOKEN, token);
    } else {
      localStorage.removeItem(CLAVE_TOKEN);
    }
    this.tokenActual.set(token);
  }
}