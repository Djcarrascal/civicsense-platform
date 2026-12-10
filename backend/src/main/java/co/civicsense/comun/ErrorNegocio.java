package co.civicsense.comun;

import java.util.List;
import org.springframework.http.HttpStatus;

/** Error esperado, con código estable para el cliente y mensaje para la persona usuaria. */
public class ErrorNegocio extends RuntimeException {
    private final HttpStatus estado;
    private final String codigo;
    private final List<String> problemas;

    public ErrorNegocio(HttpStatus estado, String codigo, String mensaje) { this(estado, codigo, mensaje, null); }

    /** problemas: lista para corregir punto por punto, cuando un solo mensaje no basta. */
    public ErrorNegocio(HttpStatus estado, String codigo, String mensaje, List<String> problemas) {
        super(mensaje);
        this.estado = estado;
        this.codigo = codigo;
        this.problemas = problemas;
    }

    public static ErrorNegocio noEncontrado(String que) {
        return new ErrorNegocio(HttpStatus.NOT_FOUND, "no_encontrado", que + " no existe");
    }

    public static ErrorNegocio geometria(String codigo, String mensaje) {
        return new ErrorNegocio(HttpStatus.UNPROCESSABLE_CONTENT, codigo, mensaje);
    }

    public HttpStatus estado() { return estado; }
    public String codigo() { return codigo; }
    public List<String> problemas() { return problemas; }
}
