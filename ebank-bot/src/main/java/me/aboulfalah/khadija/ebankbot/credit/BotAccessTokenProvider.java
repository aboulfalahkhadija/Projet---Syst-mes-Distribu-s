package me.aboulfalah.khadija.ebankbot.credit;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.Map;

/**
 * Jeton OAuth2 du chatbot (flux client_credentials Keycloak, client "ebank-bot", rôle BOT).
 * Le jeton est mis en cache jusqu'à 30 s avant son expiration.
 */
@Component
public class BotAccessTokenProvider {

    private final RestClient restClient = RestClient.create();
    private final String tokenUri;
    private final String clientId;
    private final String clientSecret;

    private String token;
    private Instant expiresAt = Instant.EPOCH;

    public BotAccessTokenProvider(@Value("${ebank.keycloak.token-uri}") String tokenUri,
                                  @Value("${ebank.keycloak.client-id}") String clientId,
                                  @Value("${ebank.keycloak.client-secret}") String clientSecret) {
        this.tokenUri = tokenUri;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
    }

    public synchronized String getToken() {
        if (token == null || Instant.now().isAfter(expiresAt.minusSeconds(30))) {
            MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
            form.add("grant_type", "client_credentials");
            form.add("client_id", clientId);
            form.add("client_secret", clientSecret);
            Map<?, ?> response = restClient.post().uri(tokenUri)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(Map.class);
            if (response == null || response.get("access_token") == null) {
                throw new IllegalStateException("Keycloak n'a pas renvoyé de jeton pour le bot");
            }
            token = response.get("access_token").toString();
            long expiresIn = response.get("expires_in") instanceof Number n ? n.longValue() : 60;
            expiresAt = Instant.now().plusSeconds(expiresIn);
        }
        return token;
    }
}
