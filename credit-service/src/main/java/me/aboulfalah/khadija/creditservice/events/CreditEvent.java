package me.aboulfalah.khadija.creditservice.events;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Événement publié dans Kafka (clé = référence de la demande).
 * eventId est unique : les consommateurs s'en servent pour l'idempotence.
 */
public record CreditEvent(
        String eventId,
        String eventType,
        String reference,
        String customerUsername,
        BigDecimal amount,
        Integer durationMonths,
        String channel,
        String status,
        String decisionReason,
        String decidedBy,
        Instant submittedAt,
        Instant decidedAt,
        Instant occurredAt) {

    public static final String SUBMITTED = "CREDIT_REQUEST_SUBMITTED";
    public static final String DECIDED = "CREDIT_REQUEST_DECIDED";
}
