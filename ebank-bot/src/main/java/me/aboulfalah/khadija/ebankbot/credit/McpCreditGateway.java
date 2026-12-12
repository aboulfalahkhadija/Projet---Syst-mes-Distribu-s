package me.aboulfalah.khadija.ebankbot.credit;

import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.spec.McpSchema;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.net.URI;
import java.time.Duration;
import java.util.Map;

/**
 * Client MCP dédié au service de crédit.
 * Volontairement séparé des outils exposés au LLM : le modèle ne peut PAS déposer une demande
 * de lui-même, seul le parcours guidé (récapitulatif + confirmation explicite) appelle submitCreditRequest.
 */
@Component
public class McpCreditGateway implements CreditGateway, DisposableBean {

    private static final Logger log = LoggerFactory.getLogger(McpCreditGateway.class);

    private final String mcpUrl;
    private final BotAccessTokenProvider tokenProvider;
    private final JsonMapper json = JsonMapper.builder().build();
    private McpSyncClient client;

    public McpCreditGateway(@Value("${ebank.credit.mcp-url:http://localhost:8059/mcp}") String mcpUrl,
                            BotAccessTokenProvider tokenProvider) {
        this.mcpUrl = mcpUrl;
        this.tokenProvider = tokenProvider;
    }

    @Override
    public GatewayResult linkTelegramAccount(long chatId, String code) {
        return call("linkTelegramAccount", Map.of("telegramChatId", chatId, "code", code));
    }

    @Override
    public GatewayResult submitCreditRequest(long chatId, BigDecimal amount, int durationMonths) {
        return call("submitCreditRequest", Map.of("telegramChatId", chatId, "amount", amount, "durationMonths", durationMonths));
    }

    @Override
    public GatewayResult getMyCreditRequests(long chatId) {
        return call("getMyCreditRequests", Map.of("telegramChatId", chatId));
    }

    private GatewayResult call(String tool, Map<String, Object> args) {
        try {
            McpSchema.CallToolResult result = client().callTool(new McpSchema.CallToolRequest(tool, args));
            JsonNode node = payload(result);
            if (Boolean.TRUE.equals(result.isError())) {
                return GatewayResult.error(node != null && node.isString() ? node.asString() : "Erreur du service de crédit");
            }
            if (node == null || !node.isObject()) {
                return GatewayResult.error("Réponse inattendue du service de crédit");
            }
            return node.path("success").asBoolean(false)
                    ? GatewayResult.ok(node.path("message").asString(""), node.get("data"))
                    : GatewayResult.error(node.path("message").asString("Erreur"));
        } catch (Exception e) {
            log.error("Appel MCP {} impossible ({}) : {}", tool, mcpUrl, e.getMessage());
            reset();
            return GatewayResult.serviceUnavailable();
        }
    }

    private JsonNode payload(McpSchema.CallToolResult result) {
        if (result.structuredContent() != null) {
            return json.valueToTree(result.structuredContent());
        }
        return result.content().stream()
                .filter(McpSchema.TextContent.class::isInstance)
                .map(c -> ((McpSchema.TextContent) c).text())
                .findFirst()
                .map(text -> {
                    try {
                        return json.readTree(text);
                    } catch (Exception notJson) {
                        return json.getNodeFactory().stringNode(text);
                    }
                })
                .orElse(null);
    }

    private synchronized McpSyncClient client() {
        if (client == null) {
            URI uri = URI.create(mcpUrl);
            HttpClientStreamableHttpTransport transport = HttpClientStreamableHttpTransport
                    .builder(uri.getScheme() + "://" + uri.getAuthority())
                    .endpoint(uri.getPath())
                    .httpRequestCustomizer((builder, method, target, body, context) ->
                            builder.header("Authorization", "Bearer " + tokenProvider.getToken()))
                    .build();
            McpSyncClient c = McpClient.sync(transport)
                    .requestTimeout(Duration.ofSeconds(20))
                    .clientInfo(new McpSchema.Implementation("ebank-telegram-bot", "1.0.0"))
                    .build();
            c.initialize();
            client = c;
        }
        return client;
    }

    private synchronized void reset() {
        if (client != null) {
            try { client.close(); } catch (Exception ignored) { }
            client = null;
        }
    }

    @Override
    public void destroy() {
        reset();
    }
}
