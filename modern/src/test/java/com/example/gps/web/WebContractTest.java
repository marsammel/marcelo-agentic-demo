package com.example.gps.web;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.example.gps.domain.Device;
import com.example.gps.domain.Position;
import com.example.gps.service.DeviceService;
import com.example.gps.service.PositionService;
import jakarta.json.Json;
import jakarta.json.JsonObject;
import jakarta.persistence.PersistenceException;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.StringReader;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublisher;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * The HTTP contract that the parity suite cannot reach, with the services replaced by mocks.
 *
 * <p>Expected statuses, headers and error bodies were recorded from the legacy app (compose service {@code legacy},
 * port 7001) on 29 Dec 2026, or come from its code (HttpProblem, UnexpectedErrorMapper). The exceptions are marked where
 * they appear: they come from runs/M3c-spring-boot/change.md.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:web;DB_CLOSE_DELAY=-1",
    "spring.sql.init.mode=always",
    "spring.sql.init.schema-locations=file:db/schema.sql"
})
class WebContractTest {

    private static final String ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
    private static final String DEVICE = "{\"name\":\"Van\",\"color\":\"#1e88e5\"}";
    private static final String POSITION = "{\"deviceId\":\"" + ID + "\",\"lat\":1.5,\"lng\":2.5}";
    private static final String JSON = "application/json";
    /** AC-9, from change.md: 10 MB, the limit WildFly applied. */
    private static final int LIMIT = 10_485_760;

    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    @Value("${local.server.port}")
    private int port;

    @MockitoBean
    private DeviceService devices;

    @MockitoBean
    private PositionService positions;

    // AC-6

    @Test
    void unmatched_requests_have_no_body() {
        List<Executable> checks = new ArrayList<>();
        // The last two have the length and dashes of a GUID, or a GUID with one character more.
        for (String bad : List.of("not-a-guid", "123", "zzzzzzzz-d9cb-469f-a165-70867728950e", ID + "0")) {
            checks.add(() -> assertEmpty(404, send("GET", "/api/devices/" + bad)));
            checks.add(() -> assertEmpty(404, send("PUT", "/api/devices/" + bad, JSON, text(DEVICE))));
            checks.add(() -> assertEmpty(404, send("DELETE", "/api/devices/" + bad)));
            checks.add(() -> assertEmpty(404, send("GET", "/api/devices/" + bad + "/positions")));
        }
        checks.add(() -> assertEmpty(404, send("POST", "/api/nothing", JSON, text("{}"))));
        checks.add(() -> assertEmpty(404, send("GET", "/nothing")));
        checks.add(() -> assertEmpty(404, send("GET", "/error")));
        checks.add(() -> assertNotAllowed(send("DELETE", "/api/devices"), "GET", "POST"));
        checks.add(() -> assertNotAllowed(send("PATCH", "/api/devices", JSON, text("{}")), "GET", "POST"));
        checks.add(() -> assertNotAllowed(send("POST", "/api/devices/" + ID, JSON, text(DEVICE)), "GET", "PUT", "DELETE"));
        assertAll(checks);
        verifyNoInteractions(devices, positions);
    }

    // AC-7

    @Test
    void multipart_is_415() {
        String parts = "--x\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nVan\r\n--x--\r\n";
        List<Executable> checks = new ArrayList<>();
        for (String type : List.of("multipart/form-data; boundary=x", "multipart/form-data",
            "multipart/mixed; boundary=x", "multipart/mixed")) {
            for (String[] write : writes()) {
                checks.add(() -> assertUnsupported(send(write[0], write[1], type, text(parts)), type + " " + write[1]));
            }
        }
        assertAll(checks);
        verifyNoInteractions(devices, positions);
    }

    /**
     * The status is the legacy app's (recorded on all three requests). Its body there is the server's HTML page, so the
     * format is the usual error, as the T4 note in change.md asks, with the title of every legacy 400. No source gives a
     * detail, so its text is not fixed.
     */
    @Test
    void an_unreadable_content_type_is_400() {
        assertAll(writes().stream().map(write -> (Executable) () -> {
            HttpResponse<String> response = send(write[0], write[1], "garbage", text(DEVICE));
            assertEquals(400, response.statusCode(), write[1]);
            String detail;
            try (var reader = Json.createReader(new StringReader(response.body()))) {
                detail = reader.readObject().getString("detail");
            }
            assertFalse(detail.isBlank(), write[1]);
            assertProblem(response, 400, "Validation", detail);
        }));
        verifyNoInteractions(devices, positions);
    }

