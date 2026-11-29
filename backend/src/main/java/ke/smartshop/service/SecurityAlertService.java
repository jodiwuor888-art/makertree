package ke.smartshop.service;

import ke.smartshop.entity.SecurityAlert;
import ke.smartshop.repository.SecurityAlertRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
public class SecurityAlertService {

    private static final Logger log = LoggerFactory.getLogger(SecurityAlertService.class);
    private final SecurityAlertRepository alertRepository;

    public SecurityAlertService(SecurityAlertRepository alertRepository) {
        this.alertRepository = alertRepository;
    }

    public SecurityAlert raiseAlert(String severity, String alertType, String username, String ip, String details) {
        log.warn("SECURITY ALERT [{}] {} for user '{}' from IP {}: {}", severity, alertType, username, ip, details);
        try {
            SecurityAlert alert = new SecurityAlert(severity, alertType, username, ip, details);
            return alertRepository.save(alert);
        } catch (Exception e) {
            log.error("Failed to persist security alert: {}", e.getMessage());
            return null;
        }
    }

    public List<SecurityAlert> getRecentAlerts() {
        return alertRepository.findTop50ByOrderByCreatedAtDesc();
    }

    public List<SecurityAlert> getUnresolvedAlerts() {
        return alertRepository.findByIsResolvedFalseOrderByCreatedAtDesc();
    }

    public SecurityAlert resolveAlert(Long id, String adminUsername) {
        SecurityAlert alert = alertRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Security alert not found: " + id));
        alert.setIsResolved(true);
        alert.setResolvedAt(LocalDateTime.now());
        alert.setResolvedBy(adminUsername);
        return alertRepository.save(alert);
    }
}
