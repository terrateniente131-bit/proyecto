from .horario import Horario  # Importa la clase Horario para establecer una relación de composición


class Cancha:  # Clase principal del dominio deportivo
    """
    Clase Cancha.
    Representa un campo de grass sintético y contiene objetos Horario (Composición).
    """

    def __init__(  # Constructor de Cancha
        self,
        id_cancha: int,  # ID de la cancha en SQLite
        dueno_id: int,  # ID del usuario Dueño propietario (asociación)
        nombre: str,  # Nombre comercial del complejo deportivo
        ciudad: str,  # Ciudad donde se ubica (ej. Ayacucho)
        distrito: str,  # Distrito (ej. Huamanga, San Juan Bautista)
        direccion: str,  # Dirección física exacta
        tipo_futbol: str,  # Modalidad: Fútbol 5, Fútbol 6, Fútbol 7 o Fútbol 11
        precio_hora: float,  # Tarifa de alquiler por una hora en soles
        estado: str = "activa",  # Estado: 'activa', 'pendiente' o 'inactiva'
    ):
        if precio_hora <= 0:  # Validación en el constructor (regla de negocio)
            raise ValueError("El precio por hora debe ser mayor a cero.")  # Impide precios inválidos
        self._id = id_cancha  # Encapsula el ID de la cancha
        self._dueno_id = dueno_id  # Encapsula el ID del dueño
        self._nombre = nombre.strip()  # Guarda el nombre limpio
        self._ciudad = ciudad.strip()  # Guarda la ciudad limpia
        self._distrito = distrito.strip()  # Guarda el distrito limpio
        self._direccion = direccion.strip()  # Guarda la dirección limpia
        self._tipo_futbol = tipo_futbol  # Guarda la modalidad de fútbol
        self._precio_hora = float(precio_hora)  # Convierte a decimal flotante
        self._estado = estado  # Guarda el estado de publicación
        self._horarios: list[Horario] = []  # Composición: lista interna de objetos Horario

    @property  # Getter para el ID
    def id(self) -> int:
        return self._id

    @property  # Getter para el ID del dueño
    def dueno_id(self) -> int:
        return self._dueno_id

    @property  # Getter para el nombre
    def nombre(self) -> str:
        return self._nombre

    @property  # Getter para la ciudad
    def ciudad(self) -> str:
        return self._ciudad

    @property  # Getter para el distrito
    def distrito(self) -> str:
        return self._distrito

    @property  # Getter para la dirección
    def direccion(self) -> str:
        return self._direccion

    @property  # Getter para la modalidad de fútbol
    def tipo_futbol(self) -> str:
        return self._tipo_futbol

    @property  # Getter para leer el precio por hora
    def precio_hora(self) -> float:
        return self._precio_hora

    @precio_hora.setter  # Setter para actualizar el precio validando que sea positivo
    def precio_hora(self, nuevo_precio: float) -> None:
        if nuevo_precio <= 0:  # Impide asignar precios negativos o cero
            raise ValueError("El precio debe ser mayor a cero.")
        self._precio_hora = float(nuevo_precio)  # Actualiza el atributo protegido

    @property  # Getter para el estado
    def estado(self) -> str:
        return self._estado

    @property  # Getter que devuelve una copia de la lista de horarios para proteger la lista original
    def horarios(self) -> list[Horario]:
        return list(self._horarios)

    def esta_activa(self) -> bool:  # Verifica si la cancha está visible al público
        return self._estado == "activa"

    def agregar_horario(self, horario: Horario) -> None:  # Añade un objeto Horario a la cancha
        self._horarios.append(horario)  # Inserta el horario en la lista compuesta

    def horarios_disponibles(self) -> list[Horario]:  # Filtra solo los horarios libres
        return [h for h in self._horarios if h.esta_disponible()]  # Comprensión de lista

    def calcular_costo(self, horas: int = 1) -> float:  # Calcula el precio según cantidad de horas
        return self._precio_hora * horas  # Multiplica tarifa por horas jugadas
