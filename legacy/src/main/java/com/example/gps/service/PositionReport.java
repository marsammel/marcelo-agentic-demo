package com.example.gps.service;

import java.util.Date;

/** What a device sends. Optional values are null when they are missing. */
public final class PositionReport {

    private final String deviceId;
    private final double lat;
    private final double lng;
    private final Double speedKmh;
    private final Double heading;
    private final Date recordedAt;

    public PositionReport(String deviceId, double lat, double lng, Double speedKmh, Double heading, Date recordedAt) {
        this.deviceId = deviceId;
        this.lat = lat;
        this.lng = lng;
        this.speedKmh = speedKmh;
        this.heading = heading;
        this.recordedAt = recordedAt == null ? null : new Date(recordedAt.getTime());
    }

    public String getDeviceId() {
        return deviceId;
    }

    public double getLat() {
        return lat;
    }

    public double getLng() {
        return lng;
    }

    public Double getSpeedKmh() {
        return speedKmh;
    }

    public Double getHeading() {
        return heading;
    }

    public Date getRecordedAt() {
        return recordedAt == null ? null : new Date(recordedAt.getTime());
    }
}
