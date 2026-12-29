package com.example.gps.web;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.DataInputStream;
import java.io.IOException;
import org.junit.jupiter.api.Test;

class JavaVersionTest {

    private static final int JAVA_21 = 65;

    /** An older JVM refuses to load these classes, so a running app also proves that its Java is at least 21. */
    @Test
    void classes_target_java_21() throws IOException {
        try (var in = new DataInputStream(JsonBody.class.getResourceAsStream("JsonBody.class"))) {
            assertEquals(0xCAFEBABE, in.readInt());
            in.readUnsignedShort(); // minor version
            assertEquals(JAVA_21, in.readUnsignedShort());
        }
    }
}
