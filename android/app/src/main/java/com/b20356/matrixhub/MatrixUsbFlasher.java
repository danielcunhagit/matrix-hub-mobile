package com.b20356.matrixhub;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;

import androidx.core.content.ContextCompat;

import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialPort;
import com.hoho.android.usbserial.driver.UsbSerialProber;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.GZIPInputStream;

public class MatrixUsbFlasher {

    private static final String TAG = "MatrixUsbFlash";
    private static final int FLASH_WRITE_SIZE = 1024;
    private static final int ESP_FLASH_BEGIN = 0x02;
    private static final int ESP_FLASH_DATA  = 0x03;
    private static final int ESP_FLASH_END   = 0x04;
    private static final int ESP_SYNC        = 0x08;

    public static final AtomicBoolean isFlashing = new AtomicBoolean(false);

    public interface ProgressCallback {
        void onProgress(String stage, int progress, String message, String detail);
    }

    public interface PermissionCallback {
        void onResult(boolean granted, String chipName, String message);
    }

    public interface FlashFinishCallback {
        void onSuccess(String summary);
        void onError(String errorMsg);
    }

    public static class UsbStatusInfo {
        public boolean connected;
        public boolean hasPermission;
        public String chipName;
        public int rawUsbCount;
        public String message;
    }

    private final byte[] rxBuffer = new byte[512];
    private int rxPos = 0;
    private int rxLen = 0;

    public static String getChipName(UsbSerialDriver driver, UsbDevice device) {
        String cls = driver.getClass().getSimpleName();
        String friendly = "USB-Serial";
        if (cls.contains("Ch34")) friendly = "CH340/CH341";
        else if (cls.contains("Cp21")) friendly = "CP2102/CP210x";
        else if (cls.contains("Ftdi")) friendly = "FTDI";
        else if (cls.contains("CdcAcm")) friendly = "CH9102/CDC";
        return String.format(Locale.US, "%s (%04X:%04X)", friendly, device.getVendorId(), device.getProductId());
    }

    public static UsbStatusInfo inspectUsb(Context context) {
        UsbStatusInfo info = new UsbStatusInfo();
        UsbManager usbManager = (UsbManager) context.getSystemService(Context.USB_SERVICE);
        if (usbManager == null) {
            info.connected = false;
            info.message = "Servico USB Host indisponivel neste aparelho.";
            return info;
        }

        Map<String, UsbDevice> devMap = usbManager.getDeviceList();
        info.rawUsbCount = devMap != null ? devMap.size() : 0;

        List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(usbManager);
        if (drivers.isEmpty()) {
            info.connected = false;
            info.chipName = "";
            if (info.rawUsbCount > 0) {
                info.message = "Dispositivo USB detectado, mas sem conversor serial compativel (CH340/CP2102/FTDI).";
            } else {
                info.message = "Nenhuma placa detectada na porta USB. Verifique o adaptador OTG e use um cabo USB com vias de dados.";
            }
            return info;
        }

        UsbSerialDriver driver = drivers.get(0);
        UsbDevice device = driver.getDevice();
        info.connected = true;
        info.hasPermission = usbManager.hasPermission(device);
        info.chipName = getChipName(driver, device);
        info.message = info.hasPermission
                ? "Placa pronta na porta OTG: " + info.chipName
                : "Placa detectada (" + info.chipName + "). Autorize a permissao USB para gravar.";
        return info;
    }

