package co.civicsense.seguridad;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("civicsense.seguridad")
public record PropiedadesSeguridad(String usuario, String clave, String jwtSecreto, Duration vigencia) {
    public PropiedadesSeguridad {
        if (clave == null || clave.length() < 12) throw new IllegalArgumentException("FUNCIONARIO_PASSWORD necesita al menos 12 caracteres");
        if (jwtSecreto == null || jwtSecreto.length() < 32) throw new IllegalArgumentException("JWT_SECRET necesita al menos 32 caracteres");
    }

    @Override
    public String toString() { return "PropiedadesSeguridad[usuario=" + usuario + "]"; }
}
