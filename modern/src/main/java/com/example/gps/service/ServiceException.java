package com.example.gps.service;

import jakarta.ejb.ApplicationException;

/** An expected failure. The container rolls the transaction back and passes it on unwrapped. */
@ApplicationException(rollback = true)
public class ServiceException extends Exception {

    private static final long serialVersionUID = 1L;

    /** The order matters: clients receive the ordinal as "errorKind". */
    public enum Kind { VALIDATION, NOT_FOUND, CONFLICT }

    private final Kind kind;

    public ServiceException(Kind kind, String message) {
        super(message);
        this.kind = kind;
    }

    public static ServiceException deviceNotFound(String id) {
        return new ServiceException(Kind.NOT_FOUND, "Device " + id + " not found.");
    }

    public Kind getKind() {
        return kind;
    }
}
