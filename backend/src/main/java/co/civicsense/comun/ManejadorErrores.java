package co.civicsense.comun;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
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
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
class ManejadorErrores {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Error(String codigo, String mensaje, List<String> problemas) {}

    private static final Logger log = LoggerFactory.getLogger(ManejadorErrores.class);

    @ExceptionHandler
    ResponseEntity<Error> negocio(ErrorNegocio e) {
        return ResponseEntity.status(e.estado()).body(new Error(e.codigo(), e.getMessage(), e.problemas()));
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
    ResponseEntity<Error> archivoGrande(MaxUploadSizeExceededException e) {
        return respuesta(HttpStatus.CONTENT_TOO_LARGE, "archivo_muy_grande", "Los archivos superan el límite de 20 MB");
    }

    @ExceptionHandler
    ResponseEntity<Error> otros(Exception e) throws Exception {
        if (e instanceof AccessDeniedException || e instanceof AuthenticationException) {
            throw e; // lo resuelve Spring Security
        }
        if (e instanceof ErrorResponse r) {
            return ResponseEntity.status(r.getStatusCode()).body(new Error("solicitud_invalida", r.getBody().getDetail(), null));
        }
        log.error("Error no controlado", e);
        return respuesta(HttpStatus.INTERNAL_SERVER_ERROR, "error_interno", "Ocurrió un error inesperado");
    }

    private static ResponseEntity<Error> respuesta(HttpStatus s, String codigo, String mensaje) {
        return ResponseEntity.status(s).body(new Error(codigo, mensaje, null));
    }
}
