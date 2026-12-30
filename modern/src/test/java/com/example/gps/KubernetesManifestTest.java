package com.example.gps;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * Reads k8s/gps.yaml. It checks the manifest only; no cluster runs it.
 *
 * <p>Sources of the expected values: the acceptance criteria and the "Shared by T1 and T2" contract in
 * runs/M4-ci-kubernetes/change.md; port 8080 from the Dockerfile; /health and the 60 seconds from compose.yml
 * (healthcheck of "modern"); the TCP liveness check from the decision in change.md made after review 1; DB_HOST, DB_USER and DB_PASSWORD from application.yml; defaults of absent fields
 * from the Kubernetes API reference.
 */
class KubernetesManifestTest {

    private static final Path MANIFEST = Path.of("k8s", "gps.yaml");
    private static final String NAME = "gps-modern";
    private static final int PORT = 8080;

    @Test
    void the_app_is_always_restarted() {
        // A Deployment restarts its pods without limit; a Job or a bare Pod need not.
        Map<?, ?> spec = map(deployment(), "spec");
        Object replicas = spec.get("replicas");
        assertTrue(replicas == null || Integer.valueOf(1).equals(replicas), "replicas: " + replicas);
        Object policy = podSpec().get("restartPolicy");
        assertTrue(policy == null || "Always".equals(policy), "restartPolicy: " + policy);
        assertNull(podSpec().get("activeDeadlineSeconds"), "activeDeadlineSeconds ends the pod");
        // A container may override the pod's policy.
        Object own = container().get("restartPolicy");
        assertTrue(own == null || "Always".equals(own), "container restartPolicy: " + own);
        assertNull(container().get("restartPolicyRules"), "restartPolicyRules");
    }

    @Test
    void probes_wait_for_health() {
        for (String name : List.of("startupProbe", "readinessProbe")) {
            Map<?, ?> probe = map(container(), name);
            for (String other : List.of("exec", "tcpSocket", "grpc")) {
                assertNull(probe.get(other), name + "." + other);
            }
            Map<?, ?> get = map(probe, "httpGet");
            assertEquals("/health", get.get("path"), name + " path");
            assertEquals(PORT, resolve(get.get("port")), name + " port");
            assertTrue(get.get("scheme") == null || "HTTP".equals(get.get("scheme")), name + " scheme");
            assertNull(get.get("host"), name + " must call the pod itself");
        }
        // change.md, decision on liveness (after review 1): /health shares the request threads, so an HTTP check
        // would kill the app during a database outage under load. Liveness only opens a TCP connection.
        Map<?, ?> liveness = map(container(), "livenessProbe");
        for (String other : List.of("httpGet", "exec", "grpc")) {
            assertNull(liveness.get(other), "livenessProbe." + other);
        }
        Map<?, ?> socket = map(liveness, "tcpSocket");
        assertEquals(PORT, resolve(socket.get("port")), "livenessProbe port");
        assertNull(socket.get("host"), "livenessProbe must call the pod itself");
        Map<?, ?> startup = map(container(), "startupProbe");
        long allowed = number(startup, "initialDelaySeconds", 0)
                + number(startup, "periodSeconds", 10) * number(startup, "failureThreshold", 3);
        assertTrue(allowed >= 60, "startup probe allows only " + allowed + " seconds");
        // This would send traffic to pods that are not ready.
        Object publish = map(service(), "spec").get("publishNotReadyAddresses");
        assertTrue(publish == null || Boolean.FALSE.equals(publish), "publishNotReadyAddresses: " + publish);
    }

    @Test
    void database_settings_come_from_a_required_secret() {
        Map<String, String> variables = Map.of("DB_HOST", "host", "DB_USER", "user", "DB_PASSWORD", "password");
        variables.forEach((variable, key) -> {
            List<Map<?, ?>> entries = env().stream().filter(e -> variable.equals(e.get("name"))).toList();
            assertEquals(1, entries.size(), variable + " entries");
            assertNull(entries.get(0).get("value"), variable + " has a literal value");
            Map<?, ?> ref = map(map(entries.get(0), "valueFrom"), "secretKeyRef");
            assertEquals("gps-db", ref.get("name"), variable + " secret");
            assertEquals(key, ref.get("key"), variable + " key");
            Object optional = ref.get("optional");
            assertTrue(optional == null || Boolean.FALSE.equals(optional), variable + " optional: " + optional);
        });
    }

