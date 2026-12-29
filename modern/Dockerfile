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
RUN curl -fsSL -o /tmp/wildfly.zip https://github.com/wildfly/wildfly/releases/download/26.1.3.Final/wildfly-26.1.3.Final.zip \
 && echo "dd615f2d0d9864683fd45827dd78a3e7fed2b0ee84e1a758ad571fc6edb37ebc  /tmp/wildfly.zip" | sha256sum -c - \
 && unzip -q /tmp/wildfly.zip -d /opt && mv /opt/wildfly-26.1.3.Final /opt/wildfly && rm /tmp/wildfly.zip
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
