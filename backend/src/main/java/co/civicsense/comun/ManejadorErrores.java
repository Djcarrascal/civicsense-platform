package co.civicsense.comun;

import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
class ManejadorErrores {
    record Error(String codigo, String mensaje) {}

    private static final Logger log = LoggerFactory.getLogger(ManejadorErrores.class);

    @ExceptionHandler
    ResponseEntity<Error> negocio(ErrorNegocio e) {
        return respuesta(e.estado(), e.codigo(), e.getMessage());
    }

    @ExceptionHandler
    ResponseEntity<Error> validacion(MethodArgumentNotValidException e) {
        String m = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getField() + ": " + f.getDefaultMessage()).sorted().collect(Collectors.joining("; "));
        return respuesta(HttpStatus.BAD_REQUEST, "solicitud_invalida", m);
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<Error> ilegible(Exception e) {
        return respuesta(HttpStatus.BAD_REQUEST, "solicitud_invalida", "La solicitud no tiene el formato esperado");
    }

    @ExceptionHandler
    ResponseEntity<Error> otros(Exception e) throws Exception {
        if (e instanceof AccessDeniedException || e instanceof AuthenticationException) {
            throw e; // lo resuelve Spring Security
        }
        if (e instanceof ErrorResponse r) {
            return ResponseEntity.status(r.getStatusCode()).body(new Error("solicitud_invalida", r.getBody().getDetail()));
        }
        log.error("Error no controlado", e);
        return respuesta(HttpStatus.INTERNAL_SERVER_ERROR, "error_interno", "Ocurrió un error inesperado");
    }

    private static ResponseEntity<Error> respuesta(HttpStatus s, String codigo, String mensaje) {
        return ResponseEntity.status(s).body(new Error(codigo, mensaje));
    }
}
