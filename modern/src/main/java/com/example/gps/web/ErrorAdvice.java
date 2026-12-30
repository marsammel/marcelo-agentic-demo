package com.example.gps.web;

import com.example.gps.service.ServiceException;
import java.util.logging.Level;
import java.util.logging.Logger;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Turns every failure into a response. Logs unexpected errors and hides their details. */
@RestControllerAdvice
class ErrorAdvice {

    private static final Logger LOG = Logger.getLogger(ErrorAdvice.class.getName());

    @ExceptionHandler(HttpProblem.class)
    ResponseEntity<String> problem(HttpProblem e) {
        return e.response();
    }

    @ExceptionHandler(ServiceException.class)
    ResponseEntity<String> service(ServiceException e) {
        return switch (e.getKind()) {
            case VALIDATION -> HttpProblem.response(400, "Validation", e.getMessage());
            case NOT_FOUND -> HttpProblem.response(404, "NotFound", e.getMessage());
            case CONFLICT -> HttpProblem.response(409, "Conflict", e.getMessage());
        };
    }

    /** Spring's own errors keep their status and headers, such as Allow, with no body. Anything else is a 500. */
    @ExceptionHandler(Exception.class)
    ResponseEntity<String> unexpected(Exception e) {
        if (e instanceof ErrorResponse error) {
            return ResponseEntity.status(error.getStatusCode()).headers(error.getHeaders()).build();
        }
        LOG.log(Level.SEVERE, "Unexpected error", e);
        return HttpProblem.response(500, "Internal Server Error", "An unexpected error occurred.");
    }
}
