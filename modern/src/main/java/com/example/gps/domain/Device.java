package com.example.gps.domain;

import java.io.Serializable;
import java.util.Date;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.NamedQueries;
import jakarta.persistence.NamedQuery;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import jakarta.persistence.Temporal;
import jakarta.persistence.TemporalType;

/** A tracked vehicle. The numeric key is internal; clients only see the public id. */
@Entity
@Table(name = "DEVICE")
@NamedQueries({
    @NamedQuery(name = "Device.all", query = "SELECT d FROM Device d ORDER BY d.key"),
    @NamedQuery(name = "Device.byId", query = "SELECT d FROM Device d WHERE d.id = :id")
})
public class Device implements Serializable {

    private static final long serialVersionUID = 1L;

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "deviceSeq")
    @SequenceGenerator(name = "deviceSeq", sequenceName = "DEVICE_SEQ", allocationSize = 1)
    @Column(name = "DEVICE_KEY")
    private Long key;

    @Column(name = "PUBLIC_ID", nullable = false, updatable = false, length = 36)
    private String id;

    @Column(name = "NAME", nullable = false, length = 60)
    private String name;

    @Column(name = "IMEI", length = 15)
    private String imei;

    @Column(name = "COLOR", nullable = false, length = 7)
    private String color;

    @Temporal(TemporalType.TIMESTAMP)
    @Column(name = "CREATED_AT", nullable = false, updatable = false)
    private Date createdAt;

    protected Device() {
    }

    public Device(String id, Date createdAt) {
        this.id = id;
        this.createdAt = new Date(createdAt.getTime());
    }

    public Long getKey() {
        return key;
    }

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getImei() {
        return imei;
    }

    public void setImei(String imei) {
        this.imei = imei;
    }

    public String getColor() {
        return color;
    }

    public void setColor(String color) {
        this.color = color;
    }

    public Date getCreatedAt() {
        return new Date(createdAt.getTime());
    }
}
