package me.aboulfalah.khadija.creditservice.dto;

import java.time.LocalDate;

/**
 * Indicateurs du tableau de bord conseiller sur une période de dépôt.
 * Le délai moyen n'est calculé que sur les demandes traitées.
 */
public record CreditStats(
        LocalDate from,
        LocalDate to,
        long total,
        long pending,
        long accepted,
        long refused,
        Long averageDecisionDelaySeconds,
        long fromAngular,
        long fromTelegram) { }
