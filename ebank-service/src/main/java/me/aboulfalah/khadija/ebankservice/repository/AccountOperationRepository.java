package me.aboulfalah.khadija.ebankservice.repository;

import me.aboulfalah.khadija.ebankservice.entities.AccountOperation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AccountOperationRepository extends JpaRepository<AccountOperation, Long> {
    List<AccountOperation> findByAccountIdOrderByOperationDateDesc(String accountId);
}
