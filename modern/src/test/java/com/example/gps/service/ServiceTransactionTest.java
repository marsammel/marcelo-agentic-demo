package com.example.gps.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.example.gps.domain.Device;
import com.example.gps.service.ServiceException.Kind;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * The expected behaviour comes from the legacy app: its ServiceException is {@code @ApplicationException(rollback = true)},
 * and the conflict's kind and text are those of its DeviceService (parity: Devices.duplicate_imei_conflicts).
 *
 * <p>H2 stands in for PostgreSQL. This class must never be {@code @Transactional}: the test's own transaction would hide a
 * missing commit or rollback.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE, properties = {
    "spring.datasource.url=jdbc:h2:mem:transactions;DB_CLOSE_DELAY=-1",
    "spring.sql.init.mode=always",
    "spring.sql.init.schema-locations=file:db/schema.sql"
})
class ServiceTransactionTest {

    private static final String IMEI = "990000000000001";
    private static final String OTHER_IMEI = "990000000000002";

    /**
     * A method with a plain {@code @Transactional}, as a new service method would be written. It proves the rule is global,
     * not repeated on each method.
     */
    static class Probe {

        @PersistenceContext
        private EntityManager em;

        @Transactional
        public void writeThenFail(Device device, ServiceException failure) throws ServiceException {
            em.persist(device);
            em.flush(); // the INSERT has reached the database, so only a rollback can remove it
            throw failure;
        }
    }

    @TestConfiguration
    static class ProbeConfiguration {
        @Bean
        Probe probe() {
            return new Probe();
        }
    }

    @Autowired
    private Probe probe;

    @Autowired
    private DeviceService devices;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void emptyTables() {
        jdbc.update("DELETE FROM GPS_POSITION");
        jdbc.update("DELETE FROM DEVICE");
    }

    @Test
    void a_checked_failure_undoes_what_was_written() {
        var device = new Device(UUID.randomUUID().toString(), new Date());
        device.setName("Probe");
        device.setColor("#1e88e5");
        var failure = new ServiceException(Kind.VALIDATION, "synthetic failure");

        var thrown = assertThrows(ServiceException.class, () -> probe.writeThenFail(device, failure));

        assertSame(failure, thrown);
        assertEquals(List.of(), rows());
    }

    @Test
    void a_duplicate_imei_conflicts_and_changes_nothing() throws ServiceException {
        devices.create("First", "#1e88e5", IMEI);
        Device second = devices.create("Second", "#43a047", OTHER_IMEI);
        List<Map<String, Object>> stored = rows();
        assertEquals(2, stored.size(), "what was created is committed");

        assertConflict(() -> devices.create("Third", "#e53935", IMEI));
        assertEquals(stored, rows(), "after the refused create");

        assertConflict(() -> devices.update(second.getId(), "Changed", "#e53935", IMEI));
        assertEquals(stored, rows(), "after the refused update");
    }

    private static void assertConflict(org.junit.jupiter.api.function.Executable action) {
        var conflict = assertThrows(ServiceException.class, action);
        assertEquals(Kind.CONFLICT, conflict.getKind());
        assertEquals("IMEI " + IMEI + " is already registered.", conflict.getMessage());
    }

    /** Read outside any transaction of the app, so only committed rows are seen. */
    private List<Map<String, Object>> rows() {
        return jdbc.queryForList("SELECT * FROM DEVICE ORDER BY DEVICE_KEY");
    }
}
