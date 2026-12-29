package com.example.gps.web;

import com.example.gps.service.ServiceException;
import jakarta.json.Json;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/** Error responses as application/problem+json. The web app shows "detail" to the user. */
@Provider
public class HttpProblem implements ExceptionMapper<ServiceException> {

    private static final MediaType PROBLEM_JSON = new MediaType("application", "problem+json");

    @Override
    public Response toResponse(ServiceException e) {
        switch (e.getKind()) {
            case VALIDATION:
                return response(400, "Validation", e.getMessage());
            case NOT_FOUND:
                return response(404, "NotFound", e.getMessage());
            case CONFLICT:
                return response(409, "Conflict", e.getMessage());
            default:
                throw new IllegalStateException("Unknown kind: " + e.getKind());
        }
    }

    static WebApplicationException badRequest(String detail) {
        return new WebApplicationException(response(400, "Validation", detail));
    }

    static WebApplicationException unsupportedMediaType() {
        return new WebApplicationException(
            response(415, "Unsupported Media Type", "Content-Type must be application/json."));
    }

    static Response internalError() {
        return response(500, "Internal Server Error", "An unexpected error occurred.");
    }

    private static Response response(int status, String title, String detail) {
        String body = Json.createObjectBuilder()
            .add("type", "about:blank")
            .add("title", title)
            .add("status", status)
            .add("detail", detail)
            .build().toString();
        return Response.status(status).type(PROBLEM_JSON).entity(body).build();
    }
}
