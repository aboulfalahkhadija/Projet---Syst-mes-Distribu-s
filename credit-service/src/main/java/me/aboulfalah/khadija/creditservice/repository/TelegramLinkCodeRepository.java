package me.aboulfalah.khadija.creditservice.repository;

import me.aboulfalah.khadija.creditservice.entities.TelegramLinkCode;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TelegramLinkCodeRepository extends JpaRepository<TelegramLinkCode, String> {
}
