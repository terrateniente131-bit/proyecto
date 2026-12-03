import type { EntityId } from './Usuario.ts';

/**
 * Clase Horario.
 * Representa un bloque horario disponible o reservado para una Cancha específica.
 */
export interface HorarioProps {
  id: EntityId;
  canchaId: EntityId;
  diaSemana: string;
  horaInicio: string;
  horaFin: string;
  disponible: boolean;
  ocupadoEnFecha?: boolean;
}

export class Horario {
  private _id: EntityId;
  private _canchaId: EntityId;
  private _diaSemana: string;
  private _horaInicio: string;
  private _horaFin: string;
  private _disponible: boolean;
  private _ocupadoEnFecha: boolean;

  constructor(props: HorarioProps) {
    this._id = props.id;
    this._canchaId = props.canchaId;
    this._diaSemana = props.diaSemana;
    this._horaInicio = props.horaInicio;
    this._horaFin = props.horaFin;
    this._disponible = Boolean(props.disponible);
    this._ocupadoEnFecha = Boolean(props.ocupadoEnFecha);
  }

  get id(): EntityId {
    return this._id;
  }

  get canchaId(): EntityId {
    return this._canchaId;
  }

  get diaSemana(): string {
    return this._diaSemana;
  }

  get horaInicio(): string {
    return this._horaInicio;
  }

  get horaFin(): string {
    return this._horaFin;
  }

  get disponible(): boolean {
    return this._disponible;
  }

  get ocupadoEnFecha(): boolean {
    return this._ocupadoEnFecha;
  }

  public estaDisponible(): boolean {
    return this._disponible && !this._ocupadoEnFecha;
  }

  public marcarOcupado(): void {
    this._disponible = false;
  }

  public liberar(): void {
    this._disponible = true;
  }

  public getRangoTexto(): string {
    return `${this._horaInicio} - ${this._horaFin}`;
  }

  public toJSON(): HorarioProps {
    return {
      id: this._id,
      canchaId: this._canchaId,
      diaSemana: this._diaSemana,
      horaInicio: this._horaInicio,
      horaFin: this._horaFin,
      disponible: this._disponible,
      ocupadoEnFecha: this._ocupadoEnFecha,
    };
  }
}
