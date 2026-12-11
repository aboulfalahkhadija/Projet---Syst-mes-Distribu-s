package me.aboulfalah.khadija.creditservice.events;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.json.JsonMapper;

/**
 * Publie les événements de crédit dans Kafka APRÈS le commit de la transaction :
 * aucun événement n'est émis pour une demande qui n'a pas été enregistrée.
 */
@Component
public class CreditEventKafkaPublisher {

    private static final Logger log = LoggerFactory.getLogger(CreditEventKafkaPublisher.class);

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final JsonMapper jsonMapper;

    public CreditEventKafkaPublisher(KafkaTemplate<String, String> kafkaTemplate, JsonMapper jsonMapper) {
        this.kafkaTemplate = kafkaTemplate;
        this.jsonMapper = jsonMapper;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCommitted(CreditEventPublication publication) {
        send(publication);
    }

    public void send(CreditEventPublication publication) {
        CreditEvent event = publication.event();
        String payload = jsonMapper.writeValueAsString(event);
        kafkaTemplate.send(publication.topic(), event.reference(), payload)
                .whenComplete((result, ex) -> {
                    if (ex != null) {
                        log.error("Échec de publication Kafka {} ({}) : {}", event.eventId(), event.eventType(), ex.getMessage());
                    } else {
                        log.info("Événement {} publié sur {} (clé={}, eventId={})",
                                event.eventType(), publication.topic(), event.reference(), event.eventId());
                    }
                });
    }
}
