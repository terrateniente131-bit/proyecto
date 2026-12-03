from typing import Optional  # Permite indicar que un atributo puede ser un objeto Pago o None
from .pago import Pago  # Importa la clase Pago para asociarla a la Reserva


class Reserva:  # Clase central que une Cliente, Cancha, Horario y Pago
    """
    Clase Reserva.
    Modela la relación entre un Cliente, una Cancha, un Horario elegido y su Pago.
    """

    def __init__(  # Constructor de Reserva
        self,
        id_reserva: int,  # ID único de la reserva
        cliente_id: int,  # ID del Cliente que reserva (asociación)
        cancha_id: int,  # ID de la Cancha reservada (asociación)
        horario_id: int,  # ID del bloque Horario apartado (asociación)
        fecha: str,  # Fecha del partido en formato YYYY-MM-DD
        hora_inicio: str,  # Hora de inicio del bloque
        hora_fin: str,  # Hora de fin del bloque
        monto_total: float,  # Costo total de la reserva
        estado: str = "confirmada",  # Estado: 'confirmada', 'pendiente', 'cancelada' o 'completada'
        codigo_reserva: str = "",  # Código único para presentar en el complejo (ej. PK-2026-101)
        cancha_nombre: str = "",  # Nombre de la cancha (dato informativo)
        cliente_nombre: str = "",  # Nombre del cliente (dato informativo)
        pago: Optional[Pago] = None,  # Objeto Pago asociado (relación 1 a 1)
    ):
        self._id = id_reserva  # Encapsula ID de reserva
        self._cliente_id = cliente_id  # Encapsula ID del cliente
        self._cancha_id = cancha_id  # Encapsula ID de la cancha
        self._horario_id = horario_id  # Encapsula ID del horario
        self._fecha = fecha  # Encapsula fecha
        self._hora_inicio = hora_inicio  # Encapsula hora de inicio
        self._hora_fin = hora_fin  # Encapsula hora de fin
        self._monto_total = float(monto_total)  # Encapsula el total a pagar
        self._estado = estado  # Encapsula estado de la reserva
        self._codigo_reserva = codigo_reserva  # Encapsula código de comprobante
        self._cancha_nombre = cancha_nombre  # Guarda nombre de cancha
        self._cliente_nombre = cliente_nombre  # Guarda nombre de cliente
        self._pago = pago  # Guarda la referencia al objeto Pago

    @property  # Getter para ID
    def id(self) -> int:
        return self._id

    @property  # Getter para cliente_id
    def cliente_id(self) -> int:
        return self._cliente_id

    @property  # Getter para cancha_id
    def cancha_id(self) -> int:
        return self._cancha_id

    @property  # Getter para horario_id
    def horario_id(self) -> int:
        return self._horario_id

    @property  # Getter para fecha
    def fecha(self) -> str:
        return self._fecha

    @property  # Getter para hora_inicio
    def hora_inicio(self) -> str:
        return self._hora_inicio

    @property  # Getter para hora_fin
    def hora_fin(self) -> str:
        return self._hora_fin

    @property  # Getter para monto_total
    def monto_total(self) -> float:
        return self._monto_total

    @property  # Getter para estado
    def estado(self) -> str:
        return self._estado

    @property  # Getter para codigo_reserva
    def codigo_reserva(self) -> str:
        return self._codigo_reserva

    @property  # Getter para nombre de la cancha
    def cancha_nombre(self) -> str:
        return self._cancha_nombre

    @property  # Getter para nombre del cliente
    def cliente_nombre(self) -> str:
        return self._cliente_nombre

    @property  # Getter para acceder al objeto Pago asociado
    def pago(self) -> Optional[Pago]:
        return self._pago

    def asociar_pago(self, pago: Pago) -> None:  # Vincula un objeto Pago con esta Reserva
        self._pago = pago

    def confirmar(self) -> None:  # Cambia el estado de la reserva a confirmada
        if self._estado == "cancelada":  # Valida que no esté cancelada previamente
            raise ValueError("No se puede confirmar una reserva cancelada.")
        self._estado = "confirmada"  # Marca como confirmada

    def cancelar(self) -> None:  # Cancela la reserva y actualiza su pago asociado
        self._estado = "cancelada"  # Cambia estado de la reserva
        if self._pago and self._pago.esta_pagado():  # Si había un pago realizado
            self._pago.reembolsar()  # Llama al método del objeto Pago para marcar reembolso
