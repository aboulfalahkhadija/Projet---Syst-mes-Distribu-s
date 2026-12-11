package me.aboulfalah.khadija.creditservice.events;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "credit.topics")
public record CreditTopicsProperties(String submitted, String decided) {
    public CreditTopicsProperties {
        if (submitted == null) submitted = "credit.requests.submitted";
        if (decided == null) decided = "credit.requests.decided";
    }
}
