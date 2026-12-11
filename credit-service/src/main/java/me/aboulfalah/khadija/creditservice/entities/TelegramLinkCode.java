package me.aboulfalah.khadija.creditservice.entities;

import jakarta.persistence.*;

import java.time.Instant;

/** Code à usage unique généré depuis une session Angular authentifiée, saisi ensuite dans Telegram. */
@Entity
@Table(name = "telegram_link_codes")
public class TelegramLinkCode {

    @Id
    @Column(length = 16)
    private String code;

    @Column(nullable = false, length = 100)
    private String customerUsername;

    @Column(nullable = false)
    private Instant expiresAt;

    private boolean used;

    public TelegramLinkCode() { }

    public TelegramLinkCode(String code, String customerUsername, Instant expiresAt) {
        this.code = code;
        this.customerUsername = customerUsername;
        this.expiresAt = expiresAt;
    }

    public boolean isValidAt(Instant now) {
        return !used && now.isBefore(expiresAt);
    }

    public String getCode() { return code; }
    public String getCustomerUsername() { return customerUsername; }
    public Instant getExpiresAt() { return expiresAt; }
    public boolean isUsed() { return used; }
    public void setUsed(boolean used) { this.used = used; }
}
