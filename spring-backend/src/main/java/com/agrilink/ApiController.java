package com.agrilink;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class ApiController {
    private static final List<String> PRODUCT_CATEGORIES = List.of("Grains", "Vegetables", "Fruits", "Pulses", "Oilseeds", "Coffee & Spices", "Dairy & Eggs", "Other");
    private static final List<String> EQUIPMENT_CATEGORIES = List.of("Tractors", "Harvesters", "Water Pumps", "Planters", "Sprayers", "Threshers", "Trailers", "Other");
    private static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp", "image/gif");
    private final RecordStore store;
    private final JdbcTemplate jdbc;
    @Value("${agrilink.upload-dir:uploads}") private String uploadDirectory;

    public ApiController(RecordStore store, JdbcTemplate jdbc) { this.store = store; this.jdbc = jdbc; }

    @RequestMapping(value = {"", "/**"}, method = {RequestMethod.GET, RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE})
    @Transactional
    public Object handle(HttpServletRequest request, @RequestBody(required = false) Map<String,Object> input) {
        Map<String,Object> body = input == null ? Map.of() : input;
        String path = request.getRequestURI().substring(request.getContextPath().length() + 4);
        if (path.isBlank()) path = "/";
        if (path.endsWith("/") && path.length() > 1) path = path.substring(0, path.length() - 1);
        String method = request.getMethod().toUpperCase(Locale.ROOT);
        String[] part = path.substring(1).split("/");
        Map<String,Object> user = optionalUser(request);
        long userId = user == null ? -1 : num(user.get("id"));

        if (path.equals("/product-categories") && method.equals("GET")) return categories(PRODUCT_CATEGORIES);
        if (path.equals("/equipment-categories") && method.equals("GET")) return categories(EQUIPMENT_CATEGORIES);

        if (path.equals("/auth/register") && method.equals("POST")) {
            String email = str(body.get("email")).trim().toLowerCase(Locale.ROOT);
            String password = str(body.get("password"));
            if (email.isBlank() || store.emailExists(email)) fail(HttpStatus.CONFLICT, "An account with that email already exists.");
            if (password.length() < 8) fail(HttpStatus.BAD_REQUEST, "Use a password with at least 8 characters.");
            if (str(body.get("fullName")).isBlank() || str(body.get("phone")).isBlank()) fail(HttpStatus.BAD_REQUEST, "Enter your name and phone number.");
            String accountType = "FARMER".equals(body.get("accountType")) ? "FARMER" : "CUSTOMER";
            long id = store.createUser(str(body.get("fullName")).trim(), email, password, str(body.get("phone")).trim(), accountType,
                    strOr(body.get("providerType"), "INDIVIDUAL"), str(body.get("region")).trim(), str(body.get("town")).trim());
            Map<String,Object> newUser = store.userById(id);
            return Map.of("token", store.newSession(id), "user", store.publicUser(newUser));
        }
        if (path.equals("/auth/login") && method.equals("POST")) {
            Map<String,Object> found = store.userByEmail(str(body.get("email")));
            if (found == null || !store.passwordMatches(str(body.get("password")), str(found.get("passwordHash")))) fail(HttpStatus.UNAUTHORIZED, "Email or password is incorrect.");
            return Map.of("token", store.newSession(num(found.get("id"))), "user", store.publicUser(found));
        }
        if (path.equals("/auth/me") && method.equals("GET")) return store.publicUser(requireUser(user));
        if (path.equals("/auth/logout") && method.equals("POST")) { store.deleteSession(token(request)); return Map.of("ok", true); }

        if (path.equals("/products") && method.equals("GET")) return filteredListings(store.all("products"), request, true);
        if (path.equals("/equipment") && method.equals("GET")) return filteredListings(store.all("equipment"), request, false);
        if (path.equals("/rentals/quote") && method.equals("GET")) {
            Map<String,Object> equipment = store.get("equipment", longParam(request, "equipmentId"));
            if (equipment == null) fail(HttpStatus.NOT_FOUND, "Equipment listing not found.");
            return Map.of("estimatedCost", rentalCost(equipment, request.getParameter("startAt"), request.getParameter("endAt")));
        }

        if (path.equals("/cart") && method.equals("GET")) return cart(requireUser(user));
        if (path.equals("/cart/items") && method.equals("POST")) {
            requireUser(user); Map<String,Object> product = store.get("products", num(body.get("productId")));
            if (product == null || "REMOVED".equals(product.get("status")) || decimal(product.get("quantity")) <= 0) fail(HttpStatus.BAD_REQUEST, "This product is no longer available.");
            if (num(product.get("farmerId")) == userId) fail(HttpStatus.BAD_REQUEST, "You cannot add your own listing to your cart.");
            double quantity = decimal(body.get("quantity"));
            if (quantity <= 0) fail(HttpStatus.BAD_REQUEST, "Enter a valid quantity.");
            List<Map<String,Object>> existing = store.all("cart_items").stream().filter(row -> num(row.get("ownerId")) == userId && num(row.get("productId")) == num(product.get("id"))).toList();
            double next = quantity + (existing.isEmpty() ? 0 : decimal(existing.getFirst().get("quantity")));
            if (next > decimal(product.get("quantity"))) fail(HttpStatus.BAD_REQUEST, "Only " + product.get("quantity") + " " + str(product.get("unit")).toLowerCase(Locale.ROOT) + " available.");
            if (existing.isEmpty()) { Map<String,Object> line = new LinkedHashMap<>(); line.put("ownerId", userId); line.put("productId", num(product.get("id"))); line.put("quantity", quantity); store.insert("cart_items", userId, num(product.get("id")), line); }
            else { Map<String,Object> line = existing.getFirst(); line.put("quantity", next); store.update("cart_items", num(line.get("id")), line); }
            return cart(user);
        }
        if (part.length == 3 && part[0].equals("cart") && part[1].equals("items") && method.equals("PATCH")) {
            requireUser(user); long id = parseId(part[2]); Map<String,Object> line = ownedRecord("cart_items", id, userId, "Cart item not found.");
            double quantity = decimal(body.get("quantity")); Map<String,Object> product = store.get("products", num(line.get("productId")));
            if (quantity <= 0) fail(HttpStatus.BAD_REQUEST, "Quantity must be greater than zero.");
            if (product == null || quantity > decimal(product.get("quantity"))) fail(HttpStatus.BAD_REQUEST, "Only " + (product == null ? 0 : product.get("quantity")) + " " + str(product == null ? "item" : product.get("unit")).toLowerCase(Locale.ROOT) + " available.");
            line.put("quantity", quantity); store.update("cart_items", id, line); return cart(user);
        }
        if (part.length == 3 && part[0].equals("cart") && part[1].equals("items") && method.equals("DELETE")) {
            requireUser(user); Map<String,Object> line = ownedRecord("cart_items", parseId(part[2]), userId, "Cart item not found."); store.delete("cart_items", num(line.get("id"))); return Map.of("ok", true);
        }
        if (path.equals("/cart/rentals") && method.equals("POST")) {
            requireUser(user); Map<String,Object> equipment = store.get("equipment", num(body.get("equipmentId")));
            if (equipment == null || "REMOVED".equals(equipment.get("status"))) fail(HttpStatus.BAD_REQUEST, "This equipment is no longer available.");
            if (num(equipment.get("ownerId")) == userId) fail(HttpStatus.BAD_REQUEST, "You cannot rent your own equipment.");
            LocalDateTime start = parseDateTime(body.get("startAt")); LocalDateTime end = parseDateTime(body.get("endAt"));
            double estimate = rentalCost(equipment, str(body.get("startAt")), str(body.get("endAt")));
            String key = rentalCartKey(userId, num(equipment.get("id")), start, end);
            if (store.all("rental_cart").stream().anyMatch(row -> key.equals(row.get("key")))) fail(HttpStatus.CONFLICT, "That rental period is already in your cart.");
            Map<String,Object> item = new LinkedHashMap<>(); item.put("key", key); item.put("ownerId", userId); item.put("userId", userId);
            item.put("equipmentId", equipment.get("id")); item.put("equipmentName", equipment.get("name")); item.put("ownerName", equipment.get("ownerName"));
            item.put("priceUnit", equipment.get("priceUnit")); item.put("rentalPrice", equipment.get("rentalPrice")); item.put("estimatedCost", estimate);
            item.put("startAt", body.get("startAt")); item.put("endAt", body.get("endAt")); store.insert("rental_cart", userId, num(equipment.get("id")), item);
            return item;
        }
        if (part.length == 3 && part[0].equals("cart") && part[1].equals("rentals") && method.equals("DELETE")) {
            requireUser(user); long keyId = parseId(part[2]); Map<String,Object> item = ownedRecord("rental_cart", keyId, userId, "Rental cart item not found.");
            store.delete("rental_cart", num(item.get("id"))); return Map.of("ok", true);
        }
        if (path.equals("/cart/checkout") && method.equals("POST")) return checkout(requireUser(user), body);

        if (path.equals("/orders") && method.equals("POST")) return makeOrder(requireUser(user), store.getForUpdate("products", num(body.get("productId"))), decimal(body.get("quantity")), body);
        if (path.equals("/orders/mine") && method.equals("GET")) return store.all("orders").stream().filter(row -> num(row.get("customerId")) == userId).toList();
        if (path.equals("/orders/sales") && method.equals("GET")) return store.all("orders").stream().filter(row -> num(row.get("farmerId")) == userId).toList();
        if (part.length == 3 && part[0].equals("orders") && part[2].equals("status") && method.equals("PATCH")) return updateOrderStatus(requireUser(user), parseId(part[1]), str(body.get("status")));

        if (path.equals("/my/products") && method.equals("GET")) return store.all("products").stream().filter(row -> num(row.get("farmerId")) == userId).toList();
        if (path.equals("/my/equipment") && method.equals("GET")) return store.all("equipment").stream().filter(row -> num(row.get("ownerId")) == userId).toList();
        if ((path.equals("/products") || path.equals("/equipment")) && method.equals("POST")) return createListing(requireFarmer(user), body, path.equals("/products"));
        if (part.length == 2 && (part[0].equals("products") || part[0].equals("equipment")) && (method.equals("PUT") || method.equals("DELETE"))) return editListing(requireFarmer(user), parseId(part[1]), body, part[0].equals("products"), method);

        if (path.equals("/rentals") && method.equals("POST")) return makeRental(requireUser(user), body);
        if (path.equals("/rentals/mine") && method.equals("GET")) return store.all("rentals").stream().filter(row -> num(row.get("renterId")) == userId).toList();
        if (path.equals("/rentals/received") && method.equals("GET")) return store.all("rentals").stream().filter(row -> num(row.get("ownerId")) == userId).toList();
        if (part.length == 3 && part[0].equals("rentals") && part[2].equals("status") && method.equals("PATCH")) return updateRentalStatus(requireUser(user), parseId(part[1]), str(body.get("status")));

        if (path.equals("/messages/contacts") && method.equals("GET")) {
            Map<String,Object> me = requireUser(user); String q = str(request.getParameter("q")).toLowerCase(Locale.ROOT).trim();
            return jdbc.query("SELECT * FROM users WHERE id<>? AND (LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR phone LIKE ? OR LOWER(town) LIKE ? OR LOWER(region) LIKE ?) ORDER BY full_name LIMIT 30",
                    (rs, row) -> { Map<String,Object> u = new LinkedHashMap<>(); u.put("id", rs.getLong("id")); u.put("name", rs.getString("full_name")); u.put("email", rs.getString("email")); u.put("accountType", rs.getString("account_type")); u.put("location", String.join(", ", List.of(rs.getString("town"), rs.getString("region")).stream().filter(x -> x != null && !x.isBlank()).toList())); return u; },
                    num(me.get("id")), "%" + q + "%", "%" + q + "%", "%" + q + "%", "%" + q + "%", "%" + q + "%");
        }
        if (path.equals("/messages") && method.equals("GET")) return store.all("messages").stream().filter(row -> num(row.get("senderId")) == userId || num(row.get("recipientId")) == userId).toList();
        if (path.equals("/messages") && method.equals("POST")) return sendMessage(requireUser(user), body);
        if (path.equals("/notifications/read") && method.equals("PATCH")) {
            requireUser(user); for (Map<String,Object> note : store.all("notifications")) if (num(note.get("userId")) == userId && !Boolean.TRUE.equals(note.get("read"))) { note.put("read", true); store.update("notifications", num(note.get("id")), note); } return Map.of("ok", true);
        }
        if (path.equals("/notifications") && method.equals("GET")) return store.all("notifications").stream().filter(row -> num(row.get("userId")) == userId).toList();

        if (path.equals("/reviews") && method.equals("POST")) return createReview(requireUser(user), body);
        if (path.equals("/payments") && method.equals("GET")) return store.all("payments").stream().filter(row -> num(row.get("userId")) == userId).toList();
        if (part.length == 3 && part[0].equals("payments") && method.equals("POST")) return createPayment(requireUser(user), part[1], parseId(part[2]), body);

        fail(HttpStatus.NOT_FOUND, "API route not found: " + method + " " + path);
        return null;
    }

    @PostMapping(value = "/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String,Object> upload(@RequestPart("file") MultipartFile file, HttpServletRequest request) {
        requireUser(optionalUser(request));
        if (file.isEmpty() || file.getSize() > 5L * 1024 * 1024) fail(HttpStatus.BAD_REQUEST, "Choose an image smaller than 5 MB.");
        String contentType = file.getContentType() == null ? "" : file.getContentType().toLowerCase(Locale.ROOT);
        if (!IMAGE_TYPES.contains(contentType)) fail(HttpStatus.BAD_REQUEST, "Choose a JPG, PNG, WEBP, or GIF image.");
        String extension = switch (contentType) { case "image/jpeg" -> ".jpg"; case "image/png" -> ".png"; case "image/webp" -> ".webp"; default -> ".gif"; };
        String name = UUID.randomUUID() + extension;
        try { Path directory = Path.of(uploadDirectory).toAbsolutePath().normalize(); Files.createDirectories(directory); file.transferTo(directory.resolve(name)); }
        catch (IOException e) { throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not save the uploaded photo."); }
        return Map.of("url", "/uploads/" + name);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public org.springframework.http.ResponseEntity<Map<String,String>> duplicate(DataIntegrityViolationException exception) {
        return org.springframework.http.ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "This record already exists or conflicts with saved data."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public org.springframework.http.ResponseEntity<Map<String,String>> expectedError(ResponseStatusException exception) {
        String message = exception.getReason() == null ? "The request could not be completed." : exception.getReason();
        return org.springframework.http.ResponseEntity.status(exception.getStatusCode()).body(Map.of("message", message));
    }

    private Object checkout(Map<String,Object> user, Map<String,Object> body) {
        long userId = num(user.get("id")); List<Map<String,Object>> lines = store.all("cart_items").stream().filter(row -> num(row.get("ownerId")) == userId).toList();
        if (lines.isEmpty()) return List.of();
        if (str(body.get("deliveryAddress")).isBlank()) fail(HttpStatus.BAD_REQUEST, "Enter a delivery or pickup location.");
        if (str(body.get("nationalId")).replaceAll("[^A-Za-z0-9]", "").length() < 4) fail(HttpStatus.BAD_REQUEST, "Enter your national ID to place product orders.");
        Map<Long,List<Map<String,Object>>> groups = new LinkedHashMap<>();
        for (Map<String,Object> line : lines) {
            Map<String,Object> product = store.getForUpdate("products", num(line.get("productId")));
            if (product == null || decimal(line.get("quantity")) > decimal(product.get("quantity"))) fail(HttpStatus.CONFLICT, (product == null ? "A product" : product.get("name")) + " no longer has enough stock.");
            groups.computeIfAbsent(num(product.get("farmerId")), ignored -> new ArrayList<>()).add(Map.of("product", product, "line", line));
        }
        List<Map<String,Object>> orders = new ArrayList<>();
        for (List<Map<String,Object>> group : groups.values()) {
            Map<String,Object> first = cast(group.getFirst().get("product")); long farmerId = num(first.get("farmerId"));
            Map<String,Object> order = new LinkedHashMap<>(); order.put("customerId", userId); order.put("customerName", user.get("fullName"));
            order.put("farmerId", farmerId); order.put("farmerName", first.get("farmerName")); order.put("productId", null);
            order.put("productName", group.size() + " product item" + (group.size() == 1 ? "" : "s")); order.put("total", 0);
            order.put("deliveryAddress", body.get("deliveryAddress")); order.put("notes", str(body.get("notes"))); order.put("buyerIdentityProvided", true); order.put("status", "PENDING"); order.put("createdAt", now());
            List<Map<String,Object>> items = new ArrayList<>(); double total = 0;
            for (Map<String,Object> pair : group) {
                Map<String,Object> product = cast(pair.get("product")); Map<String,Object> line = cast(pair.get("line")); double qty = decimal(line.get("quantity"));
                double remaining = Math.max(0, decimal(product.get("quantity")) - qty); product.put("quantity", round(remaining)); if (remaining <= 0) product.put("status", "SOLD_OUT"); store.update("products", num(product.get("id")), product);
                Map<String,Object> item = new LinkedHashMap<>(); item.put("productId", product.get("id")); item.put("productName", product.get("name")); item.put("quantity", qty); item.put("unit", product.get("unit")); item.put("price", product.get("price")); items.add(item); total += qty * decimal(product.get("price"));
            }
            order.put("items", items); order.put("total", round(total)); Map<String,Object> saved = store.insert("orders", userId, farmerId, order);
            notifyUser(farmerId, "New product order", str(user.get("fullName")) + " placed an order for " + saved.get("productName") + ".");
            notifyUser(userId, "Order placed", "Your order for " + saved.get("productName") + " was sent to " + first.get("farmerName") + "."); orders.add(saved);
        }
        lines.forEach(line -> store.delete("cart_items", num(line.get("id")))); return orders;
    }

    private Map<String,Object> makeOrder(Map<String,Object> user, Map<String,Object> product, double quantity, Map<String,Object> details) {
        if (product == null || "REMOVED".equals(product.get("status"))) fail(HttpStatus.BAD_REQUEST, "This product is no longer available.");
        if (quantity <= 0) fail(HttpStatus.BAD_REQUEST, "Enter a valid quantity.");
        if (quantity > decimal(product.get("quantity"))) fail(HttpStatus.CONFLICT, "Only " + product.get("quantity") + " " + str(product.get("unit")).toLowerCase(Locale.ROOT) + " available for " + product.get("name") + ".");
        if (str(details.get("deliveryAddress")).isBlank()) fail(HttpStatus.BAD_REQUEST, "Enter a delivery or pickup location.");
        if (str(details.get("nationalId")).replaceAll("[^A-Za-z0-9]", "").length() < 4) fail(HttpStatus.BAD_REQUEST, "Enter your national ID to place this order.");
        double remaining = decimal(product.get("quantity")) - quantity; product.put("quantity", round(remaining)); if (remaining <= 0) product.put("status", "SOLD_OUT"); store.update("products", num(product.get("id")), product);
        Map<String,Object> order = new LinkedHashMap<>(); order.put("customerId", user.get("id")); order.put("customerName", user.get("fullName")); order.put("farmerId", product.get("farmerId")); order.put("farmerName", product.get("farmerName"));
        order.put("productId", product.get("id")); order.put("productName", product.get("name")); order.put("quantity", quantity); order.put("unit", product.get("unit")); order.put("total", round(quantity * decimal(product.get("price"))));
        order.put("deliveryAddress", details.get("deliveryAddress")); order.put("notes", str(details.get("notes"))); order.put("buyerIdentityProvided", true); order.put("status", "PENDING"); order.put("createdAt", now());
        Map<String,Object> saved = store.insert("orders", num(user.get("id")), num(product.get("farmerId")), order);
        notifyUser(num(product.get("farmerId")), "New product order", user.get("fullName") + " placed an order for " + product.get("name") + ".");
        notifyUser(num(user.get("id")), "Order placed", "Your order for " + product.get("name") + " was sent to " + product.get("farmerName") + "."); return saved;
    }

    private Object createListing(Map<String,Object> owner, Map<String,Object> body, boolean product) {
        int categoryId = (int)num(body.get("categoryId")); String category = categoryName(product, categoryId);
        if (category == null) fail(HttpStatus.BAD_REQUEST, "Choose a valid category.");
        String name = str(body.get("name")).trim(); if (name.isBlank()) fail(HttpStatus.BAD_REQUEST, "Enter a listing name.");
        String sellerNationalId = normalizeNationalId(body.get("nationalId"));
        String lastFour = sellerNationalId.substring(sellerNationalId.length() - 4); List<String> images = stringList(body.get("imageUrls"));
        Map<String,Object> item = new LinkedHashMap<>(); long ownerId = num(owner.get("id"));
        if (product) { item.put("farmerId", ownerId); item.put("farmerName", owner.get("fullName")); item.put("farmerLocation", joined(owner.get("town"), owner.get("region"))); item.put("farmerPhone", owner.get("phone")); }
        else { item.put("ownerId", ownerId); item.put("ownerName", owner.get("fullName")); item.put("ownerPhone", owner.get("phone")); }
        item.put("sellerNationalId", sellerNationalId); item.put("sellerNationalIdLast4", lastFour); item.put("name", name); item.put("categoryId", categoryId); item.put("category", category);
        item.put("description", str(body.get("description"))); item.put("location", str(body.get("location"))); item.put("images", images); item.put("status", "AVAILABLE");
        if (product) { double price = decimal(body.get("price")), qty = decimal(body.get("quantity")); if (price <= 0 || qty <= 0) fail(HttpStatus.BAD_REQUEST, "Enter a valid price and available quantity."); item.put("price", price); item.put("quantity", qty); item.put("unit", strOr(body.get("unit"), "KG")); }
        else { double price = decimal(body.get("rentalPrice")); if (price <= 0) fail(HttpStatus.BAD_REQUEST, "Enter a valid rental price."); item.put("rentalPrice", price); item.put("priceUnit", strOr(body.get("priceUnit"), "DAILY")); item.put("condition", strOr(body.get("condition"), "GOOD")); item.put("availableFrom", body.get("availableFrom")); item.put("availableTo", body.get("availableTo")); item.put("instructions", str(body.get("instructions"))); }
        return store.insert(product ? "products" : "equipment", ownerId, null, item);
    }

    private Object editListing(Map<String,Object> owner, long id, Map<String,Object> body, boolean product, String method) {
        String table = product ? "products" : "equipment"; Map<String,Object> item = store.get(table, id); long ownerId = num(owner.get("id"));
        if (item == null || num(product ? item.get("farmerId") : item.get("ownerId")) != ownerId) fail(HttpStatus.NOT_FOUND, "Listing not found or does not belong to your account.");
        if (method.equals("DELETE")) { item.put("status", "REMOVED"); store.update(table, id, item); return Map.of("ok", true); }
        int categoryId = (int)num(body.get("categoryId")); String category = categoryName(product, categoryId); if (category == null) fail(HttpStatus.BAD_REQUEST, "Choose a valid category.");
        if (!str(body.get("name")).isBlank()) item.put("name", str(body.get("name")).trim()); item.put("description", str(body.get("description"))); item.put("categoryId", categoryId); item.put("category", category); item.put("location", str(body.get("location")));
        List<String> images = stringList(body.get("imageUrls")); if (!images.isEmpty()) item.put("images", images);
        if (!str(body.get("nationalId")).isBlank()) {
            String sellerNationalId = normalizeNationalId(body.get("nationalId"));
            item.put("sellerNationalId", sellerNationalId);
            item.put("sellerNationalIdLast4", sellerNationalId.substring(sellerNationalId.length() - 4));
        }
        if (product) { double price = decimal(body.get("price")), qty = decimal(body.get("quantity")); if (price <= 0 || qty <= 0) fail(HttpStatus.BAD_REQUEST, "Enter a valid price and available quantity."); item.put("price", price); item.put("quantity", qty); item.put("unit", strOr(body.get("unit"), "KG")); if (qty > 0 && "SOLD_OUT".equals(item.get("status"))) item.put("status", "AVAILABLE"); }
        else { double price = decimal(body.get("rentalPrice")); if (price <= 0) fail(HttpStatus.BAD_REQUEST, "Enter a valid rental price."); item.put("rentalPrice", price); item.put("priceUnit", strOr(body.get("priceUnit"), "DAILY")); item.put("condition", strOr(body.get("condition"), "GOOD")); item.put("availableFrom", body.get("availableFrom")); item.put("availableTo", body.get("availableTo")); item.put("instructions", str(body.get("instructions"))); }
        store.update(table, id, item); return item;
    }

    private Map<String,Object> makeRental(Map<String,Object> user, Map<String,Object> body) {
        Map<String,Object> equipment = store.get("equipment", num(body.get("equipmentId")));
        if (equipment == null || "REMOVED".equals(equipment.get("status"))) fail(HttpStatus.BAD_REQUEST, "This equipment is no longer available.");
        long userId = num(user.get("id")), equipmentId = num(equipment.get("id")), ownerId = num(equipment.get("ownerId"));
        if (ownerId == userId) fail(HttpStatus.BAD_REQUEST, "You cannot rent your own equipment.");
        LocalDateTime start = parseDateTime(body.get("startAt")), end = parseDateTime(body.get("endAt")); double estimate = rentalCost(equipment, str(body.get("startAt")), str(body.get("endAt")));
        LocalDate startDate = start.toLocalDate(), endDate = end.toLocalDate();
        if (equipment.get("availableFrom") != null && !str(equipment.get("availableFrom")).isBlank() && startDate.isBefore(LocalDate.parse(str(equipment.get("availableFrom"))))) fail(HttpStatus.BAD_REQUEST, "The equipment is not available that early.");
        if (equipment.get("availableTo") != null && !str(equipment.get("availableTo")).isBlank() && endDate.isAfter(LocalDate.parse(str(equipment.get("availableTo"))))) fail(HttpStatus.BAD_REQUEST, "The equipment is not available that late.");
        if (overlaps(equipmentId, start, end, 0)) fail(HttpStatus.CONFLICT, "This equipment already has a request for part of that period.");
        Map<String,Object> rental = new LinkedHashMap<>(); rental.put("equipmentId", equipmentId); rental.put("equipmentName", equipment.get("name")); rental.put("renterId", userId); rental.put("renterName", user.get("fullName"));
        rental.put("ownerId", ownerId); rental.put("ownerName", equipment.get("ownerName")); rental.put("startAt", body.get("startAt")); rental.put("endAt", body.get("endAt")); rental.put("estimatedCost", estimate); rental.put("notes", str(body.get("notes"))); rental.put("status", "PENDING"); rental.put("createdAt", now());
        Map<String,Object> saved = store.insert("rentals", userId, ownerId, rental); notifyUser(ownerId, "New rental request", user.get("fullName") + " requested " + equipment.get("name") + "."); notifyUser(userId, "Rental request sent", "Your request for " + equipment.get("name") + " was sent to " + equipment.get("ownerName") + "."); return saved;
    }

    private Object updateOrderStatus(Map<String,Object> user, long id, String status) {
        Map<String,Object> order = store.get("orders", id); if (order == null) fail(HttpStatus.NOT_FOUND, "Order not found.");
        if (num(order.get("farmerId")) != num(user.get("id"))) fail(HttpStatus.FORBIDDEN, "Only this listing's farmer can update the order.");
        if (!List.of("ACCEPTED", "PROCESSING", "READY", "COMPLETED", "REJECTED").contains(status)) fail(HttpStatus.BAD_REQUEST, "Invalid order status.");
        if ("REJECTED".equals(order.get("status")) && !status.equals("REJECTED")) fail(HttpStatus.BAD_REQUEST, "A rejected order cannot be reopened.");
        if (status.equals("REJECTED") && !status.equals(order.get("status"))) restoreOrderStock(order);
        order.put("status", status); store.update("orders", id, order); notifyUser(num(order.get("customerId")), "Order updated", "Your " + order.get("productName") + " order is now " + status.toLowerCase(Locale.ROOT) + "."); return order;
    }

    private void restoreOrderStock(Map<String,Object> order) {
        if (order.get("items") instanceof List<?> items) { for (Object raw : items) { Map<String,Object> line = cast(raw); Map<String,Object> p = store.get("products", num(line.get("productId"))); restoreProduct(p, decimal(line.get("quantity"))); } }
        else { Map<String,Object> p = store.get("products", num(order.get("productId"))); restoreProduct(p, decimal(order.get("quantity"))); }
    }
    private void restoreProduct(Map<String,Object> product, double quantity) { if (product != null) { product.put("quantity", round(decimal(product.get("quantity")) + quantity)); if (decimal(product.get("quantity")) > 0) product.put("status", "AVAILABLE"); store.update("products", num(product.get("id")), product); } }

    private Object updateRentalStatus(Map<String,Object> user, long id, String status) {
        Map<String,Object> rental = store.get("rentals", id); if (rental == null) fail(HttpStatus.NOT_FOUND, "Rental request not found.");
        long userId = num(user.get("id")); boolean owner = num(rental.get("ownerId")) == userId, renter = num(rental.get("renterId")) == userId;
        if (!owner && !renter) fail(HttpStatus.FORBIDDEN, "You cannot update this rental request.");
        List<String> allowed = owner ? List.of("APPROVED", "REJECTED", "ACTIVE", "RETURNED", "COMPLETED") : List.of("CANCELLED");
        if (!allowed.contains(status)) fail(HttpStatus.BAD_REQUEST, "Invalid rental status.");
        if (status.equals("APPROVED") && overlaps(num(rental.get("equipmentId")), parseDateTime(rental.get("startAt")), parseDateTime(rental.get("endAt")), id)) fail(HttpStatus.CONFLICT, "Another rental request now overlaps this period.");
        rental.put("status", status); store.update("rentals", id, rental); notifyUser(owner ? num(rental.get("renterId")) : num(rental.get("ownerId")), "Rental updated", "The " + rental.get("equipmentName") + " request is now " + status.toLowerCase(Locale.ROOT) + "."); return rental;
    }

    private Map<String,Object> sendMessage(Map<String,Object> user, Map<String,Object> body) {
        long recipientId = num(body.get("recipientId")); Map<String,Object> recipient = store.userById(recipientId); String content = str(body.get("body")).trim();
        if (recipient == null) fail(HttpStatus.BAD_REQUEST, "Choose a contact account that exists."); if (content.isBlank()) fail(HttpStatus.BAD_REQUEST, "Write a message before sending.");
        Map<String,Object> message = new LinkedHashMap<>(); message.put("senderId", user.get("id")); message.put("senderName", user.get("fullName")); message.put("recipientId", recipientId); message.put("recipientName", recipient.get("fullName")); message.put("body", content); message.put("createdAt", now());
        Map<String,Object> saved = store.insert("messages", num(user.get("id")), recipientId, message); notifyUser(recipientId, "New message", user.get("fullName") + " sent you a message."); return saved;
    }

    private Object createReview(Map<String,Object> user, Map<String,Object> body) {
        long userId = num(user.get("id")); Map<String,Object> order = body.get("orderId") == null ? null : store.get("orders", num(body.get("orderId")));
        Map<String,Object> rental = body.get("rentalId") == null ? null : store.get("rentals", num(body.get("rentalId")));
        if (order != null && (num(order.get("customerId")) != userId || !"COMPLETED".equals(order.get("status")))) order = null;
        if (rental != null && (num(rental.get("renterId")) != userId || !"COMPLETED".equals(rental.get("status")))) rental = null;
        if (order == null && rental == null) fail(HttpStatus.BAD_REQUEST, "Reviews are available after an order or rental is completed.");
        int rating = (int)num(body.get("rating")); if (rating < 1 || rating > 5) fail(HttpStatus.BAD_REQUEST, "Rating must be between 1 and 5.");
        long orderId = order == null ? 0 : num(order.get("id")), rentalId = rental == null ? 0 : num(rental.get("id"));
        boolean exists = store.all("reviews").stream().anyMatch(row -> num(row.get("userId")) == userId && num(row.get("orderId")) == orderId && num(row.get("rentalId")) == rentalId);
        if (exists) fail(HttpStatus.CONFLICT, "You have already reviewed this activity.");
        Map<String,Object> review = new LinkedHashMap<>(); review.put("userId", userId); review.put("reviewerName", user.get("fullName")); review.put("orderId", order == null ? null : order.get("id")); review.put("rentalId", rental == null ? null : rental.get("id")); review.put("rating", rating); review.put("comment", str(body.get("comment")).trim()); review.put("createdAt", now()); return store.insert("reviews", userId, orderId > 0 ? orderId : (rentalId > 0 ? rentalId : null), review);
    }

    private Object createPayment(Map<String,Object> user, String type, long itemId, Map<String,Object> body) {
        long userId = num(user.get("id")); Map<String,Object> order = type.equals("order") ? store.get("orders", itemId) : null; Map<String,Object> rental = type.equals("rental") ? store.get("rentals", itemId) : null;
        if (order != null && num(order.get("customerId")) != userId) order = null; if (rental != null && num(rental.get("renterId")) != userId) rental = null;
        if (order == null && rental == null) fail(HttpStatus.NOT_FOUND, "Payment activity not found.");
        String method = str(body.get("method")).trim().toUpperCase(Locale.ROOT); if (!List.of("TELEBIRR", "BANK_TRANSFER", "CASH_ON_DELIVERY").contains(method)) fail(HttpStatus.BAD_REQUEST, "Choose TELEBIRR, BANK_TRANSFER, or CASH_ON_DELIVERY.");
        Map<String,Object> payment = new LinkedHashMap<>(); payment.put("userId", userId); payment.put("orderId", order == null ? null : order.get("id")); payment.put("rentalId", rental == null ? null : rental.get("id")); payment.put("amount", order == null ? rental.get("estimatedCost") : order.get("total")); payment.put("method", method); payment.put("referenceCode", str(body.get("referenceCode")).trim()); payment.put("status", "PENDING"); payment.put("createdAt", now()); return store.insert("payments", userId, itemId, payment);
    }

    private Map<String,Object> cart(Map<String,Object> user) {
        long id = num(user.get("id")); List<Map<String,Object>> items = new ArrayList<>(); double total = 0;
        for (Map<String,Object> line : store.all("cart_items")) if (num(line.get("ownerId")) == id) { Map<String,Object> product = store.get("products", num(line.get("productId"))); if (product == null) continue;
            Map<String,Object> value = new LinkedHashMap<>(); value.put("id", line.get("id")); value.put("productId", product.get("id")); value.put("productName", product.get("name")); value.put("farmerName", product.get("farmerName")); value.put("farmerId", product.get("farmerId"));
            List<String> images = stringList(product.get("images")); value.put("imageUrl", images.isEmpty() ? null : images.getFirst()); value.put("price", product.get("price")); value.put("unit", product.get("unit")); value.put("quantity", line.get("quantity")); double subtotal = decimal(line.get("quantity")) * decimal(product.get("price")); value.put("subtotal", round(subtotal)); total += subtotal; items.add(value);
        }
        List<Map<String,Object>> rentals = store.all("rental_cart").stream().filter(row -> num(row.get("ownerId")) == id).toList(); return Map.of("items", items, "total", round(total), "rentals", rentals);
    }

    private List<Map<String,Object>> filteredListings(List<Map<String,Object>> rows, HttpServletRequest request, boolean product) {
        String q = str(request.getParameter("q")).trim().toLowerCase(Locale.ROOT), location = str(request.getParameter("location")).trim().toLowerCase(Locale.ROOT);
        String category = request.getParameter("categoryId"), maximum = request.getParameter("maxPrice");
        return rows.stream().filter(row -> !"REMOVED".equals(row.get("status")) && (!product || decimal(row.get("quantity")) > 0))
                .filter(row -> q.isBlank() || List.of("name", "description", "category", "location", product ? "farmerName" : "ownerName").stream().map(key -> str(row.get(key)).toLowerCase(Locale.ROOT)).anyMatch(value -> value.contains(q)))
                .filter(row -> category == null || category.isBlank() || num(row.get("categoryId")) == parseLong(category))
                .filter(row -> location.isBlank() || str(row.get("location")).toLowerCase(Locale.ROOT).contains(location))
                .filter(row -> maximum == null || maximum.isBlank() || decimal(row.get(product ? "price" : "rentalPrice")) <= parseDouble(maximum)).toList();
    }

    private void notifyUser(long userId, String title, String message) { Map<String,Object> note = new LinkedHashMap<>(); note.put("userId", userId); note.put("title", title); note.put("body", message); note.put("read", false); note.put("createdAt", now()); store.insert("notifications", userId, null, note); }
    private Map<String,Object> requireFarmer(Map<String,Object> user) { Map<String,Object> found = requireUser(user); if (!"FARMER".equals(found.get("accountType"))) fail(HttpStatus.FORBIDDEN, "Only farmer accounts can publish products and equipment."); return found; }
    private Map<String,Object> requireUser(Map<String,Object> user) { if (user == null) fail(HttpStatus.UNAUTHORIZED, "Please sign in to continue."); return user; }
    private Map<String,Object> optionalUser(HttpServletRequest request) { String value = token(request); return value.isBlank() ? null : store.userByToken(value); }
    private String token(HttpServletRequest request) { String auth = request.getHeader("Authorization"); return auth != null && auth.startsWith("Bearer ") ? auth.substring(7).trim() : ""; }
    private Map<String,Object> ownedRecord(String table, long id, long userId, String message) { Map<String,Object> row = store.get(table, id); if (row == null || num(row.get("ownerId")) != userId) fail(HttpStatus.NOT_FOUND, message); return row; }
    private Map<String,Object> createCategories(List<String> names) { return Map.of(); }
    private List<Map<String,Object>> categories(List<String> names) { List<Map<String,Object>> result = new ArrayList<>(); for (int i = 0; i < names.size(); i++) result.add(Map.of("id", i + 1, "name", names.get(i), "description", names.get(i))); return result; }
    private String categoryName(boolean product, int id) { List<String> names = product ? PRODUCT_CATEGORIES : EQUIPMENT_CATEGORIES; return id >= 1 && id <= names.size() ? names.get(id - 1) : null; }
    private String normalizeNationalId(Object input) { String clean = str(input).replaceAll("[^A-Za-z0-9]", ""); if (clean.length() < 4) fail(HttpStatus.BAD_REQUEST, "Enter at least four characters for the seller National ID."); return clean; }

    private double rentalCost(Map<String,Object> equipment, String startText, String endText) {
        LocalDateTime start = parseDateTime(startText), end = parseDateTime(endText); if (!end.isAfter(start)) fail(HttpStatus.BAD_REQUEST, "Invalid rental period.");
        String unit = str(equipment.get("priceUnit")); long periods;
        if (unit.equals("HOURLY")) periods = Math.max(1, Duration.between(start, end).toHours());
        else { long days = Math.max(1, java.time.temporal.ChronoUnit.DAYS.between(start.toLocalDate(), end.toLocalDate()) + 1); periods = unit.equals("WEEKLY") ? Math.max(1, (long)Math.ceil(days / 7.0)) : days; }
        return round(decimal(equipment.get("rentalPrice")) * periods);
    }
    private boolean overlaps(long equipmentId, LocalDateTime start, LocalDateTime end, long exceptId) { return store.all("rentals").stream().anyMatch(row -> num(row.get("id")) != exceptId && num(row.get("equipmentId")) == equipmentId && !List.of("REJECTED", "CANCELLED").contains(row.get("status")) && start.isBefore(parseDateTime(row.get("endAt"))) && parseDateTime(row.get("startAt")).isBefore(end)); }
    private LocalDateTime parseDateTime(Object value) { try { return LocalDateTime.parse(str(value)); } catch (RuntimeException e) { fail(HttpStatus.BAD_REQUEST, "Choose a valid rental start and end."); return null; } }
    private String rentalCartKey(long user, long equipment, LocalDateTime start, LocalDateTime end) { return user + ":" + equipment + ":" + start + ":" + end; }
    private static String now() { return java.time.Instant.now().toString(); }
    private static String joined(Object first, Object second) { return List.of(str(first), str(second)).stream().filter(value -> !value.isBlank()).collect(Collectors.joining(", ")); }
    private static List<String> stringList(Object value) { if (!(value instanceof List<?> list)) return List.of(); return list.stream().map(ApiController::str).filter(v -> !v.isBlank()).toList(); }
    @SuppressWarnings("unchecked") private static Map<String,Object> cast(Object value) { return (Map<String,Object>)value; }
    private static String str(Object value) { return value == null ? "" : String.valueOf(value); }
    private static String strOr(Object value, String fallback) { String text = str(value); return text.isBlank() ? fallback : text; }
    private static long num(Object value) { return value instanceof Number n ? n.longValue() : parseLong(str(value)); }
    private static double decimal(Object value) { return value instanceof Number n ? n.doubleValue() : parseDouble(str(value)); }
    private static long parseLong(String value) { try { return Long.parseLong(value); } catch (Exception e) { return 0; } }
    private static double parseDouble(String value) { try { double n = Double.parseDouble(value); return Double.isFinite(n) ? n : 0; } catch (Exception e) { return 0; } }
    private static long longParam(HttpServletRequest request, String name) { return parseLong(request.getParameter(name)); }
    private static long parseId(String value) { long id = parseLong(value); if (id <= 0) fail(HttpStatus.BAD_REQUEST, "Invalid record ID."); return id; }
    private static double round(double value) { return Math.round(value * 100.0) / 100.0; }
    private static void fail(HttpStatus status, String message) { throw new ResponseStatusException(status, message); }
}
