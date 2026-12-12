package me.aboulfalah.khadija.ebankbot.credit;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Parcours guidé de demande de crédit dans Telegram :
 * montant -> durée -> récapitulatif -> confirmation explicite (OUI) -> appel MCP submitCreditRequest.
 *
 * Le brouillon n'existe qu'en mémoire : un échange interrompu (annulation, abandon, expiration)
 * ne crée AUCUNE demande dans le microservice de crédit.
 */
@Service
public class CreditConversationService {

    static final Duration DRAFT_TTL = Duration.ofMinutes(15);
    static final BigDecimal MIN_AMOUNT = new BigDecimal("1000");
    static final BigDecimal MAX_AMOUNT = new BigDecimal("2000000");
    static final int MIN_MONTHS = 6;
    static final int MAX_MONTHS = 300;

    private static final Set<String> YES = Set.of("oui", "/confirmer", "confirmer", "je confirme", "yes", "o");
    private static final Set<String> NO = Set.of("non", "/annuler", "annuler", "stop", "no", "n");
    private static final Pattern UUID = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-");
    private static final Pattern THOUSANDS = Pattern.compile("^\\d{1,3}([.,]\\d{3})+$");
    private static final Pattern NUMBER = Pattern.compile("\\d+(?:[.,]\\d{1,2})?");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    enum Step { AMOUNT, DURATION, CONFIRMATION }

    record Draft(Step step, BigDecimal amount, Integer months, Instant updatedAt) {
        Draft next(Step s, BigDecimal a, Integer m, Instant now) { return new Draft(s, a, m, now); }
    }

    private final CreditGateway gateway;
    private final Clock clock;
    private final Map<Long, Draft> drafts = new ConcurrentHashMap<>();

    @Autowired
    public CreditConversationService(CreditGateway gateway) {
        this(gateway, Clock.systemDefaultZone());
    }

    CreditConversationService(CreditGateway gateway, Clock clock) {
        this.gateway = gateway;
        this.clock = clock;
    }

    /**
     * @return la réponse à envoyer si le message concerne le parcours crédit, vide sinon
     *         (le message est alors traité par l'agent IA habituel).
     */
    public Optional<String> handle(long chatId, String rawText) {
        if (rawText == null) return Optional.empty();
        String text = rawText.trim();
        String lower = normalize(text);
        Instant now = Instant.now(clock);

        Draft draft = drafts.get(chatId);
        if (draft != null && draft.updatedAt().plus(DRAFT_TTL).isBefore(now)) {
            drafts.remove(chatId);
            draft = null;
        }

        if (lower.equals("/start") || lower.equals("/aide") || lower.equals("/help")) {
            return Optional.of(help());
        }
        if (lower.startsWith("/lier") || lower.startsWith("/link")) {
            String code = text.replaceFirst("(?i)^/(lier|link)(@\\S+)?", "").trim();
            if (code.isEmpty()) {
                return Optional.of("Utilisation : /lier CODE\nLe code se génère dans l'application eBankBot, rubrique « Mes demandes de crédit ».");
            }
            GatewayResult r = gateway.linkTelegramAccount(chatId, code);
            return Optional.of(r.success() ? "✅ " + r.message() + ". Vous pouvez maintenant envoyer /credit pour déposer une demande."
                    : "❌ " + r.message());
        }
        if (lower.equals("/mesdemandes") || lower.equals("/statut") || lower.contains("mes demandes")
                || (lower.contains("statut") && lower.contains("demande"))) {
            return Optional.of(listRequests(chatId));
        }

        if (draft == null) {
            if (isCreditIntent(lower)) {
                drafts.put(chatId, new Draft(Step.AMOUNT, null, null, now));
                return Optional.of("📝 Nouvelle demande de crédit.\nQuel montant souhaitez-vous emprunter (en MAD) ?\n"
                        + "(entre " + fmt(MIN_AMOUNT) + " et " + fmt(MAX_AMOUNT) + " MAD — envoyez /annuler pour arrêter)");
            }
            if (lower.equals("/annuler")) {
                return Optional.of("Aucune demande en cours.");
            }
            return Optional.empty();
        }

        if (NO.contains(lower)) {
            drafts.remove(chatId);
            return Optional.of("🚫 Demande annulée. Aucune demande de crédit n'a été enregistrée.");
        }

        switch (draft.step()) {
            case AMOUNT -> {
                BigDecimal amount = parseAmount(text);
                if (amount == null || amount.compareTo(MIN_AMOUNT) < 0 || amount.compareTo(MAX_AMOUNT) > 0) {
                    return Optional.of("Montant invalide. Indiquez un montant entre " + fmt(MIN_AMOUNT) + " et "
                            + fmt(MAX_AMOUNT) + " MAD (ex. 50000).");
                }
                drafts.put(chatId, draft.next(Step.DURATION, amount, null, now));
                return Optional.of("Sur quelle durée ? Indiquez un nombre de mois (ex. 24) ou d'années (ex. 5 ans).");
            }
            case DURATION -> {
                Integer months = parseMonths(lower);
                if (months == null || months < MIN_MONTHS || months > MAX_MONTHS) {
                    return Optional.of("Durée invalide. Indiquez une durée entre " + MIN_MONTHS + " et " + MAX_MONTHS + " mois.");
                }
                Draft ready = draft.next(Step.CONFIRMATION, draft.amount(), months, now);
                drafts.put(chatId, ready);
                return Optional.of(recap(ready));
            }
            case CONFIRMATION -> {
                if (!YES.contains(lower)) {
                    return Optional.of("Confirmation explicite requise.\n\n" + recap(draft));
                }
                drafts.remove(chatId);
                GatewayResult r = gateway.submitCreditRequest(chatId, draft.amount(), draft.months());
                if (!r.success()) {
                    return Optional.of("❌ " + r.message());
                }
                JsonNode d = r.data();
                return Optional.of("✅ Votre demande de crédit a été enregistrée.\n"
                        + "Référence : " + d.path("reference").asString("") + "\n"
                        + "Statut : En attente\n"
                        + "Vous la retrouverez dans votre espace eBankBot. Envoyez /mesdemandes pour suivre son statut.");
            }
            default -> {
                return Optional.empty();
            }
        }
    }

