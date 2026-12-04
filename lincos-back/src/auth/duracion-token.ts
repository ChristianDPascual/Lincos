// Duración del token en segundos (15 minutos, lo pide el TP).
// La usan el JwtModule (login y registro) y el refresco (que suma esta duración al vencimiento actual).
export const DURACION_TOKEN = 60 * 15;