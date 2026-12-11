package me.aboulfalah.khadija.creditservice.dto;

import me.aboulfalah.khadija.creditservice.entities.CreditStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record DecisionRequest(@NotNull CreditStatus decision, @NotBlank @Size(max = 500) String reason) { }
