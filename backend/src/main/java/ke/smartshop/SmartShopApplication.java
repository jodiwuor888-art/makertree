package ke.smartshop;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import java.util.TimeZone;

@SpringBootApplication
public class SmartShopApplication {

    private static final String KENYA_TIMEZONE = "Africa/Nairobi";

    @PostConstruct
    public void initTimeZone() {
        TimeZone.setDefault(TimeZone.getTimeZone(KENYA_TIMEZONE));
    }

    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone(KENYA_TIMEZONE));
        SpringApplication.run(SmartShopApplication.class, args);
    }
}
