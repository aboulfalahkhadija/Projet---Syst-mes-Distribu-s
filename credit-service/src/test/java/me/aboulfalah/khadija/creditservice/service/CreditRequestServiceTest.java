package me.aboulfalah.khadija.creditservice.service;

import me.aboulfalah.khadija.creditservice.entities.Channel;
import me.aboulfalah.khadija.creditservice.entities.CreditRequest;
import me.aboulfalah.khadija.creditservice.entities.CreditStatus;
import me.aboulfalah.khadija.creditservice.events.CreditEvent;
import me.aboulfalah.khadija.creditservice.events.CreditEventPublication;
import me.aboulfalah.khadija.creditservice.events.CreditTopicsProperties;
import me.aboulfalah.khadija.creditservice.repository.CreditRequestRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class CreditRequestServiceTest {

    private CreditRequestRepository repository;
    private ApplicationEventPublisher events;
    private MutableClock clock;
    private CreditRequestService service;

    @BeforeEach
    void setUp() {
        repository = mock(CreditRequestRepository.class);
        events = mock(ApplicationEventPublisher.class);
        clock = new MutableClock(Instant.parse("2026-12-01T09:00:00Z"));
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new CreditRequestService(repository, events,
                new CreditTopicsProperties("credit.requests.submitted", "credit.requests.decided"), clock);
    }

    @Test
    void submit_creates_pending_request_with_reference_and_publishes_event() {
        CreditRequest r = service.submit("client1", new BigDecimal("50000"), 24, Channel.TELEGRAM);

        assertThat(r.getStatus()).isEqualTo(CreditStatus.EN_ATTENTE);
        assertThat(r.getReference()).matches("CR-20261201-[A-Z0-9]{6}");
        assertThat(r.getCustomerUsername()).isEqualTo("client1");
        assertThat(r.getChannel()).isEqualTo(Channel.TELEGRAM);

        ArgumentCaptor<CreditEventPublication> captor = ArgumentCaptor.forClass(CreditEventPublication.class);
        verify(events).publishEvent(captor.capture());
        assertThat(captor.getValue().topic()).isEqualTo("credit.requests.submitted");
        assertThat(captor.getValue().event().eventType()).isEqualTo(CreditEvent.SUBMITTED);
        assertThat(captor.getValue().event().reference()).isEqualTo(r.getReference());
    }

    @Test
    void submit_rejects_invalid_amount_or_duration_without_saving() {
        assertThatThrownBy(() -> service.submit("client1", new BigDecimal("10"), 24, Channel.ANGULAR))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.submit("client1", new BigDecimal("50000"), 1, Channel.ANGULAR))
                .isInstanceOf(BusinessException.class);
        verify(repository, never()).save(any());
        verifyNoInteractions(events);
    }

    @Test
    void client_cannot_read_another_clients_request() {
        CreditRequest r = pending("CR-1", "client1");
        when(repository.findByReference("CR-1")).thenReturn(Optional.of(r));

        assertThat(service.getForUser("CR-1", "client1", false)).isSameAs(r);
        assertThat(service.getForUser("CR-1", "conseiller1", true)).isSameAs(r);
        assertThatThrownBy(() -> service.getForUser("CR-1", "client2", false))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void decision_requires_reason_and_is_final() {
        CreditRequest r = pending("CR-1", "client1");
        when(repository.findByReference("CR-1")).thenReturn(Optional.of(r));

        assertThatThrownBy(() -> service.decide("CR-1", CreditStatus.ACCEPTEE, " ", "conseiller1"))
                .isInstanceOf(BusinessException.class);

        clock.advance(Duration.ofHours(2));
        service.decide("CR-1", CreditStatus.REFUSEE, "Taux d'endettement trop élevé", "conseiller1");
        assertThat(r.getStatus()).isEqualTo(CreditStatus.REFUSEE);
        assertThat(r.getDecisionReason()).isEqualTo("Taux d'endettement trop élevé");
        assertThat(r.getDecisionEventId()).isNotNull();

        assertThatThrownBy(() -> service.decide("CR-1", CreditStatus.ACCEPTEE, "Changement d'avis", "conseiller1"))
                .isInstanceOf(ConflictException.class);
        assertThat(r.getStatus()).isEqualTo(CreditStatus.REFUSEE);
    }

    @Test
    void replay_reuses_the_same_event_id() {
        CreditRequest r = pending("CR-1", "client1");
        when(repository.findByReference("CR-1")).thenReturn(Optional.of(r));
        service.decide("CR-1", CreditStatus.ACCEPTEE, "Dossier complet", "conseiller1");

        assertThat(service.decisionEventForReplay("CR-1").event().eventId()).isEqualTo(r.getDecisionEventId());
        assertThat(service.decisionEventForReplay("CR-1").event().eventId()).isEqualTo(r.getDecisionEventId());
    }

    @Test
    void stats_count_statuses_and_average_delay_of_processed_requests_only() {
        CreditRequest p = pending("A", "client1");
        CreditRequest acc = pending("B", "client1");
        acc.setStatus(CreditStatus.ACCEPTEE);
        acc.setDecidedAt(acc.getCreatedAt().plus(Duration.ofHours(1)));
        CreditRequest ref = pending("C", "client2");
        ref.setChannel(Channel.TELEGRAM);
        ref.setStatus(CreditStatus.REFUSEE);
        ref.setDecidedAt(ref.getCreatedAt().plus(Duration.ofHours(3)));
        when(repository.findByCreatedAtBetweenOrderByCreatedAtDesc(any(), any())).thenReturn(List.of(p, acc, ref));

        var stats = service.stats(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31));

        assertThat(stats.total()).isEqualTo(3);
        assertThat(stats.pending()).isEqualTo(1);
        assertThat(stats.accepted()).isEqualTo(1);
        assertThat(stats.refused()).isEqualTo(1);
        assertThat(stats.averageDecisionDelaySeconds()).isEqualTo(2 * 3600);
        assertThat(stats.fromAngular()).isEqualTo(2);
        assertThat(stats.fromTelegram()).isEqualTo(1);
    }

    private CreditRequest pending(String ref, String user) {
        CreditRequest r = new CreditRequest();
        r.setReference(ref);
        r.setCustomerUsername(user);
        r.setAmount(new BigDecimal("10000.00"));
        r.setDurationMonths(12);
        r.setChannel(Channel.ANGULAR);
        r.setStatus(CreditStatus.EN_ATTENTE);
        r.setCreatedAt(Instant.now(clock));
        return r;
    }

    static class MutableClock extends Clock {
        private Instant now;
        MutableClock(Instant now) { this.now = now; }
        void advance(Duration d) { now = now.plus(d); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