    @Test
    void no_credentials_in_the_manifest() {
        for (Map<?, ?> document : documents()) {
            assertNotEquals("Secret", document.get("kind"), "a Secret document");
        }
        // envFrom and Spring's own variables would be a second way in, past the required keys.
        assertNull(container().get("envFrom"), "envFrom");
        Pattern sensitive = Pattern.compile("(?i)pass|pwd|secret|token|credential|user|datasource|SPRING_APPLICATION_JSON");
        for (Map<?, ?> entry : env()) {
            String variable = String.valueOf(entry.get("name"));
            if (sensitive.matcher(variable).find()) {
                assertNull(entry.get("value"), variable + " has a literal value");
                assertTrue(List.of("DB_USER", "DB_PASSWORD").contains(variable), "unexpected variable " + variable);
            }
        }
        Pattern embedded = Pattern.compile("(?i)spring[._]datasource|://[^/\\s]*:[^/\\s]*@");
        for (String value : strings(documents())) {
            assertFalse(embedded.matcher(value).find(), "credential in: " + value);
        }
        // Comments too, parsed values, and keys with their values: "password: x" is as much a credential as
        // "password=x". The text has the comments; entries() has what YAML quoting or block scalars hide in it.
        assertOnlyPlaceholders(text());
        strings(documents()).forEach(KubernetesManifestTest::assertOnlyPlaceholders);
        entries(documents()).forEach(KubernetesManifestTest::assertOnlyPlaceholders);
    }

    /**
     * A password or user may only be given a placeholder: <password>, $PASSWORD, ... or CHANGE_ME. "user" must not
     * follow a letter, so that runAsUser is not one. The value must be on the same line, so that
     * "key: password" in a secretKeyRef is not read as an assignment.
     */
    private static void assertOnlyPlaceholders(String text) {
        Pattern assignment = Pattern.compile(
                "(?i)(?:password|passwd|pwd|(?<![a-z])user(?:name)?)[\"']?[ \\t]*[=:][ \\t]*([^\\s\\\\]+)");
        Matcher found = assignment.matcher(text);
        while (found.find()) {
            String value = found.group(1).replaceAll("^[\"'`{\\[]+|[\"'`,;.)}\\]]+$", "");
            assertTrue(value.isEmpty() || value.matches("<.*|\\$.*|\\.\\.\\.|…|[A-Z][A-Z_-]+"),
                    "not a placeholder: " + found.group());
        }
    }

    @Test
    void the_container_is_locked_down() {
        assertEquals(Boolean.TRUE, effective("runAsNonRoot"), "runAsNonRoot");
        Object user = effective("runAsUser");
        assertTrue(user instanceof Number n && n.longValue() > 0, "runAsUser: " + user);

        Map<?, ?> security = map(container(), "securityContext");
        assertEquals(Boolean.TRUE, security.get("readOnlyRootFilesystem"), "readOnlyRootFilesystem");
        assertEquals(Boolean.FALSE, security.get("allowPrivilegeEscalation"), "allowPrivilegeEscalation");
        Object privileged = security.get("privileged");
        assertTrue(privileged == null || Boolean.FALSE.equals(privileged), "privileged: " + privileged);
        Map<?, ?> capabilities = map(security, "capabilities");
        assertTrue(list(capabilities, "drop").contains("ALL"), "capabilities.drop: " + capabilities.get("drop"));
        assertTrue(list(capabilities, "add").isEmpty(), "capabilities.add: " + capabilities.get("add"));
        for (String host : List.of("hostNetwork", "hostPID", "hostIPC")) {
            assertNotEquals(Boolean.TRUE, podSpec().get(host), host);
        }
        Object seccomp = effective("seccompProfile");
        assertFalse(seccomp instanceof Map<?, ?> m && "Unconfined".equals(m.get("type")), "seccomp Unconfined");

        for (Object volume : list(podSpec(), "volumes")) {
            assertNull(((Map<?, ?>) volume).get("hostPath"), "hostPath volume");
        }
        List<Map<?, ?>> mounts = maps(list(container(), "volumeMounts")).stream()
                .filter(m -> "/tmp".equals(m.get("mountPath"))).toList();
        assertEquals(1, mounts.size(), "mounts at /tmp");
        assertNotEquals(Boolean.TRUE, mounts.get(0).get("readOnly"), "/tmp is read-only");
        assertTrue(maps(list(podSpec(), "volumes")).stream()
                        .anyMatch(v -> Objects.equals(v.get("name"), mounts.get(0).get("name"))
                                && v.containsKey("emptyDir")),
                "/tmp is not an emptyDir");

        // A byte unit is required: "1m" is a thousandth of a byte, and a bare number is bytes.
        Object memory = map(map(container(), "resources"), "limits").get("memory");
        assertTrue(String.valueOf(memory).matches("[1-9][0-9]*(\\.[0-9]+)?(Mi|Gi|M|G)"), "memory limit: " + memory);
    }

