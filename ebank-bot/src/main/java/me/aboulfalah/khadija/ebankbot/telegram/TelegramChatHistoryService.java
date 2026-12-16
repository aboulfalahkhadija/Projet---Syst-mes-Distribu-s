package me.aboulfalah.khadija.ebankbot.telegram;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * Historique en mémoire des échanges Telegram (téléphone + modale web),
 * indexé par chatId pour synchroniser les deux interfaces en temps réel.
 */
@Service
public class TelegramChatHistoryService {

    private static final int MAX_PER_CHAT = 100;

    public record TelegramMessage(
            String id,
            String sender,
            String text,
            String origin,
            Instant timestamp
    ) {}

    private final Map<Long, Deque<TelegramMessage>> historyByChat = new ConcurrentHashMap<>();

    public TelegramMessage record(long chatId, String sender, String text, String origin) {
        Deque<TelegramMessage> queue = historyByChat.computeIfAbsent(chatId, k -> new ConcurrentLinkedDeque<>());
        TelegramMessage msg = new TelegramMessage(
                UUID.randomUUID().toString(),
                sender,
                text == null ? "" : text,
                origin,
                Instant.now()
        );
        queue.addLast(msg);
        while (queue.size() > MAX_PER_CHAT) {
            queue.pollFirst();
        }
        return msg;
    }

    public List<TelegramMessage> getMessages(long chatId) {
        Deque<TelegramMessage> queue = historyByChat.get(chatId);
        return queue == null ? List.of() : new ArrayList<>(queue);
    }

    public void clear(long chatId) {
        historyByChat.remove(chatId);
    }
}
