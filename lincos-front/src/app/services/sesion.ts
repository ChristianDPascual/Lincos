import { effect, inject, Service, untracked } from '@angular/core';
import { finalize, Subscription, timer } from 'rxjs';
import { Auth } from './auth';
import { ModalService } from './modal';

// El aviso sale cuando quedan 5 minutos (lo pide el TP).
// Si el token dura menos (por ejemplo, 2 minutos para probar), sale cuando queda un tercio de su vida.
const ANTICIPACION_AVISO = 5 * 60 * 1000;

@Service()
export class Sesion {
  private auth = inject(Auth);
  private modal = inject(ModalService);
  private temporizadores = new Subscription();
  private avisoAbierto = false; // el modal general está mostrando el aviso de vencimiento

  constructor() {
    // Se vuelve a ejecutar cada vez que cambia el token o el usuario
    effect(() => {
      const token = this.auth.token();
      const usuario = this.auth.usuario();

      this.temporizadores.unsubscribe(); // cancela los temporizadores del token anterior
      // Si el token cambió (por ejemplo, se extendió en otra pestaña), el aviso viejo ya no corresponde:
      // así no se puede extender dos veces el mismo vencimiento.
      // untracked: el effect no tiene que volver a ejecutarse cuando cambia el modal, solo con el token
      untracked(() => this.cerrarAviso());
      if (token && usuario) {
        this.programar(token);
      }
    });
  }

  private programar(token: string) {
    const { emitido, vence } = this.leerTiempos(token);
    const aviso = vence - Math.min(ANTICIPACION_AVISO, (vence - emitido) / 3);
    const ahora = Date.now();

    this.temporizadores = new Subscription();
    this.temporizadores.add(
      timer(Math.max(aviso - ahora, 0)).subscribe(() => this.preguntarExtension(vence)),
    );
    this.temporizadores.add(
      timer(Math.max(vence - ahora, 0)).subscribe(() => this.vencer()),
    );
  }

  private preguntarExtension(vence: number) {
    const restante = this.formatearTiempo(vence - Date.now());
    this.avisoAbierto = true;

    this.modal
      .abrir({
        titulo: 'Tu sesión está por vencer',
        mensaje: `Tu sesión vence en ${restante}. ¿Querés extenderla 15 minutos más?`,
        textoAceptar: 'Extender sesión',
        textoCancelar: 'Ahora no',
      })
      .pipe(finalize(() => (this.avisoAbierto = false))) // se respondió o lo reemplazó otro modal
      .subscribe((extender) => {
        if (!extender) return;
        this.auth.refrescar().subscribe({
          // El back suma 15 minutos al vencimiento actual; el token cambia y el effect reprograma todo.
          // Si falla (el token ya venció), se ofrece volver a ingresar sin salir de la página.
          error: () => this.auth.marcarSesionExpirada(),
        });
      });
  }

  // Al vencer no se redirige al login: el usuario sigue viendo la página.
  // Cuando haga algo que necesite el token, el back responde 401 y el interceptor
  // abre el modal "Tu sesión expiró".
  private vencer() {
    this.cerrarAviso(); // si quedó abierto sin respuesta, ya no se puede extender
  }

  // Cierra solo el aviso de vencimiento (no otro modal que el usuario esté usando)
  private cerrarAviso() {
    if (this.avisoAbierto) this.modal.cerrar();
  }

  private formatearTiempo(ms: number): string {
    const segundos = Math.max(Math.round(ms / 1000), 0);
    if (segundos < 60) return `${segundos} segundos`;
    const minutos = Math.round(segundos / 60);
    return minutos === 1 ? '1 minuto' : `${minutos} minutos`;
  }

  // El payload del JWT trae iat (emitido) y exp (vence), en segundos
  private leerTiempos(token: string): { emitido: number; vence: number } {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    return { emitido: payload.iat * 1000, vence: payload.exp * 1000 };
  }
}