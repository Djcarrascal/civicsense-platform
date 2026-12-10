package co.civicsense.plan;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.plan.Priorizador.Prioridad;
import co.civicsense.plan.Resumen.Escenario;
import co.civicsense.riesgo.NivelRiesgo;
import co.civicsense.territorio.Evaluacion;
import co.civicsense.territorio.InmuebleRiesgo;
import co.civicsense.territorio.RepositorioTerritorio;
import co.civicsense.territorio.RepositorioTerritorio.Filtro;
import co.civicsense.territorio.RepositorioTerritorio.ZonaAmenaza;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class ServicioPlan {
    public record ZonaPlan(ZonaAmenaza zona, Resumen resumen) {}
    /** consolidado cuenta cada inmueble una vez; sumar las zonas contaría dos veces los solapes. */
    public record Plan(String formulaPrioridad, List<String> supuestos, Resumen consolidado, List<Prioridad<ZonaPlan>> zonas) {}

    /**
     * Totales de un barrio para la ciudadanía. Alto y crítico van juntos a propósito: un barrio puede tener
     * un solo inmueble crítico y publicarlo aparte ayudaría a señalarlo.
     */
    public record BarrioPublico(String barrio, String localidad, Integer inmuebles, Integer personas, Integer enRiesgoAlto, List<String> zonas) {}

    /** Extremos del ordenamiento municipal para consultas comparativas en el asistente administrativo. */
    public record RankingGlobal(String zonaMasPrioritaria, String zonaMenosPrioritaria, String barrioMasPerjudicado, String barrioMenosPerjudicado) {}

    private final RepositorioTerritorio repo;
    private final AnalizadorTerritorial analizador;

    ServicioPlan(RepositorioTerritorio repo, AnalizadorTerritorial analizador) {
        this.repo = repo;
        this.analizador = analizador;
    }

    public Plan plan() {
        List<InmuebleRiesgo> todos = repo.buscar(Filtro.NINGUNO);
        List<ZonaPlan> zonas = repo.zonasAmenaza().stream().map(z -> new ZonaPlan(z, analizador.resumir(casos(todos, z.id())))).toList();
        return new Plan(Priorizador.FORMULA, SimuladorMedidas.SUPUESTOS,
                analizador.resumir(todos.stream().map(Caso::consolidado).toList()),
                Priorizador.ordenar(zonas, ZonaPlan::resumen, z -> z.zona().id()));
    }

    public static NivelRiesgo nivelPublico(Resumen resumen) {
        return resumen.inmuebles() < 5 ? null : NivelRiesgo.de((int) Math.round(resumen.riesgoPromedio()));
    }

    public List<BarrioPublico> barrios() {
        record Clave(String barrio, String localidad) {}
        return repo.buscar(Filtro.NINGUNO).stream().collect(Collectors.groupingBy(i -> new Clave(i.barrio(), i.localidad()))).entrySet().stream()
                .map(b -> {
                    var inmuebles = b.getValue();
                    int total = inmuebles.size();
                    int altos = (int) inmuebles.stream().filter(i -> i.principal().nivel().compareTo(NivelRiesgo.ALTO) >= 0).count();
                    boolean publicable = total >= 5;
                    boolean gruposGrandes = (altos == 0 || altos >= 5) && (altos == total || total - altos >= 5);
                    return new BarrioPublico(b.getKey().barrio(), b.getKey().localidad(), publicable ? total : null,
                            publicable ? inmuebles.stream().mapToInt(InmuebleRiesgo::personas).sum() : null,
                            publicable && gruposGrandes ? altos : null,
                            inmuebles.stream().flatMap(i -> i.evaluaciones().stream()).map(Evaluacion::idZona).distinct().sorted().toList());
                })
                .sorted(Comparator.comparing(BarrioPublico::localidad).thenComparing(BarrioPublico::barrio)).toList();
    }

    public Prioridad<ZonaPlan> zona(String id) {
        return plan().zonas().stream().filter(z -> z.zona().zona().id().equals(id)).findFirst()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("La zona de amenaza " + id));
    }

    public RankingGlobal rankingGlobal() {
        return rankingGlobal(plan());
    }

    public RankingGlobal rankingGlobal(Plan p) {
        var zonasConDatos = p.zonas().stream().filter(z -> z.zona().resumen().inmuebles() > 0).toList();
        String zonaMayor = zonasConDatos.isEmpty() ? null : zonasConDatos.getFirst().zona().zona().nombre();
        String zonaMenor = zonasConDatos.size() < 2 ? null : zonasConDatos.getLast().zona().zona().nombre();

        record Clave(String barrio, String localidad) {}
        record MetricaBarrio(String etiqueta, long criticos, double promedio, long altos, int inmuebles) {}
        var barriosOrdenados = repo.buscar(Filtro.NINGUNO).stream()
                .filter(i -> i.barrio() != null && !i.barrio().isBlank())
                .collect(Collectors.groupingBy(i -> new Clave(i.barrio(), i.localidad() == null ? "" : i.localidad())))
                .entrySet().stream()
                .map(e -> {
                    var is = e.getValue();
                    long criticos = is.stream().filter(i -> i.principal().nivel() == NivelRiesgo.CRITICO).count();
                    long altos = is.stream().filter(i -> i.principal().nivel().compareTo(NivelRiesgo.ALTO) >= 0).count();
                    double promedio = is.stream().mapToInt(i -> i.principal().puntaje()).average().orElse(0);
                    String etiqueta = e.getKey().localidad().isBlank()
                            ? e.getKey().barrio()
                            : e.getKey().barrio() + " (" + e.getKey().localidad() + ")";
                    return new MetricaBarrio(etiqueta, criticos, promedio, altos, is.size());
                })
                .sorted(Comparator.comparingLong(MetricaBarrio::criticos).reversed()
                        .thenComparing(Comparator.comparingDouble(MetricaBarrio::promedio).reversed())
                        .thenComparing(Comparator.comparingLong(MetricaBarrio::altos).reversed())
                        .thenComparing(Comparator.comparingInt(MetricaBarrio::inmuebles).reversed())
                        .thenComparing(MetricaBarrio::etiqueta))
                .toList();

        String barrioMayor = barriosOrdenados.isEmpty() ? null : barriosOrdenados.getFirst().etiqueta();
        String barrioMenor = barriosOrdenados.size() < 2 ? null : barriosOrdenados.getLast().etiqueta();
        return new RankingGlobal(zonaMayor, zonaMenor, barrioMayor, barrioMenor);
    }

    public List<Escenario> escenarios(String id) {
        List<Caso> casos = casos(repo.buscar(new Filtro(null, null, id, null, null)), id);
        if (casos.isEmpty()) throw ErrorNegocio.noEncontrado("La zona de amenaza " + id);
        return analizador.escenarios(casos);
    }

    private static List<Caso> casos(List<InmuebleRiesgo> is, String idZona) {
        return is.stream().map(i -> Caso.paraZona(i, idZona)).filter(c -> !c.evaluaciones().isEmpty()).toList();
    }
}
