package com.example.gps.web;

import com.example.gps.domain.Device;
import com.example.gps.domain.Position;
import com.example.gps.service.DeviceService;
import com.example.gps.service.PositionService;
import com.example.gps.service.ServiceException;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.Locale;
import jakarta.ejb.EJB;
import jakarta.enterprise.context.RequestScoped;
import jakarta.json.Json;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonObject;
import jakarta.json.JsonValue;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

@Path("/api/devices")
@RequestScoped
@Produces(MediaType.APPLICATION_JSON)
public class DeviceResource {

    /** Anything that is not a GUID matches no route, so it is a 404 and not a 400. */
    private static final String GUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
    private static final String INVALID = "Invalid device payload: body must be a JSON object.";

    @EJB
    private DeviceService devices;

    @EJB
    private PositionService positions;

    @GET
    public String list() {
        JsonArrayBuilder all = Json.createArrayBuilder();
        for (Device d : devices.list()) {
            all.add(JsonViews.device(d));
        }
        return all.build().toString();
    }

    @GET
    @Path("{id: " + GUID + "}")
    public String get(@PathParam("id") String id) throws ServiceException {
        return JsonViews.device(devices.get(normalize(id))).build().toString();
    }

    @POST
    public Response create(@Context HttpHeaders headers, InputStream body) throws ServiceException, IOException {
        Input in = read(headers, body);
        Device d = devices.create(in.name, in.color, in.imei);
        return Response.created(URI.create("/api/devices/" + d.getId()))
            .entity(JsonViews.device(d).build().toString()).build();
    }

    @PUT
    @Path("{id: " + GUID + "}")
    public String update(@PathParam("id") String id, @Context HttpHeaders headers, InputStream body)
        throws ServiceException, IOException {
        Input in = read(headers, body);
        return JsonViews.device(devices.update(normalize(id), in.name, in.color, in.imei)).build().toString();
    }

    @DELETE
    @Path("{id: " + GUID + "}")
    public Response delete(@PathParam("id") String id) throws ServiceException {
        devices.delete(normalize(id));
        return Response.noContent().build();
    }

    @GET
    @Path("{id: " + GUID + "}/positions")
    public String trail(@PathParam("id") String id, @QueryParam("limit") @DefaultValue("50") String limit)
        throws ServiceException {
        int parsed;
        try {
            parsed = Integer.parseInt(limit);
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

    private static Input read(HttpHeaders headers, InputStream body) throws IOException {
        JsonValue json = JsonBody.read(headers.getMediaType(), body, INVALID);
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
