package io.github.code965.prisma;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/**
 * Indirizzo e token della Prisma collegata, cifrati AES-256-GCM con una chiave dell'Android Keystore
 * che non esce mai dal telefono. L'interfaccia web non riceve mai il token.
 */
final class ConnectionStore {

    static final class Connection {

        final String serverUrl;
        final String token;

        Connection(String serverUrl, String token) {
            this.serverUrl = serverUrl;
            this.token = token;
        }
    }

    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "prisma-collegamento";
    private static final String VALUE = "dati";
    private static final int IV_BYTES = 12;

    private final SharedPreferences preferences;

    ConnectionStore(Context context) {
        preferences = context.getSharedPreferences("collegamento", Context.MODE_PRIVATE);
    }

    /** Null se il telefono non è collegato o i dati non si leggono più. */
    synchronized Connection read() {
        String saved = preferences.getString(VALUE, null);
        if (saved == null) return null;
        try {
            byte[] payload = Base64.decode(saved, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, payload, 0, IV_BYTES));
            byte[] plain = cipher.doFinal(payload, IV_BYTES, payload.length - IV_BYTES);
            JSONObject json = new JSONObject(new String(plain, StandardCharsets.UTF_8));
            return new Connection(json.getString("serverUrl"), json.getString("token"));
        } catch (Exception error) {
            return null;
        }
    }

    synchronized void save(Connection connection) throws Exception {
        JSONObject json = new JSONObject();
        json.put("serverUrl", connection.serverUrl);
        json.put("token", connection.token);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(json.toString().getBytes(StandardCharsets.UTF_8));
        byte[] payload = new byte[iv.length + encrypted.length];
        System.arraycopy(iv, 0, payload, 0, iv.length);
        System.arraycopy(encrypted, 0, payload, iv.length, encrypted.length);
        if (!preferences.edit().putString(VALUE, Base64.encodeToString(payload, Base64.NO_WRAP)).commit()) {
            throw new IllegalStateException("Collegamento non salvato");
        }
    }

    synchronized void clear() {
        preferences.edit().clear().commit();
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }
}
