package co.civicsense.seguridad;

import co.civicsense.comun.ErrorNegocio;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AutenticacionController {
    record Credenciales(@NotBlank @Size(max = 120) String usuario, @NotBlank @Size(max = 256) String clave) {}
    record Sesion(String token, String usuario, Instant expira, Rol rol) {}
    enum Rol { ADMIN, INSPECTOR, CIUDADANO }

    private final PropiedadesSeguridad p;
    private final JwtEncoder codificador;
    private final PasswordEncoder claves;
    private final String claveAdmin;
    private final String inspector;
    private final String claveInspector;

    AutenticacionController(PropiedadesSeguridad p, JwtEncoder codificador, PasswordEncoder claves,
                            @Value("${civicsense.seguridad.inspector-user}") String inspector,
                            @Value("${civicsense.seguridad.inspector-password}") String claveInspector) {
        this.p = p;
        this.codificador = codificador;
        this.claves = claves;
        this.claveAdmin = claves.encode(p.clave());
        this.inspector = inspector;
        if (!claveInspector.isBlank() && (claveInspector.length() < 12 || inspector.isBlank() || inspector.equals(p.usuario()))) {
            throw new IllegalArgumentException("Configura un usuario inspector distinto y una contraseña de al menos 12 caracteres");
        }
        this.claveInspector = claveInspector.isBlank() ? null : claves.encode(claveInspector);
    }

    @PostMapping("/api/auth/login")
    Sesion login(@Valid @RequestBody Credenciales c) {
        Rol rol = c.usuario().equals(p.usuario()) ? Rol.ADMIN
                : c.usuario().equals(inspector) && claveInspector != null ? Rol.INSPECTOR : null;
        String hash = rol == Rol.INSPECTOR ? claveInspector : claveAdmin;
        if (!claves.matches(c.clave(), hash) || rol == null) {
            throw new ErrorNegocio(HttpStatus.UNAUTHORIZED, "credenciales_invalidas", "Usuario o contraseña incorrectos");
        }
        Instant ahora = Instant.now(), expira = ahora.plus(p.vigencia());
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("civicsense").subject(c.usuario())
                .issuedAt(ahora).expiresAt(expira).claim("scope", rol.name()).build();
        String token = codificador.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return new Sesion(token, c.usuario(), expira, rol);
    }
}
