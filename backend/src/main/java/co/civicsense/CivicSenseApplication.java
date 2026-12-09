package co.civicsense;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class CivicSenseApplication {
    public static void main(String[] args) {
        SpringApplication.run(CivicSenseApplication.class, args);
    }
}
