package com.example.gps.web;

import jakarta.json.Json;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * An error answered as application/problem+json. Code that reads a request throws it, and {@link ErrorAdvice} sends the
 * response it carries. The web app shows "detail" to the user.
 */
public class HttpProblem extends RuntimeException {

    private static final long serialVersionUID = 1L;
    private static final MediaType PROBLEM_JSON = MediaType.parseMediaType("application/problem+json");

    private final transient ResponseEntity<String> response;

    private HttpProblem(int status, String title, String detail) {
        super(detail);
        this.response = response(status, title, detail);
    }

    ResponseEntity<String> response() {
        return response;
    }

    static HttpProblem badRequest(String detail) {
        return new HttpProblem(400, "Validation", detail);
    }

    static HttpProblem unsupportedMediaType() {
        return new HttpProblem(415, "Unsupported Media Type", "Content-Type must be application/json.");
    }

    static HttpProblem payloadTooLarge() {
        return new HttpProblem(413, "Payload Too Large", "Body must be at most 10 MB.");
    }

    static ResponseEntity<String> response(int status, String title, String detail) {
        String body = Json.createObjectBuilder()
            .add("type", "about:blank")
            .add("title", title)
            .add("status", status)
            .add("detail", detail)
            .build().toString();
        return ResponseEntity.status(status).contentType(PROBLEM_JSON).body(body);
    }
}