    /** Nombre de brouillons en cours (utile pour les tests). */
    int pendingDrafts() {
        return drafts.size();
    }

    private String listRequests(long chatId) {
        GatewayResult r = gateway.getMyCreditRequests(chatId);
        if (!r.success()) return "❌ " + r.message();
        JsonNode list = r.data();
        if (list == null || !list.isArray() || list.isEmpty()) {
            return "Vous n'avez aucune demande de crédit. Envoyez /credit pour en déposer une.";
        }
        StringBuilder sb = new StringBuilder("📋 Vos demandes de crédit :\n");
        for (JsonNode req : list) {
            sb.append("\n• ").append(req.path("reference").asString(""))
                    .append(" — ").append(fmt(new BigDecimal(req.path("amount").asString("0")))).append(" MAD / ")
                    .append(req.path("durationMonths").asInt()).append(" mois\n  Statut : ")
                    .append(statusLabel(req.path("status").asString("")))
                    .append(" (déposée via ").append(req.path("channel").asString("").toLowerCase(Locale.ROOT))
                    .append(formatDate(req.path("createdAt").asString(null))).append(")");
            String reason = req.path("decisionReason").asString(null);
            if (reason != null && !reason.isBlank() && !req.path("decisionReason").isNull()) {
                sb.append("\n  Motif : ").append(reason);
            }
        }
        return sb.toString();
    }

    private String recap(Draft d) {
        return "Récapitulatif de votre demande :\n"
                + "• Montant : " + fmt(d.amount()) + " MAD\n"
                + "• Durée : " + d.months() + " mois\n\n"
                + "Répondez OUI pour confirmer le dépôt, ou NON pour annuler.";
    }

    private static String help() {
        return """
                🏦 Assistant eBankBot
                /lier CODE — associer ce compte Telegram à votre espace eBankBot
                /credit — déposer une demande de crédit
                /mesdemandes — suivre le statut de vos demandes
                /annuler — abandonner la demande en cours
                Vous pouvez aussi poser vos questions sur vos comptes en langage naturel.""";
    }

    static boolean isCreditIntent(String lower) {
        if (lower.equals("/credit") || lower.equals("/crédit")) return true;
        if (UUID.matcher(lower).find() || lower.contains("créditer") || lower.contains("crediter")) return false;
        boolean mentionsCredit = lower.contains("crédit") || lower.contains("credit") || lower.contains("prêt") || lower.contains("emprunt");
        boolean asks = lower.contains("demande") || lower.contains("demander") || lower.contains("souhaite")
                || lower.contains("veux") || lower.contains("voudrais") || lower.contains("besoin") || lower.contains("emprunter");
        return mentionsCredit && asks;
    }

    static BigDecimal parseAmount(String text) {
        String cleaned = text.toLowerCase(Locale.ROOT)
                .replaceAll("[\\s\\u00A0\\u202F]", "")
                .replaceAll("(mad|dhs|dh|dirhams?)", "");
        Matcher thousands = THOUSANDS.matcher(cleaned);
        if (thousands.matches()) {
            return new BigDecimal(cleaned.replaceAll("[.,]", ""));
        }
        Matcher m = NUMBER.matcher(cleaned);
        if (!m.find()) return null;
        BigDecimal value = new BigDecimal(m.group().replace(',', '.'));
        String rest = cleaned.substring(m.end());
        if (rest.startsWith("k")) value = value.multiply(BigDecimal.valueOf(1000));
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    static Integer parseMonths(String lower) {
        Matcher m = Pattern.compile("(\\d+)\\s*(ans?|années?|annees?|years?)?").matcher(lower);
        if (!m.find()) return null;
        int n = Integer.parseInt(m.group(1));
        return m.group(2) != null ? n * 12 : n;
    }

    private static String normalize(String text) {
        return text.toLowerCase(Locale.ROOT).replaceAll("[!.?]+$", "").trim();
    }

    private static String fmt(BigDecimal amount) {
        NumberFormat nf = NumberFormat.getNumberInstance(Locale.FRANCE);
        nf.setMaximumFractionDigits(2);
        return nf.format(amount).replace('\u202F', ' ').replace('\u00A0', ' ');
    }

    private static String statusLabel(String status) {
        return switch (status) {
            case "EN_ATTENTE" -> "⏳ En attente";
            case "ACCEPTEE" -> "✅ Acceptée";
            case "REFUSEE" -> "❌ Refusée";
            default -> status;
        };
    }

    private static String formatDate(String iso) {
        if (iso == null) return "";
        try {
            return ", le " + DATE.format(Instant.parse(iso).atZone(ZoneId.systemDefault()));
        } catch (Exception e) {
            return "";
        }
    }
}