    @Test
    void the_image_command_is_kept() {
        // Only the app's own image (artifact gps-modern in pom.xml) has the start command that sets UTC.
        Object image = container().get("image");
        assertTrue(String.valueOf(image).matches("(.*/)?gps-modern[:@].+"), "image: " + image);
        assertNull(container().get("command"), "command");
        assertNull(container().get("args"), "args");
    }

    @Test
    void service_variables_are_off() {
        assertEquals(Boolean.FALSE, podSpec().get("enableServiceLinks"), "enableServiceLinks");
    }

    @Test
    void the_service_reaches_the_pods() {
        Map<?, ?> spec = map(service(), "spec");
        assertTrue(spec.get("type") == null || "ClusterIP".equals(spec.get("type")), "type: " + spec.get("type"));
        assertNotEquals("None", spec.get("clusterIP"), "headless Service");
        assertEquals(map(deployment(), "metadata").get("namespace"), map(service(), "metadata").get("namespace"),
                "namespace");

        Map<?, ?> labels = map(map(map(map(deployment(), "spec"), "template"), "metadata"), "labels");
        Map<?, ?> selector = map(spec, "selector");
        assertFalse(selector.isEmpty(), "empty selector");
        selector.forEach((key, value) -> assertEquals(value, labels.get(key), "Service selector " + key));
        Map<?, ?> matched = map(map(map(deployment(), "spec"), "selector"), "matchLabels");
        assertFalse(matched.isEmpty(), "empty matchLabels");
        matched.forEach((key, value) -> assertEquals(value, labels.get(key), "Deployment selector " + key));

        List<Map<?, ?>> ports = maps(list(spec, "ports")).stream()
                .filter(p -> Integer.valueOf(PORT).equals(p.get("port"))).toList();
        assertEquals(1, ports.size(), "Service ports " + PORT);
        Map<?, ?> port = ports.get(0);
        assertTrue(port.get("protocol") == null || "TCP".equals(port.get("protocol")), "protocol");
        assertEquals(PORT, resolve(port.get("targetPort") == null ? port.get("port") : port.get("targetPort")),
                "targetPort");
        // The app must still listen where the Service sends the calls.
        for (Map<?, ?> entry : env()) {
            assertNotEquals("SERVER_PORT", entry.get("name"), "SERVER_PORT moves the app");
        }
    }

    // --- reading the manifest ---

    private static String text() {
        assertTrue(Files.isRegularFile(MANIFEST), "missing " + MANIFEST.toAbsolutePath());
        try {
            return Files.readString(MANIFEST);
        } catch (IOException e) {
            throw new AssertionError("cannot read " + MANIFEST, e);
        }
    }

