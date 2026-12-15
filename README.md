# 📟 Matrix Hub (`v2.0.0`) — Android & Windows Desktop

**Ecossistema IoT Multiplataforma de Orquestração em Tempo Real para Matrizes de LED (ESP8266 + MAX7219 8x64)**

O **Matrix Hub 2.0** é uma plataforma unificada para **Android** (Capacitor 8 + Java Nativo) e **Windows Desktop** (Tauri 2 + Rust Nativo) construída sobre uma base única em React 19 e TypeScript 6. O sistema opera em arquitetura híbrida com **Sincronização Bidirecional SSOT (*Single Source of Truth*)**: a memória física do letreiro (`EEPROM MBB`) atua como fonte central da verdade entre computador e celular, combinando espelhamento em tempo real (alertas, música, Widget Android e Bandeja do Windows) com um **Motor Autônomo 24/7** capaz de coletar dados HTTPS direto pela placa mesmo com os aplicativos fechados.

---

## 🚀 Principais Funcionalidades

*   🔄 **Transição Contínua PC ↔ Celular (Seamless Handoff SSOT):** Hidratação automática das **5 abas** a partir da EEPROM (`mode: "get_config"` + revisão em tempo real `configRev` e *Zero-Wipe Guard*). Ajustes feitos na Sidebar do Windows refletem no celular — e novas instalações em qualquer dispositivo importam as configurações existentes do letreiro ao conectar.
*   🖥️ **Bandeja do Sistema no Windows (System Tray) & Sidebar Executiva:** Layout adaptativo com barra lateral no Desktop, execução leve em segundo plano ao fechar a janela, troca instantânea de ícone do relógio pela bandeja e atalho global de **Mensagem Urgente** sem bloquear o ciclo autônomo da placa.
*   🔌 **Firmware Único & Gravador USB Duplo (Android OTG & Windows `esptool`):** O binário oficial (`public/firmware/matrix_hub.bin`) é compartilhado pelas duas plataformas — permitindo gravar ou atualizar o ESP8266 pelo cabo OTG do celular (protocolo SLIP nativo) ou pela porta USB do computador (`esptool` sidecar).
*   📡 **Provisionamento Wi-Fi In-App (`Painel_Matrix`) & Cofre Multi-Wi-Fi:** Conexão direta ao SoftAP do letreiro sem sair do app Android (`WifiNetworkSpecifier`), auto-preenchimento de senhas e memorização de até **5 redes Wi-Fi** na EEPROM (alternância automática entre Casa e Trabalho).
*   🎵 **Tocando Agora (Spotify & Players de Mídia):** Monitora sessões `MediaSessionManager` no Android, rola artista e música **1 única vez** na troca de faixa e exibe uma **nota musical animada** no relógio enquanto a reprodução estiver ativa.
*   🔔 **Espelhamento Inteligente de Alertas:** Exibe notificações de WhatsApp/Business, App Territórios (PWA), SMS, Telegram, Gmail, Outlook, iFood e Mercado Livre, limpando o indicador do relógio assim que a mensagem é lida (`clear_notif`).
*   🌤️ **Clima em Tempo Real + Mín/Máx do Dia:** Coleta autônoma dupla na API OpenWeatherMap (`/weather` + `/forecast`) com setas térmicas `↓` / `↑` e sprites climáticos animados.
*   📰 **Portal G1 & Texto Diário (JW.org) via HTTP/1.1 Chunked:** Leitura TLS controlada no ESP8266 (`ChunkAwareStream` + fallback automático) com virada diária via NTP.
*   🌙 **Brilho (0–15), Modo Noturno & Pixel Art:** Ajuste fino de intensidade, redução automática para o brilho mínimo (`0`) em janela de horário programável, playlist de 15 mensagens, saudações, Widget Android e 11 ícones 8-bit (Tetris, Pac-Man, Pong, Space Invaders).
*   📦 **Auto-Atualização Remota (OTA Multiplataforma):** Consulta releases oficiais no GitHub para download e instalação validada por assinatura SHA-256 no Android (`FileProvider`) e atualizador integrado no Windows.

---

## 🛠️ Stack Tecnológica (`v2.0.0`)

| Camada | Tecnologias |
| :--- | :--- |
| **Front-end Unificado** | React 19.2, TypeScript 6.0, Vite 8.2, CSS-in-JS (Temas Sistema/Claro/Escuro), Lucide Icons, `platformBridge.ts` |
| **Nativo Android** | Java, Capacitor 8.5, `NotificationListenerService`, `MediaSessionManager`, `WifiNetworkSpecifier` (`TRANSPORT_WIFI`), `usb-serial-for-android` 3.8.0, `AppWidgetProvider` |
| **Nativo Windows** | Rust (Edition 2021), Tauri 2.10, System Tray dinâmico, Proxy HTTP/HTTPS `reqwest`, Radar UDP multi-adaptador (`tokio`), Sidecar `esptool` |
| **Firmware Embarcado** | C++ (Arduino Core ESP8266), `MD_MAX72XX` (Hardware SPI: `D5` CLK, `D6` CS, `D7` DIN), `BearSSL`, `ArduinoJson`, `WiFiManager`, Persistência `EEPROM MBB` (3584 bytes) |
| **Protocolos Locais** | REST JSON HTTP (`porta 80` — `config`, `get_config`, `status`), SoftAP In-App (`porta 8080`), Provisionamento Serial (`MATRIX_USB:`), Radar Auto-Discovery UDP (`porta 8888`) |

---

## ⚙️ Instalação e Uso Rápido

### No Android (Instalação Zero-PC ou Auto-Onboarding)
1. **Letreiro já ativo na rede:** Ao abrir o APK em um novo celular na mesma rede Wi-Fi, o Radar UDP localiza o painel silenciosamente, pula o assistente OTG e importa todas as 5 abas da EEPROM.
2. **Placa virgem via Cabo OTG:** Conecte o adaptador OTG + cabo USB de dados e siga os 4 cartões guiados (Detecção USB ➔ Flash SLIP até `100%` ➔ Wi-Fi In-App `Painel_Matrix` ➔ Vínculo Radar Anti-5G).

### No Windows Desktop
1. Execute o instalador **`Matrix Hub_2.0.0_x64-setup.exe`**.
2. Ao abrir, o Radar UDP varre os adaptadores de rede locais na porta `8888`, conecta automaticamente ao IP do letreiro e hidrata toda a interface com as configurações gravadas na placa.
3. Caso precise gravar uma placa nova pelo computador, acesse **Ajustes Visuais ➔ Abrir Gravador USB (Windows)** com o ESP8266 conectado à porta USB.

---

## 👨‍💻 Desenvolvedor

**Daniel Cunha**  
*Hardware & Software Engineer | Especialista em Sistemas Embarcados, Automação Corporativa, Python/Data Science e Arquitetura Full-Stack*