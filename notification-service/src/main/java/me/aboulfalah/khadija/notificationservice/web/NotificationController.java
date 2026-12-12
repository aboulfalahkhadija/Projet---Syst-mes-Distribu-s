package me.aboulfalah.khadija.notificationservice.web;

import me.aboulfalah.khadija.notificationservice.entities.Notification;
import me.aboulfalah.khadija.notificationservice.service.NotificationService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Espace client : chaque client ne voit que ses propres notifications. */
@RestController
@RequestMapping("/api/notifications")
@PreAuthorize("hasRole('CLIENT')")
public class NotificationController {

    private final NotificationService service;

    public NotificationController(NotificationService service) {
        this.service = service;
    }

    @GetMapping("/me")
    public List<Notification> mine(Authentication auth) {
        return service.findMine(auth.getName());
    }

    @GetMapping("/me/unread-count")
    public Map<String, Long> unread(Authentication auth) {
        return Map.of("unread", service.unreadCount(auth.getName()));
    }

    @PatchMapping("/{id}/read")
    public Notification read(@PathVariable Long id, Authentication auth) {
        return service.markAsRead(id, auth.getName());
    }
}
