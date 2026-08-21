package com.b20356.matrixhub;

import android.content.SharedPreferences;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONObject;

import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.Normalizer;

public class MatrixNotificationService extends NotificationListenerService {

    private static final String TAG = "MatrixNotif";

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null || sbn.getNotification().extras == null) return;

        String packageName = sbn.getPackageName();
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);

        String globalEnabledStr = prefs.getString("matrix_notif_enabled", "false");
        if (!"true".equals(globalEnabledStr)) return;

        String appAllowedStr = prefs.getString("matrix_notif_" + packageName, "false");

        if ("true".equals(appAllowedStr)) {
            try {
                CharSequence titleChars = sbn.getNotification().extras.getCharSequence("android.title");
                CharSequence textChars = sbn.getNotification().extras.getCharSequence("android.text");

                if (titleChars != null && textChars != null && !sbn.isOngoing()) {
                    String title = titleChars.toString();
                    String text = textChars.toString();
                    String message = "";

                    if (packageName.contains("whatsapp")) {
                        message = "@ WHATSAPP: " + title + " - " + text;
                    } else if (packageName.contains("telegram")) {
                        message = "TELEGRAM: " + title + " - " + text;
                    } else if (packageName.contains("ifood")) {
                        message = "IFOOD: " + title + " - " + text;
                    } else if (packageName.contains("mercadolibre")) {
                        message = "MERCADO LIVRE: " + title + " - " + text;
                    } else if (packageName.contains("outlook")) {
                        message = "E-MAIL: " + title + " - " + text;
                    } else {
                        message = title + ": " + text;
                    }

                    String ip = prefs.getString("matrix_ip", "");
                    sendMessageToMatrix(message, ip, "notification");
                }
            } catch (Exception e) {
                Log.e(TAG, "Erro ao extrair texto", e);
            }
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
        if (!"true".equals(prefs.getString("matrix_notif_enabled", "false"))) return;

        boolean hasActiveMonitored = false;

        try {
            StatusBarNotification[] activeNotifs = getActiveNotifications();
            if (activeNotifs != null) {
                for (StatusBarNotification activeSbn : activeNotifs) {
                    if ("true".equals(prefs.getString("matrix_notif_" + activeSbn.getPackageName(), "false"))) {
                        CharSequence title = activeSbn.getNotification().extras.getCharSequence("android.title");
                        CharSequence text = activeSbn.getNotification().extras.getCharSequence("android.text");

                        // IGNORA as notificações chatas e invisíveis de sistema!
                        if (title != null && text != null && !activeSbn.isOngoing()) {
                            hasActiveMonitored = true;
                            break;
                        }
                    }
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Erro ao checar ativas", e);
        }

        // Sem mensagens reais na barra? Desliga o alerta na placa!
        if (!hasActiveMonitored) {
            String ip = prefs.getString("matrix_ip", "");
            sendMessageToMatrix("", ip, "clear_notif");
        }
    }

    private String removeAcentos(String str) {
        String normalized = Normalizer.normalize(str, Normalizer.Form.NFD);
        return normalized.replaceAll("\\p{InCombiningDiacriticalMarks}+", "").toUpperCase();
    }

    private void sendMessageToMatrix(final String message, final String ip, final String mode) {
        if (ip == null || ip.isEmpty()) return;
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    URL url = new URL("http://" + ip + "/api/message");
                    HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                    conn.setConnectTimeout(3000);
                    conn.setDoOutput(true);

                    JSONObject jsonParam = new JSONObject();
                    jsonParam.put("mode", mode);
                    if (message != null && !message.isEmpty()) {
                        jsonParam.put("text", removeAcentos(message));
                    }

                    OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), "UTF-8");
                    os.write(jsonParam.toString());
                    os.flush();
                    os.close();

                    conn.getResponseCode();
                    conn.disconnect();
                } catch (Exception e) {
                    Log.e(TAG, "Erro de rede", e);
                }
            }
        }).start();
    }
}