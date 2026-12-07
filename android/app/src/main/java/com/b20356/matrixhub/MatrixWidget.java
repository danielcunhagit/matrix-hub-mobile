package com.b20356.matrixhub;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.util.Log;
import android.widget.RemoteViews;

import org.json.JSONObject;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;

public class MatrixWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.matrix_widget);

            // Ação de clique para abrir o Modal
            Intent intent = new Intent(context, WidgetInputActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            PendingIntent pendingIntent = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            // AGORA TUDO É CLICÁVEL!
            views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);
            views.setOnClickPendingIntent(R.id.widget_unified_button, pendingIntent);

            appWidgetManager.updateAppWidget(appWidgetId, views);

            // PING PARA CHECAR O STATUS DO LETREIRO
            checkMatrixStatus(context, appWidgetId);
        }
    }

    private void checkMatrixStatus(final Context context, final int appWidgetId) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.matrix_widget);

                // =========================================================
                // O SEGREDO ESTÁ AQUI: RECRIAR O CLIQUE APÓS O PING!
                // =========================================================
                Intent intent = new Intent(context, WidgetInputActivity.class);
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                PendingIntent pendingIntent = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);
                views.setOnClickPendingIntent(R.id.widget_unified_button, pendingIntent);
                // =========================================================

                SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
                String rawIp = prefs.getString("matrix_ip", "");
                String ip = rawIp != null ? rawIp.trim() : "";

                boolean isOnline = false;
                if (!ip.isEmpty()) {
                    try {
                        URL url = new URL("http://" + ip + "/api/message");
                        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                        conn.setRequestMethod("POST");
                        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                        conn.setConnectTimeout(3000);
                        conn.setReadTimeout(3000);
                        conn.setDoOutput(true);

                        JSONObject jsonParam = new JSONObject();
                        jsonParam.put("mode", "ping");

                        OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), "UTF-8");
                        os.write(jsonParam.toString());
                        os.flush();
                        os.close();

                        if (conn.getResponseCode() == 200) {
                            isOnline = true;
                        }
                        conn.disconnect();
                    } catch (Exception e) {
                        Log.e("MatrixWidget", "Falha no ping do widget para IP " + ip, e);
                        isOnline = false;
                    }
                }

                // Pinta o ícone: Verde (Online) ou Vermelho (Offline)
                if (isOnline) {
                    views.setInt(R.id.widget_wifi_icon, "setColorFilter", Color.parseColor("#a6e3a1"));
                } else {
                    views.setInt(R.id.widget_wifi_icon, "setColorFilter", Color.parseColor("#f38ba8"));
                }

                AppWidgetManager.getInstance(context).updateAppWidget(appWidgetId, views);
            }
        }).start();
    }
}