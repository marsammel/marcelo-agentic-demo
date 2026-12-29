package com.example.gps.service;

import com.example.gps.domain.Device;
import com.example.gps.service.ServiceException.Kind;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import javax.persistence.PersistenceException;

@Stateless
public class DeviceService {

    private static final int MAX_NAME_LENGTH = 60;
    private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");
    private static final Pattern IMEI = Pattern.compile("[0-9]{15}");

    @PersistenceContext(unitName = "gps")
    private EntityManager em;

    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public List<Device> list() {
        return em.createNamedQuery("Device.all", Device.class).getResultList();
    }

    @TransactionAttribute(TransactionAttributeType.SUPPORTS)
    public Device get(String id) throws ServiceException {
        List<Device> found = em.createNamedQuery("Device.byId", Device.class).setParameter("id", id).getResultList();
        if (found.isEmpty()) {
            throw ServiceException.deviceNotFound(id);
        }
        return found.get(0);
    }

    /**
     * Finds a device and locks it until the transaction ends. Everything that changes a device or its positions starts here,
     * so those changes happen one at a time. Whoever needs several devices must lock them in id order, or two requests can deadlock.
     */
    private Device lock(String id) throws ServiceException {
        List<Device> found = em.createNamedQuery("Device.byId", Device.class)
            .setParameter("id", id)
            .setLockMode(LockModeType.PESSIMISTIC_WRITE)
            .getResultList();
        if (found.isEmpty()) {
            throw ServiceException.deviceNotFound(id);
        }
        return found.get(0);
    }

    public Device create(String name, String color, String imei) throws ServiceException {
        validate(name, color, imei);
        Device device = new Device(UUID.randomUUID().toString(), new Date());
        apply(device, name, color, imei);
        em.persist(device);
        flush(device);
        return device;
    }

    public Device update(String id, String name, String color, String imei) throws ServiceException {
        validate(name, color, imei);
        Device device = lock(id);
        apply(device, name, color, imei);
        flush(device);
        return device;
    }

    public void delete(String id) throws ServiceException {
        Device device = lock(id);
        em.createNamedQuery("Position.deleteByDevice").setParameter("device", device).executeUpdate();
        em.remove(device);
    }

    /** The unique constraint decides, so two simultaneous requests cannot register the same IMEI. */
    private void flush(Device device) throws ServiceException {
        try {
            em.flush();
        } catch (PersistenceException e) {
            if (isDuplicateImei(e)) {
                throw new ServiceException(Kind.CONFLICT, "IMEI " + device.getImei() + " is already registered.");
            }
            throw e;
        }
    }

    private static boolean isDuplicateImei(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t.getMessage() != null && t.getMessage().toUpperCase(Locale.ROOT).contains("UQ_DEVICE_IMEI")) {
                return true;
            }
        }
        return false;
    }

    private static void apply(Device device, String name, String color, String imei) {
        device.setName(name.trim());
        device.setColor(color.toLowerCase(Locale.ROOT));
        device.setImei(normalizeImei(imei));
    }

    private static void validate(String name, String color, String imei) throws ServiceException {
        if (name == null || name.trim().isEmpty() || name.trim().length() > MAX_NAME_LENGTH) {
            throw new ServiceException(Kind.VALIDATION,
                "Name is required and must be at most " + MAX_NAME_LENGTH + " characters.");
        }
        if (color == null || !COLOR.matcher(color).matches()) {
            throw new ServiceException(Kind.VALIDATION, "Color must be a hex value like #1e88e5.");
        }
        String normalized = normalizeImei(imei);
        if (normalized != null && !IMEI.matcher(normalized).matches()) {
            throw new ServiceException(Kind.VALIDATION, "IMEI must be exactly 15 digits.");
        }
    }

    private static String normalizeImei(String imei) {
        return imei == null || imei.trim().isEmpty() ? null : imei.trim();
    }
}
