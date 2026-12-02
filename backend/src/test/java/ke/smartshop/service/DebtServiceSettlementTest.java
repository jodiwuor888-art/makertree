package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DebtServiceSettlementTest {

    @Mock private DebtorRepository debtorRepository;
    @Mock private DebtRepository debtRepository;
    @Mock private DebtPaymentRepository paymentRepository;
    @Mock private DebtSettlementReceiptRepository settlementReceiptRepository;
    @Mock private DebtAuditLogRepository auditLogRepository;
    @Mock private ProductRepository productRepository;
    @Mock private CustomerMoneyRepository customerMoneyRepository;
    @Mock private CustomerMoneyService customerMoneyService;

    private DebtService debtService;
    private Debtor customer;
    private Debt debt1;
    private Debt debt2;
    private Debt debt3;
    private User staff;

    @BeforeEach
    void setUp() {
        debtService = new DebtService(
                debtorRepository, debtRepository, paymentRepository,
                settlementReceiptRepository, auditLogRepository,
                productRepository, customerMoneyRepository, customerMoneyService
        );

        staff = new User();
        staff.setId(10L);
        staff.setFullName("Cashier Grace");

        customer = new Debtor();
        customer.setId(1L);
        customer.setFullName("John Kamau");
        customer.setPhone("0712345678");
        customer.setCustomerReference("CUST-0001");

        debt1 = buildDebt(101L, "DBT-001", new BigDecimal("1000.00"), LocalDate.now().minusDays(10));
        debt2 = buildDebt(102L, "DBT-002", new BigDecimal("2000.00"), LocalDate.now().minusDays(5));
        debt3 = buildDebt(103L, "DBT-003", new BigDecimal("1500.00"), LocalDate.now().minusDays(2));

        lenient().when(debtRepository.save(any(Debt.class))).thenAnswer(i -> i.getArgument(0));
        lenient().when(paymentRepository.save(any(DebtPayment.class))).thenAnswer(i -> i.getArgument(0));
        lenient().when(settlementReceiptRepository.save(any(DebtSettlementReceipt.class))).thenAnswer(i -> {
            DebtSettlementReceipt r = i.getArgument(0);
            if (r.getId() == null) r.setId(500L);
            return r;
        });
        lenient().when(auditLogRepository.save(any(DebtAuditLog.class))).thenAnswer(i -> i.getArgument(0));
    }

    private Debt buildDebt(Long id, String ref, BigDecimal amount, LocalDate date) {
        Debt d = new Debt();
        d.setId(id);
        d.setDebtReference(ref);
        d.setDebtor(customer);
        d.setDebtType("PRODUCT_CREDIT");
        d.setReason("Credit " + ref);
        d.setOriginalAmount(amount);
        d.setAmountPaid(BigDecimal.ZERO);
        d.setRemainingBalance(amount);
        d.setDebtDate(date);
        d.setStatus("UNPAID");
        return d;
    }

    @Test
    void overpaymentClearsAllDebtsOldestFirstAndTransfersExcessToCustomerBalance() {
        when(debtorRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(customer));
        when(debtRepository.findUnpaidByDebtorIdOldestFirstForUpdate(1L)).thenReturn(List.of(debt1, debt2, debt3));
        when(debtRepository.getRemainingBalanceByDebtor(1L)).thenReturn(BigDecimal.ZERO);

        CustomerMoney credit = new CustomerMoney();
        credit.setId(900L);
        credit.setReferenceNumber("CM-20261202-0001");
        credit.setRemainingBalance(new BigDecimal("500.00"));
        when(customerMoneyService.recordOverpaymentCredit(eq(customer), eq(new BigDecimal("500.00")), any(), any(), eq(staff), any()))
                .thenReturn(credit);

        DebtSettlementReceipt receipt = debtService.recordCustomerPaymentAllocation(
                1L, new BigDecimal("5000.00"), "MPESA", "QK991122", LocalDate.now(), "Full payment + change", "key-1", staff
        );

        assertEquals(0, new BigDecimal("5000.00").compareTo(receipt.getTotalPaymentAmount()));
        assertEquals(0, new BigDecimal("4500.00").compareTo(receipt.getAmountAppliedToDebt()));
        assertEquals(0, new BigDecimal("500.00").compareTo(receipt.getOverpaymentAmount()));
        assertEquals("CM-20261202-0001", receipt.getCustomerMoneyReference());
        assertEquals(0, BigDecimal.ZERO.compareTo(debt1.getRemainingBalance()));
        assertEquals(0, BigDecimal.ZERO.compareTo(debt2.getRemainingBalance()));
        assertEquals(0, BigDecimal.ZERO.compareTo(debt3.getRemainingBalance()));
        assertEquals("PAID", debt1.getStatus());
        assertEquals("PAID", debt2.getStatus());
        assertEquals("PAID", debt3.getStatus());
        verify(paymentRepository, times(3)).save(any(DebtPayment.class));
        verify(customerMoneyService, times(1)).recordOverpaymentCredit(eq(customer), eq(new BigDecimal("500.00")), any(), any(), eq(staff), any());
    }

    @Test
    void partialPaymentClearsOldestDebtsAndLeavesNewestOutstandingWithoutCredit() {
        when(debtorRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(customer));
        when(debtRepository.findUnpaidByDebtorIdOldestFirstForUpdate(1L)).thenReturn(List.of(debt1, debt2, debt3));
        when(debtRepository.getRemainingBalanceByDebtor(1L)).thenReturn(new BigDecimal("1500.00"));

        DebtSettlementReceipt receipt = debtService.recordCustomerPaymentAllocation(
                1L, new BigDecimal("3000.00"), "CASH", null, LocalDate.now(), "Partial payment", "key-2", staff
        );

        assertEquals(0, new BigDecimal("3000.00").compareTo(receipt.getAmountAppliedToDebt()));
        assertEquals(0, BigDecimal.ZERO.compareTo(receipt.getOverpaymentAmount()));
        assertEquals(0, new BigDecimal("1500.00").compareTo(receipt.getRemainingTotalDebt()));
        assertEquals(0, BigDecimal.ZERO.compareTo(debt1.getRemainingBalance()));
        assertEquals(0, BigDecimal.ZERO.compareTo(debt2.getRemainingBalance()));
        assertEquals(0, new BigDecimal("1500.00").compareTo(debt3.getRemainingBalance()));
        verify(customerMoneyService, never()).recordOverpaymentCredit(any(), any(), any(), any(), any(), any());
    }

    @Test
    void duplicateIdempotencyKeyReturnsExistingReceiptWithoutDoubleApplying() {
        DebtSettlementReceipt existing = new DebtSettlementReceipt();
        existing.setId(777L);
        existing.setPaymentReference("DPR-EXISTING");
        when(settlementReceiptRepository.findByIdempotencyKey("dup-key")).thenReturn(Optional.of(existing));

        DebtSettlementReceipt result = debtService.recordCustomerPaymentAllocation(
                1L, new BigDecimal("1000.00"), "CASH", null, LocalDate.now(), null, "dup-key", staff
        );

        assertEquals(777L, result.getId());
        verify(debtRepository, never()).findUnpaidByDebtorIdOldestFirstForUpdate(any());
        verify(customerMoneyService, never()).recordOverpaymentCredit(any(), any(), any(), any(), any(), any());
    }

    @Test
    void reverseSettlementRestoresDebtsAndCancelsUncollectedOverpayment() {
        debt1.setAmountPaid(new BigDecimal("1000.00"));
        debt1.setRemainingBalance(BigDecimal.ZERO);
        debt1.setStatus("PAID");

        CustomerMoney cm = new CustomerMoney();
        cm.setId(88L);
        cm.setReferenceNumber("CM-88");
        cm.setAmountCollected(BigDecimal.ZERO);
        cm.setStatus(CustomerMoney.Status.UNCLAIMED);

        DebtSettlementReceipt receipt = new DebtSettlementReceipt();
        receipt.setId(55L);
        receipt.setPaymentReference("DPR-55");
        receipt.setDebtor(customer);
        receipt.setTotalPaymentAmount(new BigDecimal("1500.00"));
        receipt.setCustomerMoney(cm);
        receipt.setIsReversed(false);

        DebtPayment alloc = new DebtPayment();
        alloc.setId(1L);
        alloc.setDebt(debt1);
        alloc.setAmount(new BigDecimal("1000.00"));
        alloc.setIsReversed(false);

        when(settlementReceiptRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(receipt));
        when(debtorRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(customer));
        when(customerMoneyRepository.findByIdForUpdate(88L)).thenReturn(Optional.of(cm));
        when(paymentRepository.findBySettlementReceiptIdOrderByIdAsc(55L)).thenReturn(List.of(alloc));

        DebtSettlementReceipt reversed = debtService.reverseSettlementReceipt(55L, "Wrong customer", staff);

        assertTrue(Boolean.TRUE.equals(reversed.getIsReversed()));
        assertTrue(Boolean.TRUE.equals(alloc.getIsReversed()));
        assertEquals(0, new BigDecimal("1000.00").compareTo(debt1.getRemainingBalance()));
        assertEquals(0, BigDecimal.ZERO.compareTo(debt1.getAmountPaid()));
        verify(customerMoneyService, times(1)).cancelRecord(eq(88L), any(), eq(staff), any());
    }
}
