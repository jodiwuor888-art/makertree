# Multi-stage Docker build for Smart Shop Spring Boot Backend
FROM maven:3.9.12-eclipse-temurin-25 AS build
WORKDIR /app

# Cache dependencies
COPY pom.xml .
RUN mvn dependency:go-offline -B

# Build application artifact
COPY src ./src
RUN mvn clean package -DskipTests -B

# Production runtime image
FROM eclipse-temurin:25-jre-jammy
WORKDIR /app

# Create upload directory for persistent storage
RUN mkdir -p /app/uploaded-images

# Copy built JAR
COPY --from=build /app/target/*.jar app.jar

ENV PORT=8080
ENV TZ=Africa/Nairobi
EXPOSE 8080

ENTRYPOINT ["java", "-Duser.timezone=Africa/Nairobi", "-Djava.security.egd=file:/dev/./urandom", "-jar", "app.jar"]
