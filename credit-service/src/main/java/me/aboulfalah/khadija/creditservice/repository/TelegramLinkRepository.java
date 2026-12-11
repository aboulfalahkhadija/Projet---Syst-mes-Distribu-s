package me.aboulfalah.khadija.creditservice.repository;

import me.aboulfalah.khadija.creditservice.entities.TelegramLink;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface TelegramLinkRepository extends JpaRepository<TelegramLink, Long> {
    Optional<TelegramLink> findByTelegramChatId(Long telegramChatId);
    Optional<TelegramLink> findByCustomerUsername(String customerUsername);
}
