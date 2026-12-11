package me.aboulfalah.khadija.creditservice.service;

/** Opération impossible dans l'état actuel, ex. demande déjà traitée (HTTP 409). */
public class ConflictException extends RuntimeException {
    public ConflictException(String message) { super(message); }
}
