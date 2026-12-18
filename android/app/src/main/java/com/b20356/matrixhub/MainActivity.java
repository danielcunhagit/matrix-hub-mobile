package com.b20356.matrixhub;

import android.app.Activity;
import android.content.ClipData;
import android.content.ComponentName;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.util.Log;
import android.view.WindowManager;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialPort;
import com.hoho.android.usbserial.driver.UsbSerialProber;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "MatrixMain";
    private static volatile boolean pendingOtaInstall = false;
    private static final AtomicBoolean isDownloadingOta = new AtomicBoolean(false);
    private static final AtomicBoolean isRebindingInProgress = new AtomicBoolean(false);
    private static volatile long lastHardRebindMs = 0L;
    private static volatile ConnectivityManager.NetworkCallback activeApCallback = null;
    private static volatile Network activeApNetwork = null;
    private final Handler mainRebindHandler = new Handler(Looper.getMainLooper());

    private static synchronized void releaseMatrixApStatic(Context ctx) {
        ConnectivityManager.NetworkCallback cb = activeApCallback;
        activeApCallback = null;
        activeApNetwork = null;
        if (cb != null && ctx != null) {
            try {
                ConnectivityManager cm = (ConnectivityManager) ctx.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    cm.unregisterNetworkCallback(cb);
                    Log.d(TAG, "Vinculo temporario com Painel_Matrix liberado.");
                }
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MatrixNativePlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onDestroy() {
        releaseMatrixApStatic(this);
        super.onDestroy();
    }

    @Override
    public void onResume() {
        super.onResume();
        rebindNotificationServiceIfNeeded();
        if (pendingOtaInstall && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (getPackageManager().canRequestPackageInstalls()) {
                try {
                    launchApkInstaller(this, this);
                } catch (Exception e) {
                    Log.e(TAG, "Erro ao retomar instalacao OTA apos permissao", e);
                }
            }
        }
    }

    @SuppressWarnings("deprecation")
    private static String extractSignatureSha256(PackageInfo pInfo) {
        if (pInfo == null) return "";
        try {
            Signature sig = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && pInfo.signingInfo != null) {
                Signature[] sigs = pInfo.signingInfo.hasMultipleSigners()
                        ? pInfo.signingInfo.getApkContentsSigners()
                        : pInfo.signingInfo.getSigningCertificateHistory();
                if (sigs != null && sigs.length > 0) sig = sigs[0];
            }
            if (sig == null && pInfo.signatures != null && pInfo.signatures.length > 0) {
                sig = pInfo.signatures[0];
            }
            if (sig == null) return "";
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(sig.toByteArray());
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    @SuppressWarnings("deprecation")
    private static void validateDownloadedApkOrThrow(Context ctx, File apkFile) throws Exception {
        PackageManager pm = ctx.getPackageManager();
        int flags = PackageManager.GET_SIGNATURES;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            flags |= PackageManager.GET_SIGNING_CERTIFICATES;
        }

        PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
        if (archiveInfo == null) {
            archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
        }
        if (archiveInfo == null) {
            throw new Exception("O arquivo APK baixado esta corrompido ou incompleto. Tente novamente.");
        }
        if (!ctx.getPackageName().equals(archiveInfo.packageName)) {
            throw new Exception("Pacote invalido no APK baixado (" + archiveInfo.packageName + ").");
        }

        PackageInfo installedInfo = pm.getPackageInfo(ctx.getPackageName(), flags);
        long installedCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? installedInfo.getLongVersionCode()
                : installedInfo.versionCode;
        long archiveCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? archiveInfo.getLongVersionCode()
                : archiveInfo.versionCode;

        if (archiveCode < installedCode) {
            throw new Exception("O APK no GitHub possui versionCode (" + archiveCode + ") menor que o instalado (" + installedCode + ").");
        }

        String installedSha = extractSignatureSha256(installedInfo);
        String archiveSha = extractSignatureSha256(archiveInfo);
        if (!installedSha.isEmpty() && !archiveSha.isEmpty() && !installedSha.equals(archiveSha)) {
            boolean installedIsDebug = (ctx.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            if (installedIsDebug) {
                throw new Exception("Conflito de Assinatura Digital: a versao instalada no celular e de teste (DEBUG) e a nova usa a Keystore Oficial (RELEASE). Desinstale o app antigo uma unica vez e instale a nova versao.");
            } else {
                throw new Exception("Conflito de Assinatura Digital: o APK publicado no GitHub foi assinado com uma chave diferente da Keystore Oficial instalada neste celular.");
            }
        }
    }

    private static JSObject launchApkInstaller(final Context ctx, final Activity activity) throws Exception {
        File apkFile = new File(ctx.getCacheDir(), "matrix_hub_update.apk");
        if (!apkFile.exists() || apkFile.length() < 102400) {
            throw new Exception("Pacote APK nao encontrado ou incompleto no cache.");
        }

        validateDownloadedApkOrThrow(ctx, apkFile);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!ctx.getPackageManager().canRequestPackageInstalls()) {
                pendingOtaInstall = true;
                final Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
                new Handler(Looper.getMainLooper()).post(new Runnable() {
                    @Override
                    public void run() {
                        if (activity != null && !activity.isFinishing()) {
                            activity.startActivity(permIntent);
                        } else {
                            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            ctx.startActivity(permIntent);
                        }
                    }
                });

                JSObject ret = new JSObject();
                ret.put("status", "permission_required");
                ret.put("message", "Ative 'Permitir desta fonte' na tela do Android e volte ao app.");
                return ret;
            }
        }

        pendingOtaInstall = false;
        final Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
        final Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.setClipData(ClipData.newRawUri("", apkUri));
        installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                if (activity != null && !activity.isFinishing()) {
                    activity.startActivity(installIntent);
                } else {
                    installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(installIntent);
                }
            }
        });

        JSObject ret = new JSObject();
        ret.put("status", "installing");
        ret.put("message", "Instalador do sistema Android aberto.");
        return ret;
    }

    private static boolean checkAccessGrantedStatic(Context ctx) {
        String flat = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
        return flat != null && flat.contains(ctx.getPackageName());
    }

    public static void performStagedHardRebind(final Context ctx, final Runnable onComplete) {
        if (!isRebindingInProgress.compareAndSet(false, true)) {
            if (onComplete != null) onComplete.run();
            return;
        }
        lastHardRebindMs = System.currentTimeMillis();
        final Context appCtx = ctx.getApplicationContext();
        final Handler h = new Handler(Looper.getMainLooper());
        final ComponentName cn = new ComponentName(appCtx, MatrixNotificationService.class);
        final PackageManager pm = appCtx.getPackageManager();

        try {
            pm.setComponentEnabledSetting(cn, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        } catch (Exception e) {
            Log.e(TAG, "Erro ao desabilitar componente no hard rebind", e);
        }

        h.postDelayed(new Runnable() {
            @Override
            public void run() {
                try {
                    pm.setComponentEnabledSetting(cn, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
                } catch (Exception e) {
                    Log.e(TAG, "Erro ao reabilitar componente no hard rebind", e);
                }
                h.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                                NotificationListenerService.requestRebind(cn);
                            }
                            Log.d(TAG, "Hard Rebind Staged concluido para MatrixNotificationService.");
                        } catch (Exception e) {
                            Log.e(TAG, "Erro ao chamar requestRebind final", e);
                        }
                        h.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                isRebindingInProgress.set(false);
                                if (onComplete != null) onComplete.run();
                            }
                        }, 900L);
                    }
                }, 600L);
            }
        }, 600L);
    }

    private void rebindNotificationServiceIfNeeded() {
        // Aciona o rebind leve em 300ms para reconectar durante a Splash Screen sem conflito
        mainRebindHandler.removeCallbacksAndMessages(null);
        mainRebindHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                try {
                    if (!checkAccessGrantedStatic(MainActivity.this) || MatrixNotificationService.isServiceConnected) {
                        return;
                    }
                    ComponentName cn = new ComponentName(MainActivity.this, MatrixNotificationService.class);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                        NotificationListenerService.requestRebind(cn);
                        Log.d(TAG, "Gentle requestRebind enviado ao Android.");
                    }
                    // So executa o ciclo pesado (disable/enable) se continuar desconectado apos 1.4s
                    mainRebindHandler.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            if (checkAccessGrantedStatic(MainActivity.this)
                                    && !MatrixNotificationService.isServiceConnected
                                    && (System.currentTimeMillis() - lastHardRebindMs > 60000L)) {
                                performStagedHardRebind(MainActivity.this, null);
                            }
                        }
                    }, 1400L);
                } catch (Exception e) {
                    Log.e(TAG, "Falha ao verificar rebind do servico de notificacoes", e);
                }
            }
        }, 300L);
    }

    @CapacitorPlugin(name = "MatrixNative")
    public static class MatrixNativePlugin extends Plugin {

        @PluginMethod
        public void checkNotifStatus(PluginCall call) {
            Context ctx = getContext();
            boolean granted = checkAccessGrantedStatic(ctx);

            String smsPkg = "";
            try {
                String defSms = Telephony.Sms.getDefaultSmsPackage(ctx);
                if (defSms != null) smsPkg = defSms;
            } catch (Exception ignored) {}

            boolean ignoringBattery = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    PowerManager pwm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                    if (pwm != null) ignoringBattery = pwm.isIgnoringBatteryOptimizations(ctx.getPackageName());
                } catch (Exception ignored) {}
            }

            SharedPreferences prefs = ctx.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
            String lastLog = prefs.getString("matrix_last_notif_log", "Nenhum alerta processado ainda.");
            String logHistory = prefs.getString("matrix_notif_log_history", lastLog);

            JSObject ret = new JSObject();
            ret.put("granted", granted);
            ret.put("connected", MatrixNotificationService.isServiceConnected);
            ret.put("defaultSmsPkg", smsPkg);
            ret.put("lastLog", lastLog);
            ret.put("logHistory", logHistory);
            ret.put("storedIp", prefs.getString("matrix_ip", ""));
            ret.put("storedNotifEnabled", "true".equals(prefs.getString("matrix_notif_enabled", "false")));
            ret.put("storedMusicEnabled", "true".equals(prefs.getString("matrix_music_enabled", "false")));
            ret.put("activeMediaInfo", MatrixNotificationService.inspectActiveMediaSessions(ctx));
            ret.put("ignoringBatteryOpt", ignoringBattery);
            call.resolve(ret);
        }

        @PluginMethod
        public void syncNativeConfig(PluginCall call) {
            try {
                JSObject prefsObj = call.getObject("prefs");
                if (prefsObj != null) {
                    SharedPreferences sp = getContext().getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
                    SharedPreferences.Editor ed = sp.edit();
                    Iterator<String> keys = prefsObj.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        String v = prefsObj.getString(k);
                        if (k != null && v != null) {
                            ed.putString(k, v);
                        }
                    }
                    ed.apply();
                    MatrixNotificationService.onPrefsUpdatedFromApp();
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Falha ao sincronizar CapacitorStorage nativo: " + e.getMessage());
            }
        }

        @PluginMethod
        public void forceRebindNotifService(final PluginCall call) {
            final Context ctx = getContext();
            if (!checkAccessGrantedStatic(ctx)) {
                JSObject ret = new JSObject();
                ret.put("granted", false);
                ret.put("connected", false);
                ret.put("message", "Autorize primeiro a permissao Matrix Hub Alertas no Android.");
                call.resolve(ret);
                return;
            }
            performStagedHardRebind(ctx, new Runnable() {
                @Override
                public void run() {
                    JSObject ret = new JSObject();
                    ret.put("granted", checkAccessGrantedStatic(ctx));
                    ret.put("connected", MatrixNotificationService.isServiceConnected);
                    ret.put("message", MatrixNotificationService.isServiceConnected
                            ? "Servico reconectado e ativo com sucesso!"
                            : "Rebind enviado. Se o Android continuar bloqueando, desative e reative a chave uma vez na tela de Acesso a Notificacoes.");
                    call.resolve(ret);
                }
            });
        }

        @PluginMethod
        public void clearNotifDiagLogs(PluginCall call) {
            SharedPreferences sp = getContext().getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
            sp.edit()
                    .putString("matrix_last_notif_log", "Log limpo manualmente.")
                    .putString("matrix_notif_log_history", "Log limpo manualmente.")
                    .apply();
            call.resolve();
        }

        @PluginMethod
        public void openAppBatterySettings(PluginCall call) {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject("Nao foi possivel abrir detalhes do app: " + e.getMessage());
            }
        }

        @PluginMethod
        public void openNotifSettings(PluginCall call) {
            try {
                Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject("Nao foi possivel abrir as configuracoes: " + e.getMessage());
            }
        }

        @PluginMethod
        public void sendTestNotification(PluginCall call) {
            Context ctx = getContext();
            if (Build.VERSION.SDK_INT >= 33) {
                if (ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    if (getActivity() != null) {
                        ActivityCompat.requestPermissions(getActivity(), new String[]{"android.permission.POST_NOTIFICATIONS"}, 1001);
                    }
                    JSObject ret = new JSObject();
                    ret.put("sent", false);
                    ret.put("message", "Autorize as notificacoes na janela do Android e toque em Testar novamente.");
                    call.resolve(ret);
                    return;
                }
            }

            try {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                String channelId = "matrix_hub_test_channel";
                Notification.Builder builder;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel channel = new NotificationChannel(channelId, "Teste Matrix Hub", NotificationManager.IMPORTANCE_HIGH);
                    nm.createNotificationChannel(channel);
                    builder = new Notification.Builder(ctx, channelId);
                } else {
                    builder = new Notification.Builder(ctx);
                }

                Bundle extras = new Bundle();
                extras.putBoolean("matrix_self_test", true);

                builder.setSmallIcon(ctx.getApplicationInfo().icon)
                        .setContentTitle("📅 Campo Amanhã!")
                        .setContentText("Olá [Teste], alerta do App Territórios validado no Matrix Hub!")
                        .setSubText("app-territorios.vercel.app")
                        .setAutoCancel(true)
                        .addExtras(extras);

                nm.notify(8888, builder.build());

                JSObject ret = new JSObject();
                ret.put("sent", true);
                ret.put("message", "Notificacao disparada! Confira o painel LED e depois apague o alerta na barra do celular para testar a limpeza automatica.");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Erro ao criar notificacao de teste: " + e.getMessage());
            }
        }

        @PluginMethod
        public void checkUsbDevice(PluginCall call) {
            MatrixUsbFlasher.UsbStatusInfo info = MatrixUsbFlasher.inspectUsb(getContext());
            JSObject ret = new JSObject();
            ret.put("connected", info.connected);
            ret.put("hasPermission", info.hasPermission);
            ret.put("chipName", info.chipName != null ? info.chipName : "");
            ret.put("rawUsbCount", info.rawUsbCount);
            ret.put("message", info.message);
            call.resolve(ret);
        }

        @PluginMethod
        public void requestUsbPermission(final PluginCall call) {
            MatrixUsbFlasher.requestPermission(getContext(), new MatrixUsbFlasher.PermissionCallback() {
                @Override
                public void onResult(boolean granted, String chipName, String message) {
                    JSObject ret = new JSObject();
                    ret.put("granted", granted);
                    ret.put("chipName", chipName);
                    ret.put("message", message);
                    call.resolve(ret);
                }
            });
        }

        @PluginMethod
        public void startUsbFlash(final PluginCall call) {
            String source = call.getString("source", "bundled");
            String base64Data = call.getString("base64Data", "");
            int baudRate = call.getInt("baudRate", 115200);
            boolean manualBoot = Boolean.TRUE.equals(call.getBoolean("manualBoot", false));

            if (getActivity() != null) {
                getActivity().runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                });
            }

            MatrixUsbFlasher.flashAsync(
                    getContext(),
                    source,
                    base64Data,
                    baudRate,
                    manualBoot,
                    new MatrixUsbFlasher.ProgressCallback() {
                        @Override
                        public void onProgress(String stage, int progress, String message, String detail) {
                            JSObject ev = new JSObject();
                            ev.put("stage", stage);
                            ev.put("progress", progress);
                            ev.put("message", message);
                            ev.put("detail", detail != null ? detail : "");
                            notifyListeners("usbFlashProgress", ev);
                        }
                    },
                    new MatrixUsbFlasher.FlashFinishCallback() {
                        private void releaseScreenWake() {
                            if (getActivity() != null) {
                                getActivity().runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                                    }
                                });
                            }
                        }

                        @Override
                        public void onSuccess(String summary) {
                            releaseScreenWake();
                            JSObject ret = new JSObject();
                            ret.put("success", true);
                            ret.put("summary", summary);
                            call.resolve(ret);
                        }

                        @Override
                        public void onError(String errorMsg) {
                            releaseScreenWake();
                            call.reject(errorMsg);
                        }
                    }
            );
        }

        @PluginMethod
        @SuppressWarnings("deprecation")
        public void getAppSigningInfo(PluginCall call) {
            Context ctx = getContext();
            try {
                PackageManager pm = ctx.getPackageManager();
                String pkg = ctx.getPackageName();
                PackageInfo pInfo;
                Signature sig = null;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    pInfo = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                    if (pInfo.signingInfo != null) {
                        Signature[] sigs = pInfo.signingInfo.hasMultipleSigners()
                                ? pInfo.signingInfo.getApkContentsSigners()
                                : pInfo.signingInfo.getSigningCertificateHistory();
                        if (sigs != null && sigs.length > 0) sig = sigs[0];
                    }
                } else {
                    pInfo = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                    if (pInfo.signatures != null && pInfo.signatures.length > 0) sig = pInfo.signatures[0];
                }

                String sha256 = "Indisponivel";
                if (sig != null) {
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    byte[] digest = md.digest(sig.toByteArray());
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < digest.length; i++) {
                        if (i > 0) sb.append(':');
                        sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
                    }
                    sha256 = sb.toString();
                }

                boolean isDebug = (ctx.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
                int vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? (int) pInfo.getLongVersionCode()
                        : pInfo.versionCode;

                JSObject ret = new JSObject();
                ret.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0.0");
                ret.put("versionCode", vCode);
                ret.put("buildType", isDebug ? "DEBUG (Chave Temporaria PC)" : "RELEASE (Keystore Oficial)");
                ret.put("sha256", sha256);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Erro ao ler assinatura do APK: " + e.getMessage());
            }
        }

        @PluginMethod
        public void installDownloadedApk(PluginCall call) {
            try {
                JSObject ret = launchApkInstaller(getContext(), getActivity());
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        }

        @PluginMethod
        public void downloadAndInstallApk(final PluginCall call) {
            final String apkUrl = call.getString("url", "");
            if (apkUrl == null || apkUrl.trim().isEmpty()) {
                call.reject("URL do pacote APK vazia.");
                return;
            }
            if (!isDownloadingOta.compareAndSet(false, true)) {
                call.reject("Um download de atualizacao ja esta em andamento.");
                return;
            }

            if (getActivity() != null) {
                getActivity().runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                });
            }

            new Thread(new Runnable() {
                private void clearWakeFlag() {
                    if (getActivity() != null) {
                        getActivity().runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                            }
                        });
                    }
                }

                @Override
                public void run() {
                    HttpURLConnection conn = null;
                    InputStream is = null;
                    FileOutputStream fos = null;
                    try {
                        Context ctx = getContext().getApplicationContext();
                        File outFile = new File(ctx.getCacheDir(), "matrix_hub_update.apk");
                        if (outFile.exists()) {
                            outFile.delete();
                        }

                        String currentUrl = apkUrl.trim();
                        for (int hop = 0; hop < 5; hop++) {
                            URL url = new URL(currentUrl);
                            conn = (HttpURLConnection) url.openConnection();
                            conn.setInstanceFollowRedirects(false);
                            conn.setRequestMethod("GET");
                            conn.setConnectTimeout(15000);
                            conn.setReadTimeout(20000);
                            conn.setRequestProperty("User-Agent", "MatrixHub-Android-OTA");
                            conn.setRequestProperty("Accept", "application/octet-stream,*/*");

                            int code = conn.getResponseCode();
                            if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP
                                    || code == HttpURLConnection.HTTP_SEE_OTHER || code == 307 || code == 308) {
                                String loc = conn.getHeaderField("Location");
                                conn.disconnect();
                                if (loc == null || loc.isEmpty()) {
                                    throw new Exception("Redirecionamento sem destino no GitHub.");
                                }
                                currentUrl = new URL(url, loc).toString();
                                continue;
                            }
                            break;
                        }

                        if (conn == null || conn.getResponseCode() != 200) {
                            int errCode = conn != null ? conn.getResponseCode() : -1;
                            throw new Exception("Servidor GitHub retornou HTTP " + errCode + " ao baixar o APK.");
                        }

                        long totalBytes = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                                ? conn.getContentLengthLong()
                                : (long) conn.getContentLength();
                        is = conn.getInputStream();
                        fos = new FileOutputStream(outFile);

                        byte[] buf = new byte[16384];
                        long downloaded = 0L;
                        boolean headerChecked = false;
                        long lastEmitMs = 0L;
                        int n;

                        while ((n = is.read(buf)) != -1) {
                            if (!headerChecked && n >= 2) {
                                headerChecked = true;
                                if ((buf[0] & 0xFF) != 0x50 || (buf[1] & 0xFF) != 0x4B) {
                                    throw new Exception("O arquivo na Release nao e um APK valido. Anexe o arquivo .apk compilado na Release do GitHub.");
                                }
                            }
                            fos.write(buf, 0, n);
                            downloaded += n;

                            long now = System.currentTimeMillis();
                            if (now - lastEmitMs >= 120L || (totalBytes > 0 && downloaded == totalBytes)) {
                                lastEmitMs = now;
                                int pct = totalBytes > 0 ? (int) ((downloaded * 100L) / totalBytes) : 50;
                                JSObject ev = new JSObject();
                                ev.put("progress", Math.min(100, Math.max(1, pct)));
                                ev.put("downloadedMb", String.format(Locale.US, "%.1f", downloaded / 1048576.0));
                                ev.put("totalMb", totalBytes > 0 ? String.format(Locale.US, "%.1f", totalBytes / 1048576.0) : "?");
                                notifyListeners("otaDownloadProgress", ev);
                            }
                        }
                        fos.flush();
                        fos.close();
                        fos = null;
                        is.close();
                        is = null;
                        conn.disconnect();
                        conn = null;

                        if (totalBytes > 0 && downloaded != totalBytes) {
                            throw new Exception("Download interrompido (" + downloaded + " de " + totalBytes + " bytes). Verifique o Wi-Fi e tente novamente.");
                        }

                        clearWakeFlag();
                        JSObject result = launchApkInstaller(getContext(), getActivity());
                        call.resolve(result);
                    } catch (Exception e) {
                        clearWakeFlag();
                        Log.e(TAG, "Falha no download/instalacao OTA", e);
                        call.reject(e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
                    } finally {
                        try { if (fos != null) fos.close(); } catch (Exception ignored) {}
                        try { if (is != null) is.close(); } catch (Exception ignored) {}
                        if (conn != null) conn.disconnect();
                        isDownloadingOta.set(false);
                    }
                }
            }, "MatrixOtaThread").start();
        }

        @PluginMethod
        public void openWifiSettings(PluginCall call) {
            try {
                Intent intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_WIRELESS_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(fallback);
                    call.resolve();
                } catch (Exception ex) {
                    call.reject("Nao foi possivel abrir os ajustes de Wi-Fi: " + ex.getMessage());
                }
            }
        }

        private static String getNetworkIpv4(ConnectivityManager cm, Network net) {
            if (cm == null || net == null) return "";
            try {
                LinkProperties lp = cm.getLinkProperties(net);
                if (lp != null) {
                    for (LinkAddress la : lp.getLinkAddresses()) {
                        if (la.getAddress() instanceof Inet4Address) {
                            String ip = la.getAddress().getHostAddress();
                            if (ip != null && !ip.isEmpty()) return ip;
                        }
                    }
                }
            } catch (Exception ignored) {}
            return "";
        }

        private static Network findLanWifiNetwork(Context ctx, boolean preferNonAp) {
            try {
                ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm == null) return null;
                Network fallbackWifi = null;
                Network[] nets = cm.getAllNetworks();
                if (nets != null) {
                    for (Network net : nets) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                        if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            String ip = getNetworkIpv4(cm, net);
                            if (preferNonAp) {
                                if (!net.equals(activeApNetwork) && !ip.startsWith("192.168.4.") && !ip.isEmpty()) {
                                    return net;
                                }
                                if (fallbackWifi == null && !net.equals(activeApNetwork)) {
                                    fallbackWifi = net;
                                }
                            } else {
                                return net;
                            }
                        }
                    }
                }
                return fallbackWifi;
            } catch (Exception ignored) {
                return null;
            }
        }

        private static Network findMatrixApNetwork(Context ctx) {
            try {
                ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm == null) return null;
                if (activeApNetwork != null) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(activeApNetwork);
                    if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                        return activeApNetwork;
                    }
                }
                Network[] nets = cm.getAllNetworks();
                if (nets != null) {
                    for (Network net : nets) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                        if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            String ip = getNetworkIpv4(cm, net);
                            if (ip.startsWith("192.168.4.")) {
                                return net;
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
            return null;
        }

        private static boolean pingBoardOverWifi(Context ctx, String rawIp, int timeoutMs) {
            String ip = rawIp != null ? rawIp.trim() : "";
            if (ip.isEmpty() || ip.startsWith("192.168.4.")) return false;
            HttpURLConnection conn = null;
            try {
                Network wifiNet = findLanWifiNetwork(ctx, true);
                URL url = new URL("http://" + ip + "/api/message");
                conn = (wifiNet != null)
                        ? (HttpURLConnection) wifiNet.openConnection(url)
                        : (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                conn.setConnectTimeout(timeoutMs);
                conn.setReadTimeout(timeoutMs);
                conn.setDoOutput(true);
                OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), StandardCharsets.UTF_8);
                os.write("{\"mode\":\"ping\"}");
                os.flush();
                os.close();
                int code = conn.getResponseCode();
                return code == 200;
            } catch (Exception ignored) {
                return false;
            } finally {
                if (conn != null) {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
            }
        }

        private static JSONObject callSoftApJson(Network apNet, JSONObject payload, int connectTimeoutMs, int readTimeoutMs) throws Exception {
            HttpURLConnection conn = null;
            try {
                URL url = new URL("http://192.168.4.1:8080/api/ap");
                conn = (apNet != null)
                        ? (HttpURLConnection) apNet.openConnection(url)
                        : (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                conn.setRequestProperty("Connection", "close");
                conn.setConnectTimeout(connectTimeoutMs);
                conn.setReadTimeout(readTimeoutMs);
                conn.setDoOutput(true);

                OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), StandardCharsets.UTF_8);
                os.write(payload.toString());
                os.flush();
                os.close();

                int code = conn.getResponseCode();
                InputStream is = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
                StringBuilder sb = new StringBuilder();
                if (is != null) {
                    BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                    br.close();
                }
                return new JSONObject(sb.toString());
            } finally {
                if (conn != null) {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
            }
        }

        private static JSArray jsonNetworksToJsArray(JSONArray arr) {
            JSArray list = new JSArray();
            if (arr == null) return list;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null) {
                    JSObject item = new JSObject();
                    item.put("ssid", o.optString("ssid", ""));
                    item.put("rssi", o.optInt("rssi", -90));
                    item.put("secure", o.optBoolean("secure", true));
                    item.put("savedOnBoard", o.optBoolean("savedOnBoard", false));
                    list.put(item);
                }
            }
            return list;
        }

        private static String discoverMatrixIpInternal(Context ctx, int maxAttempts) {
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network wifiNet = findLanWifiNetwork(ctx, true);
            WifiManager.MulticastLock mLock = null;
            DatagramSocket socket = null;

            try {
                if (wm != null) {
                    mLock = wm.createMulticastLock("matrix_udp_radar");
                    mLock.setReferenceCounted(false);
                    mLock.acquire();
                }

                List<InetAddress> broadcastTargets = new ArrayList<>();
                if (cm != null && wifiNet != null) {
                    try {
                        LinkProperties lp = cm.getLinkProperties(wifiNet);
                        if (lp != null) {
                            for (LinkAddress la : lp.getLinkAddresses()) {
                                if (la.getAddress() instanceof Inet4Address) {
                                    byte[] ipBytes = la.getAddress().getAddress();
                                    int prefix = la.getPrefixLength();
                                    if (ipBytes.length == 4 && prefix > 0 && prefix <= 32) {
                                        int ipInt = ((ipBytes[0] & 0xFF) << 24)
                                                | ((ipBytes[1] & 0xFF) << 16)
                                                | ((ipBytes[2] & 0xFF) << 8)
                                                | (ipBytes[3] & 0xFF);
                                        int mask = (prefix == 32) ? 0xFFFFFFFF : (~0 << (32 - prefix));
                                        int bcastInt = ipInt | (~mask);
                                        byte[] bcastBytes = new byte[]{
                                                (byte) ((bcastInt >> 24) & 0xFF),
                                                (byte) ((bcastInt >> 16) & 0xFF),
                                                (byte) ((bcastInt >> 8) & 0xFF),
                                                (byte) (bcastInt & 0xFF)
                                        };
                                        broadcastTargets.add(InetAddress.getByAddress(bcastBytes));
                                    }
                                }
                            }
                        }
                    } catch (Exception ignored) {}
                }

                try {
                    Enumeration<NetworkInterface> nets = NetworkInterface.getNetworkInterfaces();
                    while (nets != null && nets.hasMoreElements()) {
                        NetworkInterface ni = nets.nextElement();
                        if (ni.isLoopback() || !ni.isUp()) continue;
                        for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                            if (ia.getAddress() instanceof Inet4Address && ia.getBroadcast() != null) {
                                broadcastTargets.add(ia.getBroadcast());
                            }
                        }
                    }
                } catch (Exception ignored) {}
                broadcastTargets.add(InetAddress.getByName("255.255.255.255"));

                socket = new DatagramSocket();
                socket.setBroadcast(true);
                socket.setSoTimeout(360);
                if (wifiNet != null) {
                    try { wifiNet.bindSocket(socket); } catch (Exception ignored) {}
                }

                byte[] sendData = "MATRIX_PING".getBytes(StandardCharsets.UTF_8);
                byte[] recvBuf = new byte[256];

                for (int attempt = 0; attempt < maxAttempts; attempt++) {
                    for (InetAddress bcast : broadcastTargets) {
                        try {
                            DatagramPacket sendPkt = new DatagramPacket(sendData, sendData.length, bcast, 8888);
                            socket.send(sendPkt);
                        } catch (Exception ignored) {}
                    }

                    long listenUntil = System.currentTimeMillis() + 550L;
                    while (System.currentTimeMillis() < listenUntil) {
                        try {
                            DatagramPacket recvPkt = new DatagramPacket(recvBuf, recvBuf.length);
                            socket.receive(recvPkt);
                            String msg = new String(recvPkt.getData(), 0, recvPkt.getLength(), StandardCharsets.UTF_8);
                            if (msg.contains("MATRIX_PONG") && recvPkt.getAddress() != null) {
                                String foundIp = recvPkt.getAddress().getHostAddress();
                                if (foundIp != null && !foundIp.startsWith("192.168.4.")) {
                                    Log.d(TAG, "Letreiro descoberto via Radar UDP (TRANSPORT_WIFI) em: " + foundIp);
                                    return foundIp;
                                }
                            }
                        } catch (SocketTimeoutException ste) {
                            break;
                        }
                    }
                }
            } catch (Exception e) {
                Log.e(TAG, "Erro no Radar UDP interno", e);
            } finally {
                if (socket != null) socket.close();
                if (mLock != null && mLock.isHeld()) {
                    try { mLock.release(); } catch (Exception ignored) {}
                }
            }
            return "";
        }

        @PluginMethod
        public void verifyLanBoard(final PluginCall call) {
            final String ip = call.getString("ip", "");
            new Thread(new Runnable() {
                @Override
                public void run() {
                    Context ctx = getContext().getApplicationContext();
                    boolean ok = pingBoardOverWifi(ctx, ip, 2800);
                    JSObject ret = new JSObject();
                    ret.put("ok", ok);
                    ret.put("ip", ip != null ? ip.trim() : "");
                    call.resolve(ret);
                }
            }, "MatrixVerifyLanThread").start();
        }

        @PluginMethod
        public void discoverMatrixIp(final PluginCall call) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    Context ctx = getContext().getApplicationContext();
                    String foundIp = discoverMatrixIpInternal(ctx, 4);
                    if (!foundIp.isEmpty()) {
                        JSObject ret = new JSObject();
                        ret.put("found", true);
                        ret.put("ip", foundIp);
                        ret.put("onMatrixAp", false);
                        ret.put("message", "Letreiro localizado automaticamente (" + foundIp + ")!");
                        call.resolve(ret);
                        return;
                    }

                    boolean onAp = (findMatrixApNetwork(ctx) != null);
                    JSObject ret = new JSObject();
                    ret.put("found", false);
                    ret.put("ip", "");
                    ret.put("onMatrixAp", onAp);
                    ret.put("message", onAp
                            ? "Celular conectado ao Painel_Matrix. Conclua o envio do Wi-Fi no cartao."
                            : "Letreiro nao respondeu ao Radar UDP nesta rede Wi-Fi.");
                    call.resolve(ret);
                }
            }, "MatrixUdpDiscoveryThread").start();
        }

        @PluginMethod
        public void disconnectMatrixAp(PluginCall call) {
            releaseMatrixApStatic(getContext());
            call.resolve();
        }

        @PluginMethod
        public void connectToMatrixAp(final PluginCall call) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    final Context ctx = getContext().getApplicationContext();
                    try {
                        // 1. Verifica se o celular ja esta conectado na rede Painel_Matrix
                        Network existingAp = findMatrixApNetwork(ctx);
                        if (existingAp != null) {
                            try {
                                JSONObject pingCmd = new JSONObject();
                                pingCmd.put("cmd", "ping");
                                JSONObject pingRes = callSoftApJson(existingAp, pingCmd, 1500, 2000);
                                if (pingRes.optBoolean("ok", false)) {
                                    JSONObject scanCmd = new JSONObject();
                                    scanCmd.put("cmd", "scan");
                                    JSONObject scanRes = callSoftApJson(existingAp, scanCmd, 2500, 8000);
                                    JSObject ret = new JSObject();
                                    ret.put("connected", true);
                                    ret.put("networks", jsonNetworksToJsArray(scanRes.optJSONArray("networks")));
                                    ret.put("message", "Conectado ao letreiro! Selecione sua rede Wi-Fi 2.4 GHz.");
                                    call.resolve(ret);
                                    return;
                                }
                            } catch (Exception ignored) {}
                        }

                        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                            JSObject ret = new JSObject();
                            ret.put("connected", false);
                            ret.put("legacyManualRequired", true);
                            ret.put("message", "Conecte manualmente na rede 'Painel_Matrix' nos ajustes de Wi-Fi do Android.");
                            call.resolve(ret);
                            return;
                        }

                        releaseMatrixApStatic(ctx);
                        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
                        if (cm == null) {
                            throw new Exception("Servico de conectividade indisponivel.");
                        }

                        WifiNetworkSpecifier specifier = new WifiNetworkSpecifier.Builder()
                                .setSsid("Painel_Matrix")
                                .build();

                        NetworkRequest request = new NetworkRequest.Builder()
                                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                                .setNetworkSpecifier(specifier)
                                .build();

                        final CountDownLatch latch = new CountDownLatch(1);
                        ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
                            @Override
                            public void onAvailable(Network network) {
                                activeApNetwork = network;
                                activeApCallback = this;
                                latch.countDown();
                            }

                            @Override
                            public void onUnavailable() {
                                latch.countDown();
                            }

                            @Override
                            public void onLost(Network network) {
                                if (network != null && network.equals(activeApNetwork)) {
                                    activeApNetwork = null;
                                }
                            }
                        };

                        activeApCallback = cb;
                        cm.requestNetwork(request, cb);
                        boolean gotEvent = latch.await(35, TimeUnit.SECONDS);

                        if (!gotEvent || activeApNetwork == null) {
                            releaseMatrixApStatic(ctx);
                            JSObject ret = new JSObject();
                            ret.put("connected", false);
                            ret.put("message", "Nao conectou ao 'Painel_Matrix'. Confirme se o letreiro esta ligado na fonte 5V exibindo 'Painel_Matrix'.");
                            call.resolve(ret);
                            return;
                        }

                        Thread.sleep(450L);
                        JSONObject scanRes = null;
                        Exception lastScanErr = null;
                        for (int tries = 0; tries < 3; tries++) {
                            try {
                                JSONObject scanCmd = new JSONObject();
                                scanCmd.put("cmd", "scan");
                                scanRes = callSoftApJson(activeApNetwork, scanCmd, 2500, 8500);
                                break;
                            } catch (Exception e) {
                                lastScanErr = e;
                                Thread.sleep(500L);
                            }
                        }

                        if (scanRes == null) {
                            throw new Exception("Conectou ao Painel_Matrix, mas a placa nao respondeu na porta 8080 ("
                                    + (lastScanErr != null ? lastScanErr.getClass().getSimpleName() : "timeout")
                                    + "). Grave o novo firmware no Passo 2 primeiro.");
                        }

                        JSObject ret = new JSObject();
                        ret.put("connected", true);
                        ret.put("networks", jsonNetworksToJsArray(scanRes.optJSONArray("networks")));
                        ret.put("message", "Conectado ao letreiro! Escolha sua rede Wi-Fi 2.4 GHz abaixo.");
                        call.resolve(ret);
                    } catch (Exception e) {
                        Log.e(TAG, "Erro em connectToMatrixAp", e);
                        JSObject ret = new JSObject();
                        ret.put("connected", false);
                        ret.put("message", e.getMessage() != null ? e.getMessage() : "Falha ao conectar ao Painel_Matrix.");
                        call.resolve(ret);
                    }
                }
            }, "MatrixApConnectThread").start();
        }

        @PluginMethod
        public void apScanWifi(final PluginCall call) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    Context ctx = getContext().getApplicationContext();
                    try {
                        Network apNet = findMatrixApNetwork(ctx);
                        if (apNet == null) {
                            throw new Exception("Reconecte ao 'Painel_Matrix' para atualizar a lista.");
                        }
                        JSONObject scanCmd = new JSONObject();
                        scanCmd.put("cmd", "scan");
                        JSONObject scanRes = callSoftApJson(apNet, scanCmd, 2500, 8500);
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        ret.put("networks", jsonNetworksToJsArray(scanRes.optJSONArray("networks")));
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject(e.getMessage() != null ? e.getMessage() : "Falha ao escanear redes no letreiro.");
                    }
                }
            }, "MatrixApScanThread").start();
        }

        @PluginMethod
        public void apConfigureWifi(final PluginCall call) {
            final String ssid = call.getString("ssid", "");
            final String pass = call.getString("pass", "");
            final boolean useSaved = Boolean.TRUE.equals(call.getBoolean("useSaved", false));

            new Thread(new Runnable() {
                private JSObject finishAndVerifyOnHomeWifi(Context ctx, String targetIp, String targetSsid) {
                    releaseMatrixApStatic(ctx);
                    String resolvedIp = targetIp != null ? targetIp.trim() : "";
                    boolean verified = false;
                    long deadline = System.currentTimeMillis() + 11000L;

                    while (System.currentTimeMillis() < deadline) {
                        try { Thread.sleep(650L); } catch (InterruptedException ignored) {}
                        Network homeWifi = findLanWifiNetwork(ctx, true);
                        if (homeWifi == null) continue;

                        if (!resolvedIp.isEmpty() && pingBoardOverWifi(ctx, resolvedIp, 1800)) {
                            verified = true;
                            break;
                        }
                        String radarIp = discoverMatrixIpInternal(ctx, 2);
                        if (!radarIp.isEmpty()) {
                            resolvedIp = radarIp;
                            verified = true;
                            break;
                        }
                    }

                    JSObject ret = new JSObject();
                    ret.put("ok", !resolvedIp.isEmpty());
                    ret.put("connected", !resolvedIp.isEmpty());
                    ret.put("lanVerified", verified);
                    ret.put("ip", resolvedIp);
                    ret.put("ssid", targetSsid);
                    ret.put("msg", !resolvedIp.isEmpty()
                            ? "Letreiro conectado em '" + targetSsid + "' (IP " + resolvedIp + ")!"
                            : "Nao foi possivel confirmar o IP do letreiro na rede local.");
                    return ret;
                }

                @Override
                public void run() {
                    Context ctx = getContext().getApplicationContext();
                    Network apNet = findMatrixApNetwork(ctx);
                    if (apNet == null) {
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("connected", false);
                        ret.put("ip", "");
                        ret.put("ssid", ssid);
                        ret.put("msg", "Conexao com 'Painel_Matrix' inativa. Toque em Conectar ao Letreiro novamente.");
                        call.resolve(ret);
                        return;
                    }

                    try {
                        JSONObject cmd = new JSONObject();
                        cmd.put("cmd", "connect");
                        cmd.put("ssid", ssid != null ? ssid.trim() : "");
                        cmd.put("pass", pass != null ? pass : "");
                        cmd.put("useSaved", useSaved);

                        JSONObject res = callSoftApJson(apNet, cmd, 4500, 17500);
                        if (res.optBoolean("connected", false)) {
                            String boardIp = res.optString("ip", "");
                            call.resolve(finishAndVerifyOnHomeWifi(ctx, boardIp, res.optString("ssid", ssid)));
                        } else {
                            JSObject ret = new JSObject();
                            ret.put("ok", false);
                            ret.put("connected", false);
                            ret.put("ip", "");
                            ret.put("ssid", ssid);
                            ret.put("msg", res.optString("msg", "Senha incorreta ou a rede nao e 2.4 GHz."));
                            call.resolve(ret);
                        }
                    } catch (Exception hopErr) {
                        // O radio unico do ESP8266 pode trocar de canal ao associar ao roteador:
                        // 1) Checa se o AP ainda responde com o status da tentativa
                        try {
                            Thread.sleep(900L);
                            JSONObject stCmd = new JSONObject();
                            stCmd.put("cmd", "status");
                            JSONObject stRes = callSoftApJson(apNet, stCmd, 1800, 2200);
                            if (stRes.optBoolean("connected", false)) {
                                call.resolve(finishAndVerifyOnHomeWifi(ctx, stRes.optString("ip", ""), ssid));
                                return;
                            } else {
                                JSObject ret = new JSObject();
                                ret.put("ok", false);
                                ret.put("connected", false);
                                ret.put("ip", "");
                                ret.put("ssid", ssid);
                                ret.put("msg", "Nao conectou. Confira a senha digitada e se a rede e 2.4 GHz.");
                                call.resolve(ret);
                                return;
                            }
                        } catch (Exception ignored) {}

                        // 2) Se o Painel_Matrix desligou, o letreiro conectou ao roteador! Volta ao Wi-Fi local e busca pelo Radar
                        JSObject recovered = finishAndVerifyOnHomeWifi(ctx, "", ssid);
                        if (!recovered.getBoolean("connected", false)) {
                            recovered.put("msg", "O sinal do Painel_Matrix oscilou durante o envio. Confira o visor LED: se exibir um IP, ele sera detectado em instantes.");
                        }
                        call.resolve(recovered);
                    }
                }
            }, "MatrixApConfigureThread").start();
        }

        private JSONObject sendUsbProvisionCommand(Context context, JSONObject cmdJson, long timeoutMs) throws Exception {
            if (MatrixUsbFlasher.isFlashing.get()) {
                throw new Exception("Aguarde o termino da gravacao de firmware.");
            }
            Context appCtx = context.getApplicationContext();
            UsbManager usbManager = (UsbManager) appCtx.getSystemService(Context.USB_SERVICE);
            if (usbManager == null) {
                throw new Exception("Porta USB indisponivel neste celular.");
            }
            List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(usbManager);
            if (drivers.isEmpty()) {
                throw new Exception("Conecte o cabo USB OTG ao letreiro primeiro.");
            }
            UsbSerialDriver driver = drivers.get(0);
            UsbDevice device = driver.getDevice();
            if (!usbManager.hasPermission(device)) {
                throw new Exception("Autorize a permissao USB primeiro.");
            }
            UsbDeviceConnection conn = usbManager.openDevice(device);
            if (conn == null) {
                throw new Exception("Nao foi possivel abrir comunicacao com a porta USB.");
            }
            UsbSerialPort port = driver.getPorts().get(0);
            try {
                port.open(conn);
                port.setParameters(115200, UsbSerialPort.DATABITS_8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE);
                try {
                    port.setDTR(false);
                    port.setRTS(false);
                } catch (Exception ignored) {}

                byte[] drain = new byte[256];
                long drainEnd = System.currentTimeMillis() + 120L;
                while (System.currentTimeMillis() < drainEnd) {
                    if (port.read(drain, 30) <= 0) break;
                }

                byte[] payload = ("MATRIX_USB:" + cmdJson.toString() + "\n").getBytes(StandardCharsets.UTF_8);
                port.write(payload, 2000);

                StringBuilder sb = new StringBuilder();
                byte[] rx = new byte[256];
                long startMs = System.currentTimeMillis();
                long deadline = startMs + timeoutMs;
                boolean sawReboot = false;
                boolean resentAfterBoot = false;

                while (System.currentTimeMillis() < deadline) {
                    int n = port.read(rx, 250);
                    if (n > 0) {
                        sb.append(new String(rx, 0, n, StandardCharsets.UTF_8));
                        if (!sawReboot && sb.indexOf("INICIANDO MATRIX HUB") >= 0) {
                            sawReboot = true;
                        }
                        if (sawReboot && !resentAfterBoot && sb.indexOf("[READY]") >= 0) {
                            resentAfterBoot = true;
                            sb.setLength(0);
                            Thread.sleep(80);
                            port.write(payload, 2000);
                            deadline = Math.max(deadline, System.currentTimeMillis() + timeoutMs);
                            continue;
                        }

                        int marker = sb.indexOf("MATRIX_USB_RES:");
                        if (marker >= 0) {
                            int nl = sb.indexOf("\n", marker);
                            if (nl > marker) {
                                String resLine = sb.substring(marker + 15, nl).trim();
                                return new JSONObject(resLine);
                            }
                        }
                        if (sb.length() > 4096) {
                            sb.delete(0, 2048);
                        }
                    } else if (!resentAfterBoot && (System.currentTimeMillis() - startMs > 4200L) && (deadline - System.currentTimeMillis() > 2500L)) {
                        resentAfterBoot = true;
                        port.write(payload, 2000);
                    }
                }
                throw new Exception("O letreiro ainda esta iniciando ou precisa receber o codigo atualizado primeiro.");
            } finally {
                try { port.close(); } catch (Exception ignored) {}
                try { conn.close(); } catch (Exception ignored) {}
            }
        }

        @PluginMethod
        public void usbPingBoard(final PluginCall call) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        JSONObject cmd = new JSONObject();
                        cmd.put("cmd", "ping");
                        JSONObject res = sendUsbProvisionCommand(getContext(), cmd, 7500L);
                        JSObject ret = new JSObject();
                        ret.put("ok", res.optBoolean("ok", false));
                        ret.put("wifiConnected", res.optBoolean("wifiConnected", false));
                        ret.put("ip", res.optString("ip", ""));
                        ret.put("ssid", res.optString("ssid", ""));
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject(e.getMessage());
                    }
                }
            }, "MatrixUsbPingThread").start();
        }

        @PluginMethod
        public void usbScanWifi(final PluginCall call) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        JSONObject cmd = new JSONObject();
                        cmd.put("cmd", "scan_wifi");
                        JSONObject res = sendUsbProvisionCommand(getContext(), cmd, 10000L);
                        JSArray list = new JSArray();
                        JSONArray arr = res.optJSONArray("networks");
                        if (arr != null) {
                            for (int i = 0; i < arr.length(); i++) {
                                JSONObject o = arr.optJSONObject(i);
                                if (o != null) {
                                    JSObject item = new JSObject();
                                    item.put("ssid", o.optString("ssid", ""));
                                    item.put("rssi", o.optInt("rssi", -90));
                                    list.put(item);
                                }
                            }
                        }
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        ret.put("networks", list);
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject(e.getMessage());
                    }
                }
            }, "MatrixUsbScanThread").start();
        }

        @PluginMethod
        public void usbConfigureWifi(final PluginCall call) {
            final String ssid = call.getString("ssid", "");
            final String pass = call.getString("pass", "");
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        JSONObject cmd = new JSONObject();
                        cmd.put("cmd", "set_wifi");
                        cmd.put("ssid", ssid != null ? ssid.trim() : "");
                        cmd.put("pass", pass != null ? pass : "");
                        JSONObject res = sendUsbProvisionCommand(getContext(), cmd, 20000L);
                        JSObject ret = new JSObject();
                        ret.put("ok", res.optBoolean("ok", false));
                        ret.put("connected", res.optBoolean("connected", false));
                        ret.put("ip", res.optString("ip", ""));
                        ret.put("ssid", res.optString("ssid", ""));
                        ret.put("msg", res.optString("msg", ""));
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject(e.getMessage());
                    }
                }
            }, "MatrixUsbWifiConfigThread").start();
        }
    }
}
