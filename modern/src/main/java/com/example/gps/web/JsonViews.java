package com.example.gps.web;

import com.example.gps.domain.Device;
import com.example.gps.domain.Position;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.TimeZone;
import jakarta.json.Json;
import jakarta.json.JsonObjectBuilder;

/** The JSON that clients see. Missing values are written as null, never left out. */
final class JsonViews {

    private JsonViews() {
    }

    static JsonObjectBuilder device(Device d) {
        JsonObjectBuilder o = Json.createObjectBuilder().add("id", d.getId()).add("name", d.getName());
        if (d.getImei() == null) {
            o.addNull("imei");
        } else {
            o.add("imei", d.getImei());
        }
        return o.add("color", d.getColor()).add("createdAt", timestamp(d.getCreatedAt()));
    }

    static JsonObjectBuilder trailPoint(Position p) {
        JsonObjectBuilder o = Json.createObjectBuilder().add("deviceId", p.getDevice().getId());
        return measurements(o, p).add("receivedAt", timestamp(p.getReceivedAt()));
    }

    static JsonObjectBuilder latest(Position p) {
        Device d = p.getDevice();
        JsonObjectBuilder o = Json.createObjectBuilder()
            .add("deviceId", d.getId()).add("deviceName", d.getName()).add("color", d.getColor());
        return measurements(o, p);
    }

    private static JsonObjectBuilder measurements(JsonObjectBuilder o, Position p) {
        o.add("lat", p.getLat()).add("lng", p.getLng());
        nullable(o, "speedKmh", p.getSpeedKmh());
        nullable(o, "heading", p.getHeading());
        return o.add("recordedAt", timestamp(p.getRecordedAt()));
    }

    private static void nullable(JsonObjectBuilder o, String name, Double value) {
        if (value == null) {
            o.addNull(name);
        } else {
            o.add(name, value);
        }
    }

    /** A new formatter every time: SimpleDateFormat is not thread-safe. */
    private static String timestamp(Date date) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(date);
    }
}
