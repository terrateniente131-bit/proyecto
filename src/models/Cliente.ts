import { Usuario, type UsuarioProps } from './Usuario.ts';
import type { Cancha } from './Cancha.ts';
import type { Reserva } from './Reserva.ts';

/**
 * Clase Cliente (hereda de Usuario).
 * Busca canchas deportivas, consulta disponibilidad y realiza reservas.
 */
export interface FiltrosBusquedaCancha {
  ciudad?: string;
  distrito?: string;
  tipoFutbol?: string;
  texto?: string;
}

export class Cliente extends Usuario {
  constructor(props: Omit<UsuarioProps, 'rol'>) {
    super({ ...props, rol: 'cliente' });
  }

  public obtenerEtiquetaRol(): string {
    return 'Cliente';
  }

  public obtenerPermisos(): string[] {
    return ['buscar_canchas', 'consultar_disponibilidad', 'crear_reserva', 'cancelar_propia_reserva'];
  }

  public puedeReservar(): boolean {
    return this.estaActivo();
  }

  public buscarCanchas(canchas: Cancha[], filtros: FiltrosBusquedaCancha): Cancha[] {
    return canchas.filter((cancha) => {
      if (!cancha.estaActiva()) return false;
      if (filtros.ciudad && filtros.ciudad !== 'Todas' && cancha.ciudad !== filtros.ciudad) {
        return false;
      }
      if (filtros.distrito && filtros.distrito !== 'Todos' && cancha.distrito !== filtros.distrito) {
        return false;
      }
      if (filtros.tipoFutbol && filtros.tipoFutbol !== 'Todos' && cancha.tipoFutbol !== filtros.tipoFutbol) {
        return false;
      }
      if (filtros.texto && filtros.texto.trim().length > 0) {
        const q = filtros.texto.trim().toLowerCase();
        const coincide =
          cancha.nombre.toLowerCase().includes(q) ||
          cancha.distrito.toLowerCase().includes(q) ||
          cancha.direccion.toLowerCase().includes(q) ||
          cancha.servicios.toLowerCase().includes(q);
        if (!coincide) return false;
      }
      return true;
    });
  }

  public contarReservasActivas(reservas: Reserva[]): number {
    return reservas.filter(
      (r) => r.clienteId === this.id && (r.estado === 'confirmada' || r.estado === 'pendiente'),
    ).length;
  }
}
