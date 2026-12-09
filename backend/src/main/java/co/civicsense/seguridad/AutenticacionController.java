package co.civicsense.seguridad;

import co.civicsense.comun.ErrorNegocio;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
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

/** Acceso de un único funcionario configurado por entorno. En producción, reemplazar por el IdP de la entidad. */
@RestController
class AutenticacionController {
    record Credenciales(@NotBlank String usuario, @NotBlank String clave) {}
    record Sesion(String token, String usuario, Instant expira) {}

    private final PropiedadesSeguridad p;
    private final JwtEncoder codificador;

    AutenticacionController(PropiedadesSeguridad p, JwtEncoder codificador) {
        this.p = p;
        this.codificador = codificador;
    }

    @PostMapping("/api/auth/login")
    Sesion login(@Valid @RequestBody Credenciales c) {
        // & y no &&: se comparan siempre ambos para no revelar cuál falló por tiempo.
        if (!(iguales(c.usuario(), p.usuario()) & iguales(c.clave(), p.clave()))) {
            throw new ErrorNegocio(HttpStatus.UNAUTHORIZED, "credenciales_invalidas", "Usuario o contraseña incorrectos");
        }
        Instant ahora = Instant.now(), expira = ahora.plus(p.vigencia());
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("civicsense").subject(p.usuario())
                .issuedAt(ahora).expiresAt(expira).claim("scope", "funcionario").build();
        String token = codificador.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return new Sesion(token, p.usuario(), expira);
    }

    private static boolean iguales(String a, String b) {
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }
}
