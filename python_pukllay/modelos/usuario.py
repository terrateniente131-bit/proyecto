from abc import ABC, abstractmethod  # Importa herramientas para crear clases y métodos abstractos


class Usuario(ABC):  # Clase padre abstracta; sirve de plantilla base y no se instancia directamente
    """
    Clase padre abstracta Usuario.
    Conceptos POO aplicados: Abstracción, Encapsulamiento y base para Herencia/Polimorfismo.
    """

    def __init__(  # Método constructor: se ejecuta automáticamente al crear un objeto
        self,  # Referencia a la propia instancia (objeto) que se está creando
        id_usuario: int,  # Identificador único del usuario en la base de datos
        nombre: str,  # Nombre completo de la persona
        email: str,  # Correo electrónico usado para iniciar sesión
        telefono: str,  # Número de contacto
        ciudad: str = "Ayacucho",  # Ciudad por defecto si no se envía otro valor
        rol: str = "cliente",  # Tipo de usuario: 'cliente', 'dueno' o 'admin'
        estado: str = "activo",  # Estado de la cuenta: 'activo' o 'suspendido'
    ):
        self._id = id_usuario  # Atributo protegido (_) para aplicar encapsulamiento
        self._nombre = nombre.strip()  # Guarda el nombre sin espacios sobrantes al inicio/final
        self._email = email.strip().lower()  # Normaliza el correo a minúsculas
        self._telefono = telefono.strip()  # Guarda el teléfono limpio
        self._ciudad = ciudad.strip() or "Ayacucho"  # Asigna 'Ayacucho' si viene vacío
        self._rol = rol  # Almacena el rol del usuario
        self._estado = estado  # Almacena el estado actual de la cuenta

    @property  # Decorador Getter: permite leer self._id de forma segura (usuario.id)
    def id(self) -> int:
        return self._id  # Devuelve el ID encapsulado sin permitir modificarlo desde fuera

    @property  # Getter para leer el nombre (usuario.nombre)
    def nombre(self) -> str:
        return self._nombre  # Retorna el atributo protegido _nombre

    @nombre.setter  # Decorador Setter: valida antes de modificar usuario.nombre
    def nombre(self, nuevo_nombre: str) -> None:
        if len(nuevo_nombre.strip()) < 2:  # Regla de validación de encapsulamiento
            raise ValueError("El nombre debe tener al menos 2 caracteres.")  # Lanza error si es muy corto
        self._nombre = nuevo_nombre.strip()  # Actualiza el atributo solo si pasó la validación

    @property  # Getter para el correo electrónico
    def email(self) -> str:
        return self._email  # Retorna el correo encapsulado

    @property  # Getter para el teléfono
    def telefono(self) -> str:
        return self._telefono  # Retorna el teléfono encapsulado

    @telefono.setter  # Setter para actualizar el teléfono
    def telefono(self, nuevo_telefono: str) -> None:
        self._telefono = nuevo_telefono.strip()  # Limpia espacios y actualiza el teléfono

    @property  # Getter para la ciudad
    def ciudad(self) -> str:
        return self._ciudad  # Retorna la ciudad del usuario

    @property  # Getter para el rol
    def rol(self) -> str:
        return self._rol  # Retorna el rol asignado

    @property  # Getter para el estado de la cuenta
    def estado(self) -> str:
        return self._estado  # Retorna 'activo' o 'suspendido'

    def esta_activo(self) -> bool:  # Método de comportamiento propio del objeto Usuario
        return self._estado == "activo"  # Devuelve True si la cuenta está habilitada

    def cambiar_estado(self, nuevo_estado: str) -> None:  # Método controlado para cambiar estado
        if nuevo_estado not in ("activo", "suspendido"):  # Valida que solo acepte estados permitidos
            raise ValueError("Estado no válido.")  # Rechaza valores desconocidos
        self._estado = nuevo_estado  # Aplica el nuevo estado validado

    @abstractmethod  # Obliga a las clases hijas (Cliente, Dueno, Administrador) a definir este método
    def obtener_rol_texto(self) -> str:
        """Método polimórfico: cada clase hija responde según su propio rol."""
        pass  # No tiene cuerpo aquí porque cada subclase lo implementa a su manera

    def mostrar_perfil(self) -> str:  # Método heredado por todas las subclases
        # Llama a self.obtener_rol_texto(), demostrando polimorfismo en tiempo de ejecución
        return f"[{self.obtener_rol_texto()}] {self._nombre} ({self._email}) - {self._ciudad}"