    /**
     * Recorded from legacy: {@code charset=bogus} and a {@code charset} with no value are accepted on POST, and the body
     * is still read as UTF-8 (the accented name came back unchanged).
     */
    @Test
    void an_unusable_charset_parameter_is_still_json() throws Exception {
        stubWrites();
        String body = "{\"name\":\"Cami\u00f3n\",\"color\":\"#1e88e5\"}";
        List<String> types = List.of(JSON + ";charset=bogus", JSON + ";charset");
        assertAll(types.stream().map(type -> (Executable) () -> {
            HttpResponse<String> response = send("POST", "/api/devices", type, text(body));
            assertEquals(201, response.statusCode(), type + ": " + response.body());
        }));
        verify(devices, times(types.size())).create("Cami\u00f3n", "#1e88e5", null);
    }

    /** Recorded from legacy: a form body that cannot be decoded is never looked at. */
    @Test
    void a_malformed_form_body_is_ignored() {
        String form = "application/x-www-form-urlencoded";
        assertAll(
            () -> assertUnsupported(send("PUT", "/api/devices/" + ID, form, text("a=%zz")), "PUT a=%zz"),
            () -> assertEmpty(404, send("DELETE", "/nothing", form, text("a=%zz"))));
        verifyNoInteractions(devices, positions);
    }

    /**
     * Recorded from legacy: it answers these before the form body arrives. Here 20,000,000 bytes are announced and three
     * are sent, so an app that reads the whole body first (without a limit, for a form) never answers.
     */
    @Test
    void a_form_body_is_not_read_before_answering() {
        String headers = "Content-Type: application/x-www-form-urlencoded\r\nContent-Length: 20000000\r\n";
        assertAll(
            () -> assertStatusLine(415, "PUT", "/api/devices/" + ID, headers, "a=1"),
            () -> assertStatusLine(405, "PATCH", "/api/devices/" + ID, headers, "a=1"),
            () -> assertStatusLine(404, "DELETE", "/nothing", headers, "a=1"));
        verifyNoInteractions(devices, positions);
    }

    // AC-8

    @Test
    void unexpected_failures_hide_the_details() throws Exception {
        String secret = "secret-detail: jdbc:postgresql://db.internal/gps";
        when(devices.list()).thenThrow(new IllegalStateException(secret));
        when(devices.get(ID)).thenThrow(new PersistenceException(secret, new RuntimeException(secret)));
        when(devices.create(any(), any(), any())).thenThrow(new IllegalArgumentException(secret));
        when(positions.latest()).thenThrow(new NullPointerException(secret));
        when(positions.ingest(any())).thenThrow(new UnsupportedOperationException(secret));

        List<HttpResponse<String>> responses = List.of(
            send("GET", "/api/devices"),
            send("GET", "/api/devices/" + ID),
            send("POST", "/api/devices", JSON, text(DEVICE)),
            send("GET", "/api/positions/latest"),
            send("POST", "/api/ingest/positions", JSON, text(POSITION)));

        assertAll(responses.stream().map(response -> (Executable) () -> {
            assertProblem(response, 500, "Internal Server Error", "An unexpected error occurred.");
            assertFalse(response.headers().map().toString().contains("secret-detail"), "secret in a header");
        }));
    }

    // AC-9. Title and detail come from change.md: the legacy app answers 500 here (docs/differences.md, entry 8).

    @Test
    void bodies_over_10_mb_are_413() throws Exception {
        stubWrites();
        List<Executable> checks = new ArrayList<>();
        // Trailing blanks keep the JSON valid, so a body cut at the limit would be accepted and reach a service.
        for (String[] write : writes()) {
            String json = write[1].contains("ingest") ? POSITION : DEVICE;
            byte[] over = padded(json, LIMIT + 1);
            checks.add(() -> assertTooLarge(send(write[0], write[1], JSON, BodyPublishers.ofByteArray(over))));
            // Chunked: no Content-Length announces the size.
            checks.add(() -> assertTooLarge(send(write[0], write[1], JSON, chunked(over))));
        }
        // The limit counts bytes, not characters: this body has about half as many characters as bytes.
        byte[] accented = accented(LIMIT + 1);
        checks.add(() -> assertTooLarge(send("POST", "/api/devices", JSON, BodyPublishers.ofByteArray(accented))));
        assertAll(checks);
        verifyNoInteractions(devices, positions);

        // Exactly at the limit is allowed.
        byte[] device = padded(DEVICE, LIMIT);
        byte[] position = padded(POSITION, LIMIT);
        assertEquals(201, send("POST", "/api/devices", JSON, BodyPublishers.ofByteArray(device)).statusCode());
        assertEquals(201, send("POST", "/api/devices", JSON, chunked(device)).statusCode());
        assertEquals(200, send("PUT", "/api/devices/" + ID, JSON, BodyPublishers.ofByteArray(device)).statusCode());
        assertEquals(202, send("POST", "/api/ingest/positions", JSON, BodyPublishers.ofByteArray(position)).statusCode());
    }

