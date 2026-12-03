class Pago:  # Clase encargada de registrar la información del pago de una reserva
    """
    Clase Pago.
    Encapsula el método de pago (Yape, Plin, Tarjeta, Efectivo), el monto y su estado.
    """

    def __init__(  # Constructor de Pago
        self,
        id_pago: int,  # ID del registro de pago
        reserva_id: int,  # ID de la reserva a la que pertenece este pago
        metodo: str,  # Medio utilizado: 'Yape', 'Plin', 'Tarjeta' o 'Efectivo'
        monto: float,  # Monto cobrado en soles
        estado: str = "pendiente",  # Estado: 'pagado', 'pendiente' o 'reembolsado'
        referencia: str = "",  # Código de operación o nota de referencia
    ):
        if monto < 0:  # Validación de encapsulamiento: no existen pagos negativos
            raise ValueError("El monto no puede ser negativo.")
        self._id = id_pago  # Encapsula ID del pago
        self._reserva_id = reserva_id  # Encapsula ID de la reserva asociada
        self._metodo = metodo  # Encapsula método de pago
        self._monto = float(monto)  # Encapsula monto en formato decimal
        self._estado = estado  # Encapsula estado del pago
        self._referencia = referencia  # Encapsula número de referencia

    @property  # Getter para ID
    def id(self) -> int:
        return self._id

    @property  # Getter para reserva_id
    def reserva_id(self) -> int:
        return self._reserva_id

    @property  # Getter para método de pago
    def metodo(self) -> str:
        return self._metodo

    @property  # Getter para monto
    def monto(self) -> float:
        return self._monto

    @property  # Getter para estado del pago
    def estado(self) -> str:
        return self._estado

    @property  # Getter para referencia
    def referencia(self) -> str:
        return self._referencia

    def procesar(self) -> None:  # Método para marcar el pago como cobrado
        self._estado = "pagado"  # Cambia el estado interno a 'pagado'

    def reembolsar(self) -> None:  # Método para registrar devolución al cancelar una reserva
        self._estado = "reembolsado"  # Cambia el estado interno a 'reembolsado'

    def esta_pagado(self) -> bool:  # Método booleano de consulta
        return self._estado == "pagado"  # True si el dinero ya fue confirmado
