package me.aboulfalah.khadija.creditservice.events;

/** Événement applicatif interne : il est transmis à Kafka seulement après le commit en base. */
public record CreditEventPublication(String topic, CreditEvent event) { }
