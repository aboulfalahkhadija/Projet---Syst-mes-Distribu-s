package me.aboulfalah.khadija.notificationservice.events;

import java.math.BigDecimal;
import java.time.Instant;

/** Copie du contrat d'événement publié par credit-service. */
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
        Instant occurredAt) { }
