package me.aboulfalah.khadija.creditservice.dto;

import java.time.Instant;

public record LinkCodeDto(String code, Instant expiresAt, String instruction) { }
