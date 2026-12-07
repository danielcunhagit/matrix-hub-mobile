package com.b20356.matrixhub;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.Normalizer;

public class WidgetInputActivity extends Activity {

    private LinearLayout inputContainer;
    private LinearLayout errorContainer;
    private InputMethodManager imm;
    private EditText inputMsg;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_widget_input);

        inputContainer = findViewById(R.id.inputContainer);
        errorContainer = findViewById(R.id.errorContainer);
        inputMsg = findViewById(R.id.editTextInput);
        Button btnSend = findViewById(R.id.btnSend);
        Button btnConfig = findViewById(R.id.btnConfig);

        // Traz o teclado
        inputMsg.requestFocus();
        imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (imm != null) {
            imm.showSoftInput(inputMsg, InputMethodManager.SHOW_IMPLICIT);
        }

        findViewById(R.id.rootContainer).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                finish();
            }
        });

        // AÇÃO: ABRIR O APLICATIVO PARA CONFIGURAR
        btnConfig.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Intent appIntent = new Intent(WidgetInputActivity.this, MainActivity.class);
                appIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(appIntent);
                finish(); // Fecha o modal
            }
        });

        // Evento de clique no botão de enviar
        btnSend.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String text = inputMsg.getText().toString().trim();
                if (!text.isEmpty()) {
                    sendMessageToMatrix(text);
                } else {
                    finish();
                }
            }
        });
    }

    private String removeAcentos(String str) {
        if (str == null) return "";
        String safeBrackets = str.replace('[', '(').replace(']', ')');
        String normalized = Normalizer.normalize(safeBrackets, Normalizer.Form.NFD);
        String semAcento = normalized.replaceAll("\\p{InCombiningDiacriticalMarks}+", "").toUpperCase();
        return semAcento.replaceAll("[^\\x20-\\x7E]", "").replaceAll("\\s+", " ").trim();
    }

    // Função para mostrar a tela de erro
    private void showErrorScreen() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                // Esconde o teclado
                if (imm != null) {
                    imm.hideSoftInputFromWindow(inputMsg.getWindowToken(), 0);
                }
                // Troca as telas
                inputContainer.setVisibility(View.GONE);
                errorContainer.setVisibility(View.VISIBLE);
            }
        });
    }

    private void sendMessageToMatrix(final String message) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
                    String ip = prefs.getString("matrix_ip", "");

                    if (ip == null || ip.isEmpty()) {
                        showErrorScreen();
                        return;
                    }

                    URL url = new URL("http://" + ip + "/api/message");
                    HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                    conn.setConnectTimeout(3000);
                    conn.setReadTimeout(3000);
                    conn.setDoOutput(true);

                    JSONObject jsonParam = new JSONObject();
                    jsonParam.put("mode", "phrase");
                    jsonParam.put("text", removeAcentos(message));

                    OutputStreamWriter os = new OutputStreamWriter(conn.getOutputStream(), "UTF-8");
                    os.write(jsonParam.toString());
                    os.flush();
                    os.close();

                    final int code = conn.getResponseCode();
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (code == 200) {
                                Button btnSend = findViewById(R.id.btnSend);
                                btnSend.setText("✅");
                                btnSend.setBackgroundColor(android.graphics.Color.parseColor("#a6e3a1"));
                                inputMsg.setEnabled(false);
                                btnSend.setEnabled(false);

                                new android.os.Handler().postDelayed(new Runnable() {
                                    @Override
                                    public void run() {
                                        finish();
                                    }
                                }, 1000);
                            } else {
                                showErrorScreen();
                            }
                        }
                    });
                    conn.disconnect();
                } catch (Exception e) {
                    Log.e("MatrixWidgetInput", "Erro ao enviar mensagem pelo widget", e);
                    showErrorScreen();
                }
            }
        }).start();
    }
}