    // AC-10

    @Test
    void empty_limit_is_400_and_the_first_of_several_wins() throws Exception {
        when(positions.trail(anyString(), anyInt())).thenReturn(List.of());
        String trail = "/api/devices/" + ID + "/positions";

        for (String query : List.of("?limit=", "?limit", "?limit=&limit=5", "?limit=abc&limit=1")) {
            assertProblem(send("GET", trail + query), 400, "Validation", "limit must be a number.");
        }
        verifyNoInteractions(positions);

        assertLimit(trail + "?limit=5&limit=7", 5);
        assertLimit(trail + "?limit=1&limit=abc", 1);
        assertLimit(trail + "?limit=5&limit=", 5);
        assertLimit(trail, 50); // absent is not empty: the legacy @DefaultValue
    }

    /**
     * Recorded from legacy: {@code ?limit=%zz} is 400. Only the status is checked, because legacy sends no body. The
     * request is written by hand: {@link URI} refuses a bad escape.
     */
    @Test
    void a_badly_encoded_limit_is_400() throws Exception {
        assertStatusLine(400, "GET", "/api/devices/" + ID + "/positions?limit=%zz", "", "");
        verifyNoInteractions(positions);
    }

    // AC-11

    @Test
    void a_trailing_slash_changes_nothing() throws Exception {
        stubWrites();
        Device device = device();
        when(devices.list()).thenReturn(List.of(device));
        when(devices.get(ID)).thenReturn(device);
        Position position = new Position(device, 1.5, 2.5, null, null, new Date(0), new Date(0));
        when(positions.latest()).thenReturn(List.of(position));
        when(positions.trail(ID, 7)).thenReturn(List.of(position));
        String one = "/api/devices/" + ID;

        assertSameAnswer(200, "GET", "/health", "", null, null);
        assertSameAnswer(200, "GET", "/api/devices", "", null, null);
        assertSameAnswer(201, "POST", "/api/devices", "", JSON, DEVICE);
        assertSameAnswer(200, "GET", one, "", null, null);
        assertSameAnswer(200, "PUT", one, "", JSON, DEVICE);
        assertSameAnswer(204, "DELETE", one, "", null, null);
        assertSameAnswer(200, "GET", one + "/positions", "?limit=7", null, null);
        assertSameAnswer(202, "POST", "/api/ingest/positions", "", JSON, POSITION);
        assertSameAnswer(200, "GET", "/api/positions/latest", "", null, null);

        verify(devices, times(2)).list();
        verify(devices, times(2)).create("Van", "#1e88e5", null);
        verify(devices, times(2)).get(ID);
        verify(devices, times(2)).update(ID, "Van", "#1e88e5", null);
        verify(devices, times(2)).delete(ID);
        verify(positions, times(2)).trail(ID, 7);
        verify(positions, times(2)).ingest(any());
        verify(positions, times(2)).latest();

        // Errors too.
        clearInvocations(devices, positions);
        assertSameAnswer(415, "POST", "/api/devices", "", "text/plain", DEVICE);
        assertSameAnswer(400, "GET", one + "/positions", "?limit=", null, null);
        assertSameAnswer(404, "GET", "/api/devices/not-a-guid", "", null, null);
        assertSameAnswer(404, "GET", "/api/nothing", "", null, null);
        assertSameAnswer(405, "DELETE", "/api/devices", "", null, null);
        verifyNoInteractions(devices, positions);
    }

    private void assertSameAnswer(int status, String method, String path, String query, String type, String body)
        throws Exception {
        BodyPublisher publisher = body == null ? BodyPublishers.noBody() : text(body);
        HttpResponse<String> plain = send(method, path + query, type, publisher);
        HttpResponse<String> slashed = send(method, path + "/" + query, type, publisher);
        String request = method + " " + path + query;
        assertEquals(status, plain.statusCode(), request);
        assertEquals(status, slashed.statusCode(), request + " with a slash");
        assertEquals(plain.body(), slashed.body(), request);
        for (String header : List.of("content-type", "location", "allow")) {
            assertEquals(plain.headers().firstValue(header), slashed.headers().firstValue(header), request + " " + header);
        }
        if (status == 201) {
            // The legacy Location is an absolute URL.
            assertEquals("http://localhost:" + port + "/api/devices/" + ID,
                slashed.headers().firstValue("location").orElse(null));
        }
    }

    private void assertLimit(String path, int limit) throws Exception {
        clearInvocations(positions);
        assertEquals(200, send("GET", path).statusCode(), path);
        verify(positions).trail(ID, limit);
    }

