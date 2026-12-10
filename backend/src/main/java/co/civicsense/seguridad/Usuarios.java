package co.civicsense.seguridad;

import co.civicsense.comun.ErrorNegocio;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Usuarios {
    public enum Rol { ADMIN, INSPECTOR, CIUDADANO }
    public record Cuenta(String usuario, Rol rol) {}
    record Identidad(String usuario, String claveHash, Rol rol, long version) {}

    private final JdbcClient db;
    private final PasswordEncoder claves;
    private final String hashAlterno;

    Usuarios(JdbcClient db, PasswordEncoder claves) {
        this.db = db;
        this.claves = claves;
        this.hashAlterno = claves.encode(UUID.randomUUID().toString());
    }

    @Bean
    ApplicationRunner iniciarCuentas(PropiedadesSeguridad p,
            @Value("${civicsense.seguridad.inspector-user}") String inspector,
            @Value("${civicsense.seguridad.inspector-password}") String claveInspector) {
        return args -> {
            if (!claveInspector.isBlank() && (claveInspector.length() < 12 || inspector.isBlank() || inspector.equals(p.usuario()))) {
                throw new IllegalArgumentException("Configura nombres distintos y una contraseña de inspector de al menos 12 caracteres");
            }
            sembrar(p.usuario(), p.clave(), Rol.ADMIN);
            if (!claveInspector.isBlank()) sembrar(inspector, claveInspector, Rol.INSPECTOR);
        };
    }

    private void sembrar(String usuario, String clave, Rol rol) {
        if (buscar(usuario).isEmpty()) insertar(usuario, clave, rol);
    }

    Optional<Identidad> autenticar(String usuario, String clave) {
        var cuenta = buscar(usuario);
        return claves.matches(clave, cuenta.map(Identidad::claveHash).orElse(hashAlterno)) ? cuenta : Optional.empty();
    }

    boolean vigente(String usuario, String rol, long version) {
        return db.sql("SELECT EXISTS (SELECT 1 FROM usuarios WHERE usuario = :usuario AND rol = :rol AND version = :version)")
                .param("usuario", usuario).param("rol", rol).param("version", version).query(Boolean.class).single();
    }

    private Optional<Identidad> buscar(String usuario) {
        return db.sql("SELECT usuario, clave_hash, rol, version FROM usuarios WHERE usuario = :usuario")
                .param("usuario", usuario).query(Identidad.class).optional();
    }

    List<Cuenta> listar() {
        return db.sql("SELECT usuario, rol FROM usuarios ORDER BY lower(usuario), usuario").query(Cuenta.class).list();
    }

    List<Cuenta> inspectores() {
        return db.sql("SELECT usuario, rol FROM usuarios WHERE rol = 'INSPECTOR' ORDER BY lower(usuario), usuario")
                .query(Cuenta.class).list();
    }

    /** Comparte el bloqueo de la cuenta con la transacción de asignación para que el rol no cambie durante la operación. */
    public void exigirInspector(String usuario) {
        var rol = db.sql("SELECT rol FROM usuarios WHERE usuario = :usuario FOR SHARE")
                .param("usuario", usuario).query(String.class).optional();
        if (rol.filter(Rol.INSPECTOR.name()::equals).isEmpty()) {
            throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "inspector_invalido", "Selecciona una cuenta con rol INSPECTOR");
        }
    }

    @Transactional
    Cuenta crear(String usuario, String clave, Rol rol, String actor) {
        if (insertar(usuario, clave, rol) == 0) {
            throw new ErrorNegocio(HttpStatus.CONFLICT, "usuario_duplicado", "Ese nombre de usuario ya existe");
        }
        auditar(usuario, actor, null, rol);
        return new Cuenta(usuario, rol);
    }

    @Transactional
    Cuenta cambiarRol(String usuario, Rol rol, String actor) {
        var cuentas = db.sql("""
                SELECT usuario, rol FROM usuarios WHERE usuario IN (:usuario, :actor) ORDER BY usuario FOR UPDATE
                """).param("usuario", usuario).param("actor", actor).query(Cuenta.class).list();
        if (cuentas.stream().noneMatch(c -> c.usuario().equals(actor) && c.rol() == Rol.ADMIN)) {
            throw new ErrorNegocio(HttpStatus.FORBIDDEN, "rol_administrativo_requerido", "Se requiere una cuenta administradora");
        }
        var cuenta = cuentas.stream().filter(c -> c.usuario().equals(usuario)).findFirst()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("El usuario"));
        if (cuenta.rol() == rol) return cuenta;
        if (usuario.equals(actor)) {
            throw new ErrorNegocio(HttpStatus.CONFLICT, "rol_propio", "Otra cuenta administradora debe cambiar tu rol");
        }
        if (cuenta.rol() == Rol.INSPECTOR && tieneVisitasPendientes(usuario)) {
            throw new ErrorNegocio(HttpStatus.CONFLICT, "visitas_pendientes", "Reasigna o completa las visitas abiertas antes de cambiar el rol");
        }
        db.sql("UPDATE usuarios SET rol = :rol, version = version + 1 WHERE usuario = :usuario")
                .param("rol", rol.name()).param("usuario", usuario).update();
        auditar(usuario, actor, cuenta.rol(), rol);
        return new Cuenta(usuario, rol);
    }

    private boolean tieneVisitasPendientes(String usuario) {
        return db.sql("SELECT EXISTS (SELECT 1 FROM inspecciones WHERE inspector = :usuario AND estado IN ('ASIGNADA', 'EN_PROGRESO'))")
                .param("usuario", usuario).query(Boolean.class).single();
    }

    private int insertar(String usuario, String clave, Rol rol) {
        return db.sql("INSERT INTO usuarios (usuario, clave_hash, rol) VALUES (:usuario, :clave, :rol) ON CONFLICT DO NOTHING")
                .param("usuario", usuario).param("clave", claves.encode(clave)).param("rol", rol.name()).update();
    }

    private void auditar(String usuario, String actor, Rol anterior, Rol nuevo) {
        db.sql("INSERT INTO usuarios_historial (usuario, actor, rol_anterior, rol) VALUES (:usuario, :actor, :anterior, :rol)")
                .param("usuario", usuario).param("actor", actor)
                .param("anterior", anterior == null ? null : anterior.name()).param("rol", nuevo.name()).update();
    }
}
