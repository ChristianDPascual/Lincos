import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Auth } from '../../services/auth';
import { ImagenFallback } from '../../directives/imagen-fallback';
import { obtenerMensajeError } from '../../core/mensaje-error';

// Modal para volver a ingresar sin salir de la página (en lugar de mandar al login).
// Aparece cuando una petición devuelve 401 (sesión expirada) o cuando se cerró la sesión en otra pestaña.
@Component({
  imports: [ReactiveFormsModule, ImagenFallback],
  selector: 'app-sesion-expirada',
  templateUrl: './sesion-expirada.html',
  styleUrl: './sesion-expirada.css',
})
export class SesionExpirada {
  protected auth = inject(Auth);

  // Título y texto según el motivo
  readonly textos = {
    expirada: {
      titulo: 'Tu sesión expiró',
      mensaje:
        'Por seguridad, la sesión dura 15 minutos. Ingresá tu contraseña para seguir donde estabas. ' +
        'Si estabas haciendo algo, volvé a intentarlo después de ingresar.',
    },
    cerrada: {
      titulo: 'Cerraste tu sesión',
      mensaje:
        'Cerraste la sesión desde otra pestaña. Para seguir usando LINCOS acá, volvé a ingresar con tu contraseña.',
    },
  };

  ingresando = signal(false);
  error = signal<string | null>(null);
  mostrarPassword = signal(false);

  // FormGroup + [formGroup] en el <form>: así funciona (ngSubmit) y el navegador no recarga la página
  form = new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  // Vuelve a ingresar con la cuenta que estaba en uso: el back emite un token nuevo de 15 minutos
  reingresar() {
    const usuario = this.auth.usuario();
    if (!usuario) {
      this.usarOtraCuenta();
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.ingresando.set(true);
    this.error.set(null);

    const { password } = this.form.getRawValue();
    this.auth.login({ usuario: usuario.nombreUsuario, password }).subscribe({
      // Auth guarda el token nuevo y cierra este modal; la página queda como estaba
      next: () => {
        this.form.reset();
        this.ingresando.set(false);
      },
      error: (e) => {
        this.error.set(obtenerMensajeError(e)); // 401 contraseña incorrecta, 403 cuenta deshabilitada
        this.ingresando.set(false);
      },
    });
  }

  // Salir y entrar con otro usuario: acá sí se va al login, porque lo elige el usuario
  usarOtraCuenta() {
    this.form.reset();
    this.error.set(null);
    this.auth.cerrarSesion();
  }

  passwordInvalida(): boolean {
    const control = this.form.controls.password;
    return control.touched && control.invalid;
  }
}