package me.aboulfalah.khadija.ebankbot.telegram;

import me.aboulfalah.khadija.ebankbot.agents.EbankAIAgent;
import me.aboulfalah.khadija.ebankbot.credit.CreditConversationService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Endpoints REST pour la modale Telegram intégrée dans Angular :
 * exécute exactement le même parcours MCP (CreditConversationService) et agent IA (EbankAIAgent)
 * que TelegramBot, et partage l'historique en direct avec le vrai bot Telegram.
 */
@RestController
@RequestMapping("/telegram-web")
public class TelegramWebController {

    private final CreditConversationService creditConversation;
    private final EbankAIAgent aiAgent;
    private final TelegramChatHistoryService history;
    private final TelegramBot telegramBot;
    private final String botUsername;

    public TelegramWebController(CreditConversationService creditConversation,
                                 EbankAIAgent aiAgent,
                                 TelegramChatHistoryService history,
                                 TelegramBot telegramBot,
                                 @Value("${telegram.bot.username:EbankBot19}") String botUsername) {
        this.creditConversation = creditConversation;
        this.aiAgent = aiAgent;
        this.history = history;
        this.telegramBot = telegramBot;
        this.botUsername = botUsername;
    }

    public record IncomingMessage(Long chatId, String text, Boolean mirrorToTelegram) {}

    public record ReplyResponse(String reply, List<TelegramChatHistoryService.TelegramMessage> messages) {}

    @GetMapping("/info")
    public Map<String, Object> info() {
        return Map.of(
                "botUsername", botUsername,
                "telegramActive", telegramBot.isActive()
        );
    }

    @GetMapping("/messages")
    public List<TelegramChatHistoryService.TelegramMessage> messages(@RequestParam long chatId) {
        return history.getMessages(chatId);
    }

    @DeleteMapping("/messages")
    public void clear(@RequestParam long chatId) {
        history.clear(chatId);
    }

    @PostMapping("/message")
    public ReplyResponse sendMessage(@RequestBody IncomingMessage req) {
        if (req == null || req.chatId() == null || req.text() == null || req.text().isBlank()) {
            return new ReplyResponse("", List.of());
        }
        long chatId = req.chatId();
        String text = req.text().trim();

        history.record(chatId, "USER", text, "WEB");

        String reply;
        try {
            var creditReply = creditConversation.handle(chatId, text);
            reply = creditReply.orElseGet(() -> aiAgent.chat(text, String.valueOf(chatId)));
        } catch (Exception e) {
            reply = "Désolé, une erreur est survenue lors du traitement : " + e.getMessage();
        }

        history.record(chatId, "BOT", reply, "WEB");

        if (Boolean.TRUE.equals(req.mirrorToTelegram()) && chatId > 0) {
            telegramBot.mirrorToTelegram(chatId, "🌐 [Depuis eBankBot Web] " + text + "\n\n" + reply);
        }

        return new ReplyResponse(reply, history.getMessages(chatId));
    }
}
