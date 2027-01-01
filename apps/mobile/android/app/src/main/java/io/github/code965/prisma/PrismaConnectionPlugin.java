package io.github.code965.prisma;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Collegamento con la Prisma sul PC (o su un server): le richieste partono dal codice nativo, che
 * aggiunge il token. È il corrispettivo di `main/ipc.ts` del desktop.
 */
@CapacitorPlugin(
    name = "PrismaConnection",
    permissions = @Permission(alias = "rete", strings = { "android.permission.ACCESS_LOCAL_NETWORK" })
)
public class PrismaConnectionPlugin extends Plugin {

    private static final List<String> METHODS = Arrays.asList("GET", "POST", "PUT", "PATCH", "DELETE");
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    /** L'AI (soprattutto con gli abbonamenti) può impiegare minuti: come nel desktop. */
    private static final int READ_TIMEOUT_MS = 600_000;

    private static final class Reply {

        final int status;
        final String body;

        Reply(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    // Un thread per richiesta: una generazione lunga non deve fermare il resto dell'app.
    private final ExecutorService network = Executors.newCachedThreadPool();
    private ConnectionStore store;

    @Override
    public void load() {
        store = new ConnectionStore(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        network.shutdownNow();
    }

    @PluginMethod
    public void status(PluginCall call) {
        network.execute(() -> {
            ConnectionStore.Connection connection = store.read();
            JSObject result = new JSObject();
            result.put("serverUrl", connection == null ? JSONObject.NULL : connection.serverUrl);
            call.resolve(result);
        });
    }

    /** Collega il telefono: con il codice del QR (`code`) o con il token di un server (`token`). */
    @PluginMethod
    public void connect(PluginCall call) {
        network.execute(() -> tryConnect(call, true));
    }

    @PermissionCallback
    private void networkPermission(PluginCall call) {
        network.execute(() -> tryConnect(call, false));
    }

    private void tryConnect(PluginCall call, boolean mayAsk) {
        String serverUrl = call.getString("serverUrl", "");
        String code = call.getString("code");
        String token = call.getString("token");
        try {
            checkServerUrl(serverUrl);
            if (code != null) {
                JSONObject body = new JSONObject();
                body.put("code", code);
                body.put("name", deviceName());
                Reply reply = send(serverUrl, "POST", "/telefono/collega", null, body.toString());
                if (reply.status != 200) {
                    call.reject(messageOf(reply));
                    return;
                }
                token = new JSONObject(reply.body).getString("token");
            } else {
                Reply reply = send(serverUrl, "GET", "/me", token, null);
                if (reply.status != 200) {
                    call.reject(messageOf(reply));
                    return;
                }
            }
            store.save(new ConnectionStore.Connection(serverUrl, token));
            call.resolve();
        } catch (IOException error) {
            // Android 17: senza il permesso gli indirizzi della rete locale non rispondono.
            if (mayAsk && Build.VERSION.SDK_INT >= 37 && getPermissionState("rete") != PermissionState.GRANTED) {
                requestPermissionForAlias("rete", call, "networkPermission");
                return;
            }
            call.reject("PC non raggiungibile: controlla che Prisma e Tailscale siano attivi (" + error.getMessage() + ")");
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Collegamento non riuscito" : error.getMessage());
        }
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        store.clear();
        call.resolve();
    }

    /** `status` 0 se il server non risponde, come nel desktop. */
    @PluginMethod
    public void request(PluginCall call) {
        String method = call.getString("method", "");
        String path = call.getString("path", "");
        String body = call.getString("body");
        if (!METHODS.contains(method) || !path.startsWith("/") || path.startsWith("//") || path.contains("..")) {
            call.reject("Richiesta non valida");
            return;
        }
        network.execute(() -> {
            ConnectionStore.Connection connection = store.read();
            JSObject result = new JSObject();
            if (connection == null) {
                result.put("status", 401);
                call.resolve(result);
                return;
            }
            try {
                Reply reply = send(connection.serverUrl, method, path, connection.token, body);
                result.put("status", reply.status);
                result.put("body", reply.body);
            } catch (IOException error) {
                result.put("status", 0);
            }
            call.resolve(result);
        });
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        Uri uri = Uri.parse(call.getString("url", ""));
        if (!"https".equals(uri.getScheme())) {
            call.reject("Indirizzo non consentito");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
            call.resolve();
        } catch (android.content.ActivityNotFoundException error) {
            call.reject("Nessun browser disponibile");
        }
    }

    /** Il token viaggia solo in https; http è ammesso verso il telefono stesso (prove via USB). */
    private static void checkServerUrl(String serverUrl) {
        Uri uri = Uri.parse(serverUrl);
        String host = uri.getHost();
        boolean local = "localhost".equals(host) || "127.0.0.1".equals(host);
        boolean allowed = "https".equals(uri.getScheme()) || ("http".equals(uri.getScheme()) && local);
        if (host == null || !allowed || uri.getUserInfo() != null) {
            throw new IllegalArgumentException("Indirizzo non valido: serve https");
        }
    }

    private static Reply send(String serverUrl, String method, String path, String token, String body)
        throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(serverUrl + path).openConnection();
        try {
            connection.setRequestMethod(method);
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            // Un rinvio porterebbe il token a un altro indirizzo.
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(bytes);
                }
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            return new Reply(status, stream == null ? "" : read(stream));
        } finally {
            connection.disconnect();
        }
    }

    private static String read(InputStream stream) throws IOException {
        try (InputStream input = stream) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[16_384];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static String messageOf(Reply reply) {
        try {
            return new JSONObject(reply.body).getString("message");
        } catch (Exception error) {
            // Tailscale risponde 502 senza testo quando Prisma è chiusa.
            if (reply.status == 502) return "Prisma non è aperta sul PC. Aprila e riprova";
            return "Il server ha risposto con l'errore " + reply.status;
        }
    }

    private static String deviceName() {
        String name = (Build.MANUFACTURER + " " + Build.MODEL).trim();
        return name.length() > 60 ? name.substring(0, 60) : name;
    }
}
