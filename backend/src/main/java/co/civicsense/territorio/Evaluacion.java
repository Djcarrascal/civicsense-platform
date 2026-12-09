package co.civicsense.territorio;

import co.civicsense.riesgo.Factor;
import co.civicsense.riesgo.Factores;
import co.civicsense.riesgo.NivelRiesgo;
import java.util.List;
import java.util.Map;

/** Riesgo de un inmueble frente a UNA amenaza. */
public record Evaluacion(String idZona, String zona, String tipoAmenaza, String nivelAmenaza, Factores factores,
                         int puntaje, NivelRiesgo nivel, Detalle detalle, String metodologia) {
    public record Variable(Factor factor, String variable, String valor, double puntos) {}
    public record Detalle(Map<Factor, Double> aportes, Factor dominante, List<Variable> variables) {}
}
