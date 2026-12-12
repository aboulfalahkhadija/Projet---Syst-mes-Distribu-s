package me.aboulfalah.khadija.ebankbot.credit;

import java.math.BigDecimal;

/** Accès au microservice de crédit (implémenté via MCP). */
public interface CreditGateway {
    GatewayResult linkTelegramAccount(long chatId, String code);
    GatewayResult submitCreditRequest(long chatId, BigDecimal amount, int durationMonths);
    GatewayResult getMyCreditRequests(long chatId);
}
