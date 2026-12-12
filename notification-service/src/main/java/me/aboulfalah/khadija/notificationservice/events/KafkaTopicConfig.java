package me.aboulfalah.khadija.notificationservice.events;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

/**
 * Déclare aussi le topic consommé : s'il n'existe pas encore au démarrage (credit-service pas encore lancé),
 * il est créé avant l'abonnement, ce qui évite d'attendre le rafraîchissement des métadonnées Kafka.
 */
@Configuration
public class KafkaTopicConfig {

    @Bean
    NewTopic creditDecidedTopic(@Value("${credit.topics.decided:credit.requests.decided}") String topic) {
        return TopicBuilder.name(topic).partitions(3).replicas(1).build();
    }
}
