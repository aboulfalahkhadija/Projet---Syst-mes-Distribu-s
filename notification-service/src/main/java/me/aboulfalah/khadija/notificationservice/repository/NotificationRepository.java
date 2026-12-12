package me.aboulfalah.khadija.notificationservice.repository;

import me.aboulfalah.khadija.notificationservice.entities.Notification;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface NotificationRepository extends JpaRepository<Notification, Long> {
    boolean existsByEventId(String eventId);
    List<Notification> findByCustomerUsernameOrderByCreatedAtDesc(String customerUsername);
    long countByCustomerUsernameAndReadAtIsNull(String customerUsername);
}
