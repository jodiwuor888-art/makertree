package ke.smartshop.service;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.*;
import java.net.InetAddress;
import java.net.URI;
import java.nio.file.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/**
 * ImageStorageService — saves uploaded/generated product images to disk.
 * Configured via IMAGE_STORAGE_PATH env var.
 */
@Service
public class ImageStorageService {

    private static final Logger log = LoggerFactory.getLogger(ImageStorageService.class);

    @Value("${app.image.storage-path:./uploaded-images}")
    private String storagePath;

    private final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .followRedirects(true)
            .build();

    /**
     * Save a base64-encoded image (data:image/png;base64,... or raw base64) to disk.
     * Returns the absolute file path of the saved image.
     */
    public String saveBase64Image(String base64Data, String productName) throws IOException {
        String base64 = base64Data;
        String extension = "png";
        if (base64Data.contains(",")) {
            String header = base64Data.substring(0, base64Data.indexOf(','));
            base64 = base64Data.substring(base64Data.indexOf(',') + 1);
            if (header.contains("jpeg") || header.contains("jpg")) extension = "jpg";
            else if (header.contains("webp")) extension = "webp";
        }

        byte[] imageBytes = Base64.getDecoder().decode(base64);

        Path storageDir = Paths.get(storagePath);
        Files.createDirectories(storageDir);

        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss"));
        String safeName = (productName != null && !productName.isBlank()) 
                ? productName.replaceAll("[^a-zA-Z0-9_-]", "_").toLowerCase() 
                : "product";
        String filename = safeName + "_" + timestamp + "_" + UUID.randomUUID().toString().substring(0, 8) + "." + extension;

        Path outputPath = storageDir.resolve(filename);
        Files.write(outputPath, imageBytes);

        log.info("Saved product image: {}", outputPath.toAbsolutePath());
        return outputPath.toAbsolutePath().toString();
    }

    /**
     * Checks if a remote URL is safe to download from, preventing SSRF attacks against internal network resources.
     */
    private boolean isSafeRemoteUrl(String remoteUrl) {
        try {
            URI uri = URI.create(remoteUrl);
            String scheme = uri.getScheme();
            if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))) {
                log.warn("Blocked non-HTTP image URL: {}", remoteUrl);
                return false;
            }

            String host = uri.getHost();
            if (host == null || host.isBlank()) {
                return false;
            }

            if (host.equalsIgnoreCase("localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
                log.warn("Blocked local hostname image URL: {}", remoteUrl);
                return false;
            }

            InetAddress address = InetAddress.getByName(host);
            if (address.isLoopbackAddress() || address.isSiteLocalAddress() || 
                address.isLinkLocalAddress() || address.isAnyLocalAddress() || 
                address.isMulticastAddress()) {
                log.warn("Blocked internal/private IP image URL: {} ({})", remoteUrl, address.getHostAddress());
                return false;
            }

            return true;
        } catch (Exception e) {
            log.warn("Invalid image URL rejected: {} ({})", remoteUrl, e.getMessage());
            return false;
        }
    }

    /**
     * Download an external image from a URL and save it to disk using OkHttpClient.
     * Sets browser User-Agent and Referer to support Pinterest and CDN-protected images.
     */
    public String downloadAndSaveImage(String remoteUrl, String productName) {
        if (remoteUrl == null || remoteUrl.isBlank()) return null;
        if (!isSafeRemoteUrl(remoteUrl)) {
            log.warn("SSRF protection blocked download of: {}", remoteUrl);
            return null;
        }

        try {
            Request request = new Request.Builder()
                    .url(remoteUrl)
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
                    .header("Referer", "https://www.pinterest.com/")
                    .header("Accept", "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8")
                    .build();

            try (Response response = httpClient.newCall(request).execute()) {
                if (!response.isSuccessful() || response.body() == null) {
                    log.warn("Failed to download image from {}: HTTP {}", remoteUrl, response.code());
                    return null;
                }

                ResponseBody body = response.body();
                String contentType = body.contentType() != null ? body.contentType().toString() : "";

                String extension = "jpg";
                if (contentType.contains("png")) extension = "png";
                else if (contentType.contains("webp")) extension = "webp";

                Path storageDir = Paths.get(storagePath);
                Files.createDirectories(storageDir);

                String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss"));
                String safeName = (productName != null && !productName.isBlank()) 
                        ? productName.replaceAll("[^a-zA-Z0-9_-]", "_").toLowerCase() 
                        : "product";
                String filename = safeName + "_retrieved_" + timestamp + "_" + UUID.randomUUID().toString().substring(0, 8) + "." + extension;

                Path outputPath = storageDir.resolve(filename);

                try (InputStream in = body.byteStream();
                     OutputStream out = Files.newOutputStream(outputPath)) {
                    byte[] buffer = new byte[8192];
                    int bytesRead;
                    int totalBytes = 0;
                    int maxBytes = 10 * 1024 * 1024; // 10MB limit

                    while ((bytesRead = in.read(buffer)) != -1) {
                        totalBytes += bytesRead;
                        if (totalBytes > maxBytes) {
                            log.warn("Remote image exceeded 10MB limit: {}", remoteUrl);
                            Files.deleteIfExists(outputPath);
                            return null;
                        }
                        out.write(buffer, 0, bytesRead);
                    }
                }

                log.info("Successfully downloaded and cached external product image: {}", outputPath.toAbsolutePath());
                return outputPath.toAbsolutePath().toString();
            }
        } catch (Exception e) {
            log.warn("Failed to download remote product image {}: {}", remoteUrl, e.getMessage());
            return null;
        }
    }

    /**
     * Delete an image file by its file path.
     */
    public void deleteImage(String filePath) {
        if (filePath == null || filePath.isBlank()) return;
        try {
            Files.deleteIfExists(Paths.get(filePath));
        } catch (IOException e) {
            log.warn("Could not delete image file {}: {}", filePath, e.getMessage());
        }
    }
}
