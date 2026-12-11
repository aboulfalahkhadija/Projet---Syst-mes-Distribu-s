package me.aboulfalah.khadija.creditservice.web;

import me.aboulfalah.khadija.creditservice.dto.*;
import me.aboulfalah.khadija.creditservice.entities.Channel;
import me.aboulfalah.khadija.creditservice.entities.CreditStatus;
import me.aboulfalah.khadija.creditservice.events.CreditEventKafkaPublisher;
import me.aboulfalah.khadija.creditservice.service.CreditRequestService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/credit-requests")
public class CreditRequestController {

    private final CreditRequestService service;
    private final CreditEventKafkaPublisher publisher;

    public CreditRequestController(CreditRequestService service, CreditEventKafkaPublisher publisher) {
        this.service = service;
        this.publisher = publisher;
    }

    /** Dépôt depuis Angular par le client connecté. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CLIENT')")
    public CreditRequestDto submit(@Valid @RequestBody SubmitCreditRequest body, Authentication auth) {
        return CreditRequestDto.from(service.submit(auth.getName(), body.amount(), body.durationMonths(), Channel.ANGULAR));
    }

    /** Espace client : uniquement ses propres demandes (les deux canaux). */
    @GetMapping("/me")
    @PreAuthorize("hasRole('CLIENT')")
    public List<CreditRequestDto> mine(Authentication auth) {
        return service.findByCustomer(auth.getName()).stream().map(CreditRequestDto::from).toList();
    }

    @GetMapping("/{reference}")
    @PreAuthorize("hasAnyRole('CLIENT','CONSEILLER')")
    public CreditRequestDto one(@PathVariable String reference, Authentication auth) {
        return CreditRequestDto.from(service.getForUser(reference, auth.getName(), isAdvisor(auth)));
    }

    /** Liste conseiller avec filtres statut et période de dépôt. */
    @GetMapping
    @PreAuthorize("hasRole('CONSEILLER')")
    public List<CreditRequestDto> search(
            @RequestParam(required = false) CreditStatus status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.search(status, from, to).stream().map(CreditRequestDto::from).toList();
    }

    @PutMapping("/{reference}/decision")
    @PreAuthorize("hasRole('CONSEILLER')")
    public CreditRequestDto decide(@PathVariable String reference, @Valid @RequestBody DecisionRequest body, Authentication auth) {
        return CreditRequestDto.from(service.decide(reference, body.decision(), body.reason(), auth.getName()));
    }

    @GetMapping("/stats")
    @PreAuthorize("hasRole('CONSEILLER')")
    public CreditStats stats(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.stats(from, to);
    }

    /** Démo : republie l'événement de décision avec le même eventId (test d'idempotence). */
    @PostMapping("/{reference}/replay-decision-event")
    @PreAuthorize("hasRole('CONSEILLER')")
    public Map<String, String> replay(@PathVariable String reference) {
        var publication = service.decisionEventForReplay(reference);
        publisher.send(publication);
        return Map.of("reference", reference, "eventId", publication.event().eventId(), "topic", publication.topic());
    }

    private static boolean isAdvisor(Authentication auth) {
        return auth.getAuthorities().stream().anyMatch(a -> "ROLE_CONSEILLER".equals(a.getAuthority()));
    }
}
