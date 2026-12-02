// Datos que viajan dentro del JWT
export interface PayloadToken {
  sub: string; // id del usuario
  nombreUsuario: string;
  perfil: 'usuario' | 'administrador';
  // Los agrega la librería al firmar (en segundos): cuándo se emitió y cuándo vence
  iat?: number;
  exp?: number;
}