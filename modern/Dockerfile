FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY src src
RUN --mount=type=cache,target=/root/.m2 mvn -B -q package

# Only the test reports: docker build --target reports --output type=local,dest=target/surefire-reports .
FROM scratch AS reports
COPY --from=build /src/target/surefire-reports/*.xml /

FROM eclipse-temurin:21-jdk
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL -o /tmp/wildfly.zip https://github.com/wildfly/wildfly/releases/download/42.0.1.Final/wildfly-42.0.1.Final.zip \
 && echo "58bf4e41f8667a18611faedaa52f52668c21508d0ee1f67a039b5be96b7373ee  /tmp/wildfly.zip" | sha256sum -c - \
 && unzip -q /tmp/wildfly.zip -d /opt && mv /opt/wildfly-42.0.1.Final /opt/wildfly && rm /tmp/wildfly.zip
COPY --from=build /src/target/server/postgresql.jar /tmp/postgresql.jar
COPY server/wildfly/configure.cli /tmp/configure.cli
RUN /opt/wildfly/bin/jboss-cli.sh --file=/tmp/configure.cli \
 && rm -rf /opt/wildfly/standalone/configuration/standalone_xml_history /opt/wildfly/standalone/data \
 && useradd --system wildfly && chown -R wildfly /opt/wildfly/standalone
COPY --from=build --chown=wildfly /src/target/gps.war /opt/wildfly/standalone/deployments/ROOT.war
USER wildfly
EXPOSE 8080
# UTC, because the database columns have no time zone.
CMD ["/opt/wildfly/bin/standalone.sh", "-b", "0.0.0.0", "-Djboss.http.port=8080", "-Duser.timezone=UTC"]
