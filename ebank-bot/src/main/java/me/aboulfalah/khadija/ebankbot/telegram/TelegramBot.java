package me.aboulfalah.khadija.ebankbot.telegram;

import jakarta.annotation.PostConstruct;
import me.aboulfalah.khadija.ebankbot.agents.EbankAIAgent;
import me.aboulfalah.khadija.ebankbot.credit.CreditConversationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.telegram.telegrambots.bots.TelegramLongPollingBot;
import org.telegram.telegrambots.meta.TelegramBotsApi;
import org.telegram.telegrambots.meta.api.methods.ActionType;
import org.telegram.telegrambots.meta.api.methods.send.SendChatAction;
import org.telegram.telegrambots.meta.api.methods.send.SendMessage;
import org.telegram.telegrambots.meta.api.objects.Update;
import org.telegram.telegrambots.meta.exceptions.TelegramApiException;
import org.telegram.telegrambots.updatesreceivers.DefaultBotSession;

@Component
public class TelegramBot extends TelegramLongPollingBot {

    private static final Logger log = LoggerFactory.getLogger(TelegramBot.class);

    @Value("${telegram.token}")
    private String telegramBotToken;

    @Value("${telegram.bot.username:ebank_bot}")
    private String botUsername;

    private final EbankAIAgent aiAgent;
    private final CreditConversationService creditConversation;

    public TelegramBot(EbankAIAgent aiAgent, CreditConversationService creditConversation) {
        this.aiAgent = aiAgent;
        this.creditConversation = creditConversation;
    }

    @Override
    public String getBotToken() {
        return this.telegramBotToken;
    }

    @Override
    public String getBotUsername() {
        return this.botUsername;
    }

    @PostConstruct
    public void registerTelegramBot() {
        if (telegramBotToken == null || telegramBotToken.isBlank() || telegramBotToken.startsWith("YOUR_")) {
            log.warn("TELEGRAM_TOKEN non défini : le bot Telegram n'est pas démarré.");
            return;
        }
        try {
            TelegramBotsApi telegramBotsApi = new TelegramBotsApi(DefaultBotSession.class);
            telegramBotsApi.registerBot(this);
        } catch (TelegramApiException e) {
            throw new RuntimeException("Erreur lors de l'enregistrement du bot Telegram", e);
        }
    }

    @Override
    public void onUpdateReceived(Update telegramRequest) {
        try {
            if (!telegramRequest.hasMessage()) return;

            Long chatId = telegramRequest.getMessage().getChatId();
            String query = telegramRequest.getMessage().getText();

            // Si l'utilisateur a envoyé une photo accompagnée d'une légende
            if (query == null && telegramRequest.getMessage().hasPhoto()) {
                query = telegramRequest.getMessage().getCaption();
            }

            if (query == null || query.isBlank()) {
                sendTextMessage(chatId, "Veuillez poser une question par texte.");
                return;
            }

            // Déclenche l'indicateur "en train d'écrire..." sur Telegram
            sendTypingQuestion(chatId);

            // Parcours guidé de demande de crédit (liaison, dépôt avec confirmation, suivi) via MCP
            var creditReply = creditConversation.handle(chatId, query);
            if (creditReply.isPresent()) {
                sendTextMessage(chatId, creditReply.get());
                return;
            }

            // Appel de l'agent en passant chatId sous forme de conversationId
            String answer = aiAgent.chat(query, String.valueOf(chatId));

            sendTextMessage(chatId, answer);

        } catch (Exception e) {
            e.printStackTrace();
            if (telegramRequest.hasMessage()) {
                sendTextMessage(telegramRequest.getMessage().getChatId(), "Désolé, une erreur est survenue lors du traitement.");
            }
        }
    }

    private void sendTypingQuestion(Long chatId) {
        SendChatAction sendChatAction = new SendChatAction();
        sendChatAction.setChatId(chatId.toString());
        sendChatAction.setAction(ActionType.TYPING);
        try {
            execute(sendChatAction);
        } catch (TelegramApiException e) {
            e.printStackTrace();
        }
    }

    private void sendTextMessage(Long chatId, String text) {
        SendMessage sendMessage = new SendMessage();
        sendMessage.setChatId(chatId.toString());
        sendMessage.setText(text);
        try {
            execute(sendMessage);
        } catch (TelegramApiException e) {
            e.printStackTrace();
        }
    }
}