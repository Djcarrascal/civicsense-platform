FROM maven:3.9-eclipse-temurin-21 AS construir
WORKDIR /app
COPY pom.xml .
RUN mvn -q dependency:go-offline
COPY src src
# Las pruebas usan Testcontainers y corren fuera de la imagen: mvn test
RUN mvn -q -DskipTests package

FROM eclipse-temurin:21-jre-alpine
RUN adduser -D app
USER app
COPY --from=construir /app/target/civicsense.jar /app.jar
EXPOSE 8090
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app.jar"]
