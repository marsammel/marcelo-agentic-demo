package com.example.gps.web;

import com.example.gps.domain.Position;
import com.example.gps.service.PositionReport;
import com.example.gps.service.PositionService;
import com.example.gps.service.ServiceException;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonObject;
import jakarta.json.JsonObjectBuilder;
import jakarta.json.JsonValue;
import jakarta.json.JsonValue.ValueType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api", produces = MediaType.APPLICATION_JSON_VALUE)
public class PositionResource {

    private static final String PREFIX = "Invalid position payload: ";
    private static final String NO_DEVICE = new UUID(0, 0).toString();
    private static final Pattern GUID = Pattern.compile("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}");

    private final PositionService positions;

    public PositionResource(PositionService positions) {
        this.positions = positions;
    }

    /** Accepts one position (202, no body) or a list of them (200, one result per item). */
    @PostMapping("/ingest/positions")
    public ResponseEntity<String> ingest(
        @RequestHeader(name = HttpHeaders.CONTENT_TYPE, required = false) String contentType, InputStream body)
        throws ServiceException, IOException {
        JsonValue json = JsonBody.read(contentType, body, PREFIX + "body must be valid JSON.");
        boolean batch = json.getValueType() == ValueType.ARRAY;
        List<PositionReport> reports = parse(json, batch);
        List<ServiceException> results = positions.ingest(reports);
        if (batch) {
            return ResponseEntity.ok(summary(reports, results));
        }
        if (results.get(0) != null) {
            throw results.get(0);
        }
        return ResponseEntity.accepted().build();
    }

    @GetMapping("/positions/latest")
    public String latest() {
        JsonArrayBuilder all = Json.createArrayBuilder();
        for (Position p : positions.latest()) {
            all.add(JsonViews.latest(p));
        }
        return all.build().toString();
    }

    private static List<PositionReport> parse(JsonValue json, boolean batch) {
        if (json.getValueType() == ValueType.NULL) {
            throw HttpProblem.badRequest(PREFIX + "body must not be null.");
        }
        List<? extends JsonValue> items = batch ? (JsonArray) json : Collections.singletonList(json);
        if (items.size() > PositionService.MAX_BATCH_SIZE) {
            throw HttpProblem.badRequest("Batch size must be at most " + PositionService.MAX_BATCH_SIZE + ".");
        }
        boolean hasNull = false;
        List<PositionReport> reports = new ArrayList<PositionReport>(items.size());
        for (JsonValue item : items) {
            if (item.getValueType() == ValueType.NULL) {
                hasNull = true;
            } else {
                reports.add(report(item));
            }
        }
        if (hasNull) {
            throw HttpProblem.badRequest(PREFIX + "array items must not be null.");
        }
        if (reports.isEmpty()) {
            throw HttpProblem.badRequest("At least one position is required.");
        }
        return reports;
    }

    private static PositionReport report(JsonValue item) {
        try {
            if (item.getValueType() != ValueType.OBJECT) {
                throw new JsonBody.ShapeException();
            }
            JsonObject o = (JsonObject) item;
            return new PositionReport(deviceId(o), required(o, "lat"), required(o, "lng"),
                JsonBody.number(o, "speedKmh"), JsonBody.number(o, "heading"), JsonBody.date(o, "recordedAt"));
        } catch (JsonBody.ShapeException e) {
            throw HttpProblem.badRequest(PREFIX + "body does not match the expected shape.");
        }
    }

    /** A missing id is read as the all-zero id, which is never registered. An explicit null is an error. */
    private static String deviceId(JsonObject o) throws JsonBody.ShapeException {
        if (!o.containsKey("deviceId")) {
            return NO_DEVICE;
        }
        String id = JsonBody.string(o, "deviceId");
        if (id == null || !GUID.matcher(id.toLowerCase()).matches()) {
            throw new JsonBody.ShapeException();
        }
        return id.toLowerCase();
    }

    /** A missing coordinate is read as 0. An explicit null is an error. */
    private static double required(JsonObject o, String field) throws JsonBody.ShapeException {
        Double value = JsonBody.number(o, field);
        if (value == null && o.containsKey(field)) {
            throw new JsonBody.ShapeException();
        }
        return value == null ? 0 : value;
    }

    private static String summary(List<PositionReport> reports, List<ServiceException> results) {
        int accepted = 0;
        JsonArrayBuilder items = Json.createArrayBuilder();
        for (int i = 0; i < results.size(); i++) {
            ServiceException error = results.get(i);
            JsonObjectBuilder item = Json.createObjectBuilder()
                .add("index", i).add("deviceId", reports.get(i).getDeviceId()).add("accepted", error == null);
            if (error == null) {
                accepted++;
                item.addNull("errorKind").addNull("error");
            } else {
                item.add("errorKind", error.getKind().ordinal()).add("error", error.getMessage());
            }
            items.add(item);
        }
        return Json.createObjectBuilder()
            .add("accepted", accepted).add("rejected", results.size() - accepted).add("items", items)
            .build().toString();
    }
}
