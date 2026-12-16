package me.aboulfalah.khadija.creditservice.dto;

import java.time.Instant;

public record LinkStatusDto(boolean linked, Instant linkedAt, Long chatId) {
    public LinkStatusDto(boolean linked, Instant linkedAt) {
        this(linked, linkedAt, null);
    }
}
