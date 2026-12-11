package me.aboulfalah.khadija.creditservice.service;

/** Erreur de validation métier (HTTP 400). */
public class BusinessException extends RuntimeException {
    public BusinessException(String message) { super(message); }
}
