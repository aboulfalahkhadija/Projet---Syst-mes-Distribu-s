package me.aboulfalah.khadija.creditservice.dto;

import me.aboulfalah.khadija.creditservice.entities.CreditRequest;

import java.math.BigDecimal;
import java.time.Instant;

public record CreditRequestDto(
        String reference,
        String customerUsername,
        BigDecimal amount,
        Integer durationMonths,
        String channel,
        String status,
        String decisionReason,
        String decidedBy,
        Instant createdAt,
        Instant decidedAt) {

    public static CreditRequestDto from(CreditRequest r) {
        return new CreditRequestDto(r.getReference(), r.getCustomerUsername(), r.getAmount(), r.getDurationMonths(),
                r.getChannel().name(), r.getStatus().name(), r.getDecisionReason(), r.getDecidedBy(),
                r.getCreatedAt(), r.getDecidedAt());
    }
}
