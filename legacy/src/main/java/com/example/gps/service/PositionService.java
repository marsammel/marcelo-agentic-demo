package com.example.gps.service;

import com.example.gps.domain.Device;
import com.example.gps.domain.Position;
import com.example.gps.service.ServiceException.Kind;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;

@Stateless
public class PositionService {

    public static final int MAX_BATCH_SIZE = 100;
    private static final int HISTORY_SIZE = 200;
    private static final long MAX_FUTURE_SKEW_MS = 5 * 60 * 1000L;

    @PersistenceContext(unitName = "gps")
    private EntityManager em;

    @EJB
    private DeviceService devices;

    /**
     * Stores the valid reports and returns one entry per report, in order: null if it was stored, otherwise the reason.
     * One bad report never rejects the others, but the good ones are stored together or not at all.
     */
    public List<ServiceException> ingest(List<PositionReport> reports) {
        Date now = new Date();
        List<ServiceException> results = new ArrayList<ServiceException>(reports.size());
        Set<Device> touched = new LinkedHashSet<Device>();
        for (PositionReport report : reports) {
            try {
                validate(report, now);
                Device device = find(report.getDeviceId());
                Date recordedAt = report.getRecordedAt() == null ? now : report.getRecordedAt();
                em.persist(new Position(device, report.getLat(), report.getLng(),
                    report.getSpeedKmh(), report.getHeading(), recordedAt, now));
                touched.add(device);
                results.add(null);
            } catch (ServiceException e) {
                results.add(e);
            }
        }
        for (Device device : touched) {
            trimHistory(device);
        }
        return results;
    }

    /** The newest position of each device by recorded time, sorted by device name. */
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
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
    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public List<Position> trail(String deviceId, int limit) throws ServiceException {
        if (limit < 1 || limit > HISTORY_SIZE) {
            throw new ServiceException(Kind.VALIDATION, "limit must be between 1 and " + HISTORY_SIZE + ".");
        }
        return em.createNamedQuery("Position.trail", Position.class)
            .setParameter("device", devices.get(deviceId))
            .setMaxResults(limit)
            .getResultList();
    }

    /** Takes a shared lock, so the device cannot be deleted while its positions are being stored. */
    private Device find(String deviceId) throws ServiceException {
        List<Device> found = em.createNamedQuery("Device.byId", Device.class)
            .setParameter("id", deviceId)
            .setLockMode(LockModeType.PESSIMISTIC_READ)
            .getResultList();
        if (found.isEmpty()) {
            throw ServiceException.deviceNotFound(deviceId);
        }
        return found.get(0);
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
