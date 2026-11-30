package com.agrilink;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.SecureRandom;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class RecordStore implements ApplicationRunner {
    private static final Set<String> TABLES = Set.of("products", "equipment", "cart_items", "rental_cart", "orders", "rentals", "messages", "notifications", "reviews", "payments");
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    public RecordStore(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Override
    public void run(ApplicationArguments args) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM users", Integer.class);
        if (count != null && count == 0) seed();
    }

    private void seed() {
        long farmer = createUser("Abebe Mekonnen", "farmer@agrilink.demo", "agrilink123", "0911000001", "FARMER", "INDIVIDUAL", "Amhara", "Bahir Dar");
        createUser("Sara Bekele", "customer@agrilink.demo", "agrilink123", "0911000002", "CUSTOMER", "INDIVIDUAL", "Amhara", "Debre Berhan");
        String[] productNames = {"Red teff", "Fresh tomatoes", "Arabica coffee beans", "Yellow maize", "Red onions"};
        String[] productImages = {
            "https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=900&q=80",
            "https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=900&q=80",
            "https://images.unsplash.com/photo-1595841696677-6489ff3f8cd1?auto=format&fit=crop&w=900&q=80",
            "https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=900&q=80",
            "https://images.unsplash.com/photo-1501436513145-30f24e19fcc4?auto=format&fit=crop&w=900&q=80"
        };
        String[] descriptions = {"Carefully cleaned red teff from this season's harvest.", "Ripe tomatoes picked fresh and ready for collection.", "Aromatic Arabica coffee beans from Ethiopian farms.", "Dry, sorted maize available in bulk.", "Firm red onions available by the kilogram."};
        String[] locations = {"Bahir Dar", "Debre Berhan", "Jimma", "Hawassa", "Bahir Dar"};
        double[] prices = {7800, 95, 680, 5400, 72};
        double[] quantities = {24, 180, 90, 40, 250};
        int[] categories = {1, 2, 6, 1, 2};
        String[] units = {"QUINTAL", "KG", "KG", "QUINTAL", "KG"};
        for (int i = 0; i < productNames.length; i++) {
            Map<String,Object> p = new LinkedHashMap<>();
            p.put("farmerId", farmer); p.put("farmerName", "Abebe Mekonnen"); p.put("farmerLocation", "Bahir Dar, Amhara");
            p.put("farmerPhone", "0911000001"); p.put("sellerNationalIdLast4", "4821"); p.put("name", productNames[i]);
            p.put("categoryId", categories[i]); p.put("category", productCategory(categories[i])); p.put("description", descriptions[i]);
            p.put("price", prices[i]); p.put("quantity", quantities[i]); p.put("unit", units[i]); p.put("location", locations[i]);
            p.put("images", List.of(productImages[i])); p.put("status", "AVAILABLE"); insert("products", farmer, null, p);
        }
        String[] equipmentNames = {"Massey Ferguson tractor", "Portable water pump", "Small grain thresher"};
        String[] equipmentPhotos = {
            "https://images.unsplash.com/photo-1530267981375-f0de937f5f13?auto=format&fit=crop&w=900&q=80",
            "https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=900&q=80",
            "https://images.unsplash.com/photo-1589923188900-85dae523342b?auto=format&fit=crop&w=900&q=80"
        };
        double[] rentalPrices = {4500, 550, 1200}; int[] equipmentCategories = {1, 3, 6};
        String[] equipmentLocations = {"Bahir Dar", "Debre Berhan", "Hawassa"};
        String[] equipmentDescriptions = {"Reliable tractor suitable for ploughing and general farm work.", "Portable irrigation pump with hoses included.", "Well-maintained thresher for small and medium farms."};
        for (int i = 0; i < equipmentNames.length; i++) {
            Map<String,Object> e = new LinkedHashMap<>(); e.put("ownerId", farmer); e.put("ownerName", "Abebe Mekonnen");
            e.put("ownerPhone", "0911000001"); e.put("sellerNationalIdLast4", "4821"); e.put("name", equipmentNames[i]);
            e.put("categoryId", equipmentCategories[i]); e.put("category", equipmentCategory(equipmentCategories[i]));
            e.put("description", equipmentDescriptions[i]); e.put("rentalPrice", rentalPrices[i]); e.put("priceUnit", "DAILY");
            e.put("condition", "GOOD"); e.put("location", equipmentLocations[i]); e.put("images", List.of(equipmentPhotos[i]));
            e.put("status", "AVAILABLE"); insert("equipment", farmer, null, e);
        }
    }

    private static String productCategory(int id) { return List.of("Grains", "Vegetables", "Fruits", "Pulses", "Oilseeds", "Coffee & Spices", "Dairy & Eggs", "Other").get(id - 1); }
    private static String equipmentCategory(int id) { return List.of("Tractors", "Harvesters", "Water Pumps", "Planters", "Sprayers", "Threshers", "Trailers", "Other").get(id - 1); }

    public long createUser(String name, String email, String password, String phone, String type, String provider, String region, String town) {
        jdbc.update("INSERT INTO users(email,password_hash,full_name,phone,account_type,provider_type,region,town) VALUES(?,?,?,?,?,?,?,?)",
                email.trim().toLowerCase(), passwords.encode(password), name, phone, type, provider, region, town);
        return jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email.trim().toLowerCase());
    }

    public Map<String,Object> userByEmail(String email) {
        List<Map<String,Object>> rows = jdbc.queryForList("SELECT * FROM users WHERE email=?", email.trim().toLowerCase());
        return rows.isEmpty() ? null : userMap(rows.getFirst());
    }

    public Map<String,Object> userById(long id) {
        List<Map<String,Object>> rows = jdbc.queryForList("SELECT * FROM users WHERE id=?", id);
        return rows.isEmpty() ? null : userMap(rows.getFirst());
    }

    public Map<String,Object> userByToken(String token) {
        List<Map<String,Object>> rows = jdbc.queryForList("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?", token);
        return rows.isEmpty() ? null : userMap(rows.getFirst());
    }

    private Map<String,Object> userMap(Map<String,Object> row) {
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("id", ((Number)row.get("id")).longValue()); result.put("fullName", row.get("full_name"));
        result.put("email", row.get("email")); result.put("passwordHash", row.get("password_hash")); result.put("phone", row.get("phone"));
        result.put("accountType", row.get("account_type")); result.put("providerType", row.get("provider_type"));
        result.put("region", row.get("region")); result.put("town", row.get("town")); return result;
    }

    public boolean emailExists(String email) { Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email=?", Integer.class, email.trim().toLowerCase()); return n != null && n > 0; }
    public String newSession(long userId) {
        byte[] bytes = new byte[32]; random.nextBytes(bytes); String token = java.util.HexFormat.of().formatHex(bytes);
        jdbc.update("INSERT INTO sessions(token,user_id) VALUES(?,?)", token, userId); return token;
    }
    public void deleteSession(String token) { jdbc.update("DELETE FROM sessions WHERE token=?", token); }
    public boolean passwordMatches(String raw, String hash) { return passwords.matches(raw, hash); }
    public BCryptPasswordEncoder passwordEncoder() { return passwords; }

    public List<Map<String,Object>> all(String table) {
        checkTable(table);
        return jdbc.query("SELECT id,payload FROM " + table + " ORDER BY id DESC", (rs, rowNum) -> {
            Map<String,Object> item = readJson(rs.getString("payload")); item.put("id", rs.getLong("id")); return item;
        });
    }
    public Map<String,Object> get(String table, long id) {
        checkTable(table); List<Map<String,Object>> rows = jdbc.query("SELECT id,payload FROM " + table + " WHERE id=?", (rs, rowNum) -> {
            Map<String,Object> item = readJson(rs.getString("payload")); item.put("id", rs.getLong("id")); return item;
        }, id); return rows.isEmpty() ? null : rows.getFirst();
    }
    public Map<String,Object> getForUpdate(String table, long id) {
        checkTable(table); List<Map<String,Object>> rows = jdbc.query("SELECT id,payload FROM " + table + " WHERE id=? FOR UPDATE", (rs, rowNum) -> {
            Map<String,Object> item = readJson(rs.getString("payload")); item.put("id", rs.getLong("id")); return item;
        }, id); return rows.isEmpty() ? null : rows.getFirst();
    }
    public Map<String,Object> insert(String table, long ownerId, Long relatedId, Map<String,Object> value) {
        checkTable(table); Map<String,Object> item = new LinkedHashMap<>(value);
        boolean listing = table.equals("products") || table.equals("equipment");
        String sql = listing
                ? "INSERT INTO " + table + "(owner_id,category_id,payload) VALUES(?,?,?)"
                : "INSERT INTO " + table + "(owner_id,related_id,payload) VALUES(?,?,?)";
        KeyHolder keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            ps.setLong(1, ownerId);
            if (listing) { ps.setLong(2, number(item.get("categoryId"), 0)); ps.setString(3, writeJson(item)); }
            else { if (relatedId == null) ps.setObject(2, null); else ps.setLong(2, relatedId); ps.setString(3, writeJson(item)); }
            return ps;
        }, keys);
        Number key = keys.getKey(); if (key == null) throw new IllegalStateException("Could not save a record.");
        item.put("id", key.longValue()); update(table, key.longValue(), item); return item;
    }
    public void update(String table, long id, Map<String,Object> value) {
        checkTable(table); String sql = "UPDATE " + table + " SET payload=?" + (table.equals("products") || table.equals("equipment") ? ",category_id=?" : "") + " WHERE id=?";
        if (table.equals("products") || table.equals("equipment")) jdbc.update(sql, writeJson(value), number(value.get("categoryId"), 0), id);
        else jdbc.update(sql, writeJson(value), id);
    }
    public void updateRecord(String table, long id, long ownerId, Long relatedId, Map<String,Object> value) {
        checkTable(table); jdbc.update("UPDATE " + table + " SET owner_id=?,related_id=?,payload=? WHERE id=?", ownerId, relatedId, writeJson(value), id);
    }
    public void delete(String table, long id) { checkTable(table); jdbc.update("DELETE FROM " + table + " WHERE id=?", id); }
    public long ownerOf(String table, long id) { checkTable(table); List<Long> ids = jdbc.query("SELECT owner_id FROM " + table + " WHERE id=?", (rs, rowNum) -> rs.getLong(1), id); return ids.isEmpty() ? -1 : ids.getFirst(); }

    public Map<String,Object> publicUser(Map<String,Object> user) {
        Map<String,Object> result = new LinkedHashMap<>(); result.put("id", user.get("id")); result.put("fullName", user.get("fullName"));
        result.put("email", user.get("email")); result.put("phone", user.get("phone")); result.put("accountType", user.get("accountType"));
        result.put("providerType", user.get("providerType")); result.put("town", user.get("town")); result.put("region", user.get("region"));
        result.put("location", String.join(", ", List.of(String.valueOf(user.getOrDefault("town", "")), String.valueOf(user.getOrDefault("region", ""))).stream().filter(s -> !s.isBlank()).toList()));
        return result;
    }

    private Map<String,Object> readJson(String value) {
        try { return json.readValue(value, new TypeReference<>() {}); }
        catch (Exception e) { throw new IllegalStateException("Could not read a saved AgriLink record.", e); }
    }
    private String writeJson(Object value) {
        try { return json.writeValueAsString(value); }
        catch (Exception e) { throw new IllegalStateException("Could not save an AgriLink record.", e); }
    }
    private void checkTable(String table) { if (!TABLES.contains(table)) throw new IllegalArgumentException("Unknown data table."); }
    public static long number(Object value, long fallback) { return value instanceof Number n ? n.longValue() : fallback; }
    public static double decimal(Object value, double fallback) { return value instanceof Number n ? n.doubleValue() : fallback; }
}
