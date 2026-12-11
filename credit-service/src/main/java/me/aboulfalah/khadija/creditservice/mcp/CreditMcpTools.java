package me.aboulfalah.khadija.creditservice.mcp;

import me.aboulfalah.khadija.creditservice.dto.CreditRequestDto;
import me.aboulfalah.khadija.creditservice.entities.Channel;
import me.aboulfalah.khadija.creditservice.service.BusinessException;
import me.aboulfalah.khadija.creditservice.service.CreditRequestService;
import me.aboulfalah.khadija.creditservice.service.TelegramLinkService;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;

/**
 * Outils MCP appelés par le chatbot Telegram (endpoint /mcp, rôle BOT obligatoire).
 * L'identité du client n'est jamais fournie par le bot : elle est résolue côté serveur
 * à partir de la liaison Telegram créée depuis une session Angular authentifiée.
 */
@Component
public class CreditMcpTools {

    private final CreditRequestService creditService;
    private final TelegramLinkService linkService;

    public CreditMcpTools(CreditRequestService creditService, TelegramLinkService linkService) {
        this.creditService = creditService;
        this.linkService = linkService;
    }

    @McpTool(name = "linkTelegramAccount",
            description = "Associe un chat Telegram à l'identité eBankBot grâce au code généré dans l'application Angular")
    public ToolResponse<String> linkTelegramAccount(
            @McpToolParam(description = "Identifiant du chat Telegram") Long telegramChatId,
            @McpToolParam(description = "Code de liaison à usage unique") String code) {
        try {
            String username = linkService.link(telegramChatId, code).getCustomerUsername();
            return ToolResponse.ok("Compte Telegram associé au client " + username, username);
        } catch (BusinessException e) {
            return ToolResponse.error(e.getMessage());
        }
    }

    @McpTool(name = "submitCreditRequest",
            description = "Dépose une demande de crédit APRÈS confirmation explicite du client. Retourne la référence.")
    public ToolResponse<CreditRequestDto> submitCreditRequest(
            @McpToolParam(description = "Identifiant du chat Telegram associé") Long telegramChatId,
            @McpToolParam(description = "Montant demandé en MAD") BigDecimal amount,
            @McpToolParam(description = "Durée du crédit en mois") Integer durationMonths) {
        try {
            String username = linkService.requireUsername(telegramChatId);
            CreditRequestDto dto = CreditRequestDto.from(creditService.submit(username, amount, durationMonths, Channel.TELEGRAM));
            return ToolResponse.ok("Demande enregistrée", dto);
        } catch (BusinessException e) {
            return ToolResponse.error(e.getMessage());
        }
    }

    @McpTool(name = "getMyCreditRequests",
            description = "Liste les demandes de crédit du client associé à ce chat Telegram, avec leur statut")
    public ToolResponse<List<CreditRequestDto>> getMyCreditRequests(
            @McpToolParam(description = "Identifiant du chat Telegram associé") Long telegramChatId) {
        try {
            String username = linkService.requireUsername(telegramChatId);
            return ToolResponse.ok("OK", creditService.findByCustomer(username).stream().map(CreditRequestDto::from).toList());
        } catch (BusinessException e) {
            return ToolResponse.error(e.getMessage());
        }
    }
}
