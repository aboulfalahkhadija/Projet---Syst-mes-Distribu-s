package me.aboulfalah.khadija.creditservice.dto;

import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** Corps du dépôt depuis Angular. Les bornes métier sont vérifiées dans le service (commun aux deux canaux). */
public record SubmitCreditRequest(@NotNull BigDecimal amount, @NotNull Integer durationMonths) { }
