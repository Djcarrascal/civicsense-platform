package co.civicsense.intervenciones;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface RepositorioIntervenciones extends JpaRepository<Intervencion, Long> {
    List<Intervencion> findAllByOrderByIdDesc();
}
