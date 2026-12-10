package co.civicsense.territorio;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Toda respuesta de la API declara el origen de los datos ("sintetico" u "oficial"). Se consulta siempre: cambia al aplicar una carga. */
@Component
class CabeceraOrigenDatos implements HandlerInterceptor, WebMvcConfigurer {
    private final JdbcClient db;

    CabeceraOrigenDatos(JdbcClient db) { this.db = db; }

    @Override
    public void addInterceptors(InterceptorRegistry r) { r.addInterceptor(this).addPathPatterns("/api/**"); }

    @Override
    public boolean preHandle(HttpServletRequest rq, HttpServletResponse rs, Object h) {
        String origen = db.sql("SELECT origen_datos FROM cargas_datos").query(String.class).optional().orElse(null);
        rs.setHeader("X-Data-Source", origen == null ? "sin-datos" : origen);
        return true;
    }
}
