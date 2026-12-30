FROM maven:3.9-eclipse-temurin-21 AS sources
WORKDIR /src
COPY pom.xml .
COPY src src
COPY db db
COPY k8s k8s

# Phase 5 gates, built only when asked for: docker build --target architecture . (or --target coverage)
FROM sources AS architecture
RUN --mount=type=cache,target=/root/.m2 mvn -B -q test -Dtest=ArchitectureTest

FROM sources AS coverage
RUN --mount=type=cache,target=/root/.m2 mvn -B verify -Pcoverage

FROM sources AS build
RUN --mount=type=cache,target=/root/.m2 mvn -B -q package

# Only the test reports: docker build --target reports --output type=local,dest=target/surefire-reports .
FROM scratch AS reports
COPY --from=build /src/target/surefire-reports/*.xml /

FROM eclipse-temurin:21-jre
# Upgrade too: the base image is often behind on fixes, and the security scan fails on those. pebble ships in the
# base image, nothing here runs it, and it carries Go vulnerabilities.
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
 && rm -f /usr/bin/pebble
RUN useradd --system gps
COPY --from=build /src/target/gps.jar /app/app.jar
USER gps
EXPOSE 8080
# UTC, because the database columns have no time zone.
CMD ["java", "-Duser.timezone=UTC", "-jar", "/app/app.jar"]
