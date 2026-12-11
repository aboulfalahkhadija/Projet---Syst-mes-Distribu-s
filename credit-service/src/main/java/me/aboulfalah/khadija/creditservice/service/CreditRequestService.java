package me.aboulfalah.khadija.creditservice.service;

import me.aboulfalah.khadija.creditservice.dto.CreditStats;
import me.aboulfalah.khadija.creditservice.entities.Channel;
import me.aboulfalah.khadija.creditservice.entities.CreditRequest;
import me.aboulfalah.khadija.creditservice.entities.CreditStatus;
import me.aboulfalah.khadija.creditservice.events.CreditEvent;
import me.aboulfalah.khadija.creditservice.events.CreditEventPublication;
import me.aboulfalah.khadija.creditservice.events.CreditTopicsProperties;
import me.aboulfalah.khadija.creditservice.repository.CreditRequestRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Règles métier des demandes de crédit, communes aux deux canaux (Angular et Telegram/MCP).
 */
@Service
@Transactional
public class CreditRequestService {

    public static final BigDecimal MIN_AMOUNT = new BigDecimal("1000");
    public static final BigDecimal MAX_AMOUNT = new BigDecimal("2000000");
    public static final int MIN_DURATION_MONTHS = 6;
    public static final int MAX_DURATION_MONTHS = 300;

    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final DateTimeFormatter REF_DATE = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final CreditRequestRepository repository;
    private final ApplicationEventPublisher events;
    private final CreditTopicsProperties topics;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public CreditRequestService(CreditRequestRepository repository, ApplicationEventPublisher events,
                                CreditTopicsProperties topics, Clock clock) {
        this.repository = repository;
        this.events = events;
        this.topics = topics;
        this.clock = clock;
    }

    /** Dépôt d'une demande pour l'identité vérifiée {@code username}, quel que soit le canal. */
    public CreditRequest submit(String username, BigDecimal amount, Integer durationMonths, Channel channel) {
        if (username == null || username.isBlank()) {
            throw new AccessDeniedException("Identité du client inconnue");
        }
        validate(amount, durationMonths);

        CreditRequest request = new CreditRequest();
        request.setReference(newReference());
        request.setCustomerUsername(username);
        request.setAmount(amount.setScale(2, RoundingMode.HALF_UP));
        request.setDurationMonths(durationMonths);
        request.setChannel(Objects.requireNonNull(channel));
        request.setStatus(CreditStatus.EN_ATTENTE);
        request.setCreatedAt(Instant.now(clock));
        request.setSubmittedEventId(UUID.randomUUID().toString());
        CreditRequest saved = repository.save(request);

        events.publishEvent(new CreditEventPublication(topics.submitted(), toEvent(saved, CreditEvent.SUBMITTED, saved.getSubmittedEventId())));
        return saved;
    }

    @Transactional(readOnly = true)
    public List<CreditRequest> findByCustomer(String username) {
        return repository.findByCustomerUsernameOrderByCreatedAtDesc(username);
    }

    /** Un client ne voit que ses propres demandes ; un conseiller voit tout. */
    @Transactional(readOnly = true)
    public CreditRequest getForUser(String reference, String username, boolean advisor) {
        CreditRequest request = getByReference(reference);
        if (!advisor && !request.getCustomerUsername().equals(username)) {
            throw new AccessDeniedException("Cette demande ne vous appartient pas");
        }
        return request;
    }

    @Transactional(readOnly = true)
    public List<CreditRequest> search(CreditStatus status, LocalDate from, LocalDate to) {
        Instant start = startOf(from);
        Instant end = endOf(to);
        return status == null
                ? repository.findByCreatedAtBetweenOrderByCreatedAtDesc(start, end)
                : repository.findByStatusAndCreatedAtBetweenOrderByCreatedAtDesc(status, start, end);
    }

    /** Décision du conseiller : définitive, motif obligatoire. */
    public CreditRequest decide(String reference, CreditStatus decision, String reason, String advisorUsername) {
        if (decision == null || decision == CreditStatus.EN_ATTENTE) {
            throw new BusinessException("La décision doit être ACCEPTEE ou REFUSEE");
        }
        if (reason == null || reason.isBlank()) {
            throw new BusinessException("Le motif de la décision est obligatoire");
        }
        CreditRequest request = getByReference(reference);
        if (request.isProcessed()) {
            throw new ConflictException("La demande " + reference + " a déjà été traitée (" + request.getStatus() + ")");
        }
        request.setStatus(decision);
        request.setDecisionReason(reason.trim());
        request.setDecidedBy(advisorUsername);
        request.setDecidedAt(Instant.now(clock));
        request.setDecisionEventId(UUID.randomUUID().toString());
        CreditRequest saved = repository.save(request);

        events.publishEvent(new CreditEventPublication(topics.decided(), toEvent(saved, CreditEvent.DECIDED, saved.getDecisionEventId())));
        return saved;
    }

