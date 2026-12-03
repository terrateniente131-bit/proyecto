import type { EntityId } from './Usuario.ts';

/**
 * Clase Pago.
 * Gestiona el cobro y estado financiero asociado a una Reserva.
 */
export type MetodoPago = 'Yape' | 'Plin' | 'Tarjeta' | 'Efectivo';
export type EstadoPago = 'pagado' | 'pendiente' | 'reembolsado';

export interface PagoProps {
  id: EntityId;
  reservaId: EntityId;
  metodo: MetodoPago;
  monto: number;
  estado: EstadoPago;
  referencia: string;
  fechaPago: string;
}

export class Pago {
  private _id: EntityId;
  private _reservaId: EntityId;
  private _metodo: MetodoPago;
  private _monto: number;
  private _estado: EstadoPago;
  private _referencia: string;
  private _fechaPago: string;

  constructor(props: PagoProps) {
    if (props.monto < 0) {
      throw new Error('El monto del pago no puede ser negativo.');
    }
    this._id = props.id;
    this._reservaId = props.reservaId;
    this._metodo = props.metodo;
    this._monto = Number(props.monto);
    this._estado = props.estado;
    this._referencia = props.referencia;
    this._fechaPago = props.fechaPago;
  }

  get id(): EntityId {
    return this._id;
  }

  get reservaId(): EntityId {
    return this._reservaId;
  }

  get metodo(): MetodoPago {
    return this._metodo;
  }

  get monto(): number {
    return this._monto;
  }

  get estado(): EstadoPago {
    return this._estado;
  }

  get referencia(): string {
    return this._referencia;
  }

  get fechaPago(): string {
    return this._fechaPago;
  }

  public procesar(): void {
    this._estado = 'pagado';
    this._fechaPago = new Date().toISOString();
  }

  public reembolsar(): void {
    this._estado = 'reembolsado';
  }

  public estaPagado(): boolean {
    return this._estado === 'pagado';
  }

  public formatearMonto(): string {
    return `S/ ${this._monto.toFixed(2)}`;
  }

  public toJSON(): PagoProps {
    return {
      id: this._id,
      reservaId: this._reservaId,
      metodo: this._metodo,
      monto: this._monto,
      estado: this._estado,
      referencia: this._referencia,
      fechaPago: this._fechaPago,
    };
  }
}
