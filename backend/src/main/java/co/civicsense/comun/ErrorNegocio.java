package co.civicsense.comun;

import org.springframework.http.HttpStatus;

/** Error esperado, con código estable para el cliente y mensaje para la persona usuaria. */
public class ErrorNegocio extends RuntimeException {
    private final HttpStatus estado;
    private final String codigo;

    public ErrorNegocio(HttpStatus estado, String codigo, String mensaje) {
        super(mensaje);
        this.estado = estado;
        this.codigo = codigo;
    }

    public static ErrorNegocio noEncontrado(String que) {
        return new ErrorNegocio(HttpStatus.NOT_FOUND, "no_encontrado", que + " no existe");
    }

    public static ErrorNegocio geometria(String codigo, String mensaje) {
        return new ErrorNegocio(HttpStatus.UNPROCESSABLE_CONTENT, codigo, mensaje);
    }

    public HttpStatus estado() { return estado; }
    public String codigo() { return codigo; }
}
