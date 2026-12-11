package me.aboulfalah.khadija.creditservice.entities;

/** Cycle de vie d'une demande : EN_ATTENTE -> ACCEPTEE | REFUSEE (décision définitive). */
public enum CreditStatus {
    EN_ATTENTE, ACCEPTEE, REFUSEE
}
