package me.aboulfalah.khadija.ebankbot.credit;

import tools.jackson.databind.JsonNode;

/** Résultat d'un appel d'outil MCP du service de crédit. */
public record GatewayResult(boolean success, String message, JsonNode data, boolean unavailable) {

    public static GatewayResult ok(String message, JsonNode data) { return new GatewayResult(true, message, data, false); }
    public static GatewayResult error(String message) { return new GatewayResult(false, message, null, false); }
    public static GatewayResult serviceUnavailable() {
        return new GatewayResult(false, "Le service de crédit est momentanément indisponible. Votre demande n'a pas été "
                + "enregistrée, merci de réessayer dans quelques minutes.", null, true);
    }
}
