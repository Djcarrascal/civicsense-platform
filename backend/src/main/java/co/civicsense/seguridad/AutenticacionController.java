package co.civicsense.seguridad;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.seguridad.Usuarios.Rol;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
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
    private final PropiedadesSeguridad p;
    private final JwtEncoder codificador;
    private final Usuarios usuarios;

    AutenticacionController(PropiedadesSeguridad p, JwtEncoder codificador, Usuarios usuarios) {
        this.p = p;
        this.codificador = codificador;
        this.usuarios = usuarios;
    }

    @PostMapping("/api/auth/login")
    Sesion login(@Valid @RequestBody Credenciales c) {
        var cuenta = usuarios.autenticar(c.usuario(), c.clave())
                .orElseThrow(() -> new ErrorNegocio(HttpStatus.UNAUTHORIZED, "credenciales_invalidas", "Usuario o contraseña incorrectos"));
        Instant ahora = Instant.now(), expira = ahora.plus(p.vigencia());
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("civicsense").subject(cuenta.usuario())
                .issuedAt(ahora).expiresAt(expira).claim("scope", cuenta.rol().name()).claim("cuenta_version", cuenta.version()).build();
        String token = codificador.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return new Sesion(token, cuenta.usuario(), expira, cuenta.rol());
    }
}
