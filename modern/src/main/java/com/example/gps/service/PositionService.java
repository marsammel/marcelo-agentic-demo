package com.example.gps.service;

import com.example.gps.domain.Device;
import com.example.gps.domain.Position;
import com.example.gps.service.ServiceException.Kind;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.SortedSet;
import java.util.TreeSet;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PositionService {

    public static final int MAX_BATCH_SIZE = 100;
    private static final int HISTORY_SIZE = 200;
    private static final long MAX_FUTURE_SKEW_MS = 5 * 60 * 1000L;

    @PersistenceContext
    private EntityManager em;

    private final DeviceService devices;

    public PositionService(DeviceService devices) {
        this.devices = devices;
    }

    /**
     * Stores the valid reports and returns one entry per report, in order: null if it was stored, otherwise the reason.
     * One bad report never rejects the others, but the good ones are stored together or not at all.
     */
    @Transactional
    public List<ServiceException> ingest(List<PositionReport> reports) {
        Date now = new Date();
        ServiceException[] results = new ServiceException[reports.size()];
        SortedSet<String> ids = new TreeSet<String>();
        for (int i = 0; i < results.length; i++) {
            results[i] = check(reports.get(i), now);
            if (results[i] == null) {
                ids.add(reports.get(i).getDeviceId());
            }
        }
        Map<String, Device> locked = lockInOrder(ids);
        for (int i = 0; i < results.length; i++) {
            if (results[i] != null) {
                continue;
            }
            PositionReport report = reports.get(i);
            Device device = locked.get(report.getDeviceId());
            if (device == null) {
                results[i] = ServiceException.deviceNotFound(report.getDeviceId());
                continue;
            }
            Date recordedAt = report.getRecordedAt() == null ? now : report.getRecordedAt();
            em.persist(new Position(device, report.getLat(), report.getLng(),
                report.getSpeedKmh(), report.getHeading(), recordedAt, now));
        }
        for (Device device : locked.values()) {
            trimHistory(device);
        }
        return Arrays.asList(results);
    }

    /** The newest position of each device by recorded time, sorted by device name. */
    @Transactional(propagation = Propagation.SUPPORTS)
    public List<Position> latest() {
        List<Position> latest = new ArrayList<Position>();
        Set<Long> seen = new HashSet<Long>();
        for (Position p : em.createNamedQuery("Position.latest", Position.class).getResultList()) {
            if (seen.add(p.getDevice().getKey())) {
                latest.add(p);
            }
        }
        Collections.sort(latest, new Comparator<Position>() {
            @Override
            public int compare(Position a, Position b) {
                return a.getDevice().getName().compareToIgnoreCase(b.getDevice().getName());
            }
        });
        return latest;
    }

    /** The last positions of a device in order of arrival, newest first. */
    @Transactional(propagation = Propagation.SUPPORTS)
    public List<Position> trail(String deviceId, int limit) throws ServiceException {
        if (limit < 1 || limit > HISTORY_SIZE) {
            throw new ServiceException(Kind.VALIDATION, "limit must be between 1 and " + HISTORY_SIZE + ".");
        }
        return em.createNamedQuery("Position.trail", Position.class)
            .setParameter("device", devices.get(deviceId))
            .setMaxResults(limit)
            .getResultList();
    }

    /** Unknown ids are left out. The set is sorted, so two batches that share devices always lock them in the same order. */
    private Map<String, Device> lockInOrder(SortedSet<String> ids) {
        Map<String, Device> locked = new LinkedHashMap<String, Device>();
        for (String id : ids) {
            for (Device device : em.createNamedQuery("Device.byId", Device.class)
                .setParameter("id", id)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultList()) {
                locked.put(id, device);
            }
        }
        return locked;
    }

    private static ServiceException check(PositionReport report, Date now) {
        try {
            validate(report, now);
            return null;
        } catch (ServiceException e) {
            return e;
        }
    }

    private void trimHistory(Device device) {
        List<Long> surplus = em.createNamedQuery("Position.keys", Long.class)
            .setParameter("device", device)
            .setFirstResult(HISTORY_SIZE)
            .setMaxResults(1)
            .getResultList();
        if (!surplus.isEmpty()) {
            em.createNamedQuery("Position.trim")
                .setParameter("device", device)
                .setParameter("key", surplus.get(0))
                .executeUpdate();
        }
    }

    private static void validate(PositionReport r, Date now) throws ServiceException {
        if (!(r.getLat() >= -90 && r.getLat() <= 90)) {
            throw new ServiceException(Kind.VALIDATION, "lat must be between -90 and 90.");
        }
        if (!(r.getLng() >= -180 && r.getLng() <= 180)) {
            throw new ServiceException(Kind.VALIDATION, "lng must be between -180 and 180.");
        }
        Double speed = r.getSpeedKmh();
        if (speed != null && !(speed >= 0 && !speed.isInfinite())) {
            throw new ServiceException(Kind.VALIDATION, "speedKmh must be >= 0.");
        }
        Double heading = r.getHeading();
        if (heading != null && !(heading >= 0 && heading < 360)) {
            throw new ServiceException(Kind.VALIDATION, "heading must be in [0, 360).");
        }
        if (r.getRecordedAt() != null && r.getRecordedAt().getTime() > now.getTime() + MAX_FUTURE_SKEW_MS) {
            throw new ServiceException(Kind.VALIDATION, "recordedAt is too far in the future.");
        }
    }
}
