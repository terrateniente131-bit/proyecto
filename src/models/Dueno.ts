import { Usuario, type UsuarioProps } from './Usuario.ts';
import type { Cancha } from './Cancha.ts';
import type { Reserva } from './Reserva.ts';

/**
 * Clase Dueno (hereda de Usuario).
 * Registra y administra sus canchas, horarios, precios y reservas recibidas.
 */
export class Dueno extends Usuario {
  constructor(props: Omit<UsuarioProps, 'rol'>) {
    super({ ...props, rol: 'dueno' });
  }

  public obtenerEtiquetaRol(): string {
    return 'Dueño';
  }

  public obtenerPermisos(): string[] {
    return ['registrar_cancha', 'editar_cancha', 'gestionar_horarios', 'gestionar_reservas_cancha'];
  }

  public puedePublicarCancha(): boolean {
    return this.estaActivo() && this.estaVerificado();
  }

  public obtenerMisCanchas(todasCanchas: Cancha[]): Cancha[] {
    return todasCanchas.filter((cancha) => cancha.duenoId === this.id);
  }

  public calcularIngresosConfirmados(reservas: Reserva[]): number {
    return reservas
      .filter((r) => r.estado === 'confirmada' || r.estado === 'completada')
      .reduce((acum, r) => acum + r.montoTotal, 0);
  }
}
