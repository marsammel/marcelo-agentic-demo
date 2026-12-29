package com.example.gps.web;

import jakarta.ws.rs.ApplicationPath;
import jakarta.ws.rs.core.Application;

/** JAX-RS entry point. Resources and providers are found by scanning. */
@ApplicationPath("/")
public class GpsApplication extends Application {
}
