package co.civicsense.zonas;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface RepositorioZonas extends JpaRepository<Zona, Long> {
    List<Zona> findByEstadoOrderById(Zona.Estado estado);
}
