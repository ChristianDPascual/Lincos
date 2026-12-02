import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Usuario } from '../../models/usuario';
import { UsuariosService } from '../../services/usuarios';
import { Spinner } from '../spinner/spinner';
import { ImagenFallback } from '../../directives/imagen-fallback';
import { obtenerMensajeError } from '../../core/mensaje-error';
import {
  cambioPasswordValidator,
  EDAD_MINIMA,
  fechaNacimientoValidator,
  imagenValidator,
  passwordSeguraValidator,
} from '../../validators/usuario.validators';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

// Formulario para que el usuario logueado (usuario o admin) edite su propio perfil.
// Llega con los datos actuales cargados; la foto y la contraseña son opcionales.
@Component({
  imports: [ReactiveFormsModule, Spinner, ImagenFallback],
  selector: 'app-editar-perfil',
  templateUrl: './editar-perfil.html',
  styleUrl: './editar-perfil.css',
})
export class EditarPerfil implements OnInit {
  usuario = input.required<Usuario>();
  guardado = output<Usuario>(); // el padre actualiza la sesión y la página
  cancelado = output<void>();

  private usuariosService = inject(UsuariosService);

  guardando = signal(false);
  error = signal<string | null>(null);
  vistaPrevia = signal<string | null>(null);

  readonly dias = Array.from({ length: 31 }, (_, i) => i + 1);
  readonly meses = MESES;
  readonly anios = Array.from({ length: 87 }, (_, i) => new Date().getFullYear() - EDAD_MINIMA - i);

  form = new FormGroup(
    {
      nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(50)] }),
      apellido: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(50)] }),
      correo: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
      nombreUsuario: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/^[a-zA-Z0-9_.]{3,20}$/)],
      }),
      fechaNacimiento: new FormGroup(
        {
          dia: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
          mes: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
          anio: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        },
        { validators: fechaNacimientoValidator(EDAD_MINIMA) },
      ),
      descripcion: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
      imagenPerfil: new FormControl<File | null>(null, { validators: [imagenValidator(2)] }), // opcional
      // Cambio de contraseña (opcional)
      passwordActual: new FormControl('', { nonNullable: true }),
      password: new FormControl('', { nonNullable: true, validators: [passwordSeguraValidator()] }),
      repetirPassword: new FormControl('', { nonNullable: true }),
    },
    { validators: cambioPasswordValidator() },
  );

  // Carga los datos actuales en el formulario
  ngOnInit() {
    const u = this.usuario();
    const nacimiento = new Date(u.fechaNacimiento); // se guardó a las 00:00 UTC: se leen las partes en UTC

    this.form.patchValue({
      nombre: u.nombre,
      apellido: u.apellido,
      correo: u.correo,
      nombreUsuario: u.nombreUsuario,
      descripcion: u.descripcion,
      fechaNacimiento: {
        dia: String(nacimiento.getUTCDate()),
        mes: String(nacimiento.getUTCMonth() + 1),
        anio: String(nacimiento.getUTCFullYear()),
      },
    });
  }

  requisitosPassword() {
    const valor = this.form.controls.password.value;
    return [
      { texto: '8 caracteres como mínimo', cumple: valor.length >= 8 },
      { texto: 'Una mayúscula', cumple: /[A-Z]/.test(valor) },
      { texto: 'Un número', cumple: /\d/.test(valor) },
    ];
  }

  seleccionarImagen(evento: Event) {
    const archivo = (evento.target as HTMLInputElement).files?.[0] ?? null;
    const control = this.form.controls.imagenPerfil;
    control.setValue(archivo);
    control.markAsTouched();
    control.markAsDirty(); // cuenta como cambio: habilita "Guardar cambios"

    const anterior = this.vistaPrevia();
    if (anterior) URL.revokeObjectURL(anterior);
    this.vistaPrevia.set(archivo && control.valid ? URL.createObjectURL(archivo) : null);
  }

  guardar() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const valores = this.form.getRawValue();
    const { dia, mes, anio } = valores.fechaNacimiento;

    const datos = new FormData();
    datos.append('nombre', valores.nombre.trim());
    datos.append('apellido', valores.apellido.trim());
    datos.append('correo', valores.correo.trim());
    datos.append('nombreUsuario', valores.nombreUsuario.trim());
    datos.append('fechaNacimiento', `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`);
    datos.append('descripcion', valores.descripcion.trim());
    if (valores.imagenPerfil) datos.append('imagenPerfil', valores.imagenPerfil);
    if (valores.password) {
      datos.append('passwordActual', valores.passwordActual);
      datos.append('password', valores.password);
    }

    this.guardando.set(true);
    this.error.set(null);

    this.usuariosService.actualizarPerfil(datos).subscribe({
      next: (usuario) => {
        this.guardando.set(false);
        this.guardado.emit(usuario);
      },
      error: (e) => {
        // 409 si el correo o el usuario ya los usa otra cuenta; 400 si la contraseña actual es incorrecta
        this.error.set(obtenerMensajeError(e));
        this.guardando.set(false);
      },
    });
  }

  mensajeError(campo: string): string | null {
    const control = this.form.get(campo);
    if (!control || !control.touched || !control.errors) return null;
    const e = control.errors;

    if (e['required']) return 'Este campo es obligatorio.';
    if (e['email']) return 'Ingresá un correo válido.';
    if (e['maxlength']) return `Máximo ${e['maxlength'].requiredLength} caracteres.`;
    if (e['pattern']) return 'Entre 3 y 20 caracteres: letras, números, punto o guion bajo.';
    if (e['passwordDebil']) return 'La contraseña no cumple los requisitos.';
    if (e['tipoImagen']) return 'La imagen debe ser JPG, PNG o WEBP.';
    if (e['tamanoImagen']) return `La imagen no puede superar los ${e['tamanoImagen'].maxMB} MB.`;
    return null;
  }

  errorFecha(): string | null {
    const grupo = this.form.controls.fechaNacimiento;
    if (!grupo.touched) return null;

    const incompleta = Object.values(grupo.controls).some((control) => control.hasError('required'));
    if (incompleta) return 'Completá día, mes y año.';
    if (grupo.hasError('fechaInexistente')) return 'Esa fecha no existe.';
    if (grupo.hasError('fechaFutura')) return 'La fecha no puede ser futura.';
    if (grupo.hasError('edadMinima')) return `Tenés que tener al menos ${EDAD_MINIMA} años.`;
    return null;
  }

  faltaPasswordActual(): boolean {
    return this.form.hasError('faltaPasswordActual') && this.form.controls.password.touched;
  }

  clavesNoCoinciden(): boolean {
    return this.form.hasError('clavesNoCoinciden') && this.form.controls.repetirPassword.touched;
  }
}