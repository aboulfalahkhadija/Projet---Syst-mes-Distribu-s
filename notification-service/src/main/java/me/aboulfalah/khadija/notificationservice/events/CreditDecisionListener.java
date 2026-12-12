package me.aboulfalah.khadija.notificationservice.events;

import me.aboulfalah.khadija.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Consomme les événements de décision. L'offset n'est validé qu'après le traitement :
 * si le service est arrêté, il reprend au redémarrage là où il s'était arrêté.
 */
@Component
public class CreditDecisionListener {

    private static final Logger log = LoggerFactory.getLogger(CreditDecisionListener.class);

    private final NotificationService notificationService;
    private final JsonMapper jsonMapper;

    public CreditDecisionListener(NotificationService notificationService, JsonMapper jsonMapper) {
        this.notificationService = notificationService;
        this.jsonMapper = jsonMapper;
    }

    @KafkaListener(topics = "${credit.topics.decided:credit.requests.decided}", groupId = "notification-service")
    public void onDecision(ConsumerRecord<String, String> record) {
        CreditEvent event;
        try {
            event = jsonMapper.readValue(record.value(), CreditEvent.class);
        } catch (JacksonException e) {
            log.error("Message illisible ignoré (clé={}, offset={}) : {}", record.key(), record.offset(), e.getMessage());
            return;
        }
        boolean created = notificationService.handleDecision(event);
        log.info("Événement {} (réf. {}, partition {}, offset {}) -> {}", event.eventId(), event.reference(),
                record.partition(), record.offset(), created ? "notification créée" : "doublon ignoré");
    }
}
