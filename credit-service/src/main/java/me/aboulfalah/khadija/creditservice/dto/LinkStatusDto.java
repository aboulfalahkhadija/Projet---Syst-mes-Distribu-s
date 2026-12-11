package me.aboulfalah.khadija.creditservice.dto;

import java.time.Instant;

public record LinkStatusDto(boolean linked, Instant linkedAt) { }
