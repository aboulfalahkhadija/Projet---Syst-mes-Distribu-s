package me.aboulfalah.khadija.ebankbot.credit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class CreditConversationServiceTest {

    private static final long CHAT = 42L;
    private CreditGateway gateway;
    private MutableClock clock;
    private CreditConversationService service;

    @BeforeEach
    void setUp() {
        gateway = mock(CreditGateway.class);
        clock = new MutableClock(Instant.parse("2026-12-10T10:00:00Z"));
        service = new CreditConversationService(gateway, clock);
        var data = JsonMapper.builder().build().createObjectNode().put("reference", "CR-20261210-ABC234");
        when(gateway.submitCreditRequest(anyLong(), any(), anyInt())).thenReturn(GatewayResult.ok("ok", data));
    }

    @Test
    void full_flow_submits_once_after_explicit_confirmation() {
        assertThat(service.handle(CHAT, "/credit")).get().asString().contains("montant");
        assertThat(service.handle(CHAT, "50 000 MAD")).get().asString().contains("durée");
        assertThat(service.handle(CHAT, "2 ans")).get().asString().contains("50 000").contains("24 mois").contains("OUI");
        verifyNoInteractions(gateway);

        assertThat(service.handle(CHAT, "peut-être")).get().asString().contains("Confirmation explicite");
        verifyNoInteractions(gateway);

        assertThat(service.handle(CHAT, "OUI")).get().asString().contains("CR-20261210-ABC234");
        verify(gateway, times(1)).submitCreditRequest(CHAT, new BigDecimal("50000.00"), 24);
    }

    @Test
    void cancelled_exchange_creates_no_request() {
        service.handle(CHAT, "Je veux faire une demande de crédit");
        service.handle(CHAT, "30000");
        service.handle(CHAT, "12");
        assertThat(service.handle(CHAT, "NON")).get().asString().contains("Aucune demande");
        verify(gateway, never()).submitCreditRequest(anyLong(), any(), anyInt());
        assertThat(service.pendingDrafts()).isZero();
    }

    @Test
    void abandoned_exchange_expires_without_creating_a_request() {
        service.handle(CHAT, "/credit");
        service.handle(CHAT, "30000");
        service.handle(CHAT, "12");
        clock.advance(Duration.ofMinutes(20));
        // "oui" après expiration n'est plus une confirmation : il part vers l'agent IA
        assertThat(service.handle(CHAT, "oui")).isEmpty();
        verify(gateway, never()).submitCreditRequest(anyLong(), any(), anyInt());
    }

    @Test
    void invalid_inputs_are_asked_again() {
        service.handle(CHAT, "/credit");
        assertThat(service.handle(CHAT, "10")).get().asString().contains("Montant invalide");
        service.handle(CHAT, "20000");
        assertThat(service.handle(CHAT, "1000 mois")).get().asString().contains("Durée invalide");
    }

    @Test
    void unrelated_messages_go_to_the_ai_agent() {
        assertThat(service.handle(CHAT, "Quels sont mes comptes ?")).isEmpty();
        assertThat(service.handle(CHAT, "créditer 12345678-1234-1234-1234-123456789012 de 100")).isEmpty();
    }

    @Test
    void parsing_helpers() {
        assertThat(CreditConversationService.parseAmount("50.000")).isEqualByComparingTo("50000");
        assertThat(CreditConversationService.parseAmount("75k")).isEqualByComparingTo("75000");
        assertThat(CreditConversationService.parseAmount("12500,50 dh")).isEqualByComparingTo("12500.50");
        assertThat(CreditConversationService.parseMonths("5 ans")).isEqualTo(60);
        assertThat(CreditConversationService.parseMonths("36")).isEqualTo(36);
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
