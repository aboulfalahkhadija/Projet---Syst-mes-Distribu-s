package me.aboulfalah.khadija.creditservice.web;

import me.aboulfalah.khadija.creditservice.dto.LinkCodeDto;
import me.aboulfalah.khadija.creditservice.dto.LinkStatusDto;
import me.aboulfalah.khadija.creditservice.entities.TelegramLinkCode;
import me.aboulfalah.khadija.creditservice.service.TelegramLinkService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** Liaison du compte Telegram depuis une session Angular authentifiée. */
@RestController
@RequestMapping("/api/telegram")
@PreAuthorize("hasRole('CLIENT')")
public class TelegramLinkController {

    private final TelegramLinkService service;

    public TelegramLinkController(TelegramLinkService service) {
        this.service = service;
    }

    @PostMapping("/link-code")
    @ResponseStatus(HttpStatus.CREATED)
    public LinkCodeDto newCode(Authentication auth) {
        TelegramLinkCode code = service.generateCode(auth.getName());
        return new LinkCodeDto(code.getCode(), code.getExpiresAt(), "Envoyez /lier " + code.getCode() + " au bot Telegram eBankBot");
    }

    @GetMapping("/link")
    public LinkStatusDto status(Authentication auth) {
        return service.findByUsername(auth.getName())
                .map(l -> new LinkStatusDto(true, l.getLinkedAt(), l.getTelegramChatId()))
                .orElse(new LinkStatusDto(false, null, null));
    }

    @DeleteMapping("/link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlink(Authentication auth) {
        service.unlink(auth.getName());
    }
}
