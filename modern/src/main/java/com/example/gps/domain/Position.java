package com.example.gps.domain;

import java.io.Serializable;
import java.util.Date;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.NamedQueries;
import jakarta.persistence.NamedQuery;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import jakarta.persistence.Temporal;
import jakarta.persistence.TemporalType;

/** One reported position. The key grows with every report, so it also gives the order of arrival. */
@Entity
@Table(name = "GPS_POSITION")
@NamedQueries({
    @NamedQuery(name = "Position.trail",
        query = "SELECT p FROM Position p JOIN FETCH p.device WHERE p.device = :device ORDER BY p.key DESC"),
    @NamedQuery(name = "Position.keys",
        query = "SELECT p.key FROM Position p WHERE p.device = :device ORDER BY p.key DESC"),
    // Oldest key first, so the first report wins when two have the same time.
    @NamedQuery(name = "Position.latest",
        query = "SELECT p FROM Position p JOIN FETCH p.device WHERE p.recordedAt = "
            + "(SELECT MAX(q.recordedAt) FROM Position q WHERE q.device = p.device) ORDER BY p.key"),
    @NamedQuery(name = "Position.trim",
        query = "DELETE FROM Position p WHERE p.device = :device AND p.key <= :key"),
    @NamedQuery(name = "Position.deleteByDevice",
        query = "DELETE FROM Position p WHERE p.device = :device")
})
public class Position implements Serializable {

    private static final long serialVersionUID = 1L;

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "positionSeq")
    @SequenceGenerator(name = "positionSeq", sequenceName = "GPS_POSITION_SEQ", allocationSize = 1)
    @Column(name = "POSITION_KEY")
    private Long key;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "DEVICE_KEY", nullable = false, updatable = false)
    private Device device;

    @Column(name = "LAT", nullable = false)
    private double lat;

    @Column(name = "LNG", nullable = false)
    private double lng;

    @Column(name = "SPEED_KMH")
    private Double speedKmh;

    @Column(name = "HEADING")
    private Double heading;

    @Temporal(TemporalType.TIMESTAMP)
    @Column(name = "RECORDED_AT", nullable = false)
    private Date recordedAt;

    @Temporal(TemporalType.TIMESTAMP)
    @Column(name = "RECEIVED_AT", nullable = false)
    private Date receivedAt;

    protected Position() {
    }

    public Position(Device device, double lat, double lng, Double speedKmh, Double heading,
                    Date recordedAt, Date receivedAt) {
        this.device = device;
        this.lat = lat;
        this.lng = lng;
        this.speedKmh = speedKmh;
        this.heading = heading;
        this.recordedAt = new Date(recordedAt.getTime());
        this.receivedAt = new Date(receivedAt.getTime());
    }

    public Long getKey() {
        return key;
    }

    public Device getDevice() {
        return device;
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
        return new Date(recordedAt.getTime());
    }

    public Date getReceivedAt() {
        return new Date(receivedAt.getTime());
    }
}
