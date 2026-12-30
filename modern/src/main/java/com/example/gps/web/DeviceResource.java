package com.example.gps.web;

import com.example.gps.domain.Device;
import com.example.gps.domain.Position;
import com.example.gps.service.DeviceService;
import com.example.gps.service.PositionService;
import com.example.gps.service.ServiceException;
import jakarta.json.Json;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonObject;
import jakarta.json.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.Locale;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping(path = "/api/devices", produces = MediaType.APPLICATION_JSON_VALUE)
public class DeviceResource {

    /** Anything that is not a GUID matches no route, so it is a 404 and not a 400. */
    private static final String GUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
    private static final String INVALID = "Invalid device payload: body must be a JSON object.";

    private final DeviceService devices;
    private final PositionService positions;

    public DeviceResource(DeviceService devices, PositionService positions) {
        this.devices = devices;
        this.positions = positions;
    }

    @GetMapping
    public String list() {
        JsonArrayBuilder all = Json.createArrayBuilder();
        for (Device d : devices.list()) {
            all.add(JsonViews.device(d));
        }
        return all.build().toString();
    }

    @GetMapping("/{id:" + GUID + "}")
    public String get(@PathVariable("id") String id) throws ServiceException {
        return JsonViews.device(devices.get(normalize(id))).build().toString();
    }

    @PostMapping
    public ResponseEntity<String> create(@RequestHeader(name = HttpHeaders.CONTENT_TYPE, required = false) String contentType,
                                         InputStream body) throws ServiceException, IOException {
        Input in = read(contentType, body);
        Device d = devices.create(in.name, in.color, in.imei);
        URI location = ServletUriComponentsBuilder.fromCurrentContextPath()
            .path("/api/devices/{id}").buildAndExpand(d.getId()).toUri();
        return ResponseEntity.created(location).body(JsonViews.device(d).build().toString());
    }

    @PutMapping("/{id:" + GUID + "}")
    public String update(@PathVariable("id") String id,
                         @RequestHeader(name = HttpHeaders.CONTENT_TYPE, required = false) String contentType,
                         InputStream body) throws ServiceException, IOException {
        Input in = read(contentType, body);
        return JsonViews.device(devices.update(normalize(id), in.name, in.color, in.imei)).build().toString();
    }

    @DeleteMapping("/{id:" + GUID + "}")
    public ResponseEntity<Void> delete(@PathVariable("id") String id) throws ServiceException {
        devices.delete(normalize(id));
        return ResponseEntity.noContent().build();
    }

    /** The first value of limit wins. An empty value is not a number, and an absent one is 50. */
    @GetMapping("/{id:" + GUID + "}/positions")
    public String trail(@PathVariable("id") String id, HttpServletRequest request) throws ServiceException {
        String limit;
        try {
            limit = request.getParameter("limit");
        } catch (IllegalStateException e) { // Tomcat's error for a malformed percent-encoding, such as %zz, in the query
            throw HttpProblem.badRequest("limit must be a number.");
        }
        int parsed;
        try {
            parsed = Integer.parseInt(limit == null ? "50" : limit);
        } catch (NumberFormatException e) {
            throw HttpProblem.badRequest("limit must be a number.");
        }
        JsonArrayBuilder trail = Json.createArrayBuilder();
        for (Position p : positions.trail(normalize(id), parsed)) {
            trail.add(JsonViews.trailPoint(p));
        }
        return trail.build().toString();
    }

    private static String normalize(String id) {
        return id.toLowerCase(Locale.ROOT);
    }

    private static Input read(String contentType, InputStream body) throws IOException {
        JsonValue json = JsonBody.read(contentType, body, INVALID);
        if (json.getValueType() != JsonValue.ValueType.OBJECT) {
            throw HttpProblem.badRequest(INVALID);
        }
        try {
            return new Input((JsonObject) json);
        } catch (JsonBody.ShapeException e) {
            throw HttpProblem.badRequest(INVALID);
        }
    }

    private static final class Input {
        private final String name;
        private final String color;
        private final String imei;

        private Input(JsonObject o) throws JsonBody.ShapeException {
            name = JsonBody.string(o, "name");
            color = JsonBody.string(o, "color");
            imei = JsonBody.string(o, "imei");
        }
    }
}
