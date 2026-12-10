package me.aboulfalah.khadija.ebankservice.controllers;

import me.aboulfalah.khadija.ebankservice.entities.AccountOperation;
import me.aboulfalah.khadija.ebankservice.entities.BankAccount;
import me.aboulfalah.khadija.ebankservice.services.EbankService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class EbankRestController {
    private final EbankService ebankService;

    public EbankRestController(EbankService ebankService) {
        this.ebankService = ebankService;
    }

    @GetMapping("/accounts")
    public List<BankAccount> getAllBankAccounts() {
        return ebankService.getAllBankAccounts();
    }

    @GetMapping("/accounts/{id}")
    public BankAccount getBankAccountById(@PathVariable String id) {
        return ebankService.getBankAccountById(id);
    }

    @GetMapping("/accounts/{id}/operations")
    public List<AccountOperation> getAccountOperations(@PathVariable String id) {
        return ebankService.getAccountOperations(id);
    }

    @PostMapping("/accounts")
    public BankAccount save(@RequestBody BankAccount bankAccount) {
        return ebankService.save(bankAccount);
    }

    @PostMapping("/accounts/{id}/credit")
    public BankAccount credit(@PathVariable String id, @RequestBody Map<String, Double> payload) {
        return ebankService.credit(id, payload.getOrDefault("amount", 0.0));
    }

    @PostMapping("/accounts/{id}/debit")
    public BankAccount debit(@PathVariable String id, @RequestBody Map<String, Double> payload) {
        return ebankService.debit(id, payload.getOrDefault("amount", 0.0));
    }

    @PostMapping("/accounts/transfer")
    public Map<String, Object> transfer(@RequestBody Map<String, Object> payload) {
        String sourceId = String.valueOf(payload.get("sourceAccountId"));
        String destId = String.valueOf(payload.get("destinationAccountId"));
        double amount = Double.parseDouble(String.valueOf(payload.getOrDefault("amount", 0)));
        return ebankService.transfer(sourceId, destId, amount);
    }

    @DeleteMapping("/accounts/{id}")
    public void deleteBankAccount(@PathVariable String id) {
        ebankService.deleteBankAccount(id);
    }
}