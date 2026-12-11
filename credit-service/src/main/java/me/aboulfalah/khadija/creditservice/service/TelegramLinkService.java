package me.aboulfalah.khadija.creditservice.service;

import me.aboulfalah.khadija.creditservice.entities.TelegramLink;
import me.aboulfalah.khadija.creditservice.entities.TelegramLinkCode;
import me.aboulfalah.khadija.creditservice.repository.TelegramLinkCodeRepository;
import me.aboulfalah.khadija.creditservice.repository.TelegramLinkRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * Liaison Telegram <-> identité eBankBot.
 * 1. Le client connecté dans Angular génère un code à usage unique (valide quelques minutes).
 * 2. Il l'envoie au bot : /lier CODE. Le bot appelle l'outil MCP linkTelegramAccount.
 */
@Service
@Transactional
public class TelegramLinkService {

    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final TelegramLinkRepository linkRepository;
    private final TelegramLinkCodeRepository codeRepository;
    private final Clock clock;
    private final Duration codeTtl;
    private final SecureRandom random = new SecureRandom();

    public TelegramLinkService(TelegramLinkRepository linkRepository, TelegramLinkCodeRepository codeRepository,
                               Clock clock, @Value("${telegram.link-code.ttl-minutes:10}") long ttlMinutes) {
        this.linkRepository = linkRepository;
        this.codeRepository = codeRepository;
        this.clock = clock;
        this.codeTtl = Duration.ofMinutes(ttlMinutes);
    }

    public TelegramLinkCode generateCode(String username) {
        String code;
        do {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8; i++) sb.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
            code = sb.toString();
        } while (codeRepository.existsById(code));
        return codeRepository.save(new TelegramLinkCode(code, username, Instant.now(clock).plus(codeTtl)));
    }

    public TelegramLink link(Long chatId, String rawCode) {
        if (chatId == null) throw new BusinessException("Identifiant Telegram manquant");
        String code = rawCode == null ? "" : rawCode.trim().toUpperCase();
        TelegramLinkCode linkCode = codeRepository.findById(code)
                .filter(c -> c.isValidAt(Instant.now(clock)))
                .orElseThrow(() -> new BusinessException("Code de liaison invalide ou expiré. Générez-en un nouveau dans l'espace eBankBot."));
        linkCode.setUsed(true);

        // Un compte Telegram <-> une identité eBankBot : on remplace les anciennes liaisons.
        linkRepository.findByTelegramChatId(chatId).ifPresent(linkRepository::delete);
        linkRepository.findByCustomerUsername(linkCode.getCustomerUsername()).ifPresent(linkRepository::delete);
        linkRepository.flush();
        return linkRepository.save(new TelegramLink(chatId, linkCode.getCustomerUsername(), Instant.now(clock)));
    }

    @Transactional(readOnly = true)
    public Optional<TelegramLink> findByUsername(String username) {
        return linkRepository.findByCustomerUsername(username);
    }

    /** Résout l'identité vérifiée associée à un chat Telegram. */
    @Transactional(readOnly = true)
    public String requireUsername(Long chatId) {
        return linkRepository.findByTelegramChatId(chatId)
                .map(TelegramLink::getCustomerUsername)
                .orElseThrow(() -> new BusinessException(
                        "Ce compte Telegram n'est pas encore associé à eBankBot. Connectez-vous dans l'application, "
                                + "générez un code dans « Mes demandes de crédit » puis envoyez /lier CODE."));
    }

    public void unlink(String username) {
        linkRepository.findByCustomerUsername(username).ifPresent(linkRepository::delete);
    }
}
