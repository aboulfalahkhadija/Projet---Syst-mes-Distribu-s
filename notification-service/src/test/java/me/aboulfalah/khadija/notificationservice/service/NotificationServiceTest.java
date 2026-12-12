package me.aboulfalah.khadija.notificationservice.service;

import me.aboulfalah.khadija.notificationservice.entities.Notification;
import me.aboulfalah.khadija.notificationservice.events.CreditEvent;
import me.aboulfalah.khadija.notificationservice.repository.NotificationRepository;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class NotificationServiceTest {

    private final Set<String> stored = new HashSet<>();
    private final NotificationRepository repository = mock(NotificationRepository.class);
    private final NotificationService service = new NotificationService(repository, Clock.systemUTC());

    NotificationServiceTest() {
        when(repository.existsByEventId(anyString())).thenAnswer(inv -> stored.contains(inv.<String>getArgument(0)));
        when(repository.saveAndFlush(any())).thenAnswer(inv -> {
            Notification n = inv.getArgument(0);
            if (!stored.add(n.getEventId())) throw new DataIntegrityViolationException("duplicate");
            return n;
        });
    }

    @Test
    void same_event_received_twice_creates_a_single_notification() {
        CreditEvent event = decided("evt-1", "ACCEPTEE");

        assertThat(service.handleDecision(event)).isTrue();
        assertThat(service.handleDecision(event)).isFalse();
        assertThat(service.handleDecision(event)).isFalse();

        verify(repository, times(1)).saveAndFlush(any());
    }

    @Test
    void unique_constraint_is_the_last_safety_net() {
        when(repository.existsByEventId("evt-2")).thenReturn(false);
        stored.add("evt-2");
        assertThat(service.handleDecision(decided("evt-2", "REFUSEE"))).isFalse();
    }

    @Test
    void submitted_events_are_ignored() {
        CreditEvent submitted = new CreditEvent("evt-3", "CREDIT_REQUEST_SUBMITTED", "CR-1", "client1",
                BigDecimal.TEN, 12, "ANGULAR", "EN_ATTENTE", null, null, Instant.now(), null, Instant.now());
        assertThat(service.handleDecision(submitted)).isFalse();
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void client_cannot_mark_someone_elses_notification() {
        Notification n = new Notification();
        n.setCustomerUsername("client1");
        when(repository.findById(1L)).thenReturn(Optional.of(n));
        assertThatThrownBy(() -> service.markAsRead(1L, "client2")).isInstanceOf(AccessDeniedException.class);
    }

    private CreditEvent decided(String id, String status) {
        return new CreditEvent(id, "CREDIT_REQUEST_DECIDED", "CR-20261201-ABCDEF", "client1",
                new BigDecimal("50000"), 24, "TELEGRAM", status, "Dossier complet", "conseiller1",
                Instant.now(), Instant.now(), Instant.now());
    }
}