    /** The two documents of the contract: nothing else. */
    private static List<Map<?, ?>> documents() {
        LoaderOptions options = new LoaderOptions();
        options.setAllowDuplicateKeys(false);
        List<Map<?, ?>> documents = new ArrayList<>();
        for (Object document : new Yaml(new SafeConstructor(options)).loadAll(text())) {
            if (document != null) {
                documents.add((Map<?, ?>) document);
            }
        }
        assertEquals(List.of("Deployment", "Service"),
                documents.stream().map(d -> String.valueOf(d.get("kind"))).sorted().toList(), "documents");
        for (Map<?, ?> document : documents) {
            assertEquals(NAME, map(document, "metadata").get("name"), document.get("kind") + " name");
        }
        return documents;
    }

    private static Map<?, ?> document(String kind) {
        return documents().stream().filter(d -> kind.equals(d.get("kind"))).findFirst().orElseThrow();
    }

    private static Map<?, ?> deployment() {
        Map<?, ?> deployment = document("Deployment");
        assertEquals("apps/v1", deployment.get("apiVersion"), "Deployment apiVersion");
        return deployment;
    }

    private static Map<?, ?> service() {
        Map<?, ?> service = document("Service");
        assertEquals("v1", service.get("apiVersion"), "Service apiVersion");
        return service;
    }

    private static Map<?, ?> podSpec() {
        return map(map(map(deployment(), "spec"), "template"), "spec");
    }

    private static Map<?, ?> container() {
        assertTrue(list(podSpec(), "initContainers").isEmpty(), "the contract has one container");
        List<Map<?, ?>> containers = maps(list(podSpec(), "containers"));
        assertEquals(1, containers.size(), "containers");
        assertEquals("app", containers.get(0).get("name"), "container name");
        return containers.get(0);
    }

    private static List<Map<?, ?>> env() {
        return maps(list(container(), "env"));
    }

    /** The container's securityContext wins over the pod's. */
    private static Object effective(String field) {
        Object own = container().get("securityContext") instanceof Map<?, ?> m ? m.get(field) : null;
        Object pod = podSpec().get("securityContext") instanceof Map<?, ?> m ? m.get(field) : null;
        return own != null ? own : pod;
    }

    /** A port given as a number, or as the name of one of the container's ports. */
    private static Object resolve(Object port) {
        if (port instanceof String name) {
            return maps(list(container(), "ports")).stream()
                    .filter(p -> name.equals(p.get("name")))
                    .map(p -> (Object) p.get("containerPort"))
                    .findFirst().orElse("no container port named " + name);
        }
        return port;
    }

    private static Map<?, ?> map(Map<?, ?> parent, String key) {
        Object value = parent.get(key);
        assertNotNull(value, "missing " + key);
        assertTrue(value instanceof Map, key + " is not a mapping");
        return (Map<?, ?>) value;
    }

    private static List<?> list(Map<?, ?> parent, String key) {
        Object value = parent.get(key);
        assertTrue(value == null || value instanceof List, key + " is not a list");
        return value == null ? List.of() : (List<?>) value;
    }

    private static List<Map<?, ?>> maps(List<?> values) {
        List<Map<?, ?>> maps = new ArrayList<>();
        values.forEach(v -> maps.add((Map<?, ?>) v));
        return maps;
    }

    private static long number(Map<?, ?> parent, String key, long fallback) {
        Object value = parent.get(key);
        return value == null ? fallback : ((Number) value).longValue();
    }

    /** Every map key with its scalar value, as "key: value". */
    private static List<String> entries(Object node) {
        List<String> entries = new ArrayList<>();
        if (node instanceof Map<?, ?> m) {
            m.forEach((k, v) -> {
                if (v instanceof String || v instanceof Number || v instanceof Boolean) {
                    entries.add(k + ": " + v.toString().strip());
                }
                entries.addAll(entries(v));
            });
        } else if (node instanceof List<?> l) {
            l.forEach(v -> entries.addAll(entries(v)));
        }
        return entries;
    }

    private static List<String> strings(Object node) {
        List<String> strings = new ArrayList<>();
        if (node instanceof Map<?, ?> m) {
            m.values().forEach(v -> strings.addAll(strings(v)));
        } else if (node instanceof List<?> l) {
            l.forEach(v -> strings.addAll(strings(v)));
        } else if (node instanceof String s) {
            strings.add(s);
        }
        return strings;
    }
}
