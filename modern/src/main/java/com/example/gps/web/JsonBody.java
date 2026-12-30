package com.example.gps.web;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.NoSuchElementException;
import java.util.regex.Pattern;
import jakarta.json.Json;
import jakarta.json.JsonException;
import jakarta.json.JsonNumber;
import jakarta.json.JsonObject;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;
import jakarta.json.JsonValue.ValueType;
import jakarta.json.stream.JsonParser;
import javax.xml.datatype.DatatypeFactory;
import org.apache.commons.io.IOUtils;
import org.apache.commons.io.input.BoundedInputStream;
import org.springframework.http.InvalidMediaTypeException;
import org.springframework.http.MediaType;

/** Reads request bodies by hand, because clients depend on exactly which mistakes are rejected and how. */
final class JsonBody {

    /** 10 MB, the limit WildFly applied. Tomcat has none for JSON, so the app sets it. */
    private static final long LIMIT = 10_485_760L;

    private static final Pattern DATE_TIME =
        Pattern.compile("\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?(Z|[+-]\\d\\d:\\d\\d)?");

    /** DatatypeConverter, which Java 11 removed, used this same parser. Its calendar rules are part of the behaviour. */
    private static final DatatypeFactory DATES = DatatypeFactory.newDefaultInstance();

    /** A field has the wrong type. The caller knows which message to send. */
    static final class ShapeException extends Exception {
        private static final long serialVersionUID = 1L;
    }

    private JsonBody() {
    }

    /**
     * An absent or non-JSON content type is 415. A content type that cannot be read at all is 400, as in the legacy app.
     * Reads at most one byte over the limit, so a larger body is never held in memory.
     */
    static JsonValue read(String contentType, InputStream body, String malformed) throws IOException {
        if (contentType == null) {
            throw HttpProblem.unsupportedMediaType();
        }
        MediaType type;
        try {
            // Only the type and subtype count. Parameters such as charset are not checked, as in the legacy app.
            type = MediaType.parseMediaType(contentType.split(";", 2)[0].trim());
        } catch (InvalidMediaTypeException e) {
            throw HttpProblem.badRequest(malformed);
        }
        if (!"application".equals(type.getType())
            || !(type.getSubtype().equals("json") || type.getSubtype().endsWith("+json"))) {
            throw HttpProblem.unsupportedMediaType();
        }
        byte[] bytes = IOUtils.toByteArray(new BoundedInputStream(body, LIMIT + 1));
        if (bytes.length > LIMIT) {
            throw HttpProblem.payloadTooLarge();
        }
        JsonParser parser = Json.createParser(new StringReader(new String(bytes, StandardCharsets.UTF_8)));
        try {
            parser.next();
            JsonValue value = parser.getValue();
            if (parser.hasNext()) { // anything after the first value makes the body invalid
                throw HttpProblem.badRequest(malformed);
            }
            return value;
        } catch (JsonException e) {
            throw HttpProblem.badRequest(malformed);
        } catch (NoSuchElementException e) { // an empty body
            throw HttpProblem.badRequest(malformed);
        } finally {
            parser.close();
        }
    }

    static String string(JsonObject o, String field) throws ShapeException {
        JsonValue v = value(o, field, ValueType.STRING);
        return v == null ? null : ((JsonString) v).getString();
    }

    static Double number(JsonObject o, String field) throws ShapeException {
        JsonValue v = value(o, field, ValueType.NUMBER);
        return v == null ? null : ((JsonNumber) v).doubleValue();
    }

    static Date date(JsonObject o, String field) throws ShapeException {
        String text = string(o, field);
        if (text == null) {
            return null;
        }
        if (!DATE_TIME.matcher(text).matches()) {
            throw new ShapeException();
        }
        try {
            return DATES.newXMLGregorianCalendar(text).toGregorianCalendar().getTime();
        } catch (IllegalArgumentException e) {
            throw new ShapeException();
        }
    }

    private static JsonValue value(JsonObject o, String field, ValueType expected) throws ShapeException {
        JsonValue v = o.get(field);
        if (v == null || v.getValueType() == ValueType.NULL) {
            return null;
        }
        if (v.getValueType() != expected) {
            throw new ShapeException();
        }
        return v;
    }
}
