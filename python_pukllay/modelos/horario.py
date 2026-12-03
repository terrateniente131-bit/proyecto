class Horario:  # Clase independiente que modela un bloque de tiempo de una cancha
    """
    Clase Horario.
    Encapsula un rango horario (inicio - fin) y su estado de disponibilidad.
    """

    def __init__(  # Constructor de Horario
        self,
        id_horario: int,  # ID único del bloque horario
        cancha_id: int,  # ID de la cancha a la que pertenece (relación)
        dia_semana: str,  # Día o frecuencia (ej. 'Todos los días')
        hora_inicio: str,  # Hora de inicio en formato HH:MM
        hora_fin: str,  # Hora de fin en formato HH:MM
        disponible: bool = True,  # True si está libre para reservar, False si está bloqueado
    ):
        self._id = id_horario  # Atributo encapsulado para el ID
        self._cancha_id = cancha_id  # Referencia a la cancha dueña del horario
        self._dia_semana = dia_semana  # Almacena el día aplicable
        self._hora_inicio = hora_inicio  # Almacena la hora de inicio
        self._hora_fin = hora_fin  # Almacena la hora de término
        self._disponible = bool(disponible)  # Convierte explícitamente a booleano (True/False)

    @property  # Getter para leer el ID del horario
    def id(self) -> int:
        return self._id

    @property  # Getter para leer el ID de la cancha asociada
    def cancha_id(self) -> int:
        return self._cancha_id

    @property  # Getter para leer el día de la semana
    def dia_semana(self) -> str:
        return self._dia_semana

    @property  # Getter para leer la hora de inicio
    def hora_inicio(self) -> str:
        return self._hora_inicio

    @property  # Getter para leer la hora de fin
    def hora_fin(self) -> str:
        return self._hora_fin

    @property  # Getter para saber si está disponible
    def disponible(self) -> bool:
        return self._disponible

    def esta_disponible(self) -> bool:  # Método consultor de disponibilidad
        return self._disponible  # Retorna True o False según el estado actual

    def marcar_ocupado(self) -> None:  # Método modificador para bloquear el horario
        self._disponible = False  # Cambia el estado interno a no disponible

    def liberar(self) -> None:  # Método modificador para volver a habilitar el horario
        self._disponible = True  # Cambia el estado interno a disponible

    def rango_texto(self) -> str:  # Método de formato para mostrar en pantalla
        return f"{self._hora_inicio} - {self._hora_fin}"  # Ej: '18:00 - 19:00'
