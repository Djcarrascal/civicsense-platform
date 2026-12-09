package co.civicsense.plan;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.plan.Priorizador.Prioridad;
import co.civicsense.plan.Resumen.Escenario;
import co.civicsense.territorio.InmuebleRiesgo;
import co.civicsense.territorio.RepositorioTerritorio;
import co.civicsense.territorio.RepositorioTerritorio.Filtro;
import co.civicsense.territorio.RepositorioTerritorio.ZonaAmenaza;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class ServicioPlan {
    public record ZonaPlan(ZonaAmenaza zona, Resumen resumen) {}
    /** consolidado cuenta cada inmueble una vez; sumar las zonas contaría dos veces los solapes. */
    public record Plan(String formulaPrioridad, List<String> supuestos, Resumen consolidado, List<Prioridad<ZonaPlan>> zonas) {}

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

    public Prioridad<ZonaPlan> zona(String id) {
        return plan().zonas().stream().filter(z -> z.zona().zona().id().equals(id)).findFirst()
                .orElseThrow(() -> ErrorNegocio.noEncontrado("La zona de amenaza " + id));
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
