package me.aboulfalah.khadija.creditservice.repository;

import me.aboulfalah.khadija.creditservice.entities.CreditRequest;
import me.aboulfalah.khadija.creditservice.entities.CreditStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface CreditRequestRepository extends JpaRepository<CreditRequest, Long> {
    Optional<CreditRequest> findByReference(String reference);
    boolean existsByReference(String reference);
    List<CreditRequest> findByCustomerUsernameOrderByCreatedAtDesc(String customerUsername);
    List<CreditRequest> findByCreatedAtBetweenOrderByCreatedAtDesc(Instant from, Instant to);
    List<CreditRequest> findByStatusAndCreatedAtBetweenOrderByCreatedAtDesc(CreditStatus status, Instant from, Instant to);
}
