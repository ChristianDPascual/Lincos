import { PartialType } from '@nestjs/mapped-types';
import { IsOptional, IsString } from 'class-validator';
import { CreateUsuarioDto } from './create-usuario.dto';

// PUT /usuarios/perfil: el usuario logueado edita su propio perfil.
// PartialType: los mismos campos y validaciones que el registro, pero todos opcionales
// (solo se valida lo que llega). El perfil y "habilitado" no están: no se pueden cambiar desde acá.
export class UpdateUsuarioDto extends PartialType(CreateUsuarioDto) {
  // Obligatoria solo para cambiar la contraseña (lo verifica el servicio)
  @IsOptional()
  @IsString()
  passwordActual?: string;
}