package me.aboulfalah.khadija.notificationservice.service;

import me.aboulfalah.khadija.notificationservice.entities.Notification;
import me.aboulfalah.khadija.notificationservice.events.CreditEvent;
import me.aboulfalah.khadija.notificationservice.repository.NotificationRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;

@Service
public class NotificationService {

    private final NotificationRepository repository;
    private final Clock clock;

    public NotificationService(NotificationRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    /**
     * Traitement idempotent : un même eventId ne produit qu'une seule notification,
     * même si l'événement est reçu plusieurs fois (rejeu, redémarrage, re-livraison Kafka).
     * Double garde : vérification applicative + contrainte d'unicité en base.
     *
     * @return true si une notification a été créée, false si l'événement était déjà traité
     */
    public boolean handleDecision(CreditEvent event) {
        if (event == null || event.eventId() == null || !"CREDIT_REQUEST_DECIDED".equals(event.eventType())) {
            return false;
        }
        if (repository.existsByEventId(event.eventId())) {
            return false;
        }
        boolean accepted = "ACCEPTEE".equals(event.status());
        Notification n = new Notification();
        n.setEventId(event.eventId());
        n.setCustomerUsername(event.customerUsername());
        n.setReference(event.reference());
        n.setDecision(event.status());
        n.setTitle(accepted ? "Demande de crédit acceptée" : "Demande de crédit refusée");
        n.setMessage("Votre demande " + event.reference() + " de " + format(event.amount()) + " MAD sur "
                + event.durationMonths() + " mois a été " + (accepted ? "acceptée" : "refusée")
                + ". Motif : " + event.decisionReason());
        n.setCreatedAt(Instant.now(clock));
        try {
            repository.saveAndFlush(n);
            return true;
        } catch (DataIntegrityViolationException duplicate) {
            return false; // traité en parallèle par une autre instance
        }
    }

    public List<Notification> findMine(String username) {
        return repository.findByCustomerUsernameOrderByCreatedAtDesc(username);
    }

    public long unreadCount(String username) {
        return repository.countByCustomerUsernameAndReadAtIsNull(username);
    }

    public Notification markAsRead(Long id, String username) {
        Notification n = repository.findById(id).orElseThrow(() -> new AccessDeniedException("Notification introuvable"));
        if (!n.getCustomerUsername().equals(username)) {
            throw new AccessDeniedException("Cette notification ne vous appartient pas");
        }
        if (n.getReadAt() == null) {
            n.setReadAt(Instant.now(clock));
            repository.save(n);
        }
        return n;
    }

    private static String format(BigDecimal amount) {
        return amount == null ? "?" : NumberFormat.getNumberInstance(Locale.FRANCE).format(amount);
    }
}
