package me.aboulfalah.khadija.creditservice.events;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

@Configuration
public class KafkaConfig {

    @Bean
    NewTopic creditSubmittedTopic(CreditTopicsProperties topics) {
        return TopicBuilder.name(topics.submitted()).partitions(3).replicas(1).build();
    }

    @Bean
    NewTopic creditDecidedTopic(CreditTopicsProperties topics) {
        return TopicBuilder.name(topics.decided()).partitions(3).replicas(1).build();
    }
}
