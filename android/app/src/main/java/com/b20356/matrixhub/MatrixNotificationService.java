package com.b20356.matrixhub;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONObject;

import android.os.Handler;
import android.os.Looper;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MatrixNotificationService extends NotificationListenerService {

    private static final String TAG = "MatrixNotif";
    private static final int MAX_LED_TEXT_LEN = 220;
    public static volatile boolean isServiceConnected = false;
    public static volatile MatrixNotificationService instance = null;

    private String lastDispatchedMsg = "";
    private long lastDispatchedTime = 0L;
    private long lastBlockedHintMs = 0L;

    private final Handler jwSyncHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean isJwSyncing = new AtomicBoolean(false);
    private long lastJwAttemptMs = 0L;

    private final Handler mediaHandler = new Handler(Looper.getMainLooper());
    private MediaSessionManager mediaSessionManager;
    private final List<MediaController> trackedControllers = new ArrayList<>();
    private boolean wasMusicPlayingSent = false;
    private String lastSentTrackKey = "";
    private long lastMediaHeartbeatMs = 0L;
    private long lastMusicStoppedAtMs = 0L;

    private volatile MediaSession.Token lastNotifMediaToken = null;
    private volatile String lastNotifMediaPkg = "";
    private volatile String lastNotifMediaTitle = "";
    private volatile String lastNotifMediaArtist = "";

    private final SharedPreferences.OnSharedPreferenceChangeListener prefsChangeListener =
            new SharedPreferences.OnSharedPreferenceChangeListener() {
                @Override
                public void onSharedPreferenceChanged(SharedPreferences sharedPreferences, String key) {
                    if ("matrix_music_enabled".equals(key) || "matrix_ip".equals(key)) {
                        scheduleMediaEvaluation(200L);
                    }
                }
            };

    public static void onPrefsUpdatedFromApp() {
        MatrixNotificationService svc = instance;
        if (svc != null && isServiceConnected) {
            svc.scheduleMediaEvaluation(150L);
        }
    }

    private final Runnable mediaEvalRunnable = new Runnable() {
        @Override
        public void run() {
            evaluateMediaState();
        }
    };

    private final Runnable mediaStopGraceRunnable = new Runnable() {
        @Override
        public void run() {
            confirmMediaStopped();
        }
    };

    private final Runnable mediaHeartbeatRunnable = new Runnable() {
        @Override
        public void run() {
            try {
                SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
                boolean musicEn = "true".equals(prefs.getString("matrix_music_enabled", "false"));
                if (musicEn || wasMusicPlayingSent) {
                    evaluateMediaState();
                }
            } catch (Exception ignored) {
            } finally {
                mediaHandler.postDelayed(this, 25000L);
            }
        }
    };

    private final MediaController.Callback mediaControllerCallback = new MediaController.Callback() {
        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            scheduleMediaEvaluation(250L);
        }

        @Override
        public void onMetadataChanged(MediaMetadata metadata) {
            scheduleMediaEvaluation(300L);
        }
    };

    private final MediaSessionManager.OnActiveSessionsChangedListener sessionsChangedListener =
            new MediaSessionManager.OnActiveSessionsChangedListener() {
                @Override
                public void onActiveSessionsChanged(List<MediaController> controllers) {
                    bindMediaControllers(controllers);
                    scheduleMediaEvaluation(300L);
                }
            };

    private final Runnable jwPeriodicRunnable = new Runnable() {
        @Override
        public void run() {
            try {
                SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
                checkJwDailyBackgroundSync(prefs);
            } catch (Exception e) {
                Log.e(TAG, "Erro no timer de sync JW", e);
            } finally {
                jwSyncHandler.postDelayed(this, 900000L); // Checa a cada 15 min
            }
        }
    };

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        instance = this;
        isServiceConnected = true;
        Log.d(TAG, "Servico MatrixNotificationService conectado.");
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
        try {
            prefs.registerOnSharedPreferenceChangeListener(prefsChangeListener);
        } catch (Exception ignored) {}
        saveDiagLog(prefs, "Servico conectado ao Android (Listener ativo)");
        jwSyncHandler.removeCallbacks(jwPeriodicRunnable);
        jwSyncHandler.postDelayed(jwPeriodicRunnable, 8000L);
        initMediaSessionTracking();
    }

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        isServiceConnected = false;
        instance = null;
        try {
            SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
            prefs.unregisterOnSharedPreferenceChangeListener(prefsChangeListener);
            saveDiagLog(prefs, "Aviso: Servico desconectado pelo Android");
        } catch (Exception ignored) {}
        jwSyncHandler.removeCallbacks(jwPeriodicRunnable);
        teardownMediaSessionTracking();
        Log.w(TAG, "Servico MatrixNotificationService desconectado.");
    }

    private String getAppLabelSafe(String packageName) {
        try {
            PackageManager pm = getPackageManager();
            CharSequence label = pm.getApplicationLabel(pm.getApplicationInfo(packageName, 0));
            return label != null ? removeAcentos(label.toString()) : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    private String extractTitleRaw(Bundle extras, String fallbackLabel) {
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (title == null || title.toString().trim().isEmpty()) {
            title = extras.getCharSequence(Notification.EXTRA_TITLE_BIG);
        }
        if (title == null || title.toString().trim().isEmpty()) {
            title = extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE);
        }
        return (title != null && !title.toString().trim().isEmpty()) ? title.toString() : fallbackLabel;
    }

    private String extractBodyRaw(Bundle extras, boolean preferConciseSubject) {
        CharSequence stdText = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

        if (preferConciseSubject) {
            // Em e-mails (Gmail/Outlook), prioriza o assunto limpo em EXTRA_TEXT antes do corpo gigante
            if (stdText != null && !stdText.toString().trim().isEmpty()) {
                return stdText.toString();
            }
            if (bigText != null && !bigText.toString().trim().isEmpty()) {
                return bigText.toString();
            }
        } else {
            // Em mensagens/Territorios, prioriza bigText para nao cortar frases no meio
            if (bigText != null && !bigText.toString().trim().isEmpty()) {
                return bigText.toString();
            }
            if (stdText != null && !stdText.toString().trim().isEmpty()) {
                return stdText.toString();
            }
        }

        // Suporte a InboxStyle (multiplos e-mails nao lidos no Gmail/Outlook)
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (lines != null && lines.length > 0) {
            StringBuilder sb = new StringBuilder();
            for (CharSequence line : lines) {
                if (line != null && !line.toString().trim().isEmpty()) {
                    if (sb.length() > 0) sb.append(" | ");
                    sb.append(line.toString().trim());
                }
            }
            if (sb.length() > 0) return sb.toString();
        }

        // Fallback MessagingStyle (Android 14/15/16 WhatsApp, Telegram e Google Messages)
        try {
            Parcelable[] msgArr = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (msgArr != null && msgArr.length > 0) {
                Parcelable lastP = msgArr[msgArr.length - 1];
                if (lastP instanceof Bundle) {
                    CharSequence msgTxt = ((Bundle) lastP).getCharSequence("text");
                    if (msgTxt != null && !msgTxt.toString().trim().isEmpty()) {
                        return msgTxt.toString();
                    }
                }
            }
        } catch (Exception ignored) {}

        CharSequence summary = extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT);
        return summary != null ? summary.toString() : "";
    }

    private String resolveCategory(StatusBarNotification sbn, SharedPreferences prefs, String appLabelSafe, String subTextSafe, String titleSafe, String textSafe) {
        String pkg = sbn.getPackageName();
        Bundle extras = sbn.getNotification().extras;

        // Permite sempre o disparo do botao de teste interno do Matrix Hub
        if (pkg.equals(getPackageName()) && extras != null && extras.getBoolean("matrix_self_test", false)) {
            return "TERRITORIO";
        }

        if (!"true".equals(prefs.getString("matrix_notif_enabled", "false"))) {
            return null;
        }

        // 1. WhatsApp e WhatsApp Business
        if (pkg.equals("com.whatsapp") || pkg.equals("com.whatsapp.w4b")) {
            return "true".equals(prefs.getString("matrix_notif_com.whatsapp", "false")) ? "WHATSAPP" : null;
        }

        // 2. Gmail
        if (pkg.equals("com.google.android.gm") || pkg.equals("com.google.android.gm.lite")) {
            boolean ok = "true".equals(prefs.getString("matrix_notif_gmail", "false"))
                    || "true".equals(prefs.getString("matrix_notif_com.google.android.gm", "false"));
            return ok ? "GMAIL" : null;
        }

        // 3. Outlook
        if (pkg.equals("com.microsoft.office.outlook") || pkg.equals("com.microsoft.outlooklite")) {
            boolean ok = "true".equals(prefs.getString("matrix_notif_outlook", "false"))
                    || "true".equals(prefs.getString("matrix_notif_com.microsoft.office.outlook", "false"));
            return ok ? "OUTLOOK" : null;
        }

        // 4. Telegram
        if (pkg.startsWith("org.telegram.messenger") || pkg.equals("org.thunderdog.challegram")) {
            return "true".equals(prefs.getString("matrix_notif_telegram", "false")) ? "TELEGRAM" : null;
        }

        // 5. iFood
        if (pkg.contains("ifood")) {
            return "true".equals(prefs.getString("matrix_notif_ifood", "false")) ? "IFOOD" : null;
        }

        // 6. Mercado Livre
        if (pkg.contains("mercadolibre")) {
            return "true".equals(prefs.getString("matrix_notif_mercadolivre", "false")) ? "MERCADO LIVRE" : null;
        }

        // 7. SMS (compativel com Samsung, Google, Xiaomi, Motorola e app padrao do sistema)
        String defaultSmsPkg = null;
        try {
            defaultSmsPkg = Telephony.Sms.getDefaultSmsPackage(this);
        } catch (Exception ignored) {}

        boolean isSmsApp = (defaultSmsPkg != null && pkg.equals(defaultSmsPkg))
                || pkg.equals("com.google.android.apps.messaging")
                || pkg.equals("com.samsung.android.messaging")
                || pkg.equals("com.android.mms")
                || pkg.equals("com.miui.mms");
        if (isSmsApp) {
            return "true".equals(prefs.getString("matrix_notif_sms", "false")) ? "SMS" : null;
        }

        // 8. App Territorios (PWA / WebAPK do Chrome / Navegadores)
        if ("true".equals(prefs.getString("matrix_notif_territorios", "false"))) {
            String pkgLower = pkg.toLowerCase(Locale.ROOT);
            boolean isBrowserOrWebApk = pkgLower.contains("webapk")
                    || pkgLower.contains("chrome")
                    || pkgLower.contains("sbrowser")
                    || pkgLower.contains("browser")
                    || pkgLower.contains("firefox")
                    || pkgLower.contains("emmx")
                    || pkgLower.contains("brave")
                    || pkgLower.contains("opera");

            boolean matchAppOrDomain = pkgLower.contains("territorio")
                    || appLabelSafe.contains("TERRITORIO")
                    || subTextSafe.contains("APP-TERRITORI")
                    || subTextSafe.contains("TERRITORIO");

            boolean matchBrowserKeywords = isBrowserOrWebApk && (
                    titleSafe.contains("TERRITORIO") || textSafe.contains("TERRITORIO")
                            || titleSafe.contains("CAMPO") || textSafe.contains("DIRIGIR O CAMPO")
                            || titleSafe.contains("MAPA ") || textSafe.contains("MAPA ")
                            || titleSafe.contains("DESIGNACAO") || textSafe.contains("DESIGNADO")
            );

            if (matchAppOrDomain || matchBrowserKeywords) {
                return "TERRITORIO";
            }
        }

        // 9. Qualquer outro pacote explicitamente habilitado
        if ("true".equals(prefs.getString("matrix_notif_" + pkg, "false"))) {
            return "OTHER";
        }

        return null;
    }

    @SuppressWarnings("deprecation")
    private boolean isMediaNotification(StatusBarNotification sbn) {
        String pkg = sbn.getPackageName();
        if (isMessagingOrEmailPackage(pkg)) return false;
        Bundle ex = sbn.getNotification().extras;
        boolean hasToken = ex != null && ex.getParcelable(Notification.EXTRA_MEDIA_SESSION) != null;
        boolean isTransport = Notification.CATEGORY_TRANSPORT.equals(sbn.getNotification().category);
        return isSupportedMusicPackage(pkg) || hasToken || isTransport;
    }

    @SuppressWarnings("deprecation")
    private void captureMediaNotificationMetadata(StatusBarNotification sbn) {
        try {
            Bundle ex = sbn.getNotification().extras;
            if (ex == null) return;
            lastNotifMediaPkg = sbn.getPackageName();
            Parcelable tok = ex.getParcelable(Notification.EXTRA_MEDIA_SESSION);
            if (tok instanceof MediaSession.Token) {
                lastNotifMediaToken = (MediaSession.Token) tok;
            }
            CharSequence t = ex.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence a = ex.getCharSequence(Notification.EXTRA_TEXT);
            if (t != null && !t.toString().trim().isEmpty()) {
                lastNotifMediaTitle = t.toString().trim();
            }
            if (a != null && !a.toString().trim().isEmpty()) {
                lastNotifMediaArtist = a.toString().trim();
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null || sbn.getNotification().extras == null) return;

        if (isMediaNotification(sbn)) {
            captureMediaNotificationMetadata(sbn);
            scheduleMediaEvaluation(250L);
            return;
        }

        // Ignora notificacoes fixas em andamento e resumos duplicados de grupo
        if (sbn.isOngoing() || (sbn.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        String packageName = sbn.getPackageName();
        Bundle extras = sbn.getNotification().extras;
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
        checkJwDailyBackgroundSync(prefs);

        boolean isEmailPkg = packageName.contains("gm") || packageName.contains("outlook");
        String appLabelSafe = getAppLabelSafe(packageName);
        String titleRaw = extractTitleRaw(extras, appLabelSafe);
        String bodyRaw = extractBodyRaw(extras, isEmailPkg);
        CharSequence subTextChars = extras.getCharSequence(Notification.EXTRA_SUB_TEXT);
        String subTextRaw = subTextChars != null ? subTextChars.toString() : "";

        if (titleRaw.isEmpty() && bodyRaw.isEmpty()) return;

        String titleSafe = removeAcentos(titleRaw);
        String textSafe = removeAcentos(bodyRaw);
        String subTextSafe = removeAcentos(subTextRaw);

        // Ignora avisos internos passageiros de sincronizacao do WhatsApp
        if (textSafe.equals("PROCURANDO NOVAS MENSAGENS") || textSafe.equals("VERIFICANDO NOVAS MENSAGENS")) {
            return;
        }

        String category = resolveCategory(sbn, prefs, appLabelSafe, subTextSafe, titleSafe, textSafe);
        if (category == null) {
            if (isMessagingOrEmailPackage(packageName) && (System.currentTimeMillis() - lastBlockedHintMs > 10000L)) {
                lastBlockedHintMs = System.currentTimeMillis();
                boolean globalOn = "true".equals(prefs.getString("matrix_notif_enabled", "false"));
                saveDiagLog(prefs, "Filtro ignorou " + packageName + (globalOn ? " (app desmarcado)" : " (Alertas desligado)"));
            }
            return;
        }

        try {
            String cleanBody = textSafe.isEmpty() ? "(MIDIA)" : textSafe;
            String cleanTitle = titleSafe.isEmpty() ? category : titleSafe;
            String message;

            if ("WHATSAPP".equals(category)) {
                message = "@ WHATSAPP: " + cleanTitle + " - " + cleanBody;
            } else if ("TERRITORIO".equals(category)) {
                boolean isUrlOrRedundant = cleanTitle.contains("HTTP")
                        || cleanTitle.contains(".APP")
                        || cleanTitle.contains(".COM")
                        || cleanTitle.equals("TERRITORIOS")
                        || cleanTitle.equals("TERRITORIO");
                message = isUrlOrRedundant
                        ? "TERRITORIO: " + cleanBody
                        : "TERRITORIO: " + cleanTitle + " - " + cleanBody;
            } else if ("OTHER".equals(category)) {
                message = cleanTitle + ": " + cleanBody;
            } else {
                // SMS, GMAIL, OUTLOOK, TELEGRAM, IFOOD, MERCADO LIVRE
                message = category + ": " + cleanTitle + " - " + cleanBody;
            }

            if (message.length() > MAX_LED_TEXT_LEN) {
                message = message.substring(0, MAX_LED_TEXT_LEN - 3) + "...";
            }

            long now = System.currentTimeMillis();
            if (message.equals(lastDispatchedMsg) && (now - lastDispatchedTime) < 3000L) {
                return;
            }
            lastDispatchedMsg = message;
            lastDispatchedTime = now;

            String ip = prefs.getString("matrix_ip", "");
            Log.d(TAG, "Alerta capturado [" + category + "]: " + message);
            sendMessageToMatrix(message, ip, "notification", prefs);
        } catch (Exception e) {
            Log.e(TAG, "Erro ao formatar notificacao", e);
            saveDiagLog(prefs, "ERRO parse: " + e.getMessage());
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        if (sbn != null && sbn.getNotification() != null && isMediaNotification(sbn)) {
            if (sbn.getPackageName().equals(lastNotifMediaPkg)) {
                lastNotifMediaToken = null;
            }
            scheduleMediaEvaluation(350L);
            return;
        }
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
        boolean isSelfTestRemoved = sbn != null && sbn.getPackageName().equals(getPackageName());
        if (!isSelfTestRemoved && !"true".equals(prefs.getString("matrix_notif_enabled", "false"))) return;

        boolean hasActiveMonitored = false;

        try {
            StatusBarNotification[] activeNotifs = getActiveNotifications();
            if (activeNotifs != null) {
                for (StatusBarNotification activeSbn : activeNotifs) {
                    if (activeSbn.getNotification() == null || activeSbn.getNotification().extras == null) continue;
                    if (activeSbn.isOngoing() || (activeSbn.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) != 0) continue;

                    String pkg = activeSbn.getPackageName();
                    Bundle ex = activeSbn.getNotification().extras;
                    String appLabelSafe = getAppLabelSafe(pkg);
                    String titleSafe = removeAcentos(extractTitleRaw(ex, appLabelSafe));
                    String textSafe = removeAcentos(extractBodyRaw(ex, pkg.contains("gm") || pkg.contains("outlook")));
                    CharSequence subChars = ex.getCharSequence(Notification.EXTRA_SUB_TEXT);
                    String subTextSafe = subChars != null ? removeAcentos(subChars.toString()) : "";

                    String category = resolveCategory(activeSbn, prefs, appLabelSafe, subTextSafe, titleSafe, textSafe);
                    if (category != null && (!titleSafe.isEmpty() || !textSafe.isEmpty())) {
                        hasActiveMonitored = true;
                        break;
                    }
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Erro ao checar notificacoes ativas", e);
        }

        if (!hasActiveMonitored) {
            String ip = prefs.getString("matrix_ip", "");
            Log.d(TAG, "Nenhuma notificacao monitorada restante. Enviando clear_notif.");
            sendMessageToMatrix("", ip, "clear_notif", prefs);
        }
    }

    private synchronized void saveDiagLog(SharedPreferences prefs, String status) {
        try {
            String ts = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
            String line = "[" + ts + "] " + status;
            String oldHist = prefs.getString("matrix_notif_log_history", "");
            String combined = (oldHist == null || oldHist.isEmpty()) ? line : (line + "\n" + oldHist);
            String[] parts = combined.split("\n");
            StringBuilder trimmed = new StringBuilder();
            int limit = Math.min(parts.length, 15);
            for (int i = 0; i < limit; i++) {
                if (i > 0) trimmed.append('\n');
                trimmed.append(parts[i]);
            }
            prefs.edit()
                    .putString("matrix_last_notif_log", line)
                    .putString("matrix_notif_log_history", trimmed.toString())
                    .apply();
        } catch (Exception ignored) {}
    }

    private HttpURLConnection openLanWifiConnection(URL url) throws Exception {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network[] nets = cm.getAllNetworks();
                if (nets != null) {
                    for (Network net : nets) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                        if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            return (HttpURLConnection) net.openConnection(url);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return (HttpURLConnection) url.openConnection();
    }

    private int postJsonToBoardWithRetry(String ip, JSONObject payload) throws Exception {
        Exception lastErr = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            HttpURLConnection conn = null;
            try {
                URL url = new URL("http://" + ip + "/api/message");
                conn = openLanWifiConnection(url);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(5000);
                conn.setDoOutput(true);

                OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), "UTF-8");
                os.write(payload.toString());
                os.flush();
                os.close();

                int code = conn.getResponseCode();
                conn.disconnect();
                return code;
            } catch (Exception e) {
                lastErr = e;
                if (conn != null) {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
                if (attempt == 0) {
                    try { Thread.sleep(600L); } catch (InterruptedException ignored) {}
                }
            }
        }
        throw (lastErr != null ? lastErr : new Exception("Falha desconhecida"));
    }

    private String removeAcentos(String str) {
        if (str == null) return "";
        // Substitui colchetes por parenteses para nao acionar as setas de clima [ e ] na matriz LED
        String safeBrackets = str.replace('[', '(').replace(']', ')');
        String normalized = Normalizer.normalize(safeBrackets, Normalizer.Form.NFD);
        String semAcento = normalized.replaceAll("\\p{InCombiningDiacriticalMarks}+", "").toUpperCase();
        return semAcento.replaceAll("[^\\x20-\\x7E]", "").replaceAll("\\s+", " ").trim();
    }

    private void sendMessageToMatrix(final String message, final String rawIp, final String mode, final SharedPreferences prefs) {
        final String ip = rawIp != null ? rawIp.trim() : "";
        if (ip.isEmpty()) {
            saveDiagLog(prefs, "Aviso: IP vazio no CapacitorStorage ao enviar " + mode);
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject jsonParam = new JSONObject();
                    jsonParam.put("mode", mode);
                    if (message != null && !message.isEmpty()) {
                        jsonParam.put("text", removeAcentos(message));
                    }

                    int code = postJsonToBoardWithRetry(ip, jsonParam);
                    if ("notification".equals(mode)) {
                        saveDiagLog(prefs, "HTTP " + code + " -> " + message);
                    } else if ("clear_notif".equals(mode)) {
                        saveDiagLog(prefs, "HTTP " + code + " -> Alerta limpo no painel");
                    }
                } catch (Exception e) {
                    saveDiagLog(prefs, "FALHA HTTP (" + ip + "): " + e.getClass().getSimpleName());
                    Log.e(TAG, "Erro de rede", e);
                }
            }
        }).start();
    }

    private int calcYmd(Calendar cal) {
        return cal.get(Calendar.YEAR) * 10000 + (cal.get(Calendar.MONTH) + 1) * 100 + cal.get(Calendar.DAY_OF_MONTH);
    }

    private String fetchJwTextFromWol(Calendar cal) throws Exception {
        int yyyy = cal.get(Calendar.YEAR);
        int mm = cal.get(Calendar.MONTH) + 1;
        int dd = cal.get(Calendar.DAY_OF_MONTH);

        URL url = new URL("https://wol.jw.org/pt/wol/dt/r5/lp-t/" + yyyy + "/" + mm + "/" + dd + "?_t=" + System.currentTimeMillis());
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Cache-Control", "no-cache");
        conn.setConnectTimeout(6000);
        conn.setReadTimeout(6000);

        StringBuilder sb = new StringBuilder();
        BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
        String line;
        while ((line = reader.readLine()) != null) {
            sb.append(line).append('\n');
        }
        reader.close();
        conn.disconnect();

        String raw = sb.toString().trim();
        String html = raw;
        if (raw.startsWith("{")) {
            JSONObject obj = new JSONObject(raw);
            if (obj.has("items") && obj.getJSONArray("items").length() > 0) {
                html = obj.getJSONArray("items").getJSONObject(0).optString("content", "");
            }
        }
        if (html.isEmpty()) return "";

        Matcher dateM = Pattern.compile("<h2[^>]*>([\\s\\S]*?)</h2>", Pattern.CASE_INSENSITIVE).matcher(html);
        String dateStr = dateM.find() ? dateM.group(1).replaceAll("<[^>]+>", "").replace("&nbsp;", " ").replace("&#160;", " ").trim() : "HOJE";

        Matcher scrpM = Pattern.compile("class=[\"'][^\"']*themeScrp[^\"']*[\"'][^>]*>([\\s\\S]*?)</p>", Pattern.CASE_INSENSITIVE).matcher(html);
        String scrpStr = scrpM.find() ? scrpM.group(1).replaceAll("<[^>]+>", "").replace("&nbsp;", " ").replace("&#160;", " ").trim() : "";
        if (scrpStr.isEmpty()) return "";

        String full = "@JW TEXTO DIARIO: " + removeAcentos(dateStr) + " - " + removeAcentos(scrpStr);
        if (full.length() > 345) {
            full = full.substring(0, 342) + "...";
        }
        return full;
    }

    private void checkJwDailyBackgroundSync(final SharedPreferences prefs) {
        if (!"true".equals(prefs.getString("matrix_jw_daily_enabled", "false"))) return;
        String rawIp = prefs.getString("matrix_ip", "");
        final String ip = rawIp != null ? rawIp.trim() : "";
        if (ip.isEmpty()) return;

        final Calendar todayCal = Calendar.getInstance();
        final int todayYmd = calcYmd(todayCal);
        if (String.valueOf(todayYmd).equals(prefs.getString("matrix_jw_synced_board_ymd", ""))) {
            return; // Placa ja confirmou recebimento do texto de hoje!
        }

        long now = System.currentTimeMillis();
        if (now - lastJwAttemptMs < 300000L) return; // Aguarda 5 min entre tentativas se a placa estiver desligada
        if (!isJwSyncing.compareAndSet(false, true)) return;
        lastJwAttemptMs = now;

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    Calendar nextCal = (Calendar) todayCal.clone();
                    nextCal.add(Calendar.DAY_OF_MONTH, 1);
                    int nextYmd = calcYmd(nextCal);

                    String todayTxt = "";
                    String nextTxt = "";

                    if (String.valueOf(todayYmd).equals(prefs.getString("matrix_jw_cache_today_ymd", ""))) {
                        todayTxt = prefs.getString("matrix_jw_cache_today_txt", "");
                        nextTxt = prefs.getString("matrix_jw_cache_next_txt", "");
                    }
                    if (todayTxt == null || todayTxt.isEmpty()) {
                        todayTxt = fetchJwTextFromWol(todayCal);
                        try { nextTxt = fetchJwTextFromWol(nextCal); } catch (Exception ignored) {}
                        if (!todayTxt.isEmpty()) {
                            prefs.edit()
                                    .putString("matrix_jw_cache_today_ymd", String.valueOf(todayYmd))
                                    .putString("matrix_jw_cache_today_txt", todayTxt)
                                    .putString("matrix_jw_cache_next_txt", nextTxt != null ? nextTxt : "")
                                    .apply();
                        }
                    }

                    if (todayTxt == null || todayTxt.isEmpty()) return;

                    URL url = new URL("http://" + ip + "/api/message");
                    HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                    conn.setConnectTimeout(3000);
                    conn.setReadTimeout(3000);
                    conn.setDoOutput(true);

                    JSONObject payload = new JSONObject();
                    payload.put("mode", "update_jw");
                    payload.put("jwDailyEnabled", true);
                    payload.put("jwDailyDate", todayYmd);
                    payload.put("jwDailyText", todayTxt);
                    if (nextTxt != null && !nextTxt.isEmpty()) {
                        payload.put("jwNextDate", nextYmd);
                        payload.put("jwNextText", nextTxt);
                    }

                    OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), "UTF-8");
                    os.write(payload.toString());
                    os.flush();
                    os.close();

                    int code = conn.getResponseCode();
                    conn.disconnect();
                    if (code == 200) {
                        prefs.edit().putString("matrix_jw_synced_board_ymd", String.valueOf(todayYmd)).apply();
                        saveDiagLog(prefs, "HTTP 200 -> Texto Diario JW atualizado (" + todayYmd + ")");
                        Log.d(TAG, "Texto Diario JW sincronizado com a placa para " + todayYmd);
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Placa ainda offline para sync JW em background: " + e.getClass().getSimpleName());
                } finally {
                    isJwSyncing.set(false);
                }
            }
        }).start();
    }

    private boolean isMessagingOrEmailPackage(String pkg) {
        if (pkg == null) return false;
        String p = pkg.toLowerCase(Locale.ROOT);
        return p.contains("whatsapp")
                || p.contains("telegram")
                || p.contains("challegram")
                || p.contains("messaging")
                || p.contains("mms")
                || p.contains("android.gm")
                || p.contains("outlook")
                || p.contains("ifood")
                || p.contains("mercadolibre");
    }

    private boolean isSupportedMusicPackage(String pkg) {
        if (pkg == null) return false;
        String p = pkg.toLowerCase(Locale.ROOT);
        return p.contains("spotify")
                || p.contains("youtube.music")
                || p.contains("vanced")
                || p.contains("revanced")
                || p.contains("deezer")
                || p.contains("apple.android.music")
                || p.contains("amazon.mp3")
                || p.contains("tidal")
                || p.contains("soundcloud")
                || p.contains("app.music")
                || p.contains("miui.player")
                || p.contains("audioplayer")
                || p.contains("videolan.vlc")
                || p.contains("musicolet")
                || p.contains("aimp")
                || p.contains("larkplayer")
                || p.contains("audiomack");
    }

    private String getMusicPlayerShortLabel(String pkg) {
        if (pkg == null) return "MUSICA";
        String p = pkg.toLowerCase(Locale.ROOT);
        if (p.contains("spotify")) return "SPOTIFY";
        if (p.contains("youtube")) return "YT MUSIC";
        if (p.contains("deezer")) return "DEEZER";
        if (p.contains("apple.android.music")) return "APPLE MUSIC";
        if (p.contains("amazon.mp3")) return "AMAZON MUSIC";
        if (p.contains("tidal")) return "TIDAL";
        if (p.contains("soundcloud")) return "SOUNDCLOUD";
        return "MUSICA";
    }

    private boolean isTransitioningState(int state) {
        return state == PlaybackState.STATE_BUFFERING
                || state == PlaybackState.STATE_CONNECTING
                || state == PlaybackState.STATE_SKIPPING_TO_NEXT
                || state == PlaybackState.STATE_SKIPPING_TO_PREVIOUS
                || state == PlaybackState.STATE_FAST_FORWARDING
                || state == PlaybackState.STATE_REWINDING;
    }

    public static String inspectActiveMediaSessions(Context ctx) {
        if (!isServiceConnected) {
            return "Servico desconectado (aguardando rebind).";
        }
        try {
            MediaSessionManager msm = (MediaSessionManager) ctx.getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (msm == null) return "MediaSessionManager indisponivel.";
            ComponentName cn = new ComponentName(ctx, MatrixNotificationService.class);
            List<MediaController> active = msm.getActiveSessions(cn);
            if (active == null || active.isEmpty()) {
                return "Nenhuma sessao de midia ativa no Android.";
            }
            StringBuilder sb = new StringBuilder();
            for (MediaController ctrl : active) {
                if (ctrl == null) continue;
                PlaybackState ps = ctrl.getPlaybackState();
                int st = ps != null ? ps.getState() : PlaybackState.STATE_NONE;
                String stName = (st == PlaybackState.STATE_PLAYING) ? "PLAYING"
                        : (st == PlaybackState.STATE_PAUSED) ? "PAUSED"
                        : (st == PlaybackState.STATE_BUFFERING) ? "BUFFERING"
                        : ("STATE_" + st);
                String title = "";
                MediaMetadata meta = ctrl.getMetadata();
                if (meta != null) {
                    CharSequence t = meta.getText(MediaMetadata.METADATA_KEY_TITLE);
                    if (t != null) title = t.toString();
                }
                if (sb.length() > 0) sb.append(" | ");
                sb.append(ctrl.getPackageName()).append(" [").append(stName).append("]");
                if (!title.isEmpty()) sb.append(" ").append(title);
            }
            return sb.toString();
        } catch (SecurityException se) {
            return "Sem acesso as sessoes (reautorize Matrix Hub Alertas).";
        } catch (Exception e) {
            return "Erro ao ler sessoes: " + e.getClass().getSimpleName();
        }
    }

    private void initMediaSessionTracking() {
        try {
            mediaSessionManager = (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (mediaSessionManager != null) {
                ComponentName cn = new ComponentName(this, MatrixNotificationService.class);
                try {
                    mediaSessionManager.removeOnActiveSessionsChangedListener(sessionsChangedListener);
                } catch (Exception ignored) {}
                mediaSessionManager.addOnActiveSessionsChangedListener(sessionsChangedListener, cn);
                bindMediaControllers(mediaSessionManager.getActiveSessions(cn));
                mediaHandler.removeCallbacks(mediaHeartbeatRunnable);
                mediaHandler.postDelayed(mediaHeartbeatRunnable, 25000L);
                scheduleMediaEvaluation(500L);
            }
        } catch (Exception e) {
            Log.e(TAG, "Erro ao iniciar rastreamento de sessao de midia", e);
        }
    }

    private void teardownMediaSessionTracking() {
        try {
            if (mediaSessionManager != null) {
                mediaSessionManager.removeOnActiveSessionsChangedListener(sessionsChangedListener);
            }
        } catch (Exception ignored) {}
        for (MediaController ctrl : trackedControllers) {
            try { ctrl.unregisterCallback(mediaControllerCallback); } catch (Exception ignored) {}
        }
        trackedControllers.clear();
        mediaHandler.removeCallbacksAndMessages(null);
    }

    private void bindMediaControllers(List<MediaController> controllers) {
        if (controllers == null) {
            for (MediaController old : trackedControllers) {
                try { old.unregisterCallback(mediaControllerCallback); } catch (Exception ignored) {}
            }
            trackedControllers.clear();
            return;
        }

        // Remove apenas sessoes encerradas para nao perder eventos no meio da troca de faixa
        for (int i = trackedControllers.size() - 1; i >= 0; i--) {
            MediaController existing = trackedControllers.get(i);
            boolean stillPresent = false;
            for (MediaController c : controllers) {
                if (c != null && existing.getSessionToken().equals(c.getSessionToken())) {
                    stillPresent = true;
                    break;
                }
            }
            if (!stillPresent) {
                try { existing.unregisterCallback(mediaControllerCallback); } catch (Exception ignored) {}
                trackedControllers.remove(i);
            }
        }

        for (MediaController ctrl : controllers) {
            if (ctrl == null || isMessagingOrEmailPackage(ctrl.getPackageName())) continue;
            boolean alreadyTracked = false;
            for (MediaController existing : trackedControllers) {
                if (existing.getSessionToken().equals(ctrl.getSessionToken())) {
                    alreadyTracked = true;
                    break;
                }
            }
            if (!alreadyTracked) {
                try {
                    ctrl.registerCallback(mediaControllerCallback, mediaHandler);
                    trackedControllers.add(ctrl);
                } catch (Exception ignored) {}
            }
        }
    }

    private void scheduleMediaEvaluation(long delayMs) {
        mediaHandler.removeCallbacks(mediaEvalRunnable);
        mediaHandler.postDelayed(mediaEvalRunnable, delayMs);
    }

    private List<MediaController> collectCandidateControllers() {
        List<MediaController> list = new ArrayList<>();
        try {
            if (mediaSessionManager == null) {
                mediaSessionManager = (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            }
            if (mediaSessionManager != null) {
                ComponentName cn = new ComponentName(this, MatrixNotificationService.class);
                List<MediaController> active = mediaSessionManager.getActiveSessions(cn);
                bindMediaControllers(active);
                if (active != null) {
                    for (MediaController c : active) {
                        if (c != null && !isMessagingOrEmailPackage(c.getPackageName())) {
                            list.add(c);
                        }
                    }
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Erro ao listar sessoes ativas", e);
        }

        if (lastNotifMediaToken != null) {
            boolean tokenAlreadyInList = false;
            for (MediaController c : list) {
                if (lastNotifMediaToken.equals(c.getSessionToken())) {
                    tokenAlreadyInList = true;
                    break;
                }
            }
            if (!tokenAlreadyInList) {
                try {
                    MediaController fallbackCtrl = new MediaController(this, lastNotifMediaToken);
                    if (!isMessagingOrEmailPackage(fallbackCtrl.getPackageName())) {
                        list.add(fallbackCtrl);
                    }
                } catch (Exception ignored) {}
            }
        }
        return list;
    }

    private void evaluateMediaState() {
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
        String ip = prefs.getString("matrix_ip", "");
        boolean musicEnabled = "true".equals(prefs.getString("matrix_music_enabled", "false"));

        List<MediaController> candidates = collectCandidateControllers();

        if (!musicEnabled) {
            mediaHandler.removeCallbacks(mediaStopGraceRunnable);
            if (wasMusicPlayingSent) {
                wasMusicPlayingSent = false;
                lastSentTrackKey = "";
                sendMediaCommandToMatrix("", false, ip, "media_stop", prefs);
            }
            return;
        }

        MediaController playingCtrl = null;
        boolean hasTransitioning = false;

        // Prioridade 1: players de musica dedicados (Spotify, YT Music, Deezer, etc.)
        for (MediaController ctrl : candidates) {
            if (!isSupportedMusicPackage(ctrl.getPackageName())) continue;
            PlaybackState ps = ctrl.getPlaybackState();
            if (ps == null) continue;
            if (ps.getState() == PlaybackState.STATE_PLAYING) {
                playingCtrl = ctrl;
                break;
            } else if (isTransitioningState(ps.getState())) {
                hasTransitioning = true;
            }
        }

        // Prioridade 2: qualquer sessao de midia valida com metadados de musica
        if (playingCtrl == null) {
            for (MediaController ctrl : candidates) {
                PlaybackState ps = ctrl.getPlaybackState();
                if (ps == null) continue;
                if (ps.getState() == PlaybackState.STATE_PLAYING) {
                    MediaMetadata m = ctrl.getMetadata();
                    if (m != null && (m.getText(MediaMetadata.METADATA_KEY_ARTIST) != null || m.getText(MediaMetadata.METADATA_KEY_TITLE) != null)) {
                        playingCtrl = ctrl;
                        break;
                    }
                } else if (isTransitioningState(ps.getState())) {
                    hasTransitioning = true;
                }
            }
        }

        if (playingCtrl != null) {
            mediaHandler.removeCallbacks(mediaStopGraceRunnable);
            String titleRaw = "";
            String artistRaw = "";
            MediaMetadata meta = playingCtrl.getMetadata();
            if (meta != null) {
                CharSequence t = meta.getText(MediaMetadata.METADATA_KEY_TITLE);
                if (t == null || t.toString().trim().isEmpty()) {
                    t = meta.getText(MediaMetadata.METADATA_KEY_DISPLAY_TITLE);
                }
                CharSequence a = meta.getText(MediaMetadata.METADATA_KEY_ARTIST);
                if (a == null || a.toString().trim().isEmpty()) {
                    a = meta.getText(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
                }
                if (a == null || a.toString().trim().isEmpty()) {
                    a = meta.getText(MediaMetadata.METADATA_KEY_WRITER);
                }
                if (t != null) titleRaw = t.toString();
                if (a != null) artistRaw = a.toString();
            }

            if (titleRaw.trim().isEmpty() && playingCtrl.getPackageName().equals(lastNotifMediaPkg)) {
                titleRaw = lastNotifMediaTitle;
                if (artistRaw.trim().isEmpty()) artistRaw = lastNotifMediaArtist;
            }

            String titleClean = removeAcentos(titleRaw.replace('~', '-'));
            String artistClean = removeAcentos(artistRaw.replace('~', '-'));
            String label = getMusicPlayerShortLabel(playingCtrl.getPackageName());

            // Se ficou parado por mais de 5 minutos, permite rolar novamente ao dar play na mesma faixa
            if (!wasMusicPlayingSent && lastMusicStoppedAtMs > 0L && (System.currentTimeMillis() - lastMusicStoppedAtMs > 300000L)) {
                lastSentTrackKey = "";
            }

            String trackKey = label + "|" + artistClean + "|" + titleClean;
            long now = System.currentTimeMillis();

            if (!titleClean.isEmpty() && !trackKey.equals(lastSentTrackKey)) {
                lastSentTrackKey = trackKey;
                wasMusicPlayingSent = true;
                lastMediaHeartbeatMs = now;
                String msg = artistClean.isEmpty()
                        ? ("~ " + label + ": " + titleClean)
                        : ("~ " + label + ": " + artistClean + " - " + titleClean);
                if (msg.length() > MAX_LED_TEXT_LEN) {
                    msg = msg.substring(0, MAX_LED_TEXT_LEN - 3) + "...";
                }
                sendMediaCommandToMatrix(msg, true, ip, "media_play", prefs);
            } else if (!wasMusicPlayingSent || (now - lastMediaHeartbeatMs >= 75000L)) {
                wasMusicPlayingSent = true;
                lastMediaHeartbeatMs = now;
                sendMediaCommandToMatrix("", false, ip, "media_play", prefs);
                if (titleClean.isEmpty()) {
                    // Metadado da nova faixa ainda carregando no player: recheca em 700ms para rolar o titulo
                    scheduleMediaEvaluation(700L);
                }
            }
        } else if (hasTransitioning) {
            // Player trocando de faixa / carregando stream: aguarda estabilizar sem cortar o icone musical
            mediaHandler.removeCallbacks(mediaStopGraceRunnable);
            scheduleMediaEvaluation(700L);
        } else if (wasMusicPlayingSent) {
            mediaHandler.removeCallbacks(mediaStopGraceRunnable);
            mediaHandler.postDelayed(mediaStopGraceRunnable, 1100L);
        }
    }

    private void confirmMediaStopped() {
        List<MediaController> candidates = collectCandidateControllers();
        for (MediaController ctrl : candidates) {
            PlaybackState ps = ctrl.getPlaybackState();
            if (ps != null && (ps.getState() == PlaybackState.STATE_PLAYING || isTransitioningState(ps.getState()))) {
                scheduleMediaEvaluation(600L);
                return;
            }
        }

        if (wasMusicPlayingSent) {
            wasMusicPlayingSent = false;
            lastMusicStoppedAtMs = System.currentTimeMillis();
            SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
            String ip = prefs.getString("matrix_ip", "");
            sendMediaCommandToMatrix("", false, ip, "media_stop", prefs);
        }
    }

    private void sendMediaCommandToMatrix(final String message, final boolean rollOnce, final String rawIp, final String mode, final SharedPreferences prefs) {
        final String ip = rawIp != null ? rawIp.trim() : "";
        if (ip.isEmpty()) {
            saveDiagLog(prefs, "Aviso: IP vazio no CapacitorStorage ao enviar " + mode);
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject jsonParam = new JSONObject();
                    jsonParam.put("mode", mode);
                    if ("media_play".equals(mode)) {
                        jsonParam.put("rollOnce", rollOnce);
                        if (message != null && !message.isEmpty()) {
                            jsonParam.put("text", message);
                        }
                    }

                    int code = postJsonToBoardWithRetry(ip, jsonParam);
                    if ("media_play".equals(mode) && rollOnce && message != null && !message.isEmpty()) {
                        saveDiagLog(prefs, "HTTP " + code + " -> " + message);
                    } else if ("media_stop".equals(mode)) {
                        saveDiagLog(prefs, "HTTP " + code + " -> Musica pausada (icone restaurado)");
                    }
                } catch (Exception e) {
                    saveDiagLog(prefs, "FALHA HTTP Musica (" + ip + "): " + e.getClass().getSimpleName());
                    Log.w(TAG, "Falha ao enviar comando musical para placa: " + e.getClass().getSimpleName());
                }
            }
        }).start();
    }
}