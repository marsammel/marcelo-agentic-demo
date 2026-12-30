package com.example.gps.web;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

/**
 * The expected values come from specifications: the Jakarta EE 9 rename of the Java EE {@code javax} packages to
 * {@code jakarta}, and the package names of Jakarta Enterprise Beans, RESTful Web Services, CDI and Dependency
 * Injection, which runs/M3c-spring-boot/change.md (AC-1) replaces with Spring.
 */
class JakartaNamespaceTest {

    private static final Path SOURCES = Path.of("src/main/java");
    private static final Path CLASSES = Path.of("target/classes");

    /**
     * Java EE packages only: the JDK still owns javax.annotation.processing, javax.transaction.xa and the rest of
     * javax.xml. A class file writes a type as javax/ejb/..., and a name held in a string as javax.ejb....
     */
    private static final Pattern JAVA_EE = Pattern.compile(
        "javax[/.](?!annotation[/.]processing|transaction[/.]xa)"
            + "(activation|annotation|batch|decorator|ejb|el|enterprise|faces|inject|interceptor|jms|json|jws|mail"
            + "|persistence|resource|security[/.](auth[/.]message|enterprise|jacc)|servlet|transaction|validation"
            + "|websocket|ws|xml[/.](bind|soap|ws))[/.][\\w$./]*");

    /** The APIs that Spring replaces. Persistence and JSON-P stay. */
    private static final Pattern EJB_JAX_RS_CDI = Pattern.compile("jakarta[/.](ejb|ws[/.]rs|enterprise|inject)[/.][\\w$./]*");

    @Test
    void no_class_uses_java_ee_packages() throws IOException {
        assertNoClassNames(JAVA_EE);
    }

    @Test
    void no_class_uses_ejb_jax_rs_or_cdi() throws IOException {
        assertNoClassNames(EJB_JAX_RS_CDI);
    }

    private static void assertNoClassNames(Pattern forbidden) throws IOException {
        List<Path> classes = files(CLASSES, ".class");
        assertFalse(classes.isEmpty(), "no class found in " + CLASSES.toAbsolutePath());
        // A partial build would leave classes unread.
        for (Path source : files(SOURCES, ".java")) {
            Path compiled = CLASSES.resolve(SOURCES.relativize(source).toString().replaceAll("\\.java$", ".class"));
            assertTrue(Files.exists(compiled), "not compiled: " + source);
        }
        assertAll(classes.stream().map(file -> (Executable) () ->
            assertEquals(List.of(), names(forbidden, file), file.toString())));
    }

    private static List<String> names(Pattern pattern, Path file) throws IOException {
        var content = new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1);
        return pattern.matcher(content).results().map(match -> match.group()).distinct().toList();
    }

    private static List<Path> files(Path root, String suffix) throws IOException {
        try (var paths = Files.walk(root)) {
            return paths.filter(path -> path.toString().endsWith(suffix)).toList();
        }
    }
}
