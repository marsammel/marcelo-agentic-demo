package com.example.gps.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Collections;
import java.util.Properties;
import java.util.regex.Pattern;
import org.apache.commons.io.IOUtils;
import org.junit.jupiter.api.Test;

class DependencyTest {

    /**
     * Source: the advisory for CVE-2024-47554 (commons-io before 2.14.0 is affected), as recorded in
     * docs/architecture.md, decision 7, and AC-1 of M3d.
     */
    private static final int[] FIXED = {2, 14, 0};

    private static final String POM_PROPERTIES = "META-INF/maven/commons-io/commons-io/pom.properties";

    /** Released versions only: a snapshot or release candidate of 2.14.0 comes before 2.14.0. */
    private static final Pattern RELEASE = Pattern.compile("\\d+\\.\\d+(\\.\\d+)?");

    /** Reads what is on the classpath, not what pom.xml says. */
    @Test
    void commons_io_has_the_fix() throws IOException, URISyntaxException {
        // A second copy of the classes could be an old one that the app loads instead.
        var copies = Collections.list(getClass().getClassLoader().getResources("org/apache/commons/io/IOUtils.class"));
        assertEquals(1, copies.size(), "copies of commons-io on the classpath: " + copies);

        // The jar the classes come from. Test tools carry their own repackaged commons-io metadata.
        var jar = IOUtils.class.getProtectionDomain().getCodeSource().getLocation().toURI();
        var properties = new Properties();
        try (var in = URI.create("jar:" + jar + "!/" + POM_PROPERTIES).toURL().openStream()) {
            properties.load(in);
        }
        String version = properties.getProperty("version");
        assertNotNull(version, "no version in " + jar);
        assertTrue(RELEASE.matcher(version).matches(), "not a released version: " + version);

        int[] actual = Arrays.copyOf(Arrays.stream(version.split("\\.")).mapToInt(Integer::parseInt).toArray(), 3);
        assertTrue(Arrays.compare(actual, FIXED) >= 0, "commons-io " + version + " is older than 2.14.0");
    }
}
