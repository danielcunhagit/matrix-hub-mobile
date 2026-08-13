# 📟 Matrix Hub Mobile

**Orquestrador Executivo IoT para matrizes de LED (ESP8266 + MAX7219)**

O **Matrix Hub Mobile** é um aplicativo Android desenvolvido em React + CapacitorJS que atua como o "cérebro" de um letreiro de LED inteligente. Ele não apenas envia mensagens, mas configura a placa física para agir de forma autônoma (via EEPROM), buscando dados na internet sem depender do celular.

---

## 🚀 Principais Funcionalidades

*   🌤️ **Previsão do Tempo (OpenWeatherMap):** Configuração de API Key para que o letreiro busque e exiba o clima, temperatura atual e previsões de máxima e mínima com ícones dinâmicos.
*   📰 **Portal de Notícias (G1):** O letreiro consome e exibe automaticamente as últimas 3 manchetes do feed RSS da Globo, em intervalos configuráveis.
*   💬 **Mensagens e Saudações:** Criação de playlists de mensagens customizadas (aleatórias ou sequenciais) e saudações dependentes do horário (Bom dia, Boa tarde, Boa noite).
*   🎨 **Ajustes Visuais e Pixel Art:** Alteração remota da velocidade de rolagem, tempo de transição, formato de hora e escolha de ícones 8-bit clássicos (Pac-Man, Tetris, Space Invaders, etc.).
*   ⚡ **Widget de Disparo Rápido:** Envio instantâneo de alertas urgentes para a tela do letreiro com um único toque.

## 🛠️ Stack Tecnológica

*   **Frontend:** React, TypeScript, Vite
*   **Estilização:** CSS-in-JS, Lucide Icons
*   **Motor Nativo:** CapacitorJS (Android)
*   **Hardware Alvo:** NodeMCU (ESP8266) + Painel LED MAX7219
*   **Firmware:** C++ (Arduino Core)

## 📁 Estrutura do Projeto

*   `/src`: Código fonte do aplicativo React/Capacitor.
*   `/firmware`: Código fonte `MatrixHub.ino` para ser gravado no ESP8266 via Arduino IDE.
*   `/android`: Projeto nativo Android gerado pelo Capacitor.

## ⚙️ Como Instalar e Usar

1.  **Hardware:** Baixe o código localizado na pasta `/firmware/MatrixHub.ino` e grave no seu ESP8266 usando a IDE do Arduino.
2.  **Pareamento:** Ao ligar a placa, ela criará uma rede Wi-Fi chamada `Matrix Hub`. Conecte-se com a senha `admin123`.
3.  **Rede:** Uma página de configuração abrirá no celular. Insira os dados do seu roteador Wi-Fi local.
4.  **App:** A placa exibirá um IP (ex: `192.168.0.x`). Insira este IP na barra superior deste aplicativo e clique no ícone de conexão.

## 👨‍💻 Desenvolvedor
**Daniel Cunha**
Hardware & Software Engineer | Especialista em Automação e IoT
[LinkedIn](https://www.linkedin.com/in/daniel-cunha/)