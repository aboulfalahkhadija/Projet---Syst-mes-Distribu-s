package me.aboulfalah.khadija.creditservice.mcp;

/** Réponse homogène des outils MCP : le chatbot affiche message et exploite data. */
public record ToolResponse<T>(boolean success, String message, T data) {
    public static <T> ToolResponse<T> ok(String message, T data) { return new ToolResponse<>(true, message, data); }
    public static <T> ToolResponse<T> error(String message) { return new ToolResponse<>(false, message, null); }
}
