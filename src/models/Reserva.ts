import { Pago, type PagoProps } from './Pago.ts';
import type { EntityId } from './Usuario.ts';

/**
 * Clase Reserva.
 * Relaciona a un Cliente, una Cancha, un Horario y un Pago.
 */
export type EstadoReserva = 'confirmada' | 'pendiente' | 'cancelada' | 'completada';

export interface ReservaProps {
  id: EntityId;
  clienteId: EntityId;
  clienteNombre?: string;
  clienteTelefono?: string;
  canchaId: EntityId;
  canchaNombre?: string;
  canchaDistrito?: string;
  canchaCiudad?: string;
  horarioId: EntityId;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  montoTotal: number;
  estado: EstadoReserva;
  codigoReserva: string;
  fechaCreacion?: string;
  pago?: PagoProps | null;
}

export class Reserva {
  private _id: EntityId;
  private _clienteId: EntityId;
  private _clienteNombre: string;
  private _clienteTelefono: string;
  private _canchaId: EntityId;
  private _canchaNombre: string;
  private _canchaDistrito: string;
  private _canchaCiudad: string;
  private _horarioId: EntityId;
  private _fecha: string;
  private _horaInicio: string;
  private _horaFin: string;
  private _montoTotal: number;
  private _estado: EstadoReserva;
  private _codigoReserva: string;
  private _fechaCreacion: string;
  private _pago: Pago | null;

  constructor(props: ReservaProps) {
    this._id = props.id;
    this._clienteId = props.clienteId;
    this._clienteNombre = props.clienteNombre || '';
    this._clienteTelefono = props.clienteTelefono || '';
    this._canchaId = props.canchaId;
    this._canchaNombre = props.canchaNombre || '';
    this._canchaDistrito = props.canchaDistrito || '';
    this._canchaCiudad = props.canchaCiudad || '';
    this._horarioId = props.horarioId;
    this._fecha = props.fecha;
    this._horaInicio = props.horaInicio;
    this._horaFin = props.horaFin;
    this._montoTotal = Number(props.montoTotal);
    this._estado = props.estado;
    this._codigoReserva = props.codigoReserva;
    this._fechaCreacion = props.fechaCreacion || new Date().toISOString();
    this._pago = props.pago ? new Pago(props.pago) : null;
  }

  get id(): EntityId {
    return this._id;
  }

  get clienteId(): EntityId {
    return this._clienteId;
  }

  get clienteNombre(): string {
    return this._clienteNombre;
  }

  get clienteTelefono(): string {
    return this._clienteTelefono;
  }

  get canchaId(): EntityId {
    return this._canchaId;
  }

  get canchaNombre(): string {
    return this._canchaNombre;
  }

  get canchaDistrito(): string {
    return this._canchaDistrito;
  }

  get canchaCiudad(): string {
    return this._canchaCiudad;
  }

  get horarioId(): EntityId {
    return this._horarioId;
  }

  get fecha(): string {
    return this._fecha;
  }

  get horaInicio(): string {
    return this._horaInicio;
  }

  get horaFin(): string {
    return this._horaFin;
  }

  get montoTotal(): number {
    return this._montoTotal;
  }

  get estado(): EstadoReserva {
    return this._estado;
  }

  get codigoReserva(): string {
    return this._codigoReserva;
  }

  get fechaCreacion(): string {
    return this._fechaCreacion;
  }

  get pago(): Pago | null {
    return this._pago;
  }

  public confirmar(): void {
    if (this._estado === 'cancelada') {
      throw new Error('No se puede confirmar una reserva cancelada.');
    }
    this._estado = 'confirmada';
  }

  public cancelar(): void {
    this._estado = 'cancelada';
    if (this._pago && this._pago.estaPagado()) {
      this._pago.reembolsar();
    }
  }

  public asociarPago(pago: Pago): void {
    this._pago = pago;
  }

  public puedeCancelarse(): boolean {
    return this._estado === 'pendiente' || this._estado === 'confirmada';
  }

  public toJSON(): ReservaProps {
    return {
      id: this._id,
      clienteId: this._clienteId,
      clienteNombre: this._clienteNombre,
      clienteTelefono: this._clienteTelefono,
      canchaId: this._canchaId,
      canchaNombre: this._canchaNombre,
      canchaDistrito: this._canchaDistrito,
      canchaCiudad: this._canchaCiudad,
      horarioId: this._horarioId,
      fecha: this._fecha,
      horaInicio: this._horaInicio,
      horaFin: this._horaFin,
      montoTotal: this._montoTotal,
      estado: this._estado,
      codigoReserva: this._codigoReserva,
      fechaCreacion: this._fechaCreacion,
      pago: this._pago ? this._pago.toJSON() : null,
    };
  }
}
