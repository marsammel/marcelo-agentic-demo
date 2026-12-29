package com.example.gps.web;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import jakarta.json.Json;
import jakarta.json.JsonObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

/** The expected values come from a real JDK 8: see src/test/java8/RecordTimestamps.java. */
class JsonBodyTest {

    private record Recorded(String text, String result) {
        boolean rejected() {
            return result.equals("rejected");
        }

        JsonObject json() {
            return Json.createObjectBuilder().add("recordedAt", text).build();
        }
    }

    @Test
    void reads_the_same_instants_as_java_8() throws IOException {
        List<Recorded> accepted = recorded().stream().filter(r -> !r.rejected()).toList();
        assertEquals(28, accepted.size(), "recorded timestamps that Java 8 accepts");
        assertAll(accepted.stream().map(r -> (Executable) () ->
            assertEquals(Long.parseLong(r.result()), JsonBody.date(r.json(), "recordedAt").getTime(), r.text())));
    }

    @Test
    void rejects_the_same_dates_as_java_8() throws IOException {
        List<Recorded> rejected = recorded().stream().filter(Recorded::rejected).toList();
        assertEquals(14, rejected.size(), "recorded timestamps that Java 8 rejects");
        assertAll(rejected.stream().map(r -> (Executable) () ->
            assertThrows(JsonBody.ShapeException.class, () -> JsonBody.date(r.json(), "recordedAt"), r.text())));
    }

    private static List<Recorded> recorded() throws IOException {
        try (var in = JsonBodyTest.class.getResourceAsStream("/timestamps-java8.tsv")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines()
                .map(line -> line.split("\t")).map(c -> new Recorded(c[0], c[1])).toList();
        }
    }
}
