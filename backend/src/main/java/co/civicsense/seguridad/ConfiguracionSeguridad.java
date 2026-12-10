package co.civicsense.seguridad;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
class ConfiguracionSeguridad {
    @Bean
    SecurityFilterChain cadena(HttpSecurity http) throws Exception {
        return http
                .csrf(c -> c.disable()) // API sin cookies: el token viaja en Authorization
                .cors(c -> {})
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers(HttpMethod.POST, "/api/auth/login").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/publico/barrios", "/api/publico/zonas", "/api/amenazas").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/qvac/estado").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/qvac/ciudadano/consulta", "/api/qvac/ciudadano/zona/consulta").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/qvac/inspector/consulta").hasAuthority("SCOPE_INSPECTOR")
                        .requestMatchers(HttpMethod.GET, "/api/estado").hasAuthority("SCOPE_ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/inspecciones").hasAnyAuthority("SCOPE_ADMIN", "SCOPE_INSPECTOR")
                        .requestMatchers(HttpMethod.PATCH, "/api/inspecciones/*").hasAnyAuthority("SCOPE_ADMIN", "SCOPE_INSPECTOR")
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html", "/actuator/health/**", "/error").permitAll()
                        .anyRequest().hasAuthority("SCOPE_ADMIN"))
                .oauth2ResourceServer(o -> o.jwt(j -> {}))
                .build();
    }

    @Bean
    CorsConfigurationSource cors(@Value("${civicsense.cors-origenes}") String[] origenes) {
        CorsConfiguration c = new CorsConfiguration();
        c.setAllowedOrigins(Arrays.asList(origenes));
        c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
        c.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        c.setExposedHeaders(List.of("X-Data-Source"));
        UrlBasedCorsConfigurationSource s = new UrlBasedCorsConfigurationSource();
        s.registerCorsConfiguration("/api/**", c);
        return s;
    }

    @Bean
    PasswordEncoder claves() { return Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8(); }

    @Bean
    JwtEncoder codificador(PropiedadesSeguridad p) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(clave(p)));
    }

    @Bean
    JwtDecoder decodificador(PropiedadesSeguridad p, Usuarios usuarios) {
        var decoder = NimbusJwtDecoder.withSecretKey(clave(p)).macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer("civicsense"), jwt -> {
            Object version = jwt.getClaim("cuenta_version");
            String rol = jwt.getClaimAsString("scope");
            if (version instanceof Number n && jwt.getSubject() != null && rol != null
                    && usuarios.vigente(jwt.getSubject(), rol, n.longValue())) return OAuth2TokenValidatorResult.success();
            return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Vuelve a iniciar sesión", null));
        }));
        return decoder;
    }

    private static SecretKey clave(PropiedadesSeguridad p) {
        return new SecretKeySpec(p.jwtSecreto().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }
}
