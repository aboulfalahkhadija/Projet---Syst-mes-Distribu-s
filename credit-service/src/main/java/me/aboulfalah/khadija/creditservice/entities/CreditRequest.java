package me.aboulfalah.khadija.creditservice.entities;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;

@Entity
@Table(name = "credit_requests", indexes = {
        @Index(name = "idx_credit_customer", columnList = "customerUsername"),
        @Index(name = "idx_credit_created", columnList = "createdAt")
})
public class CreditRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 32)
    private String reference;

    /** Identité vérifiée du client (preferred_username Keycloak). */
    @Column(nullable = false, length = 100)
    private String customerUsername;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    @Column(nullable = false)
    private Integer durationMonths;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Channel channel;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private CreditStatus status;

    @Column(length = 500)
    private String decisionReason;

    @Column(length = 100)
    private String decidedBy;

    @Column(nullable = false)
    private Instant createdAt;

    private Instant decidedAt;

    /** Identifiants uniques des événements Kafka publiés (permet un rejeu à l'identique). */
    @Column(length = 36)
    private String submittedEventId;

    @Column(length = 36)
    private String decisionEventId;

    /** Verrou optimiste : deux conseillers ne peuvent pas traiter la même demande en même temps. */
    @Version
    private Long version;

    public boolean isProcessed() {
        return status != CreditStatus.EN_ATTENTE;
    }

    public Duration decisionDelay() {
        return (createdAt == null || decidedAt == null) ? null : Duration.between(createdAt, decidedAt);
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getReference() { return reference; }
    public void setReference(String reference) { this.reference = reference; }
    public String getCustomerUsername() { return customerUsername; }
    public void setCustomerUsername(String customerUsername) { this.customerUsername = customerUsername; }
    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal amount) { this.amount = amount; }
    public Integer getDurationMonths() { return durationMonths; }
    public void setDurationMonths(Integer durationMonths) { this.durationMonths = durationMonths; }
    public Channel getChannel() { return channel; }
    public void setChannel(Channel channel) { this.channel = channel; }
    public CreditStatus getStatus() { return status; }
    public void setStatus(CreditStatus status) { this.status = status; }
    public String getDecisionReason() { return decisionReason; }
    public void setDecisionReason(String decisionReason) { this.decisionReason = decisionReason; }
    public String getDecidedBy() { return decidedBy; }
    public void setDecidedBy(String decidedBy) { this.decidedBy = decidedBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getDecidedAt() { return decidedAt; }
    public void setDecidedAt(Instant decidedAt) { this.decidedAt = decidedAt; }
    public String getSubmittedEventId() { return submittedEventId; }
    public void setSubmittedEventId(String submittedEventId) { this.submittedEventId = submittedEventId; }
    public String getDecisionEventId() { return decisionEventId; }
    public void setDecisionEventId(String decisionEventId) { this.decisionEventId = decisionEventId; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
}
