# 📟 Matrix Hub Mobile (`v1.1.2`)

**Ecossistema IoT Híbrido de Orquestração em Tempo Real para Matrizes de LED (ESP8266 + MAX7219 8x64)**

O **Matrix Hub Mobile** é um aplicativo nativo Android (React 19 + TypeScript + Capacitor 8 + Java Nativo) projetado para comandar e provisionar letreiros inteligentes de matriz de LED. O sistema opera em arquitetura híbrida: combina espelhamento instantâneo do smartphone (notificações, mídia musical e widget) com um **Motor 100% Autônomo gravado em EEPROM (`MBA`)**, permitindo que o hardware busque dados HTTPS na internet 24/7 mesmo com o celular desligado.

---

## 🚀 Principais Funcionalidades

*   🔌 **Instalação Guiada & Gravador USB OTG Embutido (Zero PC):** O binário oficial do firmware (`matrix_hub.bin`) vai embutido no APK. Basta conectar o letreiro ao celular via cabo OTG e seguir o assistente de **cartão único (0% a 100%)** para gravar a placa usando protocolo SLIP nativo.
*   📡 **Provisionamento Wi-Fi In-App (`Painel_Matrix`) & Cofre Multi-Wi-Fi:** Conecta-se ao Ponto de Acesso do letreiro diretamente dentro do aplicativo (`WifiNetworkSpecifier`), lista redes 2.4 GHz, preenche automaticamente senhas conhecidas e memoriza até **5 redes Wi-Fi diferentes** na EEPROM (alternância automática entre Casa e Trabalho).
*   🎵 **Tocando Agora (Spotify & Players de Mídia):** Rastreia sessões `MediaSessionManager` em tempo real, rola `♪ ARTISTA - MÚSICA` **1 única vez** na troca de faixa e substitui o ícone do relógio por uma **nota musical animada** exclusivamente enquanto a música está tocando.
*   🔔 **Espelhamento Inteligente de Alertas:** Exibe mensagens de WhatsApp/Business, App Territórios (PWA), SMS, Telegram, Gmail, Outlook, iFood e Mercado Livre, limpando o ícone de alerta do relógio assim que a notificação é lida no celular.
*   🌤️ **Clima em Tempo Real + Mín/Máx do Dia:** Coleta autônoma dupla na API OpenWeatherMap (`/weather` + `/forecast`) com setas térmicas `↓` / `↑` e sprites animados de condição climática.
*   📰 **Portal G1 & Texto Diário (JW.org) via HTTP/1.1 Chunked:** Motor TLS otimizado no ESP8266 (`ChunkAwareStream`) para leitura direta de feeds RSS/HTML com virada diária automática via NTP.
*   🌙 **Brilho (0–15), Modo Noturno & Pixel Art:** Controle de intensidade em tempo real, agendamento de redução automática para o brilho mínimo (`0`) de madrugada, playlist de 15 avisos, saudações por horário, Widget Android de envio rápido e 11 ícones clássicos 8-bit (Tetris, Pac-Man, Pong, Space Invaders).
*   🔄 **Auto-Atualização Remota (OTA):** Verifica novas releases no GitHub, baixa o APK com barra de progresso nativa e aciona o instalador do sistema via `FileProvider`.

---

## 🛠️ Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Front-end Mobile** | React 19.2, TypeScript 6.0, Vite, CSS-in-JS Theme-Ready, Lucide Icons |
| **Nativo Android** | Java, Capacitor 8.5, `NotificationListenerService`, `MediaSessionManager`, `WifiNetworkSpecifier` (`TRANSPORT_WIFI`), `usb-serial-for-android` 3.8.0, `AppWidgetProvider` |
| **Firmware Embarcado** | C++ (Arduino Core ESP8266), `MD_MAX72XX` (Hardware SPI: `D5` CLK, `D6` CS, `D7` DIN), `BearSSL`, `ArduinoJson`, `WiFiManager`, Persistência `EEPROM` (3584 bytes) |
| **Protocolos Locais** | REST JSON HTTP (`porta 80`), Provisionamento SoftAP In-App (`porta 8080`), Radar Auto-Discovery UDP (`porta 8888`) |

---

## ⚙️ Instalação Rápida (Pelo Próprio Celular)

1. **Passo 1 (Cabo OTG — 25%):** Abra o **Matrix Hub** no Android e conecte o letreiro ESP8266 ao celular usando um adaptador OTG e cabo USB de dados. O cartão ficará verde automaticamente.
2. **Passo 2 (Gravação — 50%):** Toque em **Iniciar Gravação no Letreiro** para transferir o firmware oficial embutido até `100%`.
3. **Passo 3 (Wi-Fi In-App — 75%):** Desconecte o cabo OTG, ligue o letreiro na fonte 5V e toque em **Conectar ao Letreiro (`Painel_Matrix`)** no próprio cartão para selecionar seu Wi-Fi 2.4 GHz.
4. **Passo 4 (Vínculo Sem Fio — 100%):** O Radar UDP vincula automaticamente o IP local do letreiro na interface Wi-Fi (mesmo com 5G ligado) e sincroniza todas as preferências.

---

## 👨‍💻 Desenvolvedor

**Daniel Cunha**  
*Hardware & Software Engineer | Especialista em Sistemas Embarcados, Automação Corporativa, Python/Data Science e Arquitetura Full-Stack*