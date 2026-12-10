package me.aboulfalah.khadija.ebankservice.services;

import me.aboulfalah.khadija.ebankservice.entities.AccountOperation;
import me.aboulfalah.khadija.ebankservice.entities.BankAccount;
import me.aboulfalah.khadija.ebankservice.feign.CustomerRestClient;
import me.aboulfalah.khadija.ebankservice.model.Customer;
import me.aboulfalah.khadija.ebankservice.repository.AccountOperationRepository;
import me.aboulfalah.khadija.ebankservice.repository.BankAccountRepository;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class EbankService {

    private final BankAccountRepository accountRepository;
    private final AccountOperationRepository operationRepository;
    private final CustomerRestClient customerRestClient;

    public EbankService(BankAccountRepository accountRepository,
                        AccountOperationRepository operationRepository,
                        CustomerRestClient customerRestClient) {
        this.accountRepository = accountRepository;
        this.operationRepository = operationRepository;
        this.customerRestClient = customerRestClient;
    }

    // Appel protégé par le Circuit Breaker Resilience4J "customerService" (voir CustomerRestClient) :
    // si customer-service est indisponible, le fallback getDefaultCustomer renvoie un client par défaut.
    private Customer fetchCustomerWithFallback(Long customerId) {
        if (customerId == null) return null;
        return customerRestClient.getCustomerById(customerId);
    }

    @McpTool(description = "Get all bank accounts")
    public List<BankAccount> getAllBankAccounts() {
        List<BankAccount> bankAccounts = accountRepository.findAll();
        bankAccounts.forEach(acc -> acc.setCustomer(fetchCustomerWithFallback(acc.getCustomerId())));
        return bankAccounts;
    }

    @McpTool(description = "get a bank account by id")
    public BankAccount getBankAccountById(@McpToolParam(description = "The bank account id") String id) {
        BankAccount bankAccount = accountRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Account not found"));
        bankAccount.setCustomer(fetchCustomerWithFallback(bankAccount.getCustomerId()));
        return bankAccount;
    }

    @McpTool(description = "Save new bank account")
    public BankAccount save(@McpToolParam(description = "the bank account to save(balance,type,customerId)")
                            BankAccount bankAccount) {
        Customer customer = fetchCustomerWithFallback(bankAccount.getCustomerId());
        bankAccount.setId(UUID.randomUUID().toString());
        bankAccount.setCreatedAt(new Date());
        BankAccount saved = accountRepository.save(bankAccount);
        saved.setCustomer(customer);

        operationRepository.save(AccountOperation.builder()
                .accountId(saved.getId())
                .operationDate(new Date())
                .amount(saved.getBalance())
                .type("CREDIT")
                .description("Dépôt initial à l'ouverture du compte")
                .build());

        return saved;
    }

    @McpTool(description = "Credit / deposit money into a bank account")
    public BankAccount credit(
            @McpToolParam(description = "The bank account id") String accountId,
            @McpToolParam(description = "The amount to credit") double amount) {
        return creditWithDescription(accountId, amount, "Versement / Dépôt espèces");
    }

    private BankAccount creditWithDescription(String accountId, double amount, String description) {
        if (amount <= 0) {
            throw new RuntimeException("Amount must be positive");
        }
        BankAccount acc = getBankAccountById(accountId);
        acc.setBalance(acc.getBalance() + amount);
        BankAccount saved = accountRepository.save(acc);
        saved.setCustomer(acc.getCustomer());

        operationRepository.save(AccountOperation.builder()
                .accountId(accountId)
                .operationDate(new Date())
                .amount(amount)
                .type("CREDIT")
                .description(description)
                .build());

        return saved;
    }

    @McpTool(description = "Debit / withdraw money from a bank account")
    public BankAccount debit(
            @McpToolParam(description = "The bank account id") String accountId,
            @McpToolParam(description = "The amount to debit") double amount) {
        return debitWithDescription(accountId, amount, "Retrait espèces / Débit");
    }

    private BankAccount debitWithDescription(String accountId, double amount, String description) {
        if (amount <= 0) {
            throw new RuntimeException("Amount must be positive");
        }
        BankAccount acc = getBankAccountById(accountId);
        if (acc.getBalance() < amount) {
            throw new RuntimeException("Insufficient balance");
        }
        acc.setBalance(acc.getBalance() - amount);
        BankAccount saved = accountRepository.save(acc);
        saved.setCustomer(acc.getCustomer());

        operationRepository.save(AccountOperation.builder()
                .accountId(accountId)
                .operationDate(new Date())
                .amount(amount)
                .type("DEBIT")
                .description(description)
                .build());

        return saved;
    }

    @McpTool(description = "Transfer money from source account to destination account")
    public Map<String, Object> transfer(
            @McpToolParam(description = "Source account id") String sourceAccountId,
            @McpToolParam(description = "Destination account id") String destinationAccountId,
            @McpToolParam(description = "Amount to transfer") double amount) {
        String shortDest = destinationAccountId.length() > 8 ? destinationAccountId.substring(0, 8) : destinationAccountId;
        String shortSrc = sourceAccountId.length() > 8 ? sourceAccountId.substring(0, 8) : sourceAccountId;

        BankAccount source = debitWithDescription(sourceAccountId, amount, "Virement émis vers " + shortDest + "...");
        BankAccount destination = creditWithDescription(destinationAccountId, amount, "Virement reçu de " + shortSrc + "...");
        Map<String, Object> result = new HashMap<>();
        result.put("source", source);
        result.put("destination", destination);
        result.put("amount", amount);
        return result;
    }

    @McpTool(description = "Get operations history of a bank account")
    public List<AccountOperation> getAccountOperations(
            @McpToolParam(description = "The bank account id") String accountId) {
        return operationRepository.findByAccountIdOrderByOperationDateDesc(accountId);
    }

    @McpTool(description = "Delete a bank account by id")
    public String deleteBankAccount(@McpToolParam(description = "The bank account id to delete") String id) {
        accountRepository.deleteById(id);
        return "Account " + id + " deleted successfully";
    }
}