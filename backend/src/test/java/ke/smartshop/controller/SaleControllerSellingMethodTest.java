package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import ke.smartshop.service.TenantResolverService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.math.BigDecimal;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SaleControllerSellingMethodTest {

    @Mock private SaleRepository saleRepository;
    @Mock private ProductRepository productRepository;
    @Mock private ProductUnitRepository productUnitRepository;
    @Mock private StockMovementRepository movementRepository;
    @Mock private UserRepository userRepository;
    @Mock private TenantResolverService tenantResolver;

    private SaleController controller;
    private Authentication cashierAuth;
    private Product breadStandard;
    private Product steelWoolMulti;
    private ProductUnit packOf3Unit;

    @BeforeEach
    void setUp() {
        controller = new SaleController(
                saleRepository, productRepository, productUnitRepository,
                movementRepository, userRepository, tenantResolver
        );
        cashierAuth = new UsernamePasswordAuthenticationToken(
                "cashier1", "n/a", List.of(new SimpleGrantedAuthority("ROLE_USER"))
        );

        breadStandard = new Product();
        breadStandard.setId(1L);
        breadStandard.setName("Bread");
        breadStandard.setBaseUnit("Loaf");
        breadStandard.setUnitPrice(new BigDecimal("65.00"));
        breadStandard.setSellingMethod("STANDARD");
        breadStandard.setInitialQuantity(20);
        breadStandard.setRemainingQuantity(20);

        steelWoolMulti = new Product();
        steelWoolMulti.setId(2L);
        steelWoolMulti.setName("Steel Wool");
        steelWoolMulti.setBaseUnit("Piece");
        steelWoolMulti.setUnitPrice(new BigDecimal("10.00"));
        steelWoolMulti.setSellingMethod("MULTIPLE_OPTIONS");
        steelWoolMulti.setInitialQuantity(30);
        steelWoolMulti.setRemainingQuantity(30);

        packOf3Unit = new ProductUnit(steelWoolMulti, "Pack of 3", 3.0, new BigDecimal("20.00"), false);
        packOf3Unit.setId(202L);
        packOf3Unit.setIsActive(true);

        lenient().when(tenantResolver.getCallerTenant(any())).thenReturn(Optional.empty());
        lenient().when(userRepository.findByUsername("cashier1")).thenReturn(Optional.empty());
        lenient().when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(saleRepository.save(any(Sale.class))).thenAnswer(inv -> {
            Sale s = inv.getArgument(0);
            if (s.getId() == null) s.setId(100L);
            return s;
        });
        lenient().when(movementRepository.save(any(StockMovement.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void standardProductCalculatesQtyTimesAuthoritativeUnitPriceAndIgnoresFrontendTampering() {
        when(productRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(breadStandard));

        Map<String, Object> body = new HashMap<>();
        body.put("productId", 1L);
        body.put("quantitySold", 3);
        body.put("unitPrice", 1.00); // tampered frontend price
        body.put("conversionFactor", 5.0); // ignored for STANDARD
        body.put("paymentMethod", "Cash");

        ResponseEntity<?> res = controller.recordSale(body, cashierAuth);
        assertEquals(200, res.getStatusCode().value());

        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) res.getBody();
        assertNotNull(data);
        assertEquals(0, new BigDecimal("65.00").compareTo((BigDecimal) data.get("unitPrice")));
        assertEquals(0, new BigDecimal("195.00").compareTo((BigDecimal) data.get("totalAmount")));
        assertEquals(3, data.get("baseUnitsDeducted"));
        assertEquals(17, breadStandard.getRemainingQuantity());
    }

    @Test
    void multipleOptionsProductUsesDbSellingUnitPriceAndConversionFactor() {
        when(productRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(steelWoolMulti));
        when(productUnitRepository.findByProductId(2L)).thenReturn(List.of(packOf3Unit));

        Map<String, Object> body = new HashMap<>();
        body.put("productId", 2L);
        body.put("sellingUnitId", 202L);
        body.put("unitName", "Pack of 3");
        body.put("quantitySold", 2);
        body.put("unitPrice", 5.00); // tampered frontend price must be ignored
        body.put("paymentMethod", "M-Pesa");

        ResponseEntity<?> res = controller.recordSale(body, cashierAuth);
        assertEquals(200, res.getStatusCode().value());

        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) res.getBody();
        assertNotNull(data);
        assertEquals("Pack of 3", data.get("unitName"));
        assertEquals(3.0, data.get("conversionFactor"));
        assertEquals(0, new BigDecimal("20.00").compareTo((BigDecimal) data.get("unitPrice")));
        assertEquals(0, new BigDecimal("40.00").compareTo((BigDecimal) data.get("totalAmount")));
        assertEquals(6, data.get("baseUnitsDeducted"));
        assertEquals(24, steelWoolMulti.getRemainingQuantity());
    }

    @Test
    void mixedCartSupportsStandardAndMultipleOptionsTogetherAtomically() {
        when(productRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(breadStandard));
        when(productRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(steelWoolMulti));
        when(productUnitRepository.findByProductId(2L)).thenReturn(List.of(packOf3Unit));

        Map<String, Object> item1 = Map.of("productId", 1L, "quantitySold", 2);
        Map<String, Object> item2 = Map.of("productId", 2L, "sellingUnitId", 202L, "unitName", "Pack of 3", "quantitySold", 2);
        Map<String, Object> checkoutBody = Map.of("items", List.of(item1, item2), "paymentMethod", "Cash");

        ResponseEntity<?> res = controller.checkout(checkoutBody, cashierAuth);
        assertEquals(200, res.getStatusCode().value());

        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) res.getBody();
        assertNotNull(data);
        assertEquals(0, new BigDecimal("170.00").compareTo((BigDecimal) data.get("totalAmount")));
        assertEquals(8, data.get("totalPiecesDeducted"));
        assertEquals(2, data.get("itemCount"));
        assertEquals(18, breadStandard.getRemainingQuantity());
        assertEquals(24, steelWoolMulti.getRemainingQuantity());
    }

    @Test
    void multiLineCartRejectsInsufficientCumulativeStockWithoutDeducting() {
        steelWoolMulti.setRemainingQuantity(5);
        when(productRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(steelWoolMulti));
        when(productUnitRepository.findByProductId(2L)).thenReturn(List.of(packOf3Unit));

        Map<String, Object> line1 = Map.of("productId", 2L, "sellingUnitId", 202L, "quantitySold", 1); // 3 pcs
        Map<String, Object> line2 = Map.of("productId", 2L, "sellingUnitId", 202L, "quantitySold", 1); // +3 = 6 pcs > 5
        Map<String, Object> checkoutBody = Map.of("items", List.of(line1, line2), "paymentMethod", "Cash");

        ResponseEntity<?> res = controller.checkout(checkoutBody, cashierAuth);
        assertEquals(400, res.getStatusCode().value());
        assertEquals(5, steelWoolMulti.getRemainingQuantity());
        verify(saleRepository, never()).save(any());
    }
}