    public static void requestPermission(final Context context, final PermissionCallback callback) {
        final Context appCtx = context.getApplicationContext();
        final UsbManager usbManager = (UsbManager) appCtx.getSystemService(Context.USB_SERVICE);
        if (usbManager == null) {
            callback.onResult(false, "", "UsbManager indisponivel neste dispositivo.");
            return;
        }

        List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(usbManager);
        if (drivers.isEmpty()) {
            callback.onResult(false, "", "Conecte o letreiro via cabo OTG de dados antes de pedir permissao.");
            return;
        }

        final UsbSerialDriver driver = drivers.get(0);
        final UsbDevice device = driver.getDevice();
        final String chipName = getChipName(driver, device);

        if (usbManager.hasPermission(device)) {
            callback.onResult(true, chipName, "Permissao USB ativa para " + chipName);
            return;
        }

        final String action = appCtx.getPackageName() + ".USB_PERMISSION";
        final AtomicBoolean completed = new AtomicBoolean(false);
        final Handler mainHandler = new Handler(Looper.getMainLooper());

        final BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                if (intent != null && action.equals(intent.getAction())) {
                    if (completed.compareAndSet(false, true)) {
                        try { appCtx.unregisterReceiver(this); } catch (Exception ignored) {}
                        boolean granted = usbManager.hasPermission(device);
                        callback.onResult(
                                granted,
                                chipName,
                                granted ? "Permissao USB concedida para " + chipName : "Permissao USB negada pelo usuario."
                        );
                    }
                }
            }
        };

        IntentFilter filter = new IntentFilter(action);
        ContextCompat.registerReceiver(appCtx, receiver, filter, ContextCompat.RECEIVER_EXPORTED);

        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (completed.compareAndSet(false, true)) {
                    try { appCtx.unregisterReceiver(receiver); } catch (Exception ignored) {}
                    boolean granted = usbManager.hasPermission(device);
                    callback.onResult(
                            granted,
                            chipName,
                            granted ? "Permissao USB concedida para " + chipName : "Tempo esgotado aguardando confirmacao da janela USB do Android."
                    );
                }
            }
        }, 15000L);

        Intent permIntent = new Intent(action);
        permIntent.setPackage(appCtx.getPackageName());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getBroadcast(appCtx, 0, permIntent, flags);
        usbManager.requestPermission(device, pendingIntent);
    }

    public static void flashAsync(
            final Context context,
            final String source,
            final String base64Data,
            final int baudRate,
            final boolean manualBootMode,
            final ProgressCallback progressCb,
            final FlashFinishCallback finishCb
    ) {
        if (!isFlashing.compareAndSet(false, true)) {
            finishCb.onError("Ja existe uma sessao de gravacao USB em andamento.");
            return;
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                MatrixUsbFlasher session = new MatrixUsbFlasher();
                try {
                    String summary = session.executeFlash(
                            context.getApplicationContext(),
                            source,
                            base64Data,
                            baudRate,
                            manualBootMode,
                            progressCb
                    );
                    finishCb.onSuccess(summary);
                } catch (Exception e) {
                    Log.e(TAG, "Falha durante gravacao USB OTG", e);
                    String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                    progressCb.onProgress("error", 0, "Falha na gravacao USB", "[ERRO] " + msg);
                    finishCb.onError(msg);
                } finally {
                    isFlashing.set(false);
                }
            }
        }, "MatrixUsbFlashThread").start();
    }

    private String executeFlash(
            Context context,
            String source,
            String base64Data,
            int baudRate,
            boolean manualBootMode,
            ProgressCallback cb
    ) throws IOException {
        cb.onProgress("connecting", 2, "Validando imagem de firmware...", "[FW] Carregando binario (" + source + ")...");
        byte[] firmware = loadFirmwareBytes(context, source, base64Data);
        double sizeKb = firmware.length / 1024.0;
        cb.onProgress("connecting", 5, "Binario validado (" + String.format(Locale.US, "%.1f KB", sizeKb) + ")",
                String.format(Locale.US, "[FW] Byte magico 0xE9 OK. Tamanho real: %d bytes (%.1f KB).", firmware.length, sizeKb));

        UsbManager usbManager = (UsbManager) context.getSystemService(Context.USB_SERVICE);
        if (usbManager == null) {
            throw new IOException("UsbManager indisponivel neste celular.");
        }

        List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(usbManager);
        if (drivers.isEmpty()) {
            throw new IOException("Nenhuma placa ESP8266 detectada na porta USB OTG. Verifique o adaptador OTG e o cabo de dados.");
        }

        UsbSerialDriver driver = drivers.get(0);
        UsbDevice device = driver.getDevice();
        String chipName = getChipName(driver, device);

        if (!usbManager.hasPermission(device)) {
            throw new IOException("Sem permissao USB para " + chipName + ". Toque em Autorizar USB primeiro.");
        }

        UsbDeviceConnection connection = usbManager.openDevice(device);
        if (connection == null) {
            throw new IOException("Falha ao abrir comunicacao fisica com " + chipName + ". Reconecte o cabo OTG.");
        }

        UsbSerialPort port = driver.getPorts().get(0);
        int safeBaud = (baudRate == 230400) ? 230400 : 115200;

        try {
            port.open(connection);
            port.setParameters(safeBaud, UsbSerialPort.DATABITS_8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE);
            cb.onProgress("syncing", 8, "Conectado a " + chipName + ". Sincronizando Bootloader...",
                    "[USB] Porta aberta em " + safeBaud + " bps (" + chipName + ").");

            syncWithBootloader(port, manualBootMode, cb);
            cb.onProgress("erasing", 14, "Bootloader sincronizado! Apagando setores Flash...",
                    "[SLIP] ESP_SYNC OK. Calculando setores de memoria Flash...");

            int numBlocks = (firmware.length + FLASH_WRITE_SIZE - 1) / FLASH_WRITE_SIZE;
            int totalPaddedSize = numBlocks * FLASH_WRITE_SIZE;
            int eraseSize = getEraseSize(0, totalPaddedSize);

            byte[] beginPayload = new byte[16];
            putUint32LE(beginPayload, 0, eraseSize);
            putUint32LE(beginPayload, 4, numBlocks);
            putUint32LE(beginPayload, 8, FLASH_WRITE_SIZE);
            putUint32LE(beginPayload, 12, 0);

            sendCommandAndCheck(port, ESP_FLASH_BEGIN, beginPayload, 0, 20000L);
            cb.onProgress("writing", 18, "Flash preparada! Iniciando escrita (" + numBlocks + " blocos)...",
                    String.format(Locale.US, "[FLASH] ESP_FLASH_BEGIN OK (%d blocos de 1 KB, eraseSize=%d).", numBlocks, eraseSize));

            byte[] blockBuf = new byte[FLASH_WRITE_SIZE];
            byte[] dataPayload = new byte[16 + FLASH_WRITE_SIZE];
            int lastReportedPct = -1;

            for (int seq = 0; seq < numBlocks; seq++) {
                int srcOffset = seq * FLASH_WRITE_SIZE;
                int copyLen = Math.min(FLASH_WRITE_SIZE, firmware.length - srcOffset);
                System.arraycopy(firmware, srcOffset, blockBuf, 0, copyLen);
                for (int pad = copyLen; pad < FLASH_WRITE_SIZE; pad++) {
                    blockBuf[pad] = (byte) 0xFF;
                }

                int chk = 0xEF;
                for (int i = 0; i < FLASH_WRITE_SIZE; i++) {
                    chk ^= (blockBuf[i] & 0xFF);
                }

                putUint32LE(dataPayload, 0, FLASH_WRITE_SIZE);
                putUint32LE(dataPayload, 4, seq);
                putUint32LE(dataPayload, 8, 0);
                putUint32LE(dataPayload, 12, 0);
                System.arraycopy(blockBuf, 0, dataPayload, 16, FLASH_WRITE_SIZE);

                try {
                    sendCommandAndCheck(port, ESP_FLASH_DATA, dataPayload, chk, 5000L);
                } catch (IOException ioEx) {
                    throw new IOException(
                            "Falha no bloco " + (seq + 1) + "/" + numBlocks + " (" + ioEx.getMessage() + "). "
                                    + "Se os LEDs acenderam forte e o celular desarmou o USB por pico de corrente, alimente a matriz com fonte 5V externa ou desconecte o pino VCC do painel durante a gravacao."
                    );
                }

                int pct = 18 + (((seq + 1) * 78) / numBlocks);
                if (pct != lastReportedPct || seq == 0 || seq == numBlocks - 1) {
                    lastReportedPct = pct;
                    String detail = ((seq + 1) % 50 == 0 || seq == numBlocks - 1)
                            ? String.format(Locale.US, "[FLASH] Progresso: %d/%d blocos confirmados.", seq + 1, numBlocks)
                            : "";
                    cb.onProgress(
                            "writing",
                            pct,
                            String.format(Locale.US, "Gravando bloco %d de %d (%d%%)...", seq + 1, numBlocks, pct),
                            detail
                    );
                }
            }

            cb.onProgress("finishing", 97, "Finalizando e reiniciando o letreiro...",
                    "[FLASH] Todos os blocos gravados com sucesso. Enviando ESP_FLASH_END...");

            byte[] endPayload = new byte[4];
            putUint32LE(endPayload, 0, 0); // 0 = reboot para o firmware recem-gravado
            try {
                sendCommandAndCheck(port, ESP_FLASH_END, endPayload, 0, 1500L);
            } catch (IOException ignored) {
                // Normal no ESP8266 caso o chip reinicie antes de devolver o ACK final
            }

            hardResetBoard(port);
            cb.onProgress("done", 100, "Firmware gravado com sucesso! Letreiro reiniciando...",
                    "[OK] Gravacao 100% concluida e sinal RTS de reinicializacao enviado.");

            return String.format(Locale.US, "Sucesso! %d blocos (%.1f KB) gravados em %s.", numBlocks, sizeKb, chipName);
        } finally {
            try { port.close(); } catch (Exception ignored) {}
            try { connection.close(); } catch (Exception ignored) {}
        }
    }

    private void syncWithBootloader(UsbSerialPort port, boolean manualBootMode, ProgressCallback cb) throws IOException {
        byte[] syncPayload = new byte[36];
        syncPayload[0] = 0x07;
        syncPayload[1] = 0x07;
        syncPayload[2] = 0x12;
        syncPayload[3] = 0x20;
        for (int i = 4; i < 36; i++) {
            syncPayload[i] = 0x55;
        }

        for (int resetCycle = 0; resetCycle < 5; resetCycle++) {
            if (!manualBootMode) {
                enterBootloaderAutoReset(port, resetCycle % 2 == 1);
            } else {
                sleepQuietly(150);
            }
            drainInput(port, 70);

            cb.onProgress("syncing", 9 + resetCycle,
                    "Sincronizando com o ESP8266 (tentativa " + (resetCycle + 1) + "/5)...",
                    "[SLIP] Pulso de Bootloader enviado (ciclo " + (resetCycle + 1) + "/5).");

            for (int syncTry = 0; syncTry < 7; syncTry++) {
                try {
                    sendCommandAndCheck(port, ESP_SYNC, syncPayload, 0, 180L);
                    drainInput(port, 150);
                    return;
                } catch (IOException ignored) {
                    sleepQuietly(35);
                }
            }
        }

        throw new IOException(
                "O ESP8266 nao entrou em modo de gravacao. "
                        + "Se sua placa nao tiver Auto-Reset, ative 'Boot Manual', segure o botao FLASH (IO0) na placa e toque em Iniciar Gravacao."
        );
    }

    private void enterBootloaderAutoReset(UsbSerialPort port, boolean slowCapVariant) throws IOException {
        port.setDTR(false);
        port.setRTS(true);
        sleepQuietly(slowCapVariant ? 150 : 100);

        port.setDTR(true);
        port.setRTS(false);
        sleepQuietly(slowCapVariant ? 120 : 65);

        port.setDTR(false);
        port.setRTS(false);
        sleepQuietly(55);
    }

    private void hardResetBoard(UsbSerialPort port) {
        try {
            port.setDTR(false);
            port.setRTS(true);
            sleepQuietly(120);
            port.setRTS(false);
            sleepQuietly(50);
        } catch (Exception e) {
            Log.w(TAG, "Aviso ao executar hardReset via RTS", e);
        }
    }

    private void drainInput(UsbSerialPort port, long durationMs) {
        try { port.purgeHwBuffers(true, true); } catch (Exception ignored) {}
        rxPos = 0;
        rxLen = 0;
        byte[] tmp = new byte[256];
        long end = System.currentTimeMillis() + durationMs;
        while (System.currentTimeMillis() < end) {
            try {
                int r = port.read(tmp, 25);
                if (r <= 0) break;
            } catch (Exception ignored) {
                break;
            }
        }
    }

    private int readNextByte(UsbSerialPort port, long deadlineMs) throws IOException {
        while (rxPos >= rxLen) {
            long remaining = deadlineMs - System.currentTimeMillis();
            if (remaining <= 0) {
                return -1;
            }
            int waitMs = (int) Math.min(remaining, 250L);
            rxPos = 0;
            rxLen = port.read(rxBuffer, waitMs);
            if (rxLen == 0 && System.currentTimeMillis() >= deadlineMs) {
                return -1;
            }
        }
        return rxBuffer[rxPos++] & 0xFF;
    }

    private byte[] readSlipFrame(UsbSerialPort port, long deadlineMs) throws IOException {
        while (true) {
            int b = readNextByte(port, deadlineMs);
            if (b == -1) return null;
            if (b == 0xC0) break;
        }

        ByteArrayOutputStream out = new ByteArrayOutputStream(64);
        while (true) {
            int b = readNextByte(port, deadlineMs);
            if (b == -1) return null;
            if (b == 0xC0) {
                if (out.size() == 0) {
                    continue;
                }
                return out.toByteArray();
            } else if (b == 0xDB) {
                int esc = readNextByte(port, deadlineMs);
                if (esc == -1) return null;
                if (esc == 0xDC) out.write(0xC0);
                else if (esc == 0xDD) out.write(0xDB);
                else out.reset();
            } else {
                if (out.size() < 1024) {
                    out.write(b);
                } else {
                    out.reset();
                }
            }
        }
    }

    private void sendCommandAndCheck(UsbSerialPort port, int opcode, byte[] data, int checksum, long timeoutMs) throws IOException {
        byte[] raw = new byte[8 + data.length];
        raw[0] = 0x00;
        raw[1] = (byte) (opcode & 0xFF);
        raw[2] = (byte) (data.length & 0xFF);
        raw[3] = (byte) ((data.length >> 8) & 0xFF);
        putUint32LE(raw, 4, checksum);
        System.arraycopy(data, 0, raw, 8, data.length);

        ByteArrayOutputStream slip = new ByteArrayOutputStream(raw.length + 32);
        slip.write(0xC0);
        for (byte value : raw) {
            int ub = value & 0xFF;
            if (ub == 0xC0) {
                slip.write(0xDB);
                slip.write(0xDC);
            } else if (ub == 0xDB) {
                slip.write(0xDB);
                slip.write(0xDD);
            } else {
                slip.write(ub);
            }
        }
        slip.write(0xC0);

        port.write(slip.toByteArray(), 4000);

        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            byte[] resp = readSlipFrame(port, deadline);
            if (resp == null) break;
            if (resp.length >= 10 && (resp[0] & 0xFF) == 0x01 && (resp[1] & 0xFF) == opcode) {
                int status = resp[8] & 0xFF;
                int errCode = resp[9] & 0xFF;
                if (status != 0) {
                    throw new IOException(String.format(Locale.US, "Placa reportou erro ROM 0x%02X no comando 0x%02X.", errCode, opcode));
                }
                return;
            }
        }
        throw new IOException(String.format(Locale.US, "Sem resposta da placa para comando 0x%02X (timeout %d ms).", opcode, timeoutMs));
    }

    // Calculo oficial esptool.py para corrigir o bug de setores de 4KB na ROM do ESP8266
    private static int getEraseSize(int offset, int size) {
        int sectorsPerBlock = 16;
        int sectorSize = 4096;
        int numSectors = (size + sectorSize - 1) / sectorSize;
        int startSector = offset / sectorSize;

        int headSectors = sectorsPerBlock - (startSector % sectorsPerBlock);
        if (numSectors < headSectors) {
            headSectors = numSectors;
        }
        if (numSectors < 2 * headSectors) {
            return ((numSectors + 1) / 2) * sectorSize;
        } else {
            return (numSectors - headSectors) * sectorSize;
        }
    }

    private static byte[] loadFirmwareBytes(Context context, String source, String base64Data) throws IOException {
        byte[] raw;
        if ("external".equals(source)) {
            if (base64Data == null || base64Data.trim().isEmpty()) {
                throw new IOException("Nenhum arquivo .bin externo foi selecionado.");
            }
            try {
                raw = Base64.decode(base64Data, Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                throw new IOException("Falha ao decodificar o arquivo .bin selecionado.");
            }
        } else {
            InputStream is = null;
            try {
                try {
                    is = context.getAssets().open("public/firmware/matrix_hub.bin");
                } catch (FileNotFoundException fnf) {
                    String[] files = context.getAssets().list("public/firmware");
                    String fallbackName = null;
                    if (files != null) {
                        for (String f : files) {
                            if (f.endsWith(".bin") || f.endsWith(".bin.gz")) {
                                fallbackName = f;
                                break;
                            }
                        }
                    }
                    if (fallbackName == null) {
                        throw new IOException(
                                "Binario embutido nao encontrado em public/firmware/matrix_hub.bin. "
                                        + "Exporte o binario compilado na Arduino IDE para essa pasta antes do build ou selecione 'Arquivo .bin Externo'."
                        );
                    }
                    is = context.getAssets().open("public/firmware/" + fallbackName);
                }
                raw = readAllBytes(is);
            } finally {
                if (is != null) {
                    try { is.close(); } catch (Exception ignored) {}
                }
            }
        }

        // Suporte transparente a arquivos .bin.gz gerados pelo Core ESP8266 v3.x
        if (raw.length > 2 && (raw[0] & 0xFF) == 0x1F && (raw[1] & 0xFF) == 0x8B) {
            GZIPInputStream gis = new GZIPInputStream(new ByteArrayInputStream(raw));
            try {
                raw = readAllBytes(gis);
            } finally {
                try { gis.close(); } catch (Exception ignored) {}
            }
        }

        if (raw.length < 4096 || raw.length > 2 * 1024 * 1024) {
            throw new IOException("Tamanho de binario invalido (" + raw.length + " bytes). Esperado entre 4 KB e 2 MB.");
        }
        if ((raw[0] & 0xFF) != 0xE9) {
            throw new IOException(String.format(Locale.US,
                    "Arquivo incompativel: byte inicial 0x%02X nao pertence a um firmware ESP8266 valido (esperado 0xE9).",
                    raw[0] & 0xFF));
        }
        return raw;
    }

    private static byte[] readAllBytes(InputStream is) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int n;
        while ((n = is.read(chunk)) != -1) {
            buffer.write(chunk, 0, n);
        }
        return buffer.toByteArray();
    }

    private static void putUint32LE(byte[] buf, int offset, int value) {
        buf[offset]     = (byte) (value & 0xFF);
        buf[offset + 1] = (byte) ((value >>> 8) & 0xFF);
        buf[offset + 2] = (byte) ((value >>> 16) & 0xFF);
        buf[offset + 3] = (byte) ((value >>> 24) & 0xFF);
    }

    private static void sleepQuietly(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
    }
}