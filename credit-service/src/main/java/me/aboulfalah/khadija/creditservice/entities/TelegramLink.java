package me.aboulfalah.khadija.creditservice.entities;

import jakarta.persistence.*;

import java.time.Instant;

/** Association entre un chat Telegram et l'identité eBankBot (Keycloak) d'un client. */
@Entity
@Table(name = "telegram_links")
public class TelegramLink {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private Long telegramChatId;

    @Column(nullable = false, unique = true, length = 100)
    private String customerUsername;

    @Column(nullable = false)
    private Instant linkedAt;

    public TelegramLink() { }

    public TelegramLink(Long telegramChatId, String customerUsername, Instant linkedAt) {
        this.telegramChatId = telegramChatId;
        this.customerUsername = customerUsername;
        this.linkedAt = linkedAt;
    }

    public Long getId() { return id; }
    public Long getTelegramChatId() { return telegramChatId; }
    public String getCustomerUsername() { return customerUsername; }
    public Instant getLinkedAt() { return linkedAt; }
}