    private void stubWrites() throws Exception {
        Device device = device();
        when(devices.create(any(), any(), any())).thenReturn(device);
        when(devices.update(anyString(), any(), any(), any())).thenReturn(device);
        when(positions.ingest(any())).thenReturn(Collections.singletonList(null));
    }

    private static Device device() {
        Device device = new Device(ID, new Date(0));
        device.setName("Van");
        device.setColor("#1e88e5");
        return device;
    }

    /** Every request that carries a body: method and path. */
    private static List<String[]> writes() {
        return List.of(new String[] {"POST", "/api/devices"}, new String[] {"PUT", "/api/devices/" + ID},
            new String[] {"POST", "/api/ingest/positions"});
    }

    private HttpResponse<String> send(String method, String path) throws IOException, InterruptedException {
        return send(method, path, null, BodyPublishers.noBody());
    }

    private HttpResponse<String> send(String method, String path, String contentType, BodyPublisher body)
        throws IOException, InterruptedException {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .timeout(Duration.ofSeconds(30))
            .method(method, body);
        if (contentType != null) {
            request.header("Content-Type", contentType);
        }
        return client.send(request.build(), BodyHandlers.ofString());
    }

    /** Sends the request exactly as written and checks the status, waiting at most 10 seconds for it. */
    private void assertStatusLine(int status, String method, String path, String headers, String body)
        throws IOException {
        String request = method + " " + path;
        try (var socket = new Socket("localhost", port)) {
            socket.setSoTimeout(10_000);
            String head = request + " HTTP/1.1\r\nHost: localhost:" + port + "\r\nConnection: close\r\n" + headers + "\r\n";
            socket.getOutputStream().write((head + body).getBytes(StandardCharsets.US_ASCII));
            var reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
            String line = assertDoesNotThrow(reader::readLine, request + ": no answer");
            assertNotNull(line, request + ": closed without an answer");
            assertEquals(String.valueOf(status), line.split(" ")[1], request);
        }
    }

    private static BodyPublisher text(String body) {
        return BodyPublishers.ofString(body);
    }

    private static BodyPublisher chunked(byte[] body) {
        return BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body));
    }

    private static byte[] padded(String json, int size) {
        byte[] body = new byte[size];
        Arrays.fill(body, (byte) ' ');
        byte[] start = json.getBytes(StandardCharsets.UTF_8);
        System.arraycopy(start, 0, body, 0, start.length);
        return body;
    }

    /** A valid device with a long field that the app ignores, made of two-byte characters. */
    private static byte[] accented(int size) {
        String start = "{\"name\":\"Van\",\"color\":\"#1e88e5\",\"note\":\"";
        int room = size - start.length() - 2;
        byte[] body = (start + "\u00e9".repeat(room / 2) + "x".repeat(room % 2) + "\"}").getBytes(StandardCharsets.UTF_8);
        assertEquals(size, body.length);
        return body;
    }

    private static void assertEmpty(int status, HttpResponse<String> response) {
        String request = response.request().method() + " " + response.uri().getPath();
        assertEquals(status, response.statusCode(), request);
        assertEquals("", response.body(), request);
    }

    /** RFC 9110, 15.5.6: a 405 names the methods that are supported. The legacy app does. */
    private static void assertNotAllowed(HttpResponse<String> response, String... supported) {
        assertEmpty(405, response);
        String allow = response.headers().firstValue("allow").orElse("");
        List<String> methods = Arrays.asList(allow.split("\\s*,\\s*"));
        for (String method : supported) {
            assertTrue(methods.contains(method), "Allow lacks " + method + ": " + allow);
        }
    }

    private static void assertUnsupported(HttpResponse<String> response, String request) {
        assertEquals(415, response.statusCode(), request);
        assertProblem(response, 415, "Unsupported Media Type", "Content-Type must be application/json.");
    }

    private static void assertTooLarge(HttpResponse<String> response) {
        assertProblem(response, 413, "Payload Too Large", "Body must be at most 10 MB.");
    }

    private static void assertProblem(HttpResponse<String> response, int status, String title, String detail) {
        String request = response.request().method() + " " + response.uri().getPath() + ": " + response.body();
        assertEquals(status, response.statusCode(), request);
        String type = response.headers().firstValue("content-type").orElse("").split(";")[0].trim();
        assertEquals("application/problem+json", type, request);
        JsonObject expected = Json.createObjectBuilder()
            .add("type", "about:blank").add("title", title).add("status", status).add("detail", detail).build();
        try (var reader = Json.createReader(new StringReader(response.body()))) {
            assertEquals(expected, reader.readObject(), request);
        }
    }
}
