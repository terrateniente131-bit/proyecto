import { Usuario, type UsuarioProps } from './Usuario.ts';
import { Cliente } from './Cliente.ts';
import { Dueno } from './Dueno.ts';
import { Administrador } from './Administrador.ts';

export {
  Usuario,
  type EntityId,
  type RolUsuario,
  type EstadoUsuario,
  type UsuarioProps,
} from './Usuario.ts';
export { Cliente, type FiltrosBusquedaCancha } from './Cliente.ts';
export { Dueno } from './Dueno.ts';
export { Administrador } from './Administrador.ts';
export { Cancha, type TipoFutbol, type EstadoCancha, type CanchaProps } from './Cancha.ts';
export { Horario, type HorarioProps } from './Horario.ts';
export { Reserva, type EstadoReserva, type ReservaProps } from './Reserva.ts';
export { Pago, type MetodoPago, type EstadoPago, type PagoProps } from './Pago.ts';

export type UsuarioConcreto = Cliente | Dueno | Administrador;

/**
 * Crea una instancia de la subclase correspondiente según el rol del usuario.
 */
export function crearInstanciaUsuario(datos: UsuarioProps): UsuarioConcreto {
  switch (datos.rol) {
    case 'dueno':
      return new Dueno(datos);
    case 'admin':
      return new Administrador(datos);
    case 'cliente':
    default:
      return new Cliente(datos);
  }
}