    /**
     * Republie l'événement de décision existant avec le MÊME eventId.
     * Sert à démontrer l'idempotence du service de notifications.
     */
    @Transactional(readOnly = true)
    public CreditEventPublication decisionEventForReplay(String reference) {
        CreditRequest request = getByReference(reference);
        if (!request.isProcessed() || request.getDecisionEventId() == null) {
            throw new ConflictException("La demande " + reference + " n'a pas encore de décision à rejouer");
        }
        return new CreditEventPublication(topics.decided(), toEvent(request, CreditEvent.DECIDED, request.getDecisionEventId()));
    }

    @Transactional(readOnly = true)
    public CreditStats stats(LocalDate from, LocalDate to) {
        List<CreditRequest> requests = repository.findByCreatedAtBetweenOrderByCreatedAtDesc(startOf(from), endOf(to));
        long pending = requests.stream().filter(r -> r.getStatus() == CreditStatus.EN_ATTENTE).count();
        long accepted = requests.stream().filter(r -> r.getStatus() == CreditStatus.ACCEPTEE).count();
        long refused = requests.stream().filter(r -> r.getStatus() == CreditStatus.REFUSEE).count();
        Double avg = requests.stream()
                .map(CreditRequest::decisionDelay)
                .filter(Objects::nonNull)
                .mapToLong(Duration::getSeconds)
                .average()
                .stream().boxed().findFirst().orElse(null);
        long angular = requests.stream().filter(r -> r.getChannel() == Channel.ANGULAR).count();
        long telegram = requests.stream().filter(r -> r.getChannel() == Channel.TELEGRAM).count();
        return new CreditStats(from, to, requests.size(), pending, accepted, refused,
                avg == null ? null : Math.round(avg), angular, telegram);
    }

    static void validate(BigDecimal amount, Integer durationMonths) {
        if (amount == null || amount.compareTo(MIN_AMOUNT) < 0 || amount.compareTo(MAX_AMOUNT) > 0) {
            throw new BusinessException("Le montant doit être compris entre " + MIN_AMOUNT.toPlainString()
                    + " et " + MAX_AMOUNT.toPlainString() + " MAD");
        }
        if (amount.scale() > 2 && amount.stripTrailingZeros().scale() > 2) {
            throw new BusinessException("Le montant ne peut pas avoir plus de 2 décimales");
        }
        if (durationMonths == null || durationMonths < MIN_DURATION_MONTHS || durationMonths > MAX_DURATION_MONTHS) {
            throw new BusinessException("La durée doit être comprise entre " + MIN_DURATION_MONTHS
                    + " et " + MAX_DURATION_MONTHS + " mois");
        }
    }

    private CreditRequest getByReference(String reference) {
        return repository.findByReference(reference)
                .orElseThrow(() -> new NotFoundException("Demande " + reference + " introuvable"));
    }

    private String newReference() {
        String date = LocalDate.now(clock).format(REF_DATE);
        String ref;
        do {
            StringBuilder sb = new StringBuilder("CR-").append(date).append('-');
            for (int i = 0; i < 6; i++) sb.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
            ref = sb.toString();
        } while (repository.existsByReference(ref));
        return ref;
    }

    private Instant startOf(LocalDate from) {
        return from == null ? Instant.EPOCH : from.atStartOfDay(clock.getZone()).toInstant();
    }

    private Instant endOf(LocalDate to) {
        return to == null ? Instant.parse("9999-12-31T23:59:59Z") : to.plusDays(1).atStartOfDay(clock.getZone()).toInstant();
    }

    private CreditEvent toEvent(CreditRequest r, String type, String eventId) {
        return new CreditEvent(eventId, type, r.getReference(), r.getCustomerUsername(), r.getAmount(),
                r.getDurationMonths(), r.getChannel().name(), r.getStatus().name(), r.getDecisionReason(),
                r.getDecidedBy(), r.getCreatedAt(), r.getDecidedAt(), Instant.now(clock));
    }
}
