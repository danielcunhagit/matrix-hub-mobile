import { useState, useEffect, useRef } from "react";
import { CloudSun, Newspaper, MessageSquare, Settings, Info, RefreshCw, Send, Trash2, Plus, Wifi, WifiOff, Plug, MapPin, Sun, Moon, Monitor, HelpCircle, Bell, Cpu, Upload, Activity, Music, BookOpen, ShieldAlert, Eye, EyeOff } from "lucide-react";
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import {
  isTauriDesktop,
  isAndroidNative,
  hasNativeLanRadar,
  platformHttp,
  discoverMatrixOnLan,
  syncDesktopTrayState,
  listenDesktopEvents,
  flashFirmwareViaDesktop,
  checkDesktopOtaUpdate,
  openExternalLink,
  type DesktopOtaHandle
} from './platformBridge';

interface BoardTelemetry {
  fwVersion?: string;
  configRev?: number;
  clockIcon?: string;
  uptimeSec: number;
  freeHeap: number;
  maxBlock: number;
  resetReason?: string;
  ntpSynced: boolean;
  boardTime: string;
  boardDate: number;
  wifiSsid?: string;
  rssi?: number;
  savedWifis?: string[];
  activeBrightness?: number;
  nightActive?: boolean;
  musicPlaying?: boolean;
  weatherAgeSec: number;
  weatherSummary: string;
  weatherStatus: string;
  newsAgeSec: number;
  newsCount: number;
  newsHeadline: string;
  newsStatus: string;
  jwDate: number;
  jwAgeSec: number;
  jwStatus: string;
  jwReady: boolean;
}

const APP_VERSION = "2.0.1";

const RELEASE_HISTORY = [
  {
    version: "2.0.1",
    tag: "ATUAL",
    subtitle: "Cabeçalho Fixo Windows, Auto-Rebind Silencioso Android & Estabilidade SSOT",
    items: [
      { title: "Cabeçalho Fixo na Rolagem (Windows Desktop)", desc: "Título e subtítulo do painel ativo permanecem fixados no topo da tela durante a rolagem com acabamento translúcido e retorno automático ao topo na troca de abas." },
      { title: "Verificação Inteligente de 2º Plano (Android)", desc: "Reconexão silenciosa automática pós-Splash sem falso alerta de serviço pendente, exibindo aviso apenas quando necessário e com janela de silêncio (snooze)." },
      { title: "Blindagem Anti-Loop & Memória Flash ESP8266", desc: "Assinatura determinística das 5 abas e verificação byte a byte na EEPROM sem estouro de pilha, eliminando gravações e logs repetitivos entre PC e celular." }
    ]
  },
  {
    version: "2.0.0",
    tag: "ANTERIOR",
    subtitle: "Ecossistema Unificado Android & Windows + Sync Bidirecional",
    items: [
      { title: "Transição Contínua PC ↔ Celular (Seamless Handoff)", desc: "A EEPROM do letreiro atua como fonte única da verdade (get_config + revisão em tempo real), sincronizando ajustes entre Windows e Android sem conflitos." },
      { title: "Paridade Visual & Sidebar Desktop", desc: "Código único React 19 para Android e Windows Desktop com Sidebar lateral, brilho (0–15), Modo Noturno, 15 mensagens, Texto Diário e Cofre Multi-Wi-Fi." },
      { title: "Bandeja do Windows & Motor Autônomo Livre", desc: "Atalhos rápidos de ícone e alerta urgente no System Tray do Windows sem bloquear o ciclo da placa nem cortar notificações/músicas do celular." },
      { title: "Firmware Único OTG & esptool", desc: "Binário unificado compatível simultaneamente com gravação via cabo USB OTG no Android (SLIP) e USB Serial no Windows (esptool)." }
    ]
  },
  {
    version: "1.1.2",
    tag: "HISTÓRICO",
    subtitle: "Provisionamento Wi-Fi In-App, Cartão Único & Blindagem 5G",
    items: [
      { title: "Assistente & Gravador OTG em Cartão Único", desc: "Fluxo interativo focado em uma etapa por vez (0% a 100%) com validação visual automática, unificado ao Gravador USB OTG." },
      { title: "Configuração Wi-Fi In-App (Painel_Matrix)", desc: "Conexão direta ao Ponto de Acesso do letreiro sem sair da tela do aplicativo, listando redes 2.4 GHz com auto-preenchimento de senhas conhecidas." },
      { title: "Roteamento Blindado Anti-5G (TRANSPORT_WIFI)", desc: "Sockets HTTP locais e Radar UDP (porta 8888) vinculados diretamente à placa Wi-Fi do Android, imunes à interferência dos dados móveis 5G." },
      { title: "Estabilidade Nativa & Laboratório Secreto", desc: "Rebind assíncrono não-destrutivo do serviço de alertas, suporte a streaming em buffering no Spotify e bancada secreta de diagnóstico (3 toques em Notificações)." }
    ]
  },
  {
    version: "1.1.1",
    tag: "HISTÓRICO",
    subtitle: "Multi-Wi-Fi, Modo Musical, Brilho & UX",
    items: [
      { title: "Cofre Multi-Wi-Fi (Casa & Trabalho)", desc: "Memoriza automaticamente até 5 redes Wi-Fi na EEPROM com varredura inteligente de sinal e reconexão autônoma após quedas longas de energia." },
      { title: "Tocando Agora (Spotify & Música)", desc: "Exibe artista e música 1 única vez na troca de faixa e substitui o ícone do relógio por uma nota musical animada enquanto a música estiver tocando." },
      { title: "Controle de Brilho & Modo Noturno", desc: "Ajuste fino de intensidade dos LEDs (0 a 15) e redução automática para o brilho mínimo no intervalo de horário programado." },
      { title: "Coletor HTTP/1.1 & Clima Real", desc: "Leitura chunked direta no portal G1 (corrigindo erro HTTP 426), estação meteorológica em tempo real + Mín/Máx do dia e telemetria ao vivo da placa." },
      { title: "Interface & Permissões Inteligentes", desc: "Texto Diário integrado oficialmente na aba Avisos, verificação silenciosa de permissões Android e reorganização dos Ajustes Visuais." }
    ]
  },
  {
    version: "1.0.0",
    tag: "BASE",
    subtitle: "Versão Base Estável • Motor Autônomo & OTG",
    items: [
      { title: "Motor 100% Autônomo", desc: "Coleta independente de Clima em tempo real, portal G1 e Texto Diário direto pela placa ESP8266." },
      { title: "Gravador USB OTG Nativo", desc: "Envio direto do firmware do celular para o letreiro via cabo USB." },
      { title: "Espelhamento Inteligente", desc: "Alertas de WhatsApp, App Territórios (PWA), SMS, Gmail e Outlook com limpeza automática ao ler." },
      { title: "Auto-Atualização (OTA)", desc: "Download e instalação direta de novas versões publicadas no GitHub Releases." }
    ]
  }
];

interface UsbFlashProgressEvent {
  stage: string;
  progress: number;
  message: string;
  detail: string;
}

interface OtaProgressEvent {
  progress: number;
  downloadedMb: string;
  totalMb: string;
}

interface AppSigningInfo {
  versionName: string;
  versionCode: number;
  buildType: string;
  sha256: string;
}

interface NotifDiagSnapshot {
  granted: boolean;
  connected: boolean;
  defaultSmsPkg: string;
  lastLog: string;
  logHistory?: string;
  storedIp?: string;
  storedNotifEnabled?: boolean;
  storedMusicEnabled?: boolean;
  activeMediaInfo?: string;
  ignoringBatteryOpt?: boolean;
}

interface MatrixNativePlugin {
  checkNotifStatus(): Promise<NotifDiagSnapshot>;
  syncNativeConfig(options: { prefs: Record<string, string> }): Promise<void>;
  forceRebindNotifService(): Promise<{ granted: boolean; connected: boolean; message: string }>;
  clearNotifDiagLogs(): Promise<void>;
  openAppBatterySettings(): Promise<void>;
  openNotifSettings(): Promise<void>;
  sendTestNotification(): Promise<{ sent: boolean; message: string }>;
  checkUsbDevice(): Promise<{ connected: boolean; hasPermission: boolean; chipName: string; rawUsbCount: number; message: string }>;
  requestUsbPermission(): Promise<{ granted: boolean; chipName: string; message: string }>;
  startUsbFlash(options: { source: 'bundled' | 'external'; base64Data?: string; baudRate: number; manualBoot: boolean }): Promise<{ success: boolean; summary: string }>;
  getAppSigningInfo(): Promise<AppSigningInfo>;
  downloadAndInstallApk(options: { url: string }): Promise<{ status: 'installing' | 'permission_required'; message: string }>;
  installDownloadedApk(): Promise<{ status: 'installing' | 'permission_required'; message: string }>;
  openWifiSettings(): Promise<void>;
  verifyLanBoard(options: { ip: string }): Promise<{ ok: boolean; ip: string }>;
  discoverMatrixIp(): Promise<{ found: boolean; ip: string; onMatrixAp?: boolean; message: string }>;
  connectToMatrixAp(): Promise<{ connected: boolean; legacyManualRequired?: boolean; networks?: ScannedWifiNetwork[]; message: string }>;
  disconnectMatrixAp(): Promise<void>;
  apScanWifi(): Promise<{ ok: boolean; networks: ScannedWifiNetwork[] }>;
  apConfigureWifi(options: { ssid: string; pass: string; useSaved?: boolean }): Promise<{ ok: boolean; connected: boolean; lanVerified?: boolean; ip: string; ssid: string; msg: string }>;
  usbPingBoard(): Promise<{ ok: boolean; wifiConnected: boolean; ip: string; ssid: string }>;
  usbScanWifi(): Promise<{ ok: boolean; networks: ScannedWifiNetwork[] }>;
  usbConfigureWifi(options: { ssid: string; pass: string }): Promise<{ ok: boolean; connected: boolean; ip: string; ssid: string; msg: string }>;
  addListener(eventName: 'usbFlashProgress', listenerFunc: (event: UsbFlashProgressEvent) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'otaDownloadProgress', listenerFunc: (event: OtaProgressEvent) => void): Promise<PluginListenerHandle>;
}

interface ScannedWifiNetwork {
  ssid: string;
  rssi: number;
  secure?: boolean;
  savedOnBoard?: boolean;
}

const MatrixNative = registerPlugin<MatrixNativePlugin>('MatrixNative');

// ==========================================
// ESTILOS GLOBAIS E ANIMAÇÕES
// ==========================================
const globalStyles = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

  :root {
    --accent: #89b4fa;
    --borderInput: #45475a;
  }

  html, body {
    margin: 0; padding: 0;
    font-family: 'Inter', sans-serif;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 0.4s ease, color 0.4s ease;
  }

  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

  /* ANIMAÇÃO GLOBAL PARA TODOS OS BOTÕES */
  button { 
    cursor: pointer; 
    transition: transform 0.15s cubic-bezier(0.4, 0, 0.2, 1), filter 0.15s ease, background-color 0.3s ease; 
  }
  button:active { 
    transform: scale(0.92); 
    filter: brightness(0.85); 
  }

  @keyframes fadeSlideUp {
    from { opacity: 0; transform: translateY(20px) scale(0.98); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .tab-anim { animation: fadeSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }

  /* NOVAS ANIMAÇÕES DE SWIPE LATERAL */
  @keyframes slideInNext {
    from { transform: translateX(100%); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
  }
  @keyframes slideInPrev {
    from { transform: translateX(-100%); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
  }
  .slide-next { animation: slideInNext 0.3s cubic-bezier(0.25, 1, 0.5, 1) forwards; }
  .slide-prev { animation: slideInPrev 0.3s cubic-bezier(0.25, 1, 0.5, 1) forwards; }

  @keyframes ledPowerUp {
    0%, 11% { opacity: 0; box-shadow: none; }
    12%, 15% { opacity: 1; box-shadow: 0 0 6px var(--accent); }
    16%, 37% { opacity: 0; box-shadow: none; }
    38%, 43% { opacity: 1; box-shadow: 0 0 6px var(--accent); }
    44%, 62% { opacity: 0; box-shadow: none; }
    63%, 67% { opacity: 1; box-shadow: 0 0 6px var(--accent); }
    68%, 81% { opacity: 0; box-shadow: none; }
    82%, 87% { opacity: 1; box-shadow: 0 0 6px var(--accent); }
    88%, 99% { opacity: 0; box-shadow: none; }
    100% { opacity: 1; box-shadow: 0 0 5px var(--accent); }
  }
  @keyframes fadeOutSplash {
    from { opacity: 1; }
    to { opacity: 0; visibility: hidden; }
  }

  /* O voo agora não some (opacity: 0), ele pousa exatamente no cabeçalho */
  @keyframes shrinkToHeader {
    0% { transform: translateY(0) scale(1); }
    100% { transform: translateY(-42vh) scale(0.3); } 
  }

  @keyframes slideToRow {
    to { transform: translate(0, 0); }
  }

  /* Efeito de derretimento dos LEDs */
  @keyframes morphLedsOut {
    0% { opacity: 1; filter: blur(0px); }
    40% { opacity: 1; filter: blur(2px); }
    100% { opacity: 0; filter: blur(8px); }
  }

  /* Efeito de materialização da fonte real */
  @keyframes morphTextIn {
    0% { opacity: 0; filter: blur(8px); }
    60% { opacity: 0; filter: blur(2px); }
    100% { opacity: 1; filter: blur(0px); }
  }

  .splash-screen {
    position: fixed; top: 0; left: 0; right: 0; bottom: 0;
    z-index: 9999;
    display: flex; justify-content: center; align-items: center; 
    flex-direction: column;
    /* O fundo some suavemente e deixa a fonte real sobreposta ao header */
    animation: fadeOutSplash 0.4s ease 3.3s forwards; 
  }

  .splash-logo-container {
    position: relative; /* Essencial para sobrepor a fonte */
    display: flex;
    flex-direction: row; 
    align-items: center;
    justify-content: center;
    gap: 20px; 
    animation: shrinkToHeader 0.9s cubic-bezier(0.4, 0, 0.2, 1) 2.5s forwards;
  }

  /* A fonte real gigante que aparece voando (Quando ela encolher 0.3x, ficará com 22px exatos!) */
  .morph-text {
    position: absolute;
    font-size: 74px; 
    font-weight: 800;
    letter-spacing: -1.5px;
    margin: 0;
    opacity: 0;
    white-space: nowrap;
    animation: morphTextIn 0.9s ease 2.5s forwards;
  }

  .matrix-word {
    display: flex; gap: 15px;
    transform: translate(67px, -35px);
    /* Combina o deslizamento com o derretimento em blur */
    animation: slideToRow 0.9s cubic-bezier(0.4, 0, 0.2, 1) 2.5s forwards, morphLedsOut 0.9s ease 2.5s forwards;
  }

  .hub-word {
    display: flex; gap: 15px;
    transform: translate(-131px, 35px);
    animation: slideToRow 0.9s cubic-bezier(0.4, 0, 0.2, 1) 2.5s forwards, morphLedsOut 0.9s ease 2.5s forwards;
  }

  /* Animação do letreiro corrediço da tela Tech Stack */
  @keyframes marqueeTech {
    0% { transform: translateX(100vw); }
    100% { transform: translateX(-100vw); }
  }
  .marquee-wrapper {
    display: flex;
    overflow: hidden;
    width: 100%;
    background-color: #000;
    padding: 6px 0; /* Diminuído para a caixa ficar mais achatada */
    border-radius: 8px; /* Bordas menores para combinar com a nova altura */
    box-shadow: inset 0 0 10px rgba(0,0,0,0.8);
    position: relative;
    border: 1px solid var(--borderInput);
  }
  .marquee-content {
    display: flex;
    gap: 12px;
    animation: marqueeTech 5s linear infinite;
    white-space: nowrap;
  }

  /* Animações do Reset de Rede */
  @keyframes pulseError {
    0% { box-shadow: 0 0 0 0 rgba(243, 139, 168, 0.4); }
    70% { box-shadow: 0 0 0 20px rgba(243, 139, 168, 0); }
    100% { box-shadow: 0 0 0 0 rgba(243, 139, 168, 0); }
  }
  @keyframes wifiFadeOut {
    0% { transform: scale(1); opacity: 1; filter: blur(0px); }
    40% { transform: scale(1.3) rotate(-10deg); opacity: 0.8; filter: blur(0px); color: #f38ba8; }
    100% { transform: scale(0.2) rotate(20deg); opacity: 0; filter: blur(8px); color: #f38ba8; }
  }

  .led-text-container { display: flex; gap: 8px; margin-bottom: 20px; }
  .led-letter { display: grid; grid-template-columns: repeat(3, 8px); gap: 2px; }
  .led-dot { width: 8px; height: 8px; border-radius: 50%; }

  input[type=range] { -webkit-appearance: none; width: 100%; background: transparent; margin: 10px 0; touch-action: pan-y; }
  input[type=range]:focus { outline: none; }
  input[type=range]::-webkit-slider-runnable-track { width: 100%; height: 6px; cursor: pointer; background: var(--borderInput); border-radius: 4px; transition: all 0.3s ease; }
  input[type=range]::-webkit-slider-thumb { height: 22px; width: 22px; border-radius: 50%; background: var(--accent); cursor: pointer; -webkit-appearance: none; margin-top: -8px; box-shadow: 0 4px 10px rgba(0,0,0,0.3); transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275); }

  @keyframes wizCableFlow {
    to { stroke-dashoffset: -16; }
  }
  @keyframes wizSignalPulse {
    0%, 100% { opacity: 0.35; }
    50% { opacity: 1; }
  }
`;

const LED_FONT: Record<string, number[]> = {
  'M': [1,0,1, 1,1,1, 1,0,1, 1,0,1, 1,0,1],
  'A': [1,1,1, 1,0,1, 1,1,1, 1,0,1, 1,0,1],
  'T': [1,1,1, 0,1,0, 0,1,0, 0,1,0, 0,1,0],
  'R': [1,1,1, 1,0,1, 1,1,0, 1,0,1, 1,0,1],
  'I': [1,1,1, 0,1,0, 0,1,0, 0,1,0, 1,1,1],
  'X': [1,0,1, 1,0,1, 0,1,0, 1,0,1, 1,0,1],
  'H': [1,0,1, 1,0,1, 1,1,1, 1,0,1, 1,0,1],
  'U': [1,0,1, 1,0,1, 1,0,1, 1,0,1, 1,1,1],
  'B': [1,1,0, 1,0,1, 1,1,0, 1,0,1, 1,1,0],
  'S': [1,1,1, 1,0,0, 1,1,1, 0,0,1, 1,1,1],
  'C': [1,1,1, 1,0,0, 1,0,0, 1,0,0, 1,1,1],
  'K': [1,0,1, 1,1,0, 1,1,0, 1,0,1, 1,0,1],
  'E': [1,1,1, 1,0,0, 1,1,0, 1,0,0, 1,1,1],
};

const THEMES = {
  dark: { bgApp: "#11111b", bgHeader: "#1e1e2e", bgCard: "#1e1e2e", bgCardInner: "#181825", textMain: "#cdd6f4", textSub: "#a6adc8", textMuted: "#6c7086", accent: "#89b4fa", border: "#313244", borderInput: "#45475a", toggleOnBg: "#a6e3a1", toggleOffBg: "#45475a", toggleKnob: "#fff", success: "#a6e3a1", error: "#f38ba8" },
  light: { bgApp: "#f4f5f7", bgHeader: "#ffffff", bgCard: "#ffffff", bgCardInner: "#f9fafb", textMain: "#2d3142", textSub: "#4c4f69", textMuted: "#8c8fa1", accent: "#1e66f5", border: "#e5e7eb", borderInput: "#d1d5db", toggleOnBg: "#40a02b", toggleOffBg: "#d1d5db", toggleKnob: "#ffffff", success: "#40a02b", error: "#d20f39" }
};

const CLOCK_ICONS = [
  { id: "relogio", name: "Analógico", pixels: [0x1C,0x22,0x41,0x4F,0x41,0x22,0x1C,0x00] },
  { id: "tetris", name: "Tetris", pixels: [0x00, 0x00, 0x06, 0x0C, 0x00, 0x04, 0x14, 0xDE] },
  { id: "pong", name: "Pong Game", pixels: [0x00, 0x00, 0x80, 0x81, 0x81, 0x11, 0x00, 0x00] },
  { id: "pacman", name: "Pac-man", pixels: [0x38, 0x44, 0x88, 0x92, 0x88, 0x44, 0x38, 0x00] },
  { id: "dog", name: "Cachorro", pixels: [0x00, 0x40, 0xC4, 0xC4, 0x7C, 0x7C, 0x44, 0x44] },
  { id: "water", name: "Ondas", pixels: [0x00, 0x00, 0x00, 0x00, 0x44, 0xAA, 0x11, 0x00] },
  { id: "invader", name: "Invader", pixels: [0x18, 0x3C, 0x7E, 0xDB, 0xFF, 0x24, 0x5A, 0xA5] },
  { id: "skull", name: "Caveira", pixels: [0x3C, 0x42, 0xA5, 0x81, 0x5A, 0x24, 0x24, 0x00] },
  { id: "smile", name: "Sorriso", pixels: [0x3C, 0x42, 0xA5, 0x81, 0xA5, 0x99, 0x42, 0x3C] },
  { id: "coracao", name: "Coração", pixels: [0x00, 0x66, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C, 0x18] },
  { id: "ghost", name: "Fantasma", pixels: [0x7C, 0xFE, 0x92, 0xD6, 0xFE, 0xFE, 0xFE, 0xAA] }
];

const PixelPreview = ({ pixels, color }: { pixels: number[], color: string }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 3px)', gap: '1px', backgroundColor: '#000', padding: '4px', borderRadius: '6px' }}>
    {pixels.map((row) => (
      Array.from({ length: 8 }).map((_, col) => (
        <div key={col} style={{ width: '3px', height: '3px', backgroundColor: (row & (1 << (7 - col))) ? color : 'transparent', borderRadius: '50%' }} />
      ))
    ))}
  </div>
);

const RadarIcon = ({ size = 19, spinning = false }: { size?: number; spinning?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={spinning ? { animation: " wizSignalPulse 1s ease-in-out infinite" } : undefined}>
    <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34" />
    <path d="M4 6h.01" />
    <path d="M2.29 9.62A10 10 0 1 0 21.31 8.35" />
    <path d="M16.24 7.76A6 6 0 1 0 8.23 16.67" />
    <circle cx="12" cy="12" r="2" />
    <path d="m13.41 10.59 5.66-5.66" />
  </svg>
);

const CheckBadgeIcon = ({ size = 16, color = "currentColor" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="10" />
    <path d="m8.5 12.5 2.3 2.3 4.7-4.8" />
  </svg>
);

const WizardStepGraphic = ({ step, done, activeColor, mutedColor, bgInner }: { step: 1 | 2 | 3 | 4; done: boolean; activeColor: string; mutedColor: string; bgInner: string }) => (
  <div style={{ width: "100%", backgroundColor: bgInner, borderRadius: "10px", padding: "10px 6px", marginBottom: "12px", display: "flex", justifyContent: "center", border: `1px solid ${done ? `${activeColor}55` : `${mutedColor}25`}` }}>
    {step === 1 && (
      <svg width="250" height="54" viewBox="0 0 250 54" fill="none">
        {/* Celular */}
        <rect x="14" y="7" width="26" height="40" rx="5" stroke={activeColor} strokeWidth="2" fill="#0d0d14" />
        <circle cx="27" cy="42" r="1.5" fill={activeColor} />
        {/* Adaptador OTG */}
        <rect x="42" y="22" width="14" height="10" rx="2" fill={activeColor} />
        <text x="49" y="18" fontSize="7" fill={mutedColor} textAnchor="middle" fontWeight="bold">OTG</text>
        {/* Cabo de Dados Animado */}
        <line x1="56" y1="27" x2="132" y2="27" stroke={activeColor} strokeWidth="2.5" strokeDasharray={done ? "none" : "5 3"} style={done ? undefined : { animation: "wizCableFlow 0.8s linear infinite" }} />
        {/* Matriz 8x64 */}
        <rect x="134" y="13" width="102" height="28" rx="4" stroke={activeColor} strokeWidth="2" fill="#09090e" />
        <text x="185" y="30" fontSize="9.5" fill={activeColor} textAnchor="middle" fontFamily="monospace" fontWeight="bold">
          {done ? "USB OK!" : "PLUGAR"}
        </text>
      </svg>
    )}
    {step === 2 && (
      <svg width="250" height="54" viewBox="0 0 250 54" fill="none">
        {/* Chip Firmware .BIN */}
        <rect x="14" y="11" width="38" height="32" rx="5" stroke={activeColor} strokeWidth="2" fill="#0d0d14" />
        <text x="33" y="30" fontSize="9" fill={activeColor} textAnchor="middle" fontFamily="monospace" fontWeight="bold">.BIN</text>
        {/* Fluxo de Gravação Flash */}
        <line x1="54" y1="27" x2="130" y2="27" stroke={activeColor} strokeWidth="2.5" strokeDasharray={done ? "none" : "6 3"} style={done ? undefined : { animation: "wizCableFlow 0.6s linear infinite" }} />
        {/* Matriz 8x64 Recebendo Código */}
        <rect x="132" y="13" width="104" height="28" rx="4" stroke={activeColor} strokeWidth="2" fill="#09090e" />
        {done ? (
          <text x="184" y="30" fontSize="9.5" fill={activeColor} textAnchor="middle" fontFamily="monospace" fontWeight="bold">FLASH OK!</text>
        ) : (
          [0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
            <circle key={c} cx={146 + c * 11} cy="27" r="2.6" fill={activeColor} style={{ animation: `wizSignalPulse ${0.8 + (c % 3) * 0.25}s infinite` }} />
          ))
        )}
      </svg>
    )}
    {step === 3 && (
      <svg width="250" height="54" viewBox="0 0 250 54" fill="none">
        {/* Roteador 2.4 GHz */}
        <rect x="18" y="28" width="42" height="14" rx="3" stroke={activeColor} strokeWidth="2" fill="#0d0d14" />
        <line x1="30" y1="28" x2="26" y2="14" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
        <line x1="48" y1="28" x2="52" y2="14" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
        <text x="39" y="51" fontSize="7" fill={mutedColor} textAnchor="middle" fontWeight="bold">Wi-Fi 2.4G</text>
        {/* Ondas Wi-Fi */}
        <path d="M78 33 A12 12 0 0 1 78 19" stroke={activeColor} strokeWidth="2" strokeLinecap="round" style={{ animation: "wizSignalPulse 1.1s infinite" }} />
        <path d="M90 37 A20 20 0 0 1 90 15" stroke={activeColor} strokeWidth="2" strokeLinecap="round" style={{ animation: "wizSignalPulse 1.4s infinite" }} />
        <path d="M102 41 A28 28 0 0 1 102 11" stroke={activeColor} strokeWidth="2" strokeLinecap="round" style={{ animation: "wizSignalPulse 1.7s infinite" }} />
        {/* Matriz 8x64 */}
        <rect x="132" y="13" width="104" height="28" rx="4" stroke={activeColor} strokeWidth="2" fill="#09090e" />
        <text x="184" y="30" fontSize="9.5" fill={activeColor} textAnchor="middle" fontFamily="monospace" fontWeight="bold">
          {done ? "WIFI OK!" : "CONECTAR"}
        </text>
      </svg>
    )}
    {step === 4 && (
      <svg width="250" height="54" viewBox="0 0 250 54" fill="none">
        {/* Celular */}
        <rect x="16" y="7" width="26" height="40" rx="5" stroke={activeColor} strokeWidth="2" fill="#0d0d14" />
        {/* Pulso de Pareamento Radar */}
        <path d="M56 27 H122" stroke={activeColor} strokeWidth="2" strokeDasharray={done ? "none" : "4 4"} style={done ? undefined : { animation: "wizCableFlow 0.9s linear infinite" }} />
        <circle cx="89" cy="27" r="9" fill="#0d0d14" stroke={activeColor} strokeWidth="1.8" />
        <circle cx="89" cy="27" r="3" fill={activeColor} />
        {/* Matriz 8x64 Sincronizada */}
        <rect x="132" y="13" width="104" height="28" rx="4" stroke={activeColor} strokeWidth="2" fill="#09090e" />
        <text x="184" y="30" fontSize="9.5" fill={activeColor} textAnchor="middle" fontFamily="monospace" fontWeight="bold">
          {done ? "100% ON!" : "RADAR IP"}
        </text>
      </svg>
    )}
  </div>
);

type Phrase = { id: string; text: string };
const defaultConfig = {
  ip: "", general: { cycleInterval: 60, clockSlide: true, showSeconds: true, scrollSpeed: 25, clockIcon: "relogio", brightness: 3, nightModeEnabled: false, nightStartHour: 22, nightEndHour: 7 },
  weather: { enabled: false, apiKey: "", cityQuery: "", cityNameOnly: "", lat: "", lon: "", showCity: true, showTemp: true, showDesc: true, showMinMax: true },
  news: { enabled: false, source: "g1", newsUpdateInterval: 30 },
  phrases: { enabled: false, list: [] as Phrase[], randomOrder: false },
  greetings: { bomDia: { enabled: false, text: "" }, boaTarde: { enabled: false, text: "" }, boaNoite: { enabled: false, text: "" } },
  notif: { enabled: false, musicEnabled: false, apps: { "com.whatsapp": false, "sms": false, "gmail": false, "outlook": false, "territorios": false, "telegram": false, "ifood": false, "mercadolivre": false } },
  jw: { dailyEnabled: false } 
};

export default function App() {
  const [activeTab, setActiveTab] = useState("weather");
  const [jwLog, setJwLog] = useState(""); 
  const [jwDaily, setJwDaily] = useState("");
  const [jwDailyDate, setJwDailyDate] = useState(0);
  const [jwNext, setJwNext] = useState("");
  const [jwNextDate, setJwNextDate] = useState(0);
  const [connStatus, setConnStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [cityResults, setCityResults] = useState<any[]>([]);
  const [newsPreview, setNewsPreview] = useState<string[]>([]);
  const [newPhrase, setNewPhrase] = useState("");
  const [showSplash, setShowSplash] = useState(true);
  const isDesktop = isTauriDesktop();
  const [showUrgentModal, setShowUrgentModal] = useState(false);
  const [urgentText, setUrgentText] = useState("");
  const skipNextBoardSyncRef = useRef(false);
  const isConfigHydratedRef = useRef(false);
  const lastKnownConfigRevRef = useRef<number>(0);
  const isPullingConfigRef = useRef(false);
  const desktopOtaRef = useRef<DesktopOtaHandle | null>(null);

  const [showTutorial, setShowTutorial] = useState(() => {
    if (isTauriDesktop()) return false;
    if (localStorage.getItem("matrix_onboarding_done") === "true") return false;
    try {
      const saved = localStorage.getItem("matrix_mobile_config");
      if (saved && JSON.parse(saved)?.ip?.trim()) {
        localStorage.setItem("matrix_onboarding_done", "true");
        return false;
      }
    } catch {}
    return true;
  });
  const [wizMode, setWizMode] = useState<'install' | 'flasher'>('install');
  const [wizStep, setWizStep] = useState<1 | 2 | 3 | 4>(1);
  const [wizAnim, setWizAnim] = useState<'tab-anim' | 'slide-next' | 'slide-prev'>('tab-anim');
  const [wizAutoTransitionMsg, setWizAutoTransitionMsg] = useState("");
  const [wizStep1Done, setWizStep1Done] = useState(false);
  const [wizStep2Done, setWizStep2Done] = useState(false);
  const [wizStep3Done, setWizStep3Done] = useState(false);
  const [wizDetectedIp, setWizDetectedIp] = useState("");
  const [wizUsbNets, setWizUsbNets] = useState<ScannedWifiNetwork[]>([]);
  const [wizWifiSsid, setWizWifiSsid] = useState("");
  const [wizWifiPass, setWizWifiPass] = useState("");
  const [wizWifiBusy, setWizWifiBusy] = useState<'idle' | 'checking' | 'ap_connecting' | 'scanning' | 'connecting'>('idle');
  const [wizWifiMsg, setWizWifiMsg] = useState("");
  const [wizShowApFallback, setWizShowApFallback] = useState(false);
  const [wizApConnected, setWizApConnected] = useState(false);
  const [wizSelectedSavedOnBoard, setWizSelectedSavedOnBoard] = useState(false);
  const [wizAutoFilledHint, setWizAutoFilledHint] = useState("");
  const [wizShowPass, setWizShowPass] = useState(false);
  const [wifiPassVault, setWifiPassVault] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem("matrix_wifi_vault");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [isScanningRadar, setIsScanningRadar] = useState(false);
  const wizTransitionTimerRef = useRef<number | null>(null);
  const wizAutoAdvancedRef = useRef<Record<number, boolean>>({});
  const [showTechStack, setShowTechStack] = useState(false);
  const [showDevProfile, setShowDevProfile] = useState(false);
  const [showWeatherHelp, setShowWeatherHelp] = useState(false); 
  const [showChangelog, setShowChangelog] = useState(false); 
  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [usbDevTaps, setUsbDevTaps] = useState(0);
  const [usbDevUnlocked, setUsbDevUnlocked] = useState(false);
  const [signingInfo, setSigningInfo] = useState<AppSigningInfo | null>(null);
  const [usbStatus, setUsbStatus] = useState<{ connected: boolean; hasPermission: boolean; chipName: string; message: string }>({
    connected: false, hasPermission: false, chipName: "", message: "Toque em Detectar Placa com o cabo OTG conectado."
  });
  const [fwSource, setFwSource] = useState<'bundled' | 'external'>('bundled');
  const [externalBin, setExternalBin] = useState<{ name: string; sizeKb: string; base64: string } | null>(null);
  const [usbBaud, setUsbBaud] = useState<115200 | 230400>(115200);
  const [manualBoot, setManualBoot] = useState(false);
  const [flashState, setFlashState] = useState<{ active: boolean; progress: number; statusMsg: string; logs: string[]; error: string; done: boolean }>({
    active: false, progress: 0, statusMsg: "", logs: [], error: "", done: false
  });
  const [boardStatus, setBoardStatus] = useState<BoardTelemetry | null>(null);
  const [isForcingSync, setIsForcingSync] = useState(false);
  const [taskLog, setTaskLog] = useState("");
  const [isScrolled, setIsScrolled] = useState(false); 

  const formatAge = (sec: number) => {
    if (sec < 0) return "Ainda não atualizado";
    if (sec < 60) return `Há ${sec}s`;
    if (sec < 3600) return `Há ${Math.floor(sec / 60)} min`;
    return `Há ${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
  };

  const formatYmd = (ymd: number) => {
    if (!ymd || ymd < 20240000) return "Aguardando NTP";
    const s = String(ymd);
    return `${s.slice(6, 8)}/${s.slice(4, 6)}/${s.slice(0, 4)}`;
  };

  const formatLedArrows = (s: string) => s ? s.replace(/\]/g, "↓").replace(/\[/g, "↑") : ""; 

  // ESTADOS DO GESTO DE SWIPE E ANIMAÇÃO
  const [slideAnim, setSlideAnim] = useState('tab-anim');
  const [touchStart, setTouchStart] = useState<{x: number, y: number} | null>(null);
  const [touchEnd, setTouchEnd] = useState<{x: number, y: number} | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const MAIN_TABS = ["weather", "news", "phrases", "notifications", "settings"];

  const handleTabChange = (newTab: string) => {
    const oldIdx = MAIN_TABS.indexOf(activeTab);
    const newIdx = MAIN_TABS.indexOf(newTab);
    if (oldIdx !== -1 && newIdx !== -1) {
      setSlideAnim(newIdx > oldIdx ? 'slide-next' : 'slide-prev');
    } else {
      setSlideAnim('tab-anim'); 
    }
    setIsScrolled(false);
    scrollContainerRef.current?.scrollTo({ top: 0 });
    setActiveTab(newTab);
  };

  const onTouchStartEvent = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input[type="range"]')) {
      setTouchStart(null);
      setTouchEnd(null);
      return;
    }
    setTouchEnd(null);
    setTouchStart({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchMoveEvent = (e: React.TouchEvent) => {
    if (!touchStart) return;
    setTouchEnd({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchEndEvent = () => {
    if (!touchStart || !touchEnd) {
      setTouchStart(null);
      setTouchEnd(null);
      return;
    }
    const distanceX = touchStart.x - touchEnd.x;
    const distanceY = touchStart.y - touchEnd.y;
    
    // Confirma que o gesto foi muito mais horizontal que vertical e se cruzou uma barreira de pixels
    if (Math.abs(distanceX) > Math.abs(distanceY) && Math.abs(distanceX) > 50) {
      const currentIdx = MAIN_TABS.indexOf(activeTab);
      if (currentIdx === -1) return; 
      
      if (distanceX > 0 && currentIdx < MAIN_TABS.length - 1) handleTabChange(MAIN_TABS[currentIdx + 1]); 
      if (distanceX < 0 && currentIdx > 0) handleTabChange(MAIN_TABS[currentIdx - 1]); 
    }
    setTouchStart(null);
    setTouchEnd(null);
  };

  // FORMATADOR INTELIGENTE DE TEMPO
  const formatTime = (sec: number) => {
    if (sec < 60) return `${sec} Segundos`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m} minuto${m > 1 ? 's' : ''}${s > 0 ? ` e ${s} segundo${s > 1 ? 's' : ''}` : ''}`;
  };

  const [updateState, setUpdateState] = useState<{
    show: boolean;
    type: 'checking' | 'available' | 'downloading' | 'permission' | 'installing' | 'up-to-date' | 'error';
    version: string;
    notes: string;
    downloadUrl: string;
    isDirectApk: boolean;
    progress: number;
    downloadedMb: string;
    totalMb: string;
  }>({ show: false, type: 'checking', version: '', notes: '', downloadUrl: '', isDirectApk: false, progress: 0, downloadedMb: '0.0', totalMb: '?' });

  const getSystemTheme = () => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const [themePref, setThemePref] = useState<'system'|'dark'|'light'>(() => (localStorage.getItem("matrix_theme_pref") as any) || 'system');
  const [activeTheme, setActiveTheme] = useState<'dark'|'light'>(themePref === 'system' ? getSystemTheme() : themePref);
  const t = THEMES[activeTheme];

  useEffect(() => {
    localStorage.setItem("matrix_theme_pref", themePref);
    if (themePref === 'system') {
      const matcher = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = (e: any) => setActiveTheme(e.matches ? 'dark' : 'light');
      setActiveTheme(matcher.matches ? 'dark' : 'light');
      matcher.addEventListener('change', listener);
      return () => matcher.removeEventListener('change', listener);
    } else setActiveTheme(themePref);
  }, [themePref]);

  const [notifDiag, setNotifDiag] = useState<NotifDiagSnapshot & { checked: boolean }>({
    checked: false,
    granted: false,
    connected: false,
    defaultSmsPkg: "",
    lastLog: "Aguardando leitura nativa...",
    logHistory: "",
    storedIp: "",
    storedNotifEnabled: false,
    storedMusicEnabled: false,
    activeMediaInfo: "",
    ignoringBatteryOpt: true
  });
  const [diagTaps, setDiagTaps] = useState(0);
  const [diagUnlocked, setDiagUnlocked] = useState(false);
  const [diagFeedback, setDiagFeedback] = useState("");
  const [isRebindingSvc, setIsRebindingSvc] = useState(false);
  const [showNotifPermModal, setShowNotifPermModal] = useState(false);
  const dismissedPermModalRef = useRef(false);
  const [newsError, setNewsError] = useState("");
  const [newsSyncMsg, setNewsSyncMsg] = useState("");
  const [isPushingNews, setIsPushingNews] = useState(false);
  const [newWifiSsid, setNewWifiSsid] = useState("");
  const [newWifiPass, setNewWifiPass] = useState("");
  const [wifiMgrMsg, setWifiMgrMsg] = useState("");
  const [isSavingWifi, setIsSavingWifi] = useState(false);

  const refreshNotifDiag = async () => {
    if (!isAndroidNative()) {
      setNotifDiag(prev => ({
        ...prev,
        checked: true,
        granted: true,
        connected: true,
        lastLog: isDesktop
          ? "Modo Desktop Windows ativo (alertas de apps e músicas rodam pelo serviço em 2º plano do Android)."
          : "Modo Web (instale o app para telemetria nativa)."
      }));
      return;
    }
    try {
      const status = await MatrixNative.checkNotifStatus();
      setNotifDiag({ ...status, checked: true });
      if (status.granted && status.connected) {
        localStorage.removeItem("matrix_notif_modal_snooze_until");
        setShowNotifPermModal(false);
      }
    } catch (e: any) {
      setNotifDiag(prev => ({ ...prev, checked: true, connected: false, lastLog: `Erro ponte nativa: ${e?.message || String(e)}` }));
    }
  };

  const handleDiagSecretTap = () => {
    if (activeTab !== "notifications") return;
    if (diagUnlocked) return;
    const next = diagTaps + 1;
    setDiagTaps(next);
    if (next >= 3) {
      setDiagUnlocked(true);
      setDiagFeedback("🛠️ Laboratório de Diagnóstico desbloqueado.");
      refreshNotifDiag();
    }
  };

  const handleForceServiceRebind = async () => {
    if (!isAndroidNative() || isRebindingSvc) return;
    setIsRebindingSvc(true);
    setDiagFeedback("Reiniciando vínculo do serviço no Android (aguarde ~2s)...");
    try {
      const res = await MatrixNative.forceRebindNotifService();
      await refreshNotifDiag();
      setDiagFeedback(res.connected ? `✅ ${res.message}` : `⚠️ ${res.message}`);
    } catch (e: any) {
      setDiagFeedback(`❌ Erro no rebind: ${e?.message || String(e)}`);
    } finally {
      setIsRebindingSvc(false);
    }
  };

  const runDiagBoardTest = async (testId: string) => {
    const ip = config.ip.trim();
    if (testId === 'native_os_notif') {
      if (!isAndroidNative()) {
        setDiagFeedback("ℹ️ Notificação OS exclusiva do Android. Use '💬 Simular WhatsApp' para validar o alerta no painel.");
        return;
      }
      try {
        const res = await MatrixNative.sendTestNotification();
        setDiagFeedback(res.sent ? `✅ ${res.message}` : `⚠️ ${res.message}`);
        setTimeout(refreshNotifDiag, 1500);
      } catch (e: any) {
        setDiagFeedback(`❌ Falha ao criar notificação Android: ${e?.message || String(e)}`);
      }
      return;
    }
    if (testId === 'udp_radar') {
      setDiagFeedback("Executando Radar UDP na porta 8888...");
      const ok = await handleRadarDiscovery();
      setDiagFeedback(ok ? `✅ Radar UDP encontrou o letreiro (${config.ip.trim()})!` : "⚠️ Nenhuma resposta MATRIX_PONG recebida na rede.");
      return;
    }
    if (!ip) {
      setDiagFeedback("⚠️ Conecte ou informe o IP do letreiro antes de testar o hardware.");
      return;
    }
    if (testId === 'ssot_pull') {
      setDiagFeedback(`Lendo estado das 5 abas na EEPROM em ${ip} (mode: get_config)...`);
      const ok = await pullConfigFromBoard(ip, true);
      setDiagFeedback(ok
        ? `✅ 5 abas SSOT hidratadas da EEPROM (Rev #${lastKnownConfigRevRef.current} • Avisos Sync=${notifBoardConfiguredRef.current ? "ATIVO" : "SEMEANDO"})!`
        : "⚠️ Falha ao ler get_config (placa ocupada em SSL ou firmware anterior ao MBB).");
      return;
    }

    const postBoard = (data: any) => platformHttp.post({
      url: `http://${ip}/api/message`,
      headers: { "Content-Type": "application/json" },
      data,
      connectTimeout: 5000,
      readTimeout: 5000
    });

    try {
      setDiagFeedback(`Enviando comando '${testId}' para ${ip}...`);
      if (testId === 'music_play') {
        await postBoard({ mode: "media_play", text: "~ SPOTIFY: QUEEN - BOHEMIAN RHAPSODY", rollOnce: true });
        setDiagFeedback("🎵 Música enviada (rola 1x e ativa nota musical no relógio)!");
      } else if (testId === 'music_icon') {
        await postBoard({ mode: "media_play", rollOnce: false });
        setDiagFeedback("🎵 Nota musical ativada diretamente no relógio!");
      } else if (testId === 'music_stop') {
        await postBoard({ mode: "media_stop" });
        setDiagFeedback("⏹ Música encerrada (ícone original do relógio restaurado)!");
      } else if (testId === 'wpp_alert') {
        await postBoard({ mode: "notification", text: "@ WHATSAPP: MATRIX HUB - TESTE DE ALERTA ATIVO" });
        setDiagFeedback("💬 Alerta WhatsApp enviado (ícone piscará no relógio a cada 5s)!");
      } else if (testId === 'clear_notif') {
        await postBoard({ mode: "clear_notif" });
        setDiagFeedback("🧹 Alerta pendente limpo do relógio!");
      } else if (testId === 'weather_sim') {
        await postBoard({ mode: "weather", city: "SAO PAULO", temp: "26C", minMax: "]18C[29C", desc: "CEU LIMPO", icon: "01d" });
        setDiagFeedback("☀️ Card completo de Clima enviado ao painel!");
      } else if (testId === 'news_sim') {
        await postBoard({ mode: "phrase", text: "NOTICIA: MATRIX HUB VALIDA PROTOCOLO DE REDE COM SUCESSO" });
        setDiagFeedback("📰 Manchete de teste enviada com pausa de 2s no prefixo!");
      } else if (testId === 'jw_sim') {
        await postBoard({ mode: "phrase", text: "@JW TEXTO DIARIO: HOJE - DIAGNOSTICO DO LOGOTIPO 16X8 VALIDADO" });
        setDiagFeedback("📖 Texto Diário com logotipo 16x8 enviado ao painel!");
      } else if (testId === 'mega_cycle') {
        await postBoard({
          mode: "cycle",
          greeting: { text: "BOM DIA DANIEL" },
          weather: { city: "TESTE", temp: "25C", minMax: "]19C[28C", desc: "ENSOLARADO", icon: "01d" },
          news: { text: "NOTICIA: FILA DE MODULOS OPERANDO SEM ENGASGOS" },
          phrase: { text: "TESTE DE CICLO COMPLETO OK" }
        });
        setDiagFeedback("🔄 Mega Ciclo encadeado disparado (Saudação → Clima → Notícia → Frase)!");
      } else if (testId === 'clock_now') {
        await postBoard({ mode: "clock" });
        setDiagFeedback("🕒 Painel retornado imediatamente para o modo Relógio!");
      } else if (testId === 'force_web') {
        await handleForceBoardSync('all');
        setDiagFeedback("🌐 Busca autônoma direta pela placa (NTP + Clima + G1 + JW) concluída!");
      }
      setTimeout(() => fetchBoardStatus(ip), 900);
    } catch (e: any) {
      setDiagFeedback(`❌ Erro HTTP ao testar '${testId}': ${e?.message || "Sem resposta da placa"}`);
    }
  };

  const NOTIF_MODAL_SNOOZE_KEY = "matrix_notif_modal_snooze_until";
  const autoRebindAttemptedRef = useRef(false);

  const dismissNotifPermModal = () => {
    dismissedPermModalRef.current = true;
    // Se a permissão já está ativa no Android, silencia lembretes por 7 dias; se desativada, por 24h
    const snoozeMs = notifDiag.granted ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    localStorage.setItem(NOTIF_MODAL_SNOOZE_KEY, String(Date.now() + snoozeMs));
    setShowNotifPermModal(false);
  };

  useEffect(() => {
    refreshNotifDiag();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refreshNotifDiag();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const pollTimer = (isAndroidNative() && activeTab === "notifications")
      ? setInterval(refreshNotifDiag, 3000)
      : null;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [activeTab]);

  useEffect(() => {
    if (isAndroidNative()) {
      MatrixNative.getAppSigningInfo().then(setSigningInfo).catch(() => {});
    }
  }, []);

  const [config, setConfig] = useState<typeof defaultConfig>(() => {
    const saved = localStorage.getItem("matrix_mobile_config");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...defaultConfig,
          ...parsed,
          general: { ...defaultConfig.general, ...(parsed.general || {}) },
          weather: { ...defaultConfig.weather, ...(parsed.weather || {}) },
          news: { ...defaultConfig.news, ...(parsed.news || {}) },
          phrases: { ...defaultConfig.phrases, ...(parsed.phrases || {}) },
          greetings: {
            bomDia: { ...defaultConfig.greetings.bomDia, ...(parsed.greetings?.bomDia || {}) },
            boaTarde: { ...defaultConfig.greetings.boaTarde, ...(parsed.greetings?.boaTarde || {}) },
            boaNoite: { ...defaultConfig.greetings.boaNoite, ...(parsed.greetings?.boaNoite || {}) }
          },
          notif: {
            ...defaultConfig.notif,
            ...(parsed.notif || {}),
            apps: { ...defaultConfig.notif.apps, ...(parsed.notif?.apps || {}) }
          },
          jw: { ...defaultConfig.jw, ...(parsed.jw || {}) }
        };
      } catch (e) {}
    }
    return defaultConfig;
  });

  const configLatestRef = useRef(config);
  configLatestRef.current = config;
  const notifBoardConfiguredRef = useRef(false);
  const lastSyncedSignatureRef = useRef<string>("");
  const hasSeededNotifOnceRef = useRef(false);

  // Valida o serviço Android pós-Splash com auto-rebind silencioso antes de considerar exibir o modal
  useEffect(() => {
    if (!isAndroidNative() || showSplash || showTutorial) return;
    const usesBgService = config.notif.enabled || Boolean(config.notif.musicEnabled);
    if (!usesBgService) {
      setShowNotifPermModal(false);
      return;
    }

    let cancelled = false;
    const verifyServicePostSplash = async () => {
      try {
        let status = await MatrixNative.checkNotifStatus();
        if (cancelled) return;
        setNotifDiag({ ...status, checked: true });

        if (status.granted && !status.connected && !autoRebindAttemptedRef.current) {
          autoRebindAttemptedRef.current = true;
          console.info("[Notif Guard] Permissão ativa com serviço desconectado; tentando rebind silencioso...");
          await MatrixNative.forceRebindNotifService();
          await new Promise(r => setTimeout(r, 850));
          if (cancelled) return;
          status = await MatrixNative.checkNotifStatus();
          if (cancelled) return;
          setNotifDiag({ ...status, checked: true });
        }

        if (status.granted && status.connected) {
          localStorage.removeItem(NOTIF_MODAL_SNOOZE_KEY);
          setShowNotifPermModal(false);
          return;
        }

        const snoozeUntil = Number(localStorage.getItem(NOTIF_MODAL_SNOOZE_KEY) || "0");
        if (dismissedPermModalRef.current || Date.now() < snoozeUntil) {
          return;
        }
        setShowNotifPermModal(true);
      } catch (err) {
        console.warn("[Notif Guard] Falha ao verificar status de segundo plano:", err);
      }
    };

    const timer = window.setTimeout(verifyServicePostSplash, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showSplash, showTutorial, config.notif.enabled, config.notif.musicEnabled]);

  const normalizeSigText = (s: string) =>
    s ? s.replace(/\[/g, "(").replace(/\]/g, ")").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase() : "";

  const buildBoardConfigSignature = (c: typeof defaultConfig): string =>
    JSON.stringify({
      general: {
        cycleInterval: c.general.cycleInterval,
        clockSlide: Boolean(c.general.clockSlide),
        showSeconds: Boolean(c.general.showSeconds),
        scrollSpeed: c.general.scrollSpeed,
        clockIcon: c.general.clockIcon,
        brightness: c.general.brightness ?? 3,
        nightModeEnabled: Boolean(c.general.nightModeEnabled),
        nightStartHour: c.general.nightStartHour ?? 22,
        nightEndHour: c.general.nightEndHour ?? 7
      },
      weather: {
        enabled: Boolean(c.weather.enabled),
        apiKey: c.weather.apiKey.trim(),
        cityNameOnly: normalizeSigText(c.weather.cityNameOnly),
        lat: c.weather.lat.trim(),
        lon: c.weather.lon.trim(),
        showCity: Boolean(c.weather.showCity),
        showTemp: Boolean(c.weather.showTemp),
        showDesc: Boolean(c.weather.showDesc),
        showMinMax: Boolean(c.weather.showMinMax)
      },
      news: {
        enabled: Boolean(c.news.enabled),
        newsUpdateInterval: c.news.newsUpdateInterval
      },
      phrases: {
        enabled: Boolean(c.phrases.enabled),
        randomOrder: Boolean(c.phrases.randomOrder),
        list: c.phrases.list.slice(0, 15).map(p => normalizeSigText(p.text)).filter(Boolean)
      },
      greetings: {
        bomDia: { enabled: Boolean(c.greetings.bomDia.enabled), text: c.greetings.bomDia.text.trim() },
        boaTarde: { enabled: Boolean(c.greetings.boaTarde.enabled), text: c.greetings.boaTarde.text.trim() },
        boaNoite: { enabled: Boolean(c.greetings.boaNoite.enabled), text: c.greetings.boaNoite.text.trim() }
      },
      notif: {
        enabled: Boolean(c.notif.enabled),
        musicEnabled: Boolean(c.notif.musicEnabled),
        apps: {
          "com.whatsapp": Boolean(c.notif.apps["com.whatsapp"]),
          sms: Boolean(c.notif.apps["sms"]),
          gmail: Boolean(c.notif.apps["gmail"]),
          outlook: Boolean(c.notif.apps["outlook"]),
          territorios: Boolean(c.notif.apps["territorios"]),
          telegram: Boolean(c.notif.apps["telegram"]),
          ifood: Boolean(c.notif.apps["ifood"]),
          mercadolivre: Boolean(c.notif.apps["mercadolivre"])
        }
      },
      jw: {
        dailyEnabled: Boolean(c.jw.dailyEnabled)
      }
    });

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', t.accent);
    document.documentElement.style.setProperty('--borderInput', t.borderInput);
  }, [t]);

  useEffect(() => {
    if (showSplash) {
      const timer = setTimeout(() => setShowSplash(false), 3400);
      return () => clearTimeout(timer);
    }
  }, [showSplash]); 

  const isConnectingRef = useRef(false);
  const manualDisconnectRef = useRef(false);

  // 1. Persiste preferências locais e sincroniza atômicamente com o serviço Java em background
  useEffect(() => {
    localStorage.setItem("matrix_mobile_config", JSON.stringify(config));
    
    const syncNativePrefs = async () => {
      const nativeMap: Record<string, string> = {
        matrix_ip: config.ip.trim(),
        matrix_theme: activeTheme,
        matrix_notif_enabled: config.notif.enabled ? "true" : "false",
        matrix_music_enabled: config.notif.musicEnabled ? "true" : "false",
        matrix_jw_daily_enabled: config.jw.dailyEnabled ? "true" : "false",
        "matrix_notif_com.whatsapp.w4b": config.notif.apps["com.whatsapp"] ? "true" : "false",
        matrix_notif_territorios: config.notif.apps["territorios"] ? "true" : "false",
        "matrix_notif_com.google.android.apps.messaging": config.notif.apps["sms"] ? "true" : "false",
        "matrix_notif_com.samsung.android.messaging": config.notif.apps["sms"] ? "true" : "false",
        "matrix_notif_com.google.android.gm": config.notif.apps["gmail"] ? "true" : "false",
        "matrix_notif_com.microsoft.office.outlook": config.notif.apps["outlook"] ? "true" : "false",
        "matrix_notif_org.telegram.messenger": config.notif.apps["telegram"] ? "true" : "false",
        "matrix_notif_br.com.brainweb.ifood": config.notif.apps["ifood"] ? "true" : "false",
        "matrix_notif_com.mercadolibre": config.notif.apps["mercadolivre"] ? "true" : "false"
      };
      for (const [pkg, isEnabled] of Object.entries(config.notif.apps)) {
        nativeMap[`matrix_notif_${pkg}`] = isEnabled ? "true" : "false";
      }

      if (isAndroidNative()) {
        try {
          await MatrixNative.syncNativeConfig({ prefs: nativeMap });
        } catch (err) {
          console.warn("[Android Bridge] Falha ao sincronizar CapacitorStorage:", err);
        }
        try {
          for (const [key, value] of Object.entries(nativeMap)) {
            await Preferences.set({ key, value });
          }
        } catch {}
      }
    };
    syncNativePrefs();
  }, [config, activeTheme]);

  // 1B. Mantém ícone e status da Bandeja do Windows (System Tray) sincronizados
  useEffect(() => {
    if (!isDesktop) return;
    syncDesktopTrayState(connStatus === 'success', config.ip.trim(), config.weather.apiKey.trim());
  }, [isDesktop, connStatus, config.ip, config.weather.apiKey]);

  // 1C. Escuta comandos rápidos disparados pela Bandeja do Windows (Troca de Ícone e Alerta Urgente)
  useEffect(() => {
    if (!isDesktop) return;
    return listenDesktopEvents({
      onTrayIconChange: async (newIcon) => {
        skipNextBoardSyncRef.current = true;
        setConfig(prev => {
          const next = { ...prev, general: { ...prev.general, clockIcon: newIcon } };
          lastSyncedSignatureRef.current = buildBoardConfigSignature(next);
          return next;
        });
        const targetIp = config.ip.trim();
        if (!targetIp) return;
        try {
          const res = await platformHttp.post({
            url: `http://${targetIp}/api/message`,
            data: { mode: "change_icon", icon: newIcon },
            connectTimeout: 4500,
            readTimeout: 4500
          });
          if (res.status === 200 && typeof res.data?.configRev === "number") {
            lastKnownConfigRevRef.current = res.data.configRev;
          }
          setTaskLog("⌚ Ícone do relógio atualizado pela bandeja!");
          setTimeout(() => setTaskLog(""), 3000);
        } catch (err) {
          console.warn("[Tray Icon] Falha ao enviar change_icon:", err);
        }
      },
      onUrgentDialog: () => {
        setShowUrgentModal(true);
      }
    });
  }, [isDesktop, config.ip]);

  // Hidratação Bidirecional SSOT das 5 abas (com Trava Anti-Sobrescrita e semeadura automática MBB)
  async function pullConfigFromBoard(ipOverride?: string, forceApply = false): Promise<boolean> {
    const targetIp = (ipOverride ?? config.ip).trim();
    if (!targetIp || isPullingConfigRef.current) return false;
    isPullingConfigRef.current = true;

    const requestGetConfigOnce = () =>
      platformHttp.post({
        url: `http://${targetIp}/api/message`,
        data: { mode: "get_config" },
        connectTimeout: 5000,
        readTimeout: 5000
      });

    try {
      let res;
      try {
        res = await requestGetConfigOnce();
      } catch {
        // Re-tentativa curta caso a placa esteja finalizando leitura SSL (G1 / JW)
        await new Promise(r => setTimeout(r, 1500));
        res = await requestGetConfigOnce();
      }

      if (res.status === 200 && res.data && res.data.mode === "get_config") {
        const d = res.data;
        const remoteRev = typeof d.configRev === "number" ? d.configRev : 0;
        if (!forceApply && isConfigHydratedRef.current && remoteRev > 0 && remoteRev === lastKnownConfigRevRef.current) {
          return true;
        }

        const remotePhrases: Phrase[] = [];
        if (Array.isArray(d.phrases)) {
          d.phrases.slice(0, 15).forEach((item: unknown, idx: number) => {
            const txt = typeof item === "string" ? item.trim() : "";
            if (txt.length > 0) {
              remotePhrases.push({ id: `ssot_${idx + 1}_${remoteRev}`, text: txt });
            }
          });
        } else {
          for (let i = 1; i <= 15; i++) {
            const txt = typeof d[`phrase${i}`] === "string" ? d[`phrase${i}`].trim() : "";
            if (txt.length > 0) {
              remotePhrases.push({ id: `ssot_${i}_${remoteRev}`, text: txt });
            }
          }
        }

        const curLocalNotif = configLatestRef.current.notif;
        const localHasActiveNotif =
          curLocalNotif.enabled ||
          Boolean(curLocalNotif.musicEnabled) ||
          Object.values(curLocalNotif.apps).some(Boolean);
        const boardSupportsNotifSsot = typeof d.notifConfigured === "boolean";
        const remoteNotifConfigured = boardSupportsNotifSsot && Boolean(d.notifConfigured);
        const shouldSeedLocalNotifToBoard =
          boardSupportsNotifSsot &&
          !remoteNotifConfigured &&
          localHasActiveNotif &&
          !hasSeededNotifOnceRef.current;

        if (shouldSeedLocalNotifToBoard) {
          hasSeededNotifOnceRef.current = true;
        }
        if (remoteNotifConfigured || shouldSeedLocalNotifToBoard) {
          notifBoardConfiguredRef.current = true;
        }

        skipNextBoardSyncRef.current = !shouldSeedLocalNotifToBoard;
        lastKnownConfigRevRef.current = remoteRev;
        isConfigHydratedRef.current = true;

        setConfig(prev => {
          const nextConfig: typeof defaultConfig = {
            ...prev,
            ip: targetIp,
            general: {
              ...prev.general,
              cycleInterval: typeof d.cycleDuration === "number" && d.cycleDuration >= 15 ? d.cycleDuration : prev.general.cycleInterval,
              clockSlide: typeof d.clockSlide === "boolean" ? d.clockSlide : prev.general.clockSlide,
              showSeconds: typeof d.showSeconds === "boolean" ? d.showSeconds : prev.general.showSeconds,
              scrollSpeed: typeof d.scrollSpeed === "number" ? d.scrollSpeed : prev.general.scrollSpeed,
              clockIcon: typeof d.clockIcon === "string" && d.clockIcon ? d.clockIcon : prev.general.clockIcon,
              brightness: typeof d.brightness === "number" ? d.brightness : prev.general.brightness,
              nightModeEnabled: typeof d.nightModeEnabled === "boolean" ? d.nightModeEnabled : prev.general.nightModeEnabled,
              nightStartHour: typeof d.nightStartHour === "number" ? d.nightStartHour : prev.general.nightStartHour,
              nightEndHour: typeof d.nightEndHour === "number" ? d.nightEndHour : prev.general.nightEndHour
            },
            weather: {
              ...prev.weather,
              enabled: typeof d.weatherEnabled === "boolean" ? d.weatherEnabled : prev.weather.enabled,
              apiKey: typeof d.apiKey === "string" ? d.apiKey : prev.weather.apiKey,
              lat: typeof d.lat === "string" ? d.lat : prev.weather.lat,
              lon: typeof d.lon === "string" ? d.lon : prev.weather.lon,
              cityNameOnly: typeof d.cityName === "string" ? d.cityName : prev.weather.cityNameOnly,
              cityQuery:
                typeof d.cityName === "string" && d.cityName
                  ? (d.cityName !== prev.weather.cityNameOnly || !prev.weather.cityQuery ? d.cityName : prev.weather.cityQuery)
                  : prev.weather.cityQuery,
              showCity: typeof d.showCity === "boolean" ? d.showCity : prev.weather.showCity,
              showTemp: typeof d.showTemp === "boolean" ? d.showTemp : prev.weather.showTemp,
              showDesc: typeof d.showDesc === "boolean" ? d.showDesc : prev.weather.showDesc,
              showMinMax: typeof d.showMinMax === "boolean" ? d.showMinMax : prev.weather.showMinMax
            },
            news: {
              ...prev.news,
              enabled: typeof d.newsEnabled === "boolean" ? d.newsEnabled : prev.news.enabled,
              newsUpdateInterval: typeof d.newsInterval === "number" ? d.newsInterval : prev.news.newsUpdateInterval
            },
            phrases: {
              ...prev.phrases,
              enabled: typeof d.phrasesEnabled === "boolean" ? d.phrasesEnabled : prev.phrases.enabled,
              randomOrder: typeof d.randomPhrases === "boolean" ? d.randomPhrases : prev.phrases.randomOrder,
              list: remotePhrases
            },
            greetings: {
              bomDia: {
                enabled: Boolean(d.greetings?.bomDia?.enabled ?? prev.greetings.bomDia.enabled),
                text: typeof d.greetings?.bomDia?.text === "string" ? d.greetings.bomDia.text : prev.greetings.bomDia.text
              },
              boaTarde: {
                enabled: Boolean(d.greetings?.boaTarde?.enabled ?? prev.greetings.boaTarde.enabled),
                text: typeof d.greetings?.boaTarde?.text === "string" ? d.greetings.boaTarde.text : prev.greetings.boaTarde.text
              },
              boaNoite: {
                enabled: Boolean(d.greetings?.boaNoite?.enabled ?? prev.greetings.boaNoite.enabled),
                text: typeof d.greetings?.boaNoite?.text === "string" ? d.greetings.boaNoite.text : prev.greetings.boaNoite.text
              }
            },
            notif: remoteNotifConfigured
              ? {
                  ...prev.notif,
                  enabled: typeof d.notifEnabled === "boolean" ? d.notifEnabled : prev.notif.enabled,
                  musicEnabled: typeof d.musicEnabled === "boolean" ? d.musicEnabled : prev.notif.musicEnabled,
                  apps: {
                    "com.whatsapp": Boolean(d.notifApps?.["com.whatsapp"] ?? prev.notif.apps["com.whatsapp"]),
                    sms: Boolean(d.notifApps?.["sms"] ?? prev.notif.apps["sms"]),
                    gmail: Boolean(d.notifApps?.["gmail"] ?? prev.notif.apps["gmail"]),
                    outlook: Boolean(d.notifApps?.["outlook"] ?? prev.notif.apps["outlook"]),
                    territorios: Boolean(d.notifApps?.["territorios"] ?? prev.notif.apps["territorios"]),
                    telegram: Boolean(d.notifApps?.["telegram"] ?? prev.notif.apps["telegram"]),
                    ifood: Boolean(d.notifApps?.["ifood"] ?? prev.notif.apps["ifood"]),
                    mercadolivre: Boolean(d.notifApps?.["mercadolivre"] ?? prev.notif.apps["mercadolivre"])
                  }
                }
              : prev.notif,
            jw: {
              ...prev.jw,
              dailyEnabled: typeof d.jwDailyEnabled === "boolean" ? d.jwDailyEnabled : prev.jw.dailyEnabled
            }
          };
          lastSyncedSignatureRef.current = shouldSeedLocalNotifToBoard
            ? ""
            : buildBoardConfigSignature(nextConfig);
          return nextConfig;
        });
        return true;
      }

      if (res.status === 400) {
        // Firmware legado (<2.0.0): bloqueia envio inicial automático para não sobrescrever a placa
        lastSyncedSignatureRef.current = buildBoardConfigSignature(configLatestRef.current);
        skipNextBoardSyncRef.current = true;
        isConfigHydratedRef.current = true;
      }
      return false;
    } catch (err) {
      // Zero-Wipe Guard: mantém isConfigHydratedRef = false em timeout transitório para impedir envio de config vazia
      console.warn("[SSOT] Timeout transitório ao consultar get_config (Zero-Wipe Guard ativo):", err);
      return false;
    } finally {
      isPullingConfigRef.current = false;
    }
  }

  // 2. Sincroniza as 5 abas com o ESP8266 somente quando a assinatura local divergir do estado da EEPROM
  useEffect(() => {
    if (connStatus !== 'success' || !isConfigHydratedRef.current) return;
    if (skipNextBoardSyncRef.current) {
      skipNextBoardSyncRef.current = false;
    }
    const currentSig = buildBoardConfigSignature(config);
    if (currentSig === lastSyncedSignatureRef.current) return;
    const timeoutId = setTimeout(() => handleSyncToMatrix(), 800);
    return () => clearTimeout(timeoutId);
  }, [connStatus, config.general, config.weather, config.news, config.phrases, config.greetings, config.notif, config.jw]);

  // 2B. Alimenta o Texto Diário via rota leve (update_jw) apenas se a placa ainda não tiver o texto da data atual
  useEffect(() => {
    if (connStatus !== 'success' || !isConfigHydratedRef.current || !config.jw.dailyEnabled) return;
    const now = new Date();
    const todayYmd = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    if (!jwDaily || jwDailyDate !== todayYmd) return;
    if (!boardStatus || (boardStatus.jwReady && boardStatus.jwDate === todayYmd)) return;
    const targetIp = config.ip.trim();
    if (!targetIp) return;

    const timer = setTimeout(async () => {
      try {
        const res = await platformHttp.post({
          url: `http://${targetIp}/api/message`,
          data: {
            mode: "update_jw",
            jwDailyEnabled: true,
            jwDailyDate,
            jwDailyText: jwDaily,
            ...(jwNext && jwNextDate > todayYmd ? { jwNextDate, jwNextText: jwNext } : {})
          },
          connectTimeout: 6000,
          readTimeout: 6000
        });
        if (res.status === 200) {
          if (typeof res.data?.configRev === "number") {
            lastKnownConfigRevRef.current = res.data.configRev;
          }
          if (isAndroidNative()) {
            await Preferences.set({ key: 'matrix_jw_synced_board_ymd', value: String(jwDailyDate) });
          }
          fetchBoardStatus(targetIp);
        }
      } catch (err) {
        console.warn("[JW Sync] Falha ao enviar update_jw silencioso:", err);
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [connStatus, config.ip, config.jw.dailyEnabled, jwDaily, jwDailyDate, jwNext, jwNextDate, boardStatus?.jwReady, boardStatus?.jwDate]);

  // 3. Conecta automaticamente no boot (no Android novo, sonda a rede para pular o OTG se a placa já estiver configurada)
  useEffect(() => {
    if (config.ip.trim()) {
      handleTestConnection();
    } else if (hasNativeLanRadar()) {
      const isFirstTimeAndroidProbe = isAndroidNative() && localStorage.getItem("matrix_onboarding_done") !== "true";
      handleRadarDiscovery(isFirstTimeAndroidProbe);
    }
  }, []);

  // 4. Ao retomar foco (troca PC <-> Celular), reconecta se caiu ou checa revisão SSOT instantaneamente
  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState !== "visible" || !config.ip.trim() || manualDisconnectRef.current) return;
      if (connStatus === 'error') {
        handleTestConnection();
      } else if (connStatus === 'success') {
        fetchBoardStatus();
      }
    };
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("focus", onFocusOrVisible);
    return () => {
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("focus", onFocusOrVisible);
    };
  }, [config.ip, connStatus]);

  const removeAcentos = (str: string) => str ? str.replace(/\[/g, "(").replace(/\]/g, ")").normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

  const fetchBoardStatus = async (ipOverride?: string): Promise<BoardTelemetry | null> => {
    const targetIp = (ipOverride ?? config.ip).trim();
    if (!targetIp) return null;
    try {
      const res = await platformHttp.post({
        url: `http://${targetIp}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "status" },
        connectTimeout: 5000,
        readTimeout: 5000
      });
      if (res.status === 200 && res.data && typeof res.data.uptimeSec === "number") {
        const st = res.data as BoardTelemetry;
        setBoardStatus(st);
        if (typeof st.configRev === "number" && st.configRev > 0) {
          if (
            !isPullingConfigRef.current &&
            (!isConfigHydratedRef.current ||
              (lastKnownConfigRevRef.current > 0 && st.configRev !== lastKnownConfigRevRef.current))
          ) {
            const wasHydrated = isConfigHydratedRef.current;
            pullConfigFromBoard(targetIp, true).then((ok) => {
              if (ok && wasHydrated) {
                setTaskLog("🔄 Ajustes atualizados a partir de outro dispositivo!");
                setTimeout(() => setTaskLog(""), 3000);
              }
            });
          } else if (lastKnownConfigRevRef.current === 0) {
            lastKnownConfigRevRef.current = st.configRev;
          }
        }
        return st;
      }
    } catch {}
    return null;
  };

  const handleForceBoardSync = async (target: 'all' | 'weather' | 'news' | 'jw' = 'all'): Promise<BoardTelemetry | null> => {
    if (connStatus !== 'success' || isForcingSync) return null;
    setIsForcingSync(true);
    setTaskLog("Ordenando auto-atualização na placa...");
    try {
      await platformHttp.post({
        url: `http://${config.ip.trim()}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "force_sync", target },
        connectTimeout: 6000,
        readTimeout: 6000
      });
      await new Promise(r => setTimeout(r, 3500));
      let st = await fetchBoardStatus();
      if (target === 'news' && (!st || st.newsAgeSec < 0 || st.newsAgeSec > 15)) {
        await new Promise(r => setTimeout(r, 3000));
        st = await fetchBoardStatus();
      }
      setTaskLog("Auto-atualização concluída pela placa!");
      return st;
    } catch {
      setTaskLog("Falha ao comunicar com a placa.");
      return null;
    } finally {
      setIsForcingSync(false);
      setTimeout(() => setTaskLog(""), 3000);
    }
  };

  const handleForcePushNews = async () => {
    if (connStatus !== 'success' || isPushingNews) return;
    setIsPushingNews(true);
    setNewsSyncMsg("Coletando manchetes e injetando na placa...");
    try {
      let headlines = [...newsPreview];
      if (headlines.length === 0) {
        const directRes = await platformHttp.get({ url: "https://g1.globo.com/rss/g1/" });
        if (directRes.status === 200 && typeof directRes.data === "string") {
          const rawXml: string = directRes.data;
          headlines = Array.from(rawXml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g))
            .slice(0, 3)
            .map((m: RegExpMatchArray) => m[1].replace("<![CDATA[", "").replace("]]>", "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim())
            .filter(Boolean);
          if (headlines.length > 0) setNewsPreview(headlines);
        }
      }

      if (headlines.length === 0) {
        setNewsSyncMsg("Erro: Não foi possível baixar as manchetes.");
        return;
      }

      await platformHttp.post({
        url: `http://${config.ip.trim()}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: {
          mode: "update_news",
          news1: headlines[0] ? "NOTICIA: " + removeAcentos(headlines[0]).toUpperCase() : "",
          news2: headlines[1] ? "NOTICIA: " + removeAcentos(headlines[1]).toUpperCase() : "",
          news3: headlines[2] ? "NOTICIA: " + removeAcentos(headlines[2]).toUpperCase() : "",
          playNow: true
        },
        connectTimeout: 6000,
        readTimeout: 6000
      });

      await fetchBoardStatus();
      setNewsSyncMsg(`✅ ${headlines.length} manchetes gravadas na placa e exibindo agora no letreiro!`);
    } catch (e: any) {
      setNewsSyncMsg(`Erro ao enviar manchetes: ${e?.message || "Falha de rede"}`);
    } finally {
      setIsPushingNews(false);
    }
  };

  useEffect(() => {
    if (connStatus !== 'success') {
      setBoardStatus(null);
      return;
    }
    fetchBoardStatus();
    const timer = setInterval(() => fetchBoardStatus(), 15000);
    return () => clearInterval(timer);
  }, [connStatus]);

  const handleRadarDiscovery = async (silentOnboardingProbeOrEvent?: boolean | React.MouseEvent): Promise<boolean> => {
    const silentProbe = silentOnboardingProbeOrEvent === true;
    if (!hasNativeLanRadar()) {
      if (!silentProbe) {
        setTaskLog("Radar UDP disponível no aplicativo instalado (Android ou Windows).");
        setTimeout(() => setTaskLog(""), 3000);
      }
      return false;
    }
    if (isScanningRadar || isConnectingRef.current) return false;
    setIsScanningRadar(true);
    isConnectingRef.current = true;
    manualDisconnectRef.current = false;
    if (!silentProbe) {
      setConnStatus('testing');
      setTaskLog("Varrendo rede local em busca do letreiro...");
    }
    try {
      const disc = await discoverMatrixOnLan(() => MatrixNative.discoverMatrixIp());
      if (disc.found && disc.ip) {
        setConfig(prev => ({ ...prev, ip: disc.ip }));
        const pingRes = await platformHttp.post({
          url: `http://${disc.ip}/api/message`,
          headers: { "Content-Type": "application/json" },
          data: { mode: "ping" },
          connectTimeout: 5000,
          readTimeout: 5000
        });
        if (pingRes.status === 200) {
          await pullConfigFromBoard(disc.ip, true);
          localStorage.setItem("matrix_onboarding_done", "true");
          if (silentProbe) {
            setShowTutorial(false);
          }
          setConnStatus('success');
          fetchBoardStatus(disc.ip);
          setTaskLog(silentProbe ? `✅ Letreiro existente sincronizado (${disc.ip})!` : `Letreiro localizado (${disc.ip})!`);
          setTimeout(() => setTaskLog(""), 3500);
          return true;
        }
      }
      if (!silentProbe) {
        setConnStatus('error');
        setTaskLog(disc.message || "Letreiro não encontrado nesta rede.");
        setTimeout(() => setTaskLog(""), 3500);
      }
      return false;
    } catch (err) {
      console.warn("[Radar UDP] Falha na busca automática:", err);
      if (!silentProbe) {
        setConnStatus('error');
        setTaskLog("Não foi possível localizar o letreiro na rede.");
        setTimeout(() => setTaskLog(""), 3500);
      }
      return false;
    } finally {
      setIsScanningRadar(false);
      isConnectingRef.current = false;
    }
  };

  const handleTestConnection = async (ipOverride?: string) => {
    const targetIp = (ipOverride ?? config.ip).trim();
    if (!targetIp) {
      if (hasNativeLanRadar()) await handleRadarDiscovery();
      return;
    }
    if (isConnectingRef.current) return;
    isConnectingRef.current = true;
    manualDisconnectRef.current = false;
    setConnStatus('testing'); 
    setTaskLog("Procurando letreiro na rede...");
    try {
      const res = await platformHttp.post({
        url: `http://${targetIp}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "ping" },
        connectTimeout: 4500,
        readTimeout: 4500
      });
      if (res.status === 200) { 
        if (ipOverride && ipOverride.trim() !== config.ip.trim()) {
          setConfig(prev => ({ ...prev, ip: targetIp }));
        }
        await pullConfigFromBoard(targetIp, true);
        setConnStatus('success'); 
        fetchBoardStatus(targetIp);
        setTaskLog("Conectado e sincronizado!");
        setTimeout(() => setTaskLog(""), 3000);
        return;
      }
      setConnStatus('error'); 
      setTaskLog("Dispositivo recusou a conexão.");
    } catch {
      if (hasNativeLanRadar()) {
        try {
          setTaskLog("Buscando novo IP do letreiro na rede...");
          const disc = await discoverMatrixOnLan(() => MatrixNative.discoverMatrixIp());
          if (disc.found && disc.ip && disc.ip !== targetIp) {
            const retry = await platformHttp.post({
              url: `http://${disc.ip}/api/message`,
              headers: { "Content-Type": "application/json" },
              data: { mode: "ping" },
              connectTimeout: 5000,
              readTimeout: 5000
            });
            if (retry.status === 200) {
              setConfig(prev => ({ ...prev, ip: disc.ip }));
              await pullConfigFromBoard(disc.ip, true);
              setConnStatus('success');
              fetchBoardStatus(disc.ip);
              setTaskLog(`Conectado automaticamente (${disc.ip})!`);
              setTimeout(() => setTaskLog(""), 3500);
              return;
            }
          }
        } catch {}
      }
      setConnStatus('error'); 
      setTaskLog("Dispositivo offline ou IP incorreto."); 
    } finally {
      isConnectingRef.current = false;
    }
  };

  useEffect(() => {
    Preferences.get({ key: "matrix_wifi_vault" }).then(({ value }) => {
      if (value) {
        try {
          const parsed = JSON.parse(value);
          setWifiPassVault(prev => ({ ...parsed, ...prev }));
        } catch {}
      }
    }).catch(() => {});
  }, []);

  const rememberLocalWifiPassword = (ssid: string, pass: string) => {
    const cleanSsid = ssid.trim();
    if (!cleanSsid || !pass) return;
    setWifiPassVault(prev => {
      const updated = { ...prev, [cleanSsid]: pass };
      const serialized = JSON.stringify(updated);
      localStorage.setItem("matrix_wifi_vault", serialized);
      Preferences.set({ key: "matrix_wifi_vault", value: serialized }).catch(() => {});
      return updated;
    });
  };

  const handleAddSavedWifi = async () => {
    if (connStatus !== 'success' || isSavingWifi) return;
    const ssid = newWifiSsid.trim();
    if (!ssid) {
      setWifiMgrMsg("Digite o nome da rede Wi-Fi (SSID).");
      return;
    }
    setIsSavingWifi(true);
    setWifiMgrMsg("Gravando rede no Cofre Multi-Wi-Fi da placa...");
    try {
      const res = await platformHttp.post({
        url: `http://${config.ip.trim()}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "add_wifi", ssid, pass: newWifiPass },
        connectTimeout: 6000,
        readTimeout: 6000
      });
      if (res.status === 200) {
        rememberLocalWifiPassword(ssid, newWifiPass);
        setNewWifiSsid("");
        setNewWifiPass("");
        await fetchBoardStatus();
        setWifiMgrMsg(`✅ Rede '${ssid}' memorizada! O letreiro conectará nela automaticamente quando estiver no local.`);
      } else {
        setWifiMgrMsg("Erro: A placa recusou o cadastro da rede.");
      }
    } catch (e: any) {
      setWifiMgrMsg(`Erro ao salvar rede: ${e?.message || "Falha de comunicação"}`);
    } finally {
      setIsSavingWifi(false);
    }
  };

  const handleRemoveSavedWifi = async (ssid: string) => {
    if (connStatus !== 'success') return;
    try {
      await platformHttp.post({
        url: `http://${config.ip.trim()}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "remove_wifi", ssid },
        connectTimeout: 5000,
        readTimeout: 5000
      });
      await fetchBoardStatus();
      setWifiMgrMsg(`Rede '${ssid}' removida da memória da placa.`);
    } catch {
      setWifiMgrMsg("Erro ao remover rede da placa.");
    }
  };

  const handleSyncToMatrix = async () => {
    if (connStatus !== 'success' || manualDisconnectRef.current || !isConfigHydratedRef.current) return;
    const targetIp = config.ip.trim();
    if (!targetIp) return;
    lastSyncedSignatureRef.current = buildBoardConfigSignature(config);
    setTaskLog("Sincronizando configurações...");
    const hasAnyNotifToggle =
      notifBoardConfiguredRef.current ||
      config.notif.enabled ||
      Boolean(config.notif.musicEnabled) ||
      Object.values(config.notif.apps).some(Boolean);
    if (hasAnyNotifToggle) {
      notifBoardConfiguredRef.current = true;
    }
    const payload: any = {
      mode: "config", cycleDuration: config.general.cycleInterval, weatherEnabled: config.weather.enabled, newsEnabled: config.news.enabled, newsInterval: config.news.newsUpdateInterval, apiKey: config.weather.apiKey, lat: config.weather.lat, lon: config.weather.lon, cityName: config.weather.cityNameOnly, showCity: config.weather.showCity, showTemp: config.weather.showTemp, showDesc: config.weather.showDesc, showMinMax: config.weather.showMinMax, clockSlide: config.general.clockSlide, showSeconds: config.general.showSeconds, scrollSpeed: config.general.scrollSpeed, clockIcon: config.general.clockIcon, brightness: config.general.brightness ?? 3, nightModeEnabled: config.general.nightModeEnabled ?? false, nightStartHour: config.general.nightStartHour ?? 22, nightEndHour: config.general.nightEndHour ?? 7, utcOffset: (new Date().getTimezoneOffset()) * -60, greetings: config.greetings, phrasesEnabled: config.phrases.enabled, randomPhrases: config.phrases.randomOrder,
      notifConfigured: hasAnyNotifToggle,
      notifEnabled: config.notif.enabled,
      musicEnabled: config.notif.musicEnabled ?? false,
      notifApps: config.notif.apps,
      news1: newsPreview[0] ? "NOTICIA: " + removeAcentos(newsPreview[0]).toUpperCase() : "",
      news2: newsPreview[1] ? "NOTICIA: " + removeAcentos(newsPreview[1]).toUpperCase() : "",
      news3: newsPreview[2] ? "NOTICIA: " + removeAcentos(newsPreview[2]).toUpperCase() : "",
      jwDailyEnabled: config.jw.dailyEnabled,
      ...(!config.jw.dailyEnabled
        ? { jwDailyDate: 0, jwDailyText: "", jwNextDate: 0, jwNextText: "" }
        : (jwDaily && jwDailyDate === getLocalYmd(new Date())
            ? { jwDailyDate, jwDailyText: jwDaily, jwNextDate, jwNextText: jwNext }
            : {}))
    };

    for (let i = 0; i < 15; i++) {
      payload[`phrase${i + 1}`] = config.phrases.list[i] ? removeAcentos(config.phrases.list[i].text).toUpperCase() : "";
    }

    const postConfigOnce = () => platformHttp.post({
      url: `http://${targetIp}/api/message`,
      headers: { "Content-Type": "application/json" },
      data: payload,
      connectTimeout: 8000,
      readTimeout: 8000
    });

    try { 
      let res;
      try {
        res = await postConfigOnce();
      } catch {
        await new Promise(r => setTimeout(r, 2000));
        res = await postConfigOnce();
      }

      if (res.status === 200) {
        if (typeof res.data?.configRev === "number") {
          lastKnownConfigRevRef.current = res.data.configRev;
        }
        if (isAndroidNative() && config.jw.dailyEnabled && jwDailyDate > 0) {
          await Preferences.set({ key: 'matrix_jw_synced_board_ymd', value: String(jwDailyDate) });
        }
        setTaskLog("Placa sincronizada!");
        setTimeout(() => fetchBoardStatus(targetIp), 2500);
      } else {
        lastSyncedSignatureRef.current = "";
        setConnStatus('error');
        setTaskLog("Letreiro recusou sincronização.");
      }
    } catch {
      lastSyncedSignatureRef.current = "";
      setConnStatus('error');
      setTaskLog("Letreiro offline no momento.");
    } finally { 
      setTimeout(() => setTaskLog(""), 3000);
    }
  };

  const handleSendImmediate = async (text: string) => {
    const targetIp = config.ip.trim();
    if (!targetIp) return;
    try {
      await platformHttp.post({
        url: `http://${targetIp}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "phrase", text: removeAcentos(text).toUpperCase() }
      });
      setTaskLog("🚀 Mensagem enviada ao letreiro!");
      setTimeout(() => setTaskLog(""), 2500);
    } catch (err) {
      console.warn("[Express Msg] Erro ao enviar mensagem imediata:", err);
    }
  };

  const handleSendUrgentFromModal = async () => {
    const clean = urgentText.trim();
    if (!clean) return;
    const targetIp = config.ip.trim();
    if (!targetIp) {
      setTaskLog("⚠️ Conecte ao letreiro antes de enviar um alerta.");
      return;
    }
    try {
      await platformHttp.post({
        url: `http://${targetIp}/api/message`,
        headers: { "Content-Type": "application/json" },
        data: { mode: "phrase", text: removeAcentos(clean).toUpperCase() }
      });
      setUrgentText("");
      setShowUrgentModal(false);
      setTaskLog("⚡ Alerta urgente exibido no painel!");
      setTimeout(() => setTaskLog(""), 3000);
    } catch (err) {
      setTaskLog("❌ Falha ao enviar alerta urgente.");
      console.warn("[Urgent Modal] Falha HTTP:", err);
    }
  };

  const getLocalYmd = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

  const fetchJwByDate = async (d: Date): Promise<{ ymd: number; text: string } | null> => {
    const yyyy = d.getFullYear();
    const mm = d.getMonth() + 1;
    const dd = d.getDate();
    const ymd = getLocalYmd(d);

    const res = await platformHttp.get({ 
      url: `https://wol.jw.org/pt/wol/dt/r5/lp-t/${yyyy}/${mm}/${dd}?_t=${Date.now()}`,
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' } 
    });
    
    let dataObj = res.data;
    try { if (typeof dataObj === 'string') dataObj = JSON.parse(dataObj); } catch {}
    
    let html = "";
    if (dataObj?.items?.[0]?.content) {
      html = dataObj.items[0].content;
    } else if (typeof res.data === 'string') {
      html = res.data;
    }
    if (!html) return null;

    const dateMatch = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const date = dateMatch ? dateMatch[1].replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').trim() : "HOJE";
    const scrpMatch = html.match(/class=["'][^"']*themeScrp[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
    const scrp = scrpMatch ? scrpMatch[1].replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').trim() : "";
    if (!scrp) return null;

    let finalStr = `@JW TEXTO DIARIO: ${removeAcentos(date).toUpperCase()} - ${removeAcentos(scrp).toUpperCase()}`;
    if (finalStr.length > 345) finalStr = finalStr.slice(0, 342) + "...";
    return { ymd, text: finalStr };
  };

  const handleResetWifi = () => {
    setShowResetModal(true); 
  };

  const confirmResetWifi = () => {
    setIsResetting(true);
    setTaskLog("Reiniciando Letreiro...");
    
    setTimeout(async () => {
      try { 
        await platformHttp.post({ url: `http://${config.ip}/api/message`, headers: { "Content-Type": "application/json" }, data: { mode: "reset_wifi" } }); 
        setConnStatus('idle');
      } catch {}
      setIsResetting(false);
      setShowResetModal(false);
    }, 2500);
  };

  const appendUsbLog = (line: string) => {
    if (!line) return;
    const ts = new Date().toLocaleTimeString('pt-BR', { hour12: false });
    setFlashState(prev => ({ ...prev, logs: [...prev.logs.slice(-40), `[${ts}] ${line}`] }));
  };

  const handleCheckUsb = async () => {
    if (isDesktop) {
      setUsbStatus({
        connected: true,
        hasPermission: true,
        chipName: "esptool Auto-COM (Windows)",
        message: "esptool pronto: conecte a placa via USB ao PC (feche o Monitor Serial)."
      });
      return;
    }
    if (!isAndroidNative()) {
      setUsbStatus({ connected: false, hasPermission: false, chipName: "", message: "Gravação USB disponível no aplicativo Android (OTG) ou Windows (esptool)." });
      return;
    }
    try {
      const res = await MatrixNative.checkUsbDevice();
      setUsbStatus({ connected: res.connected, hasPermission: res.hasPermission, chipName: res.chipName, message: res.message });
      appendUsbLog(res.message);
    } catch (e: any) {
      const errMsg = e?.message || String(e);
      setUsbStatus({ connected: false, hasPermission: false, chipName: "", message: `Erro ao consultar USB: ${errMsg}` });
      appendUsbLog(`[ERRO] ${errMsg}`);
    }
  };

  const clearWizTransitionTimer = () => {
    if (wizTransitionTimerRef.current !== null) {
      window.clearTimeout(wizTransitionTimerRef.current);
      wizTransitionTimerRef.current = null;
    }
    setWizAutoTransitionMsg("");
  };

  useEffect(() => {
    return () => clearWizTransitionTimer();
  }, []);

  const goToWizStep = (target: 1 | 2 | 3 | 4) => {
    if (flashState.active) return;
    clearWizTransitionTimer();
    setWizStep(prev => {
      setWizAnim(target > prev ? 'slide-next' : target < prev ? 'slide-prev' : 'tab-anim');
      return target;
    });
  };

  const scheduleWizAutoAdvance = (fromStep: 1 | 2 | 3, toStep: 2 | 3 | 4, msg: string, delayMs = 1800) => {
    if (wizAutoAdvancedRef.current[fromStep]) return;
    wizAutoAdvancedRef.current[fromStep] = true;
    clearWizTransitionTimer();
    setWizAutoTransitionMsg(msg);
    wizTransitionTimerRef.current = window.setTimeout(() => {
      wizTransitionTimerRef.current = null;
      setWizAutoTransitionMsg("");
      setWizAnim('slide-next');
      setWizStep(toStep);
    }, delayMs);
  };

  const handleOpenOnboardingWizard = (modeOrEvent?: 'install' | 'flasher' | React.MouseEvent) => {
    const mode: 'install' | 'flasher' = modeOrEvent === 'flasher' ? 'flasher' : 'install';
    clearWizTransitionTimer();
    wizAutoAdvancedRef.current = {};
    setWizMode(mode);
    setWizStep(isDesktop ? 2 : 1);
    setWizAnim('tab-anim');
    setFlashState({ active: false, progress: 0, statusMsg: "", logs: [], error: "", done: false });
    setUsbDevTaps(0);
    setUsbDevUnlocked(false);
    setFwSource('bundled');
    setUsbBaud(115200);
    setManualBoot(false);
    setWizStep1Done(isDesktop);
    setWizStep2Done(false);
    setWizStep3Done(false);
    setWizDetectedIp("");
    setWizUsbNets([]);
    setWizWifiMsg("");
    setWizShowApFallback(false);
    setWizApConnected(false);
    setWizSelectedSavedOnBoard(false);
    setWizAutoFilledHint("");
    setWizShowPass(false);
    setShowTutorial(true);
    setTimeout(handleCheckUsb, 120);
  };

  const handleOpenUsbModal = () => {
    handleOpenOnboardingWizard('flasher');
  };

  const handleUsbSecretTap = () => {
    if (usbDevUnlocked) return;
    const next = usbDevTaps + 1;
    setUsbDevTaps(next);
    if (next >= 3) {
      setUsbDevUnlocked(true);
      appendUsbLog("[DEV] Opções de desenvolvedor desbloqueadas.");
    }
  };

  const handleRequestUsbPerm = async () => {
    if (!isAndroidNative()) return;
    try {
      const res = await MatrixNative.requestUsbPermission();
      setUsbStatus(prev => ({ ...prev, connected: !!res.chipName, hasPermission: res.granted, chipName: res.chipName || prev.chipName, message: res.message }));
      appendUsbLog(res.message);
    } catch (e: any) {
      appendUsbLog(`[ERRO] Permissão USB: ${e?.message || String(e)}`);
    }
  };

  const handleSelectBinFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      const b64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      const kb = (file.size / 1024).toFixed(1);
      setExternalBin({ name: file.name, sizeKb: kb, base64: b64 });
      appendUsbLog(`[ARQUIVO] Carregado: ${file.name} (${kb} KB)`);
    };
    reader.onerror = () => {
      appendUsbLog("[ERRO] Não foi possível ler o arquivo .bin selecionado.");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleStartUsbFlash = async (): Promise<boolean> => {
    if (flashState.active) return false;
    if (fwSource === 'external' && !externalBin) {
      setFlashState(prev => ({ ...prev, error: "Selecione primeiro um arquivo .bin ou .bin.gz." }));
      return false;
    }

    if (isDesktop) {
      setFlashState({ active: true, progress: 5, statusMsg: "Iniciando esptool nas portas COM do Windows...", logs: [], error: "", done: false });
      try {
        const summary = await flashFirmwareViaDesktop({
          baudRate: usbBaud,
          base64Data: fwSource === 'external' ? externalBin?.base64 : undefined,
          onProgress: (pct, cleanLine) => {
            const ts = new Date().toLocaleTimeString('pt-BR', { hour12: false });
            setFlashState(prev => ({
              ...prev,
              progress: pct,
              statusMsg: cleanLine,
              logs: [...prev.logs.slice(-40), `[${ts}] ${cleanLine}`]
            }));
          }
        });
        setFlashState(prev => ({ ...prev, active: false, progress: 100, done: true, statusMsg: summary }));
        return true;
      } catch (e: any) {
        const errMsg = e?.message || String(e);
        setFlashState(prev => ({ ...prev, active: false, done: false, error: errMsg, statusMsg: "Gravação interrompida." }));
        return false;
      }
    }

    if (!isAndroidNative()) {
      setFlashState(prev => ({ ...prev, error: "Instale o aplicativo no Android ou Windows para gravar via USB." }));
      return false;
    }

    setFlashState({ active: true, progress: 1, statusMsg: "Verificando porta e permissão USB...", logs: [], error: "", done: false });
    let sub: PluginListenerHandle | null = null;

    try {
      const status = await MatrixNative.checkUsbDevice();
      setUsbStatus({ connected: status.connected, hasPermission: status.hasPermission, chipName: status.chipName, message: status.message });
      if (!status.connected) {
        throw new Error(status.message);
      }

      if (!status.hasPermission) {
        setFlashState(prev => ({ ...prev, statusMsg: "Confirme a permissão USB na janela do Android..." }));
        const perm = await MatrixNative.requestUsbPermission();
        setUsbStatus(prev => ({ ...prev, hasPermission: perm.granted, chipName: perm.chipName || prev.chipName, message: perm.message }));
        if (!perm.granted) {
          throw new Error(perm.message);
        }
      }

      sub = await MatrixNative.addListener('usbFlashProgress', (ev) => {
        setFlashState(prev => ({
          ...prev,
          progress: ev.progress,
          statusMsg: ev.message,
          logs: ev.detail ? [...prev.logs.slice(-40), `[${new Date().toLocaleTimeString('pt-BR', { hour12: false })}] ${ev.detail}`] : prev.logs
        }));
      });

      const res = await MatrixNative.startUsbFlash({
        source: fwSource,
        base64Data: fwSource === 'external' ? externalBin?.base64 : "",
        baudRate: usbBaud,
        manualBoot
      });

      setFlashState(prev => ({
        ...prev,
        active: false,
        progress: 100,
        done: true,
        statusMsg: res.summary
      }));
      return true;
    } catch (e: any) {
      const errMsg = e?.message || String(e);
      setFlashState(prev => ({
        ...prev,
        active: false,
        done: false,
        error: errMsg,
        statusMsg: "Gravação interrompida."
      }));
      return false;
    } finally {
      if (sub) {
        try { await sub.remove(); } catch {}
      }
    }
  };

  // Monitora continuamente a porta USB OTG enquanto o assistente estiver aberto no Android
  useEffect(() => {
    if (!showTutorial || !isAndroidNative()) return;
    const pollUsb = async () => {
      if (flashState.active || wizWifiBusy !== 'idle') return;
      try {
        const res = await MatrixNative.checkUsbDevice();
        setUsbStatus({ connected: res.connected, hasPermission: res.hasPermission, chipName: res.chipName, message: res.message });
      } catch {}
    };
    pollUsb();
    const id = setInterval(pollUsb, 1400);
    return () => clearInterval(id);
  }, [showTutorial, flashState.active, wizWifiBusy]);

  // PASSO 1 -> PASSO 2 AUTOMÁTICO: Ao detectar o cabo USB OTG, marca verde e avança em 1.8s
  useEffect(() => {
    if (!showTutorial || wizStep !== 1) return;
    if (usbStatus.connected) {
      setWizStep1Done(true);
      scheduleWizAutoAdvance(1, 2, "✅ Conexão USB confirmada! Avançando para o Passo 2...", 1800);
    }
  }, [showTutorial, wizStep, usbStatus.connected]);

  const handleFinishOnboarding = () => {
    if (flashState.active) return;
    clearWizTransitionTimer();
    if (isAndroidNative()) {
      MatrixNative.disconnectMatrixAp().catch(() => {});
    }
    setWizApConnected(false);
    localStorage.setItem("matrix_onboarding_done", "true");
    setShowTutorial(false);
  };

  const handleSelectWizardNetwork = (net: ScannedWifiNetwork) => {
    setWizWifiSsid(net.ssid);
    setWizSelectedSavedOnBoard(Boolean(net.savedOnBoard));
    const savedLocalPass = wifiPassVault[net.ssid];
    if (savedLocalPass) {
      setWizWifiPass(savedLocalPass);
      setWizAutoFilledHint("🔑 Senha preenchida automaticamente de conexões anteriores.");
    } else if (net.savedOnBoard) {
      setWizWifiPass("");
      setWizAutoFilledHint("🔑 Rede já memorizada no letreiro (pode conectar sem redigitar a senha).");
    } else if (net.secure === false) {
      setWizWifiPass("");
      setWizAutoFilledHint("🔓 Rede Wi-Fi aberta (sem senha).");
    } else {
      setWizWifiPass("");
      setWizAutoFilledHint("");
    }
  };

  const applyScannedWizardNetworks = (nets: ScannedWifiNetwork[]) => {
    setWizUsbNets(nets);
    if (nets.length === 0) return;
    const preferred = nets.find(n => Boolean(wifiPassVault[n.ssid]) || Boolean(n.savedOnBoard)) || nets[0];
    handleSelectWizardNetwork(preferred);
  };

  // Verifica silenciosamente via interface Wi-Fi/LAN se o letreiro já subiu na rede local
  const checkWizardLanSilently = async (manualClick = false): Promise<boolean> => {
    if (!hasNativeLanRadar()) return false;
    if (wizWifiBusy !== 'idle' || wizApConnected) return false;

    if (manualClick) {
      setWizWifiBusy('checking');
      setWizWifiMsg("🔍 Procurando o letreiro na sua rede local...");
    }
    try {
      const savedIp = (wizDetectedIp || config.ip).trim();
      if (savedIp && !savedIp.startsWith("192.168.4.")) {
        let lanOk = false;
        if (isAndroidNative()) {
          const lanCheck = await MatrixNative.verifyLanBoard({ ip: savedIp });
          lanOk = lanCheck.ok;
        } else {
          const pingRes = await platformHttp.post({
            url: `http://${savedIp}/api/message`,
            data: { mode: "ping" },
            connectTimeout: 2800,
            readTimeout: 2800
          });
          lanOk = pingRes.status === 200;
        }
        if (lanOk) {
          setConfig(prev => ({ ...prev, ip: savedIp }));
          setWizDetectedIp(savedIp);
          setWizStep3Done(true);
          setWizWifiMsg(`✅ Letreiro detectado online na rede (IP ${savedIp})!`);
          scheduleWizAutoAdvance(3, 4, `✅ Letreiro conectado (${savedIp})! Avançando para 100%...`, 1700);
          return true;
        }
      }

      const disc = await discoverMatrixOnLan(() => MatrixNative.discoverMatrixIp());
      if (disc.found && disc.ip) {
        setConfig(prev => ({ ...prev, ip: disc.ip }));
        setWizDetectedIp(disc.ip);
        setWizStep3Done(true);
        setWizWifiMsg(`✅ Letreiro localizado automaticamente no Wi-Fi (IP ${disc.ip})!`);
        scheduleWizAutoAdvance(3, 4, `✅ Wi-Fi confirmado (${disc.ip})! Avançando para 100%...`, 1700);
        return true;
      }

      // Caso o usuário tenha conectado manualmente no Painel_Matrix pelos ajustes do Android, puxa as redes automaticamente!
      if (disc.onMatrixAp) {
        setTimeout(() => handleWizardConnectAp(), 100);
        return false;
      }

      if (manualClick) {
        setWizWifiMsg("Ainda não detectado no Wi-Fi local. Se o letreiro estiver exibindo 'Painel_Matrix', toque no botão principal acima.");
      }
      return false;
    } catch {
      if (manualClick) {
        setWizWifiMsg("Não foi possível verificar a rede agora.");
      }
      return false;
    } finally {
      if (manualClick) {
        setWizWifiBusy('idle');
      }
    }
  };

  // Conecta na rede 'Painel_Matrix' direto dentro do Card 3 (sem sair do app) e lista as redes 2.4 GHz
  const handleWizardConnectAp = async () => {
    if (!isAndroidNative()) {
      setWizWifiMsg("Conexão direta ao Painel_Matrix disponível no aplicativo Android (ou conecte pelo Wi-Fi do Windows em 192.168.4.1).");
      return;
    }
    if (wizWifiBusy !== 'idle') return;

    setWizWifiBusy('ap_connecting');
    setWizWifiMsg("Solicitando conexão com 'Painel_Matrix'... Confirme em 'Conectar' na janela do Android.");
    try {
      const res = await MatrixNative.connectToMatrixAp();
      if (res.connected) {
        setWizApConnected(true);
        const nets = res.networks || [];
        applyScannedWizardNetworks(nets);
        setWizWifiMsg(nets.length > 0
          ? `✅ Conectado ao letreiro! Encontradas ${nets.length} redes 2.4 GHz:`
          : "✅ Conectado ao letreiro! Digite o nome e a senha do seu Wi-Fi 2.4 GHz:");
      } else {
        setWizApConnected(false);
        if (res.legacyManualRequired) setWizShowApFallback(true);
        setWizWifiMsg(`⚠️ ${res.message || "Não foi possível conectar ao Painel_Matrix."}`);
      }
    } catch (e: any) {
      setWizApConnected(false);
      setWizWifiMsg(`⚠️ ${e?.message || "Erro ao conectar ao Painel_Matrix."}`);
    } finally {
      setWizWifiBusy('idle');
    }
  };

  const handleWizardRescanAp = async () => {
    if (!isAndroidNative() || wizWifiBusy !== 'idle') return;
    setWizWifiBusy('scanning');
    setWizWifiMsg("Atualizando lista de redes Wi-Fi 2.4 GHz...");
    try {
      const scan = await MatrixNative.apScanWifi();
      const nets = scan.networks || [];
      applyScannedWizardNetworks(nets);
      setWizWifiMsg(nets.length > 0
        ? `Lista atualizada (${nets.length} redes encontradas):`
        : "Nenhuma rede 2.4 GHz listada. Digite o nome manualmente abaixo:");
    } catch (e: any) {
      setWizApConnected(false);
      setWizWifiMsg(`⚠️ ${e?.message || "Conexão com Painel_Matrix perdida. Toque em Conectar ao Letreiro novamente."}`);
    } finally {
      setWizWifiBusy('idle');
    }
  };

  const handleWizardApConfigureWifi = async () => {
    const ssid = wizWifiSsid.trim();
    if (!ssid) {
      setWizWifiMsg("Selecione ou digite o nome da rede Wi-Fi (2.4 GHz).");
      return;
    }
    if (wizWifiBusy !== 'idle') return;

    const useBoardSaved = wizSelectedSavedOnBoard && wizWifiPass.length === 0;
    setWizWifiBusy('connecting');
    setWizWifiMsg(`Autenticando o letreiro em '${ssid}' e retornando ao seu Wi-Fi...`);
    try {
      const res = await MatrixNative.apConfigureWifi({ ssid, pass: wizWifiPass, useSaved: useBoardSaved });
      if (res.connected && res.ip) {
        if (wizWifiPass.length > 0) {
          rememberLocalWifiPassword(ssid, wizWifiPass);
        }
        setWizApConnected(false);
        setConfig(prev => ({ ...prev, ip: res.ip }));
        setWizDetectedIp(res.ip);
        setWizStep3Done(true);
        if (res.lanVerified) {
          setConnStatus('success');
          fetchBoardStatus(res.ip);
        }
        setWizWifiMsg(`✅ Letreiro conectado em '${res.ssid || ssid}'! IP: ${res.ip}`);
        scheduleWizAutoAdvance(3, 4, `✅ Wi-Fi '${res.ssid || ssid}' validado (${res.ip})! Finalizando 100%...`, 1800);
      } else {
        setWizWifiMsg(`⚠️ ${res.msg || "Não conectou. Confira a senha e se a rede é 2.4 GHz."}`);
      }
    } catch (e: any) {
      setWizWifiMsg(`⚠️ ${e?.message || "Falha ao enviar credenciais ao letreiro."}`);
    } finally {
      setWizWifiBusy('idle');
    }
  };

  // PASSO 3: Monitoramento contínuo em segundo plano (detecta sozinho se o letreiro já subiu no Wi-Fi ou se voltou dos ajustes)
  useEffect(() => {
    if (!showTutorial || wizStep !== 3) return;
    if (wizStep3Done) {
      scheduleWizAutoAdvance(3, 4, "✅ Wi-Fi verificado! Avançando para o passo final...", 1600);
      return;
    }
    checkWizardLanSilently(false);
    const pollId = window.setInterval(() => {
      checkWizardLanSilently(false);
    }, 3500);
    const onResumeCheck = () => {
      if (document.visibilityState === "visible") checkWizardLanSilently(false);
    };
    document.addEventListener("visibilitychange", onResumeCheck);
    return () => {
      window.clearInterval(pollId);
      document.removeEventListener("visibilitychange", onResumeCheck);
    };
  }, [showTutorial, wizStep, wizStep3Done, wizApConnected, wizWifiBusy]);

  // PASSO 4: Validação final blindada contra 5G (TRANSPORT_WIFI + Sincronização SSOT)
  useEffect(() => {
    if (!showTutorial || wizStep !== 4) return;
    if (isAndroidNative()) {
      MatrixNative.disconnectMatrixAp().catch(() => {});
    }
    if (connStatus === 'success') {
      localStorage.setItem("matrix_onboarding_done", "true");
      return;
    }
    const runFinalCheck = async () => {
      if (isConnectingRef.current || isScanningRadar) return;
      const candidateIp = (wizDetectedIp || config.ip).trim();
      if (candidateIp && isAndroidNative()) {
        try {
          const v = await MatrixNative.verifyLanBoard({ ip: candidateIp });
          if (v.ok) {
            setConfig(prev => ({ ...prev, ip: candidateIp }));
            await pullConfigFromBoard(candidateIp, true);
            setConnStatus('success');
            fetchBoardStatus(candidateIp);
            localStorage.setItem("matrix_onboarding_done", "true");
            return;
          }
        } catch {}
      }
      if (candidateIp) {
        handleTestConnection(candidateIp);
      } else if (hasNativeLanRadar()) {
        handleRadarDiscovery();
      }
    };
    runFinalCheck();
    const retryId = window.setInterval(runFinalCheck, 4000);
    return () => window.clearInterval(retryId);
  }, [showTutorial, wizStep, connStatus, wizDetectedIp]);

  const handleWizardFlash = async () => {
    if (!usbDevUnlocked) {
      setFwSource('bundled');
      setUsbBaud(115200);
      setManualBoot(false);
    }
    setWizStep2Done(false);
    setWizStep3Done(false);
    setWizApConnected(false);
    setWizDetectedIp("");
    delete wizAutoAdvancedRef.current[2];
    delete wizAutoAdvancedRef.current[3];
    if (connStatus === 'success') {
      setConnStatus('idle');
    }

    const ok = await handleStartUsbFlash();
    if (ok) {
      setWizStep1Done(true);
      setWizStep2Done(true);
      scheduleWizAutoAdvance(2, 3, "✅ Código instalado com sucesso! Avançando para o Wi-Fi...", 2000);
    }
  };

  const isNewerVersion = (remoteVer: string, localVer: string) => {
    const cleanR = remoteVer.replace(/^v/i, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
    const cleanL = localVer.replace(/^v/i, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      const r = cleanR[i] || 0;
      const l = cleanL[i] || 0;
      if (r > l) return true;
      if (r < l) return false;
    }
    return false;
  };

  const checkForUpdates = async (silent: boolean) => {
    if (!silent) {
      setUpdateState(prev => ({ ...prev, show: true, type: 'checking', notes: '' }));
    }
    try {
      desktopOtaRef.current = null;
      if (isDesktop) {
        try {
          const deskUpd = await checkDesktopOtaUpdate();
          if (deskUpd && isNewerVersion(deskUpd.version, APP_VERSION)) {
            desktopOtaRef.current = deskUpd;
            setUpdateState({
              show: true,
              type: 'available',
              version: deskUpd.version,
              notes: deskUpd.notes,
              downloadUrl: '',
              isDirectApk: true,
              progress: 0,
              downloadedMb: '0.0',
              totalMb: '?'
            });
            return;
          }
        } catch (deskErr) {
          console.warn("[Desktop OTA] Fallback para API GitHub Releases:", deskErr);
        }
      }

      const githubApiUrl = "https://api.github.com/repos/danielcunhagit/matrix-hub-mobile/releases/latest";
      const response = await platformHttp.get({
        url: githubApiUrl,
        headers: { 'Accept': 'application/vnd.github+json', 'Cache-Control': 'no-cache' }
      });

      if (response.status === 200 && response.data?.tag_name) {
        const latestVersion = String(response.data.tag_name).replace(/^v/i, '').trim();
        const releaseNotes = response.data.body || 'Nova atualização disponível no GitHub!';
        const assets = Array.isArray(response.data.assets) ? response.data.assets : [];
        const targetAsset = isDesktop
          ? assets.find((a: any) => typeof a?.name === 'string' && (a.name.toLowerCase().endsWith('.exe') || a.name.toLowerCase().endsWith('.msi')))
          : assets.find((a: any) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk'));
        const downloadUrl = targetAsset ? targetAsset.browser_download_url : (response.data.html_url || '');

        if (isNewerVersion(latestVersion, APP_VERSION)) {
          setUpdateState({
            show: true,
            type: 'available',
            version: latestVersion,
            notes: releaseNotes,
            downloadUrl,
            isDirectApk: !isDesktop && Boolean(targetAsset),
            progress: 0,
            downloadedMb: '0.0',
            totalMb: '?'
          });
        } else if (!silent) {
          setUpdateState(prev => ({ ...prev, show: true, type: 'up-to-date', version: APP_VERSION }));
        }
      } else if (!silent) {
        setUpdateState(prev => ({ ...prev, show: true, type: 'up-to-date', version: APP_VERSION }));
      }
    } catch (err: any) {
      if (!silent) {
        setUpdateState(prev => ({
          ...prev,
          show: true,
          type: 'error',
          notes: `Erro ao consultar GitHub Releases: ${err?.message || 'Sem conexão com a internet.'}`
        }));
      }
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => checkForUpdates(true), 3500);
    return () => clearTimeout(timer);
  }, []);

  const handleStartDownload = async () => {
    if (isDesktop && desktopOtaRef.current) {
      setUpdateState(prev => ({ ...prev, type: 'downloading', progress: 1, downloadedMb: '0.0', totalMb: '...' }));
      try {
        await desktopOtaRef.current.downloadAndInstall((pct, dlMb, totMb) => {
          setUpdateState(prev => ({ ...prev, progress: pct, downloadedMb: dlMb, totalMb: totMb }));
        });
        setUpdateState(prev => ({ ...prev, type: 'installing', progress: 100 }));
      } catch (err: any) {
        setUpdateState(prev => ({ ...prev, type: 'error', notes: err?.message || String(err) }));
      }
      return;
    }

    if (!isAndroidNative() || !updateState.isDirectApk) {
      await openExternalLink(updateState.downloadUrl);
      setUpdateState(prev => ({ ...prev, show: false }));
      return;
    }

    setUpdateState(prev => ({ ...prev, type: 'downloading', progress: 1, downloadedMb: '0.0', totalMb: '...' }));
    let sub: PluginListenerHandle | null = null;
    try {
      sub = await MatrixNative.addListener('otaDownloadProgress', (ev) => {
        setUpdateState(prev => ({
          ...prev,
          progress: ev.progress,
          downloadedMb: ev.downloadedMb,
          totalMb: ev.totalMb
        }));
      });

      const res = await MatrixNative.downloadAndInstallApk({ url: updateState.downloadUrl });
      if (res.status === 'permission_required') {
        setUpdateState(prev => ({ ...prev, type: 'permission', progress: 100 }));
      } else {
        setUpdateState(prev => ({ ...prev, type: 'installing', progress: 100 }));
      }
    } catch (err: any) {
      setUpdateState(prev => ({
        ...prev,
        type: 'error',
        notes: err?.message || String(err)
      }));
    } finally {
      if (sub) {
        try { await sub.remove(); } catch {}
      }
    }
  };

  const handleRetryPendingInstall = async () => {
    try {
      const res = await MatrixNative.installDownloadedApk();
      if (res.status === 'installing') {
        setUpdateState(prev => ({ ...prev, type: 'installing' }));
      }
    } catch (err: any) {
      setUpdateState(prev => ({ ...prev, type: 'error', notes: err?.message || String(err) }));
    }
  };

  const handleCitySearch = async (query: string) => {
    setConfig(prev => ({ ...prev, weather: { ...prev.weather, cityQuery: query } }));
    if (query.length < 3) { setCityResults([]); return; }
    if (!config.weather.apiKey) return;
    try {
      const res = await fetch(`https://api.openweathermap.org/geo/1.0/direct?q=${query}&limit=5&appid=${config.weather.apiKey}`);
      setCityResults((await res.json()) || []);
    } catch (err) {}
  };

  const selectCity = (city: any) => {
    setConfig(prev => ({ ...prev, weather: { ...prev.weather, cityQuery: `${city.name}, ${city.country}`, cityNameOnly: city.name.toUpperCase(), lat: city.lat.toString(), lon: city.lon.toString() } }));
    setCityResults([]);
  };

  useEffect(() => {
    const fetchNewsPreview = async () => {
      if (!config.news.enabled) return;
      setNewsError("");
      try {
        const directRes = await platformHttp.get({ url: "https://g1.globo.com/rss/g1/" });
        if (directRes.status === 200 && typeof directRes.data === "string") {
          const rawXml: string = directRes.data;
          const items = Array.from(rawXml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g))
            .slice(0, 3)
            .map((m: RegExpMatchArray) => m[1].replace("<![CDATA[", "").replace("]]>", "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim())
            .filter(Boolean);
          if (items.length > 0) {
            setNewsPreview(items);
            return;
          }
        }
        const fallbackRes = await platformHttp.get({ url: "https://api.rss2json.com/v1/api.json?rss_url=https://g1.globo.com/rss/g1/" });
        if (fallbackRes.status === 200 && fallbackRes.data?.items?.length) {
          setNewsPreview(fallbackRes.data.items.slice(0, 3).map((i: any) => i.title));
        } else {
          setNewsError("Não foi possível carregar o preview do G1 agora.");
        }
      } catch (err: any) {
        setNewsError(`Falha ao buscar RSS do G1: ${err?.message || "Erro de rede"}`);
      }
    };
    
    fetchNewsPreview(); 
    const onNewsResume = () => {
      if (document.visibilityState === "visible") fetchNewsPreview();
    };
    document.addEventListener("visibilitychange", onNewsResume);
    window.addEventListener("focus", onNewsResume);
    const interval = setInterval(fetchNewsPreview, 300000); 
    return () => {
      document.removeEventListener("visibilitychange", onNewsResume);
      window.removeEventListener("focus", onNewsResume);
      clearInterval(interval);
    };
  }, [config.news.enabled]);

  // --- SCRAPER DE FUNDO: TEXTO DIÁRIO JW (HOJE + AMANHÃ) ---
  useEffect(() => {
    if (!config.jw.dailyEnabled) return;
    const fetchDailyText = async () => {
      try {
        const today = new Date();
        const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
        const [todayRes, nextRes] = await Promise.all([fetchJwByDate(today), fetchJwByDate(tomorrow).catch(() => null)]);

        if (todayRes) {
          setJwDaily(todayRes.text);
          setJwDailyDate(todayRes.ymd);
          setJwLog("");
        }
        if (nextRes) {
          setJwNext(nextRes.text);
          setJwNextDate(nextRes.ymd);
        }
      } catch (err: any) {
        setJwLog(`Aviso ao atualizar Texto Diário: ${err?.message || "Sem internet"}`);
      }
    };
    fetchDailyText();
    
    const onAppResume = () => {
      if (document.visibilityState === "visible") fetchDailyText();
    };
    document.addEventListener("visibilitychange", onAppResume);
    window.addEventListener("focus", onAppResume);
    const interval = setInterval(fetchDailyText, 1800000); // Checa virada de dia a cada 30 min
    return () => {
      document.removeEventListener("visibilitychange", onAppResume);
      window.removeEventListener("focus", onAppResume);
      clearInterval(interval);
    };
  }, [config.jw.dailyEnabled]);

  const Toggle = ({ label, checked, onChange }: any) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', backgroundColor: t.bgCardInner, borderRadius: '10px', marginBottom: '8px', boxShadow: `0 2px 4px rgba(0,0,0,0.02)` }}>
      <span style={{ fontSize: '14px', color: checked ? t.textMain : t.textMuted, fontWeight: checked ? '600' : '500', transition: '0.3s' }}>{label}</span>
      <div onClick={() => onChange(!checked)} style={{ width: '48px', height: '26px', backgroundColor: checked ? t.toggleOnBg : t.toggleOffBg, borderRadius: '24px', position: 'relative', cursor: 'pointer', transition: "background-color 0.4s ease" }}>
        <div style={{ width: '20px', height: '20px', backgroundColor: t.toggleKnob, borderRadius: '50%', position: 'absolute', top: '3px', left: '3px', transform: checked ? 'translateX(22px)' : 'translateX(0)', transition: 'transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)', boxShadow: '0 2px 5px rgba(0,0,0,0.2)' }} />
      </div>
    </div>
  );

  const ThemeBtn = ({ icon: Icon, val, label }: any) => (
    <button onClick={() => setThemePref(val)} style={{ flex: 1, padding: "10px", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", border: `1px solid ${themePref === val ? t.accent : t.borderInput}`, backgroundColor: themePref === val ? `${t.accent}15` : t.bgCardInner, color: themePref === val ? t.accent : t.textMuted, borderRadius: "10px", fontWeight: "600", transition: "all 0.2s" }}>
      <Icon size={18} /> <span style={{ fontSize: "11px" }}>{label}</span>
    </button>
  );

  const SegmentedOption = ({ label1, label2, isFirstSelected, onChange }: any) => (
    <div style={{ display: 'flex', backgroundColor: t.bgCardInner, borderRadius: '8px', padding: '4px', border: `1px solid ${t.borderInput}` }}>
      <button onClick={() => onChange(true)} style={{ flex: 1, padding: '10px', borderRadius: '6px', border: 'none', backgroundColor: isFirstSelected ? t.bgCard : 'transparent', color: isFirstSelected ? t.textMain : t.textMuted, fontSize: '13px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s', boxShadow: isFirstSelected ? '0 2px 5px rgba(0,0,0,0.1)' : 'none' }}>{label1}</button>
      <button onClick={() => onChange(false)} style={{ flex: 1, padding: '10px', borderRadius: '6px', border: 'none', backgroundColor: !isFirstSelected ? t.bgCard : 'transparent', color: !isFirstSelected ? t.textMain : t.textMuted, fontSize: '13px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s', boxShadow: !isFirstSelected ? '0 2px 5px rgba(0,0,0,0.1)' : 'none' }}>{label2}</button>
    </div>
  );

  const TAB_INFO: Record<string, { title: string, subtitle: string }> = {
    weather: { title: "Clima", subtitle: "Informações climáticas em tempo real." },
    news: { title: "Notícias", subtitle: "Exiba as últimas 3 manchetes do portal G1." },
    phrases: { title: "Mensagens", subtitle: "Saudações e playlist de avisos." },
    notifications: { title: "Notificações", subtitle: "Alertas do celular, música ativa e Texto Diário." },
    settings: { title: "Ajustes Visuais", subtitle: "Personalize brilho, relógio, efeitos e conexões." },
    about: { title: "Sobre o Matrix Hub", subtitle: "Orquestrador Executivo IoT" }
  };

  return (
    <>
      <style>{globalStyles}</style>

      {/* TELA DE ABERTURA ANIMADA */}
      {showSplash && (
        <div className="splash-screen" style={{ backgroundColor: t.bgApp }}>
          
          <div className="splash-logo-container">
            
            {/* O texto clonado com a fonte real que vai se materializar e encolher */}
            <h2 className="morph-text" style={{ color: t.accent, textShadow: `0 0 10px ${t.accent}40` }}>
              MATRIX HUB
            </h2>

            {/* Aplicação da classe matrix-word */}
            <div className="matrix-word">
              {['M','A','T','R','I','X'].map((char, charIdx) => (
                <div key={charIdx} className="led-letter">
                  {LED_FONT[char].map((dot, dotIdx) => (
                    <div key={dotIdx} className="led-dot" style={{ backgroundColor: dot ? t.accent : 'transparent', opacity: 0, animation: dot ? `ledPowerUp ${0.5 + ((charIdx * 17 + dotIdx * 23) % 15) / 10}s forwards` : 'none' }} />
                  ))}
                </div>
              ))}
            </div>
            {/* Aplicação da classe hub-word */}
            <div className="hub-word">
              {['H','U','B'].map((char, charIdx) => (
                <div key={charIdx} className="led-letter">
                  {LED_FONT[char].map((dot, dotIdx) => (
                    <div key={dotIdx} className="led-dot" style={{ backgroundColor: dot ? t.accent : 'transparent', opacity: 0, animation: dot ? `ledPowerUp ${0.5 + ((charIdx * 11 + dotIdx * 19) % 15) / 10}s forwards` : 'none' }} />
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: "40px", fontSize: "12px", color: t.textMuted, fontWeight: "bold", opacity: 0, animation: "fadeSlideUp 0.5s 2s forwards, fadeOutSplash 0.3s ease 2.5s forwards" }}>
            Iniciando Orquestrador...
          </div>
          
        </div>
      )}

      <div style={{ display: "flex", flexDirection: isDesktop ? "row" : "column", height: "100vh", backgroundColor: t.bgApp, color: t.textMain }}>
        {isDesktop ? (
          /* SIDEBAR LATERAL EXECUTIVA (WINDOWS DESKTOP) */
          <aside style={{ width: "268px", flexShrink: 0, backgroundColor: t.bgHeader, borderRight: `1px solid ${t.border}`, display: "flex", flexDirection: "column", zIndex: 15 }}>
            <div style={{ padding: "24px 20px 18px 20px", borderBottom: `1px solid ${t.border}`, display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
              <h2
                onClick={() => setShowSplash(true)}
                style={{ margin: 0, fontSize: "22px", color: t.accent, fontWeight: "800", letterSpacing: "-0.5px", textShadow: `0 0 10px ${t.accent}40`, cursor: "pointer" }}
              >
                MATRIX HUB
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: connStatus === 'success' ? t.success : t.textMuted, fontWeight: "700", backgroundColor: `${connStatus === 'success' ? t.success : t.textMuted}15`, padding: "5px 12px", borderRadius: "20px" }}>
                <Wifi size={13} />
                <span>{connStatus === 'success' ? `Online (${config.ip})` : connStatus === 'testing' ? "Conectando..." : "Offline"}</span>
              </div>
            </div>

            <div className="no-scrollbar" style={{ flex: 1, padding: "14px 12px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "5px" }}>
              <div style={{ fontSize: "10px", fontWeight: "800", color: t.textMuted, padding: "4px 10px 6px 10px", letterSpacing: "0.6px" }}>
                PAINÉIS DO LETREIRO
              </div>
              {[
                { id: "weather", icon: CloudSun, label: "Clima", activeDot: config.weather.enabled },
                { id: "news", icon: Newspaper, label: "Notícias", activeDot: config.news.enabled },
                { id: "phrases", icon: MessageSquare, label: "Mensagens", activeDot: config.phrases.enabled || config.greetings.bomDia.enabled || config.greetings.boaTarde.enabled || config.greetings.boaNoite.enabled },
                { id: "notifications", icon: Bell, label: "Avisos & Texto Diário", activeDot: config.jw.dailyEnabled || config.notif.enabled || Boolean(config.notif.musicEnabled) },
                { id: "settings", icon: Settings, label: "Ajustes Visuais", activeDot: false },
                { id: "about", icon: Info, label: "Sobre o Sistema", activeDot: false }
              ].map(tab => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    style={{ display: "flex", alignItems: "center", gap: "11px", padding: "11px 13px", borderRadius: "10px", border: `1px solid ${selected ? `${t.accent}45` : "transparent"}`, backgroundColor: selected ? `${t.accent}16` : "transparent", color: selected ? t.accent : t.textSub, fontWeight: selected ? "800" : "600", fontSize: "13px", textAlign: "left" }}
                  >
                    <tab.icon size={18} strokeWidth={selected ? 2.4 : 2} />
                    <span style={{ flex: 1 }}>{tab.label}</span>
                    {tab.activeDot && <span style={{ width: "7px", height: "7px", borderRadius: "50%", backgroundColor: t.toggleOnBg }} />}
                  </button>
                );
              })}

              <button
                onClick={() => setShowUrgentModal(true)}
                style={{ marginTop: "10px", padding: "11px 13px", borderRadius: "10px", border: `1px dashed ${t.accent}70`, backgroundColor: `${t.accent}10`, color: t.accent, fontWeight: "800", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
              >
                <Send size={14} /> Alerta Urgente (Bandeja)
              </button>
            </div>

            <div style={{ padding: "16px 14px", borderTop: `1px solid ${t.border}`, backgroundColor: t.bgCardInner }}>
              <label style={{ display: "block", fontSize: "10px", color: t.textMuted, fontWeight: "800", marginBottom: "7px", letterSpacing: "0.5px" }}>
                CONEXÃO COM A PLACA
              </label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="text"
                  value={config.ip}
                  disabled={connStatus === 'success' || connStatus === 'testing'}
                  onChange={e => { manualDisconnectRef.current = false; setConfig({ ...config, ip: e.target.value }); setConnStatus('idle'); }}
                  placeholder="IP ou Radar →"
                  style={{ flex: 1, minWidth: 0, padding: "10px 11px", borderRadius: "9px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCard, color: t.textMain, fontSize: "13px", fontWeight: "600", outline: "none", opacity: connStatus === 'success' ? 0.65 : 1 }}
                />
                {connStatus !== 'success' && (
                  <button
                    disabled={connStatus === 'testing' || isScanningRadar}
                    onClick={handleRadarDiscovery}
                    title="Localizar letreiro via Radar UDP (porta 8888)"
                    style={{ padding: "0 11px", backgroundColor: t.bgCard, color: t.accent, border: `1px solid ${t.accent}60`, borderRadius: "9px", display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    <RadarIcon size={17} spinning={isScanningRadar} />
                  </button>
                )}
                <button
                  onClick={() => {
                    if (connStatus === 'testing') return;
                    if (connStatus === 'success') {
                      manualDisconnectRef.current = true;
                      setConnStatus('idle');
                      setTaskLog("Desconectado manualmente.");
                      setTimeout(() => setTaskLog(""), 3000);
                    } else {
                      manualDisconnectRef.current = false;
                      handleTestConnection();
                    }
                  }}
                  style={{ padding: "0 13px", backgroundColor: connStatus === 'success' ? t.success : t.accent, color: "#fff", border: "none", borderRadius: "9px" }}
                >
                  {connStatus === 'testing' ? <RefreshCw size={17} className="animate-spin" /> : connStatus === 'success' ? <Plug size={17} /> : <Wifi size={17} />}
                </button>
              </div>
              <div style={{ minHeight: "16px", marginTop: "8px", textAlign: "center", fontSize: "11px", fontWeight: "700", color: t.accent }}>
                {taskLog}
              </div>
            </div>

            <div style={{ padding: "9px", textAlign: "center", fontSize: "10.5px", color: t.textMuted, borderTop: `1px solid ${t.border}`, fontWeight: "800", letterSpacing: "0.8px" }}>
              VERSÃO {APP_VERSION} • WINDOWS
            </div>
          </aside>
        ) : (
          /* HEADER MODERNO (ANDROID MOBILE) */
          <div style={{ paddingTop: "env(safe-area-inset-top)", backgroundColor: t.bgHeader, zIndex: 10, boxShadow: `0 4px 20px rgba(0,0,0,0.05)`, paddingBottom: "15px", position: "relative" }}>
            <div style={{ padding: "20px 20px 0 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <button 
                onClick={() => handleTabChange("about")} 
                style={{ width: isScrolled ? "32px" : "70px", height: "32px", display: "flex", alignItems: "center", justifyContent: "flex-start", background: "transparent", border: "none", color: activeTab === "about" ? t.accent : t.textMuted, transition: "all 0.3s ease", padding: 0 }}
              >
                <Info size={22} style={{ minWidth: "22px" }} />
              </button>
              
              <div onClick={() => setShowSplash(true)} style={{ position: "relative", height: "30px", display: "flex", justifyContent: "center", alignItems: "center", flex: 1, cursor: "pointer", overflow: "hidden" }}>
                <h2 style={{ position: "absolute", margin: 0, fontSize: "22px", color: t.accent, fontWeight: "800", letterSpacing: "-0.5px", textShadow: `0 0 10px ${t.accent}40`, opacity: isScrolled ? 0 : 1, transform: isScrolled ? "translateY(-25px)" : "translateY(0)", transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)" }}>
                  MATRIX HUB
                </h2>
                <h2 style={{ position: "absolute", margin: 0, fontSize: "18px", color: t.accent, fontWeight: "800", textTransform: "uppercase", letterSpacing: "1px", textShadow: `0 0 10px ${t.accent}40`, opacity: isScrolled ? 1 : 0, transform: isScrolled ? "translateY(0)" : "translateY(25px)", transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)" }}>
                  {TAB_INFO[activeTab].title}
                </h2>
              </div>
              
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: connStatus === 'success' ? t.success : t.textMuted, fontWeight: "700", backgroundColor: `${connStatus === 'success' ? t.success : t.textMuted}15`, padding: "6px", borderRadius: "20px", width: isScrolled ? "32px" : "70px", justifyContent: "center", transition: "all 0.3s ease", overflow: "hidden" }}>
                <Wifi size={14} style={{ minWidth: "14px" }} /> 
                <span style={{ display: isScrolled ? "none" : "block", whiteSpace: "nowrap" }}>
                  {connStatus === 'success' ? "Online" : "Offline"}
                </span>
              </div>
            </div>

            <div style={{ padding: "15px 20px 0 20px", display: "flex", gap: "8px" }}>
              <input 
                type="text" 
                value={config.ip} 
                disabled={connStatus === 'success' || connStatus === 'testing'}
                onChange={e => { manualDisconnectRef.current = false; setConfig({...config, ip: e.target.value}); setConnStatus('idle'); }} 
                placeholder="IP ou Radar Automático →" 
                style={{ flex: 1, minWidth: 0, padding: "14px 14px", borderRadius: "12px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "14.5px", fontWeight: "600", outline: "none", opacity: connStatus === 'success' ? 0.6 : 1 }} 
              />
              {connStatus !== 'success' && (
                <button
                  disabled={connStatus === 'testing' || isScanningRadar}
                  onClick={handleRadarDiscovery}
                  title="Localizar letreiro automaticamente na rede Wi-Fi"
                  style={{ padding: "0 14px", backgroundColor: t.bgCardInner, color: t.accent, border: `1px solid ${t.accent}60`, borderRadius: "12px", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <RadarIcon size={19} spinning={isScanningRadar} />
                </button>
              )}
              <button 
                onClick={() => {
                  if (connStatus === 'testing') return;
                  if (connStatus === 'success') {
                    manualDisconnectRef.current = true;
                    setConnStatus('idle');
                    setTaskLog("Desconectado manualmente.");
                    setTimeout(() => setTaskLog(""), 3000);
                  } else {
                    manualDisconnectRef.current = false;
                    handleTestConnection();
                  }
                }} 
                style={{ padding: "0 18px", backgroundColor: connStatus === 'success' ? t.success : t.accent, color: "#fff", border: "none", borderRadius: "12px", boxShadow: `0 4px 15px ${connStatus === 'success' ? t.success : t.accent}40` }} 
              >
                {connStatus === 'testing' ? <RefreshCw size={20} className="animate-spin" /> : connStatus === 'success' ? <Plug size={20} /> : <Wifi size={20} />}
              </button>
            </div>

            <div style={{ display: "flex", justifyContent: "center", padding: "10px 24px 0 24px", fontSize: "11px", fontWeight: "600", minHeight: "15px" }}>
              {taskLog && <span style={{ color: t.accent, animation: "fadeSlideUp 0.3s ease" }}>{taskLog}</span>}
            </div>
          </div>
        )}

        {/* ÁREA COM ROLAGEM E GESTOS DE SWIPE */}
        <div ref={scrollContainerRef}
             className="no-scrollbar" 
             onScroll={(e) => setIsScrolled((e.target as HTMLDivElement).scrollTop > (isDesktop ? 16 : 45))}
             onTouchStart={isDesktop ? undefined : onTouchStartEvent}
             onTouchMove={isDesktop ? undefined : onTouchMoveEvent}
             onTouchEnd={isDesktop ? undefined : onTouchEndEvent}
             style={{ flex: 1, overflowX: "hidden", overflowY: "auto", padding: isDesktop ? "0 max(36px, calc((100% - 760px) / 2)) 44px" : "20px", paddingBottom: isDesktop ? "44px" : "100px", position: "relative", display: "flex", flexDirection: "column" }}>
          
          {isDesktop ? (
            <div style={{ position: "sticky", top: 0, zIndex: 25, backgroundColor: isScrolled ? `${t.bgHeader}F5` : t.bgApp, backdropFilter: isScrolled ? "blur(12px)" : "none", margin: "0 -16px 22px -16px", padding: isScrolled ? "13px 24px" : "28px 24px 16px 24px", borderRadius: isScrolled ? "0 0 16px 16px" : "0px", borderBottom: isScrolled ? `1px solid ${t.border}` : "1px solid transparent", boxShadow: isScrolled ? "0 6px 20px rgba(0,0,0,0.07)" : "none", transition: "background-color 0.25s ease, padding 0.25s ease, box-shadow 0.25s ease", textAlign: "center", flexShrink: 0 }}>
              <h1
                onClick={handleDiagSecretTap}
                style={{ fontSize: isScrolled ? "20px" : "26px", margin: isScrolled ? "0 0 3px 0" : "0 0 8px 0", color: isScrolled ? t.accent : t.textMain, fontWeight: "800", transition: "all 0.25s ease", userSelect: "none", cursor: activeTab === "notifications" ? "pointer" : "default" }}
              >
                {TAB_INFO[activeTab].title}
              </h1>
              <p style={{ color: t.textSub, fontSize: isScrolled ? "12px" : "13px", margin: 0, fontWeight: isScrolled ? "600" : "400", transition: "all 0.25s ease" }}>
                {TAB_INFO[activeTab].subtitle}
              </p>
            </div>
          ) : (
            <>
              <div style={{ textAlign: "center", flexShrink: 0 }}>
                <h1
                  onClick={handleDiagSecretTap}
                  style={{ fontSize: "26px", margin: "0 0 15px 0", color: t.textMain, fontWeight: "800", opacity: isScrolled ? 0 : 1, transform: isScrolled ? "scale(0.95)" : "scale(1)", transition: "all 0.3s ease", userSelect: "none", cursor: activeTab === "notifications" ? "pointer" : "default" }}
                >
                  {TAB_INFO[activeTab].title}
                </h1>
              </div>
              <div style={{ position: "sticky", top: "-21px", zIndex: 20, backgroundColor: isScrolled ? `${t.bgHeader}F2` : "transparent", backdropFilter: isScrolled ? "blur(10px)" : "none", margin: "-10px -20px 20px -20px", padding: "10px 20px", borderBottom: isScrolled ? `1px solid ${t.border}` : "1px solid transparent", transition: "all 0.3s ease", textAlign: "center" }}>
                <p style={{ color: t.textSub, fontSize: "13px", margin: 0, fontWeight: isScrolled ? "700" : "400", transition: "all 0.3s ease" }}>
                  {TAB_INFO[activeTab].subtitle}
                </p>
              </div>
            </>
          )}

          {activeTab === "weather" && (
            <div className={slideAnim} key="weather">
              <Toggle label="Habilitar Módulo de Clima" checked={config.weather.enabled} onChange={(v:any) => setConfig({...config, weather: {...config.weather, enabled: v}})} />
              
              {config.weather.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginTop: "15px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <label style={{ fontSize: "11px", color: t.textMuted, fontWeight: "700", margin: 0 }}>API KEY OPENWEATHERMAP</label>
                    <button onClick={() => setShowWeatherHelp(true)} style={{ background: "transparent", border: "none", color: t.accent, padding: 0, display: "flex" }}>
                      <HelpCircle size={16} />
                    </button>
                  </div>
                  <input type="text" value={config.weather.apiKey} onChange={e => setConfig({...config, weather: {...config.weather, apiKey: e.target.value}})} style={{ width: "100%", padding: "14px", borderRadius: "10px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, marginBottom: "20px", outline: "none", boxSizing: "border-box" }} />
                  
                  <div style={{ position: "relative", marginBottom: "25px" }}>
                    <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "8px" }}>BUSCAR CIDADE</label>
                    <div style={{ display: 'flex', alignItems: 'center', backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}`, borderRadius: "10px", paddingRight: "14px" }}>
                      <input type="text" value={config.weather.cityQuery} onChange={e => handleCitySearch(e.target.value)} placeholder="Ex: Rio de Janeiro" style={{ width: "100%", padding: "14px", border: "none", backgroundColor: "transparent", color: t.textMain, outline: "none", fontSize: "14px" }} />
                      <MapPin size={18} color={t.textMuted} />
                    </div>
                    {cityResults.length > 0 && (
                      <div className="no-scrollbar" style={{ position: "absolute", top: "75px", left: 0, right: 0, backgroundColor: t.bgHeader, border: `1px solid ${t.border}`, borderRadius: "10px", zIndex: 10, maxHeight: "200px", overflowY: "auto", boxShadow: "0 10px 30px rgba(0,0,0,0.15)" }}>
                        {cityResults.map((city, idx) => (
                          <div key={idx} onClick={() => selectCity(city)} style={{ padding: "14px 16px", borderBottom: `1px solid ${t.border}`, cursor: "pointer", fontSize: "14px" }}>
                            <strong style={{color: t.textMain}}>{city.name}</strong> <span style={{color: t.textSub, fontSize: "12px"}}>{city.country}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  
                  <Toggle label="Nome da Cidade" checked={config.weather.showCity} onChange={(v:any) => setConfig({...config, weather: {...config.weather, showCity: v}})} />
                  <Toggle label="Temperatura Atual" checked={config.weather.showTemp} onChange={(v:any) => setConfig({...config, weather: {...config.weather, showTemp: v}})} />
                  <Toggle label="Mínima e Máxima" checked={config.weather.showMinMax} onChange={(v:any) => setConfig({...config, weather: {...config.weather, showMinMax: v}})} />
                  <Toggle label="Condição Climática" checked={config.weather.showDesc} onChange={(v:any) => setConfig({...config, weather: {...config.weather, showDesc: v}})} />

                  {connStatus === 'success' && boardStatus && (
                    <div style={{ marginTop: "14px", padding: "10px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}`, fontSize: "11px", color: t.textSub, lineHeight: "1.5" }}>
                      <strong style={{ color: t.accent }}>Na memória da placa ({formatAge(boardStatus.weatherAgeSec)}):</strong><br/>
                      {boardStatus.weatherSummary ? formatLedArrows(boardStatus.weatherSummary) : boardStatus.weatherStatus}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "news" && (
            <div className={slideAnim} key="news">
              <Toggle label="Habilitar Manchetes" checked={config.news.enabled} onChange={(v:any) => setConfig({...config, news: {...config.news, enabled: v}})} />
              {config.news.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginTop: "15px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "5px" }}>INTERVALO DE BUSCA (MINUTOS)</label>
                  <input type="range" min="10" max="120" step="5" value={config.news.newsUpdateInterval} onChange={(e) => setConfig({...config, news: {...config.news, newsUpdateInterval: parseInt(e.target.value)}})} />
                  <div style={{ textAlign: "center", fontSize: "15px", color: t.accent, fontWeight: "800", marginBottom: "20px" }}>{config.news.newsUpdateInterval} min</div>

                  {connStatus === 'success' && boardStatus && (
                    <div style={{ marginBottom: "15px", padding: "12px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${boardStatus.newsCount > 0 ? `${t.success}40` : `${t.error}40`}`, fontSize: "11.5px", color: t.textSub, lineHeight: "1.5" }}>
                      <div style={{ fontWeight: "800", color: boardStatus.newsCount > 0 ? t.success : t.error, marginBottom: "4px" }}>
                        {boardStatus.newsCount > 0
                          ? `✅ ${boardStatus.newsCount} manchetes ativas no letreiro`
                          : "⚠️ Placa ainda sem manchetes na memória"}
                      </div>
                      <div>
                        <strong style={{ color: t.textMain }}>Status da placa:</strong> {formatAge(boardStatus.newsAgeSec)} ({boardStatus.newsStatus})
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
                        <button
                          disabled={isForcingSync || isPushingNews}
                          onClick={async () => {
                            setNewsSyncMsg("Solicitando conexão direta da placa ao G1...");
                            const st = await handleForceBoardSync('news');
                            if (st && st.newsStatus.startsWith("OK")) {
                              setNewsSyncMsg(`✅ Conexão direta confirmada! (${st.newsStatus})`);
                            } else {
                              setNewsSyncMsg(`⚠️ Placa reportou: ${st?.newsStatus || "Sem resposta"}. Use o botão abaixo para forçar pelo celular.`);
                            }
                          }}
                          style={{ width: "100%", padding: "11px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "8px", fontWeight: "800", fontSize: "12px", opacity: (isForcingSync || isPushingNews) ? 0.6 : 1 }}
                        >
                          {isForcingSync ? "Placa conectando ao G1..." : "Testar / Forçar Busca Direta pela Placa"}
                        </button>

                        <button
                          disabled={isPushingNews || isForcingSync}
                          onClick={handleForcePushNews}
                          style={{ width: "100%", padding: "11px", backgroundColor: t.bgCard, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontWeight: "700", fontSize: "12px", opacity: (isPushingNews || isForcingSync) ? 0.6 : 1 }}
                        >
                          {isPushingNews ? "Enviando manchetes..." : "Forçar Envio pelo Celular e Exibir Agora"}
                        </button>
                      </div>

                      {newsSyncMsg && (
                        <div style={{ marginTop: "10px", padding: "8px 10px", borderRadius: "8px", backgroundColor: newsSyncMsg.startsWith("✅") ? `${t.success}15` : `${t.accent}15`, color: newsSyncMsg.startsWith("✅") ? t.success : t.accent, fontWeight: "700", fontSize: "11px" }}>
                          {newsSyncMsg}
                        </div>
                      )}
                    </div>
                  )}
                  
                  {newsPreview.length > 0 ? (
                    <div style={{ marginTop: "15px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      <p style={{ fontSize: "11px", color: t.accent, fontWeight: "bold", textTransform: "uppercase", margin: "10px 0 5px 0" }}>Próximas manchetes no letreiro:</p>
                      {newsPreview.map((news, idx) => <div key={idx} style={{ padding: "12px", backgroundColor: t.bgCardInner, borderRadius: "8px", fontSize: "13px", borderLeft: `4px solid ${t.accent}` }}>{news}</div>)}
                    </div>
                  ) : (
                    <div style={{ marginTop: "15px", padding: "12px", textAlign: "center", color: newsError ? t.error : t.textMuted, fontSize: "12px", backgroundColor: t.bgCardInner, borderRadius: "8px" }}>
                      {newsError || "⏳ Sincronizando manchetes do G1..."}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "phrases" && (
            <div className={slideAnim} key="phrases">

              {/* WIDGET: DISPARO RÁPIDO LIMPO E MAIOR */}
              <div style={{ backgroundColor: t.bgCard, padding: "18px", borderRadius: "16px", marginBottom: "20px", border: `2px solid ${t.accent}40`, boxShadow: `0 8px 20px rgba(0,0,0,0.05)` }}>
                 <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 12px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}><Send size={15}/> DISPARO RÁPIDO</h3>
                 <div style={{ display: "flex", gap: "8px" }}>
                    <input type="text" id="expressMsg" placeholder="Enviar alerta urgente agora..." style={{ flex: 1, padding: "16px", borderRadius: "10px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "14px", outline: "none", boxShadow: "inset 0 2px 4px rgba(0,0,0,0.02)" }} />
                    <button onClick={() => {
                        const input = document.getElementById('expressMsg') as HTMLInputElement;
                        if(input.value) { handleSendImmediate(input.value); input.value = ""; }
                      }} 
                      style={{ padding: "0 20px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", boxShadow: `0 4px 10px ${t.accent}40` }}
                    >
                      <Send size={18} />
                    </button>
                 </div>
              </div>

              {/* PLAYLIST CUSTOMIZADA MAIOR E EDITÁVEL */}
              <Toggle label="Ativar Playlist Customizada" checked={config.phrases.enabled} onChange={(v:any) => setConfig({...config, phrases: {...config.phrases, enabled: v}})} />
              {config.phrases.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "15px", borderRadius: "16px", marginTop: "10px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <Toggle label="Sorteio Aleatório" checked={config.phrases.randomOrder} onChange={(v:any) => setConfig({...config, phrases: {...config.phrases, randomOrder: v}})} />
                  
                  <div style={{ display: "flex", gap: "8px", margin: "15px 0" }}>
                    <input type="text" value={newPhrase} onChange={(e) => setNewPhrase(e.target.value)} placeholder="Nova mensagem..." style={{ flex: 1, padding: "16px", borderRadius: "10px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "14px", outline: "none" }} />
                    <button onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} onClick={() => { if(newPhrase.trim() && config.phrases.list.length < 15) { setConfig({ ...config, phrases: { ...config.phrases, list: [...config.phrases.list, { id: Date.now().toString(), text: newPhrase.trim() }] } }); setNewPhrase(""); } }} style={{ padding: "0 18px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px" }}><Plus size={20} /></button>
                  </div>
                  
                  <p style={{ fontSize: "11px", color: t.textMuted, margin: "0 0 10px 0" }}>{config.phrases.list.length}/15 Mensagens Gravadas</p>
                  
                  {config.phrases.list.map((phrase, idx) => (
                    <div key={phrase.id} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px", backgroundColor: t.bgCardInner, borderRadius: "10px", marginBottom: "8px", border: `1px solid ${t.borderInput}` }}>
                      <input 
                        type="text" 
                        value={phrase.text} 
                        onChange={(e) => {
                          const newList = config.phrases.list.map(p => p.id === phrase.id ? { ...p, text: e.target.value } : p);
                          setConfig({ ...config, phrases: { ...config.phrases, list: newList } });
                        }} 
                        style={{ flex: 1, fontSize: "14px", fontWeight: "500", backgroundColor: "transparent", border: "none", color: t.textMain, outline: "none", padding: "8px" }} 
                      />
                      <button onClick={() => handleSendImmediate(phrase.text)} style={{ background: t.accent, padding: "12px", borderRadius: "8px", border: "none", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Send size={16} /></button>
                      <button onClick={() => setConfig({ ...config, phrases: { ...config.phrases, list: config.phrases.list.filter((_, i) => i !== idx) } })} style={{ background: t.error, padding: "12px", borderRadius: "8px", border: "none", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Trash2 size={16} /></button>
                    </div>
                  ))}
                </div>
              )}

              {/* SAUDAÇÕES AUTOMÁTICAS REAJUSTADAS */}
              <div style={{ backgroundColor: t.bgCard, padding: "15px", borderRadius: "16px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                <h3 style={{ fontSize: "11px", color: t.textMuted, margin: "0 0 12px 0", fontWeight: "800" }}>SAUDAÇÕES POR HORÁRIO</h3>
                {(['bomDia', 'boaTarde', 'boaNoite'] as const).map(key => (
                  <div key={key} style={{ marginBottom: '10px' }}>
                    <Toggle label={key === 'bomDia' ? 'Bom dia (00h-11h59)' : key === 'boaTarde' ? 'Boa tarde (12h-17h59)' : 'Boa noite (18h-23h59)'} checked={config.greetings[key].enabled} onChange={(v:any) => setConfig({...config, greetings: {...config.greetings, [key]: {...config.greetings[key], enabled: v}}})} />
                    {config.greetings[key].enabled && (
                      <input type="text" value={config.greetings[key].text} onChange={e => setConfig({...config, greetings: {...config.greetings, [key]: {...config.greetings[key], text: e.target.value}}})} placeholder="Complemento (Ex: Equipe!)" style={{ width: "100%", padding: "14px", borderRadius: "10px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "14px", boxSizing: "border-box", outline: "none", marginTop: "4px" }} />
                    )}
                  </div>
                ))}
              </div>

            </div>
          )}

          {activeTab === "settings" && (
            <div className={slideAnim} key="settings">
              {/* EFEITOS VISUAIS E PERSONALIZAÇÃO (DESTAQUE NO TOPO) */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "12px" }}>TEMA DO APLICATIVO</label>
                <div style={{ display: "flex", gap: "10px", marginBottom: "25px" }}>
                  <ThemeBtn icon={Monitor} val="system" label="Sistema" />
                  <ThemeBtn icon={Sun} val="light" label="Claro" />
                  <ThemeBtn icon={Moon} val="dark" label="Escuro" />
                </div>

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px", textTransform: "uppercase" }}>
                  Intensidade de Brilho: <span style={{ color: t.accent, marginLeft: "4px" }}>{config.general.brightness ?? 3} / 15</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="15"
                  step="1"
                  value={config.general.brightness ?? 3}
                  onChange={(e) => setConfig({ ...config, general: { ...config.general, brightness: parseInt(e.target.value, 10) } })}
                  style={{ width: "100%", height: "4px", accentColor: t.accent, marginBottom: "18px" }}
                />

                <div style={{ marginBottom: "25px" }}>
                  <Toggle
                    label="Modo Noturno Automático"
                    checked={config.general.nightModeEnabled ?? false}
                    onChange={(v: boolean) => setConfig({ ...config, general: { ...config.general, nightModeEnabled: v } })}
                  />
                  {config.general.nightModeEnabled && (
                    <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}`, marginTop: "8px" }}>
                      <p style={{ margin: "0 0 10px 0", fontSize: "11.5px", color: t.textSub, lineHeight: "1.4" }}>
                        Reduz apenas para o <strong>brilho mínimo (0)</strong> neste intervalo, mantendo relógio, ciclos e alertas ativos:
                      </p>
                      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                        <div style={{ flex: 1 }}>
                          <label style={{ display: "block", fontSize: "10px", color: t.textMuted, fontWeight: "800", marginBottom: "4px" }}>INÍCIO</label>
                          <select
                            value={config.general.nightStartHour ?? 22}
                            onChange={(e) => setConfig({ ...config, general: { ...config.general, nightStartHour: parseInt(e.target.value, 10) } })}
                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: t.bgCard, color: t.textMain, border: `1px solid ${t.borderInput}`, fontWeight: "700", fontSize: "13px", outline: "none" }}
                          >
                            {Array.from({ length: 24 }).map((_, h) => (
                              <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                            ))}
                          </select>
                        </div>
                        <div style={{ flex: 1 }}>
                          <label style={{ display: "block", fontSize: "10px", color: t.textMuted, fontWeight: "800", marginBottom: "4px" }}>TÉRMINO</label>
                          <select
                            value={config.general.nightEndHour ?? 7}
                            onChange={(e) => setConfig({ ...config, general: { ...config.general, nightEndHour: parseInt(e.target.value, 10) } })}
                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: t.bgCard, color: t.textMain, border: `1px solid ${t.borderInput}`, fontWeight: "700", fontSize: "13px", outline: "none" }}
                          >
                            {Array.from({ length: 24 }).map((_, h) => (
                              <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px", textTransform: "uppercase" }}>Velocidade de Rolagem</label>
                <input type="range" min="10" max="40" step="5" value={50 - (config.general.scrollSpeed || 25)} onChange={(e) => setConfig({...config, general: { ...config.general, scrollSpeed: 50 - parseInt(e.target.value) }})} style={{ width: "100%", height: "4px", accentColor: t.accent, marginBottom: "25px" }} />

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px", textTransform: "uppercase" }}>Pausa Entre Ciclos: <span style={{color: t.accent, marginLeft: "4px"}}>{formatTime(config.general.cycleInterval)}</span></label>
                <input type="range" min="15" max="600" step="15" value={config.general.cycleInterval} onChange={(e) => setConfig({...config, general: { ...config.general, cycleInterval: parseInt(e.target.value) }})} style={{ width: "100%", height: "4px", accentColor: t.accent, marginBottom: "25px" }} />

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px" }}>PERSONALIZAÇÃO DO RELÓGIO</label>
                
                {/* GRADE DE ÍCONES */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', marginBottom: '20px' }}>
                  {CLOCK_ICONS.map(icon => (
                    <div 
                      key={icon.id} 
                      onClick={() => setConfig({...config, general: {...config.general, clockIcon: icon.id}})} 
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px', borderRadius: '10px', cursor: 'pointer', backgroundColor: config.general.clockIcon === icon.id ? `${t.accent}15` : t.bgCardInner, border: `1px solid ${config.general.clockIcon === icon.id ? t.accent : t.borderInput}`, transition: 'all 0.2s' }}
                    >
                      <PixelPreview pixels={icon.pixels} color={t.accent} />
                      <span style={{ fontSize: '12px', fontWeight: '600', color: config.general.clockIcon === icon.id ? t.accent : t.textMain }}>{icon.name}</span>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: t.textMuted, display: 'block', marginBottom: '8px', fontWeight: "700" }}>TRANSIÇÃO DE NÚMEROS</label>
                    <SegmentedOption label1="Deslizante" label2="Estático" isFirstSelected={config.general.clockSlide} onChange={(val: boolean) => setConfig({...config, general: {...config.general, clockSlide: val}})} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: t.textMuted, display: 'block', marginBottom: '8px', fontWeight: "700" }}>FORMATO</label>
                    <SegmentedOption label1="HH:MM:SS" label2="HH:MM" isFirstSelected={config.general.showSeconds} onChange={(val: boolean) => setConfig({...config, general: {...config.general, showSeconds: val}})} />
                  </div>
                </div>
              </div>

              {/* PAINEL DE DIAGNÓSTICO DO MOTOR AUTÔNOMO (ACIMA DE REDES WI-FI MEMORIZADAS) */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.accent}40` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <h3 style={{ fontSize: "12px", color: t.accent, margin: 0, fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Activity size={15}/> STATUS DE AUTO-ATUALIZAÇÃO
                  </h3>
                  {connStatus === 'success' && (
                    <button onClick={() => fetchBoardStatus()} style={{ background: "transparent", border: "none", color: t.textMuted, padding: "4px", display: "flex" }}>
                      <RefreshCw size={15} className={isForcingSync ? "animate-spin" : ""} />
                    </button>
                  )}
                </div>

                {connStatus === 'success' && boardStatus ? (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "12px", marginBottom: "14px" }}>
                      <div style={{ padding: "10px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ color: t.textMuted, fontWeight: "700" }}>Relógio NTP</span>
                        <span style={{ color: boardStatus.ntpSynced ? t.success : t.error, fontWeight: "700" }}>
                          {boardStatus.ntpSynced ? `${boardStatus.boardTime} (${formatYmd(boardStatus.boardDate)})` : "Sincronizando..."}
                        </span>
                      </div>

                      <div style={{ padding: "10px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
                          <span style={{ color: t.textMuted, fontWeight: "700" }}>Clima na Placa</span>
                          <span style={{ color: t.accent, fontWeight: "700" }}>{config.weather.enabled ? formatAge(boardStatus.weatherAgeSec) : "Desativado"}</span>
                        </div>
                        {config.weather.enabled && (
                          <div style={{ fontSize: "11px", color: t.textSub }}>
                            {boardStatus.weatherSummary ? formatLedArrows(boardStatus.weatherSummary) : boardStatus.weatherStatus}
                          </div>
                        )}
                      </div>

                      <div style={{ padding: "10px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
                          <span style={{ color: t.textMuted, fontWeight: "700" }}>Portal G1 na Placa</span>
                          <span style={{ color: t.accent, fontWeight: "700" }}>{config.news.enabled ? formatAge(boardStatus.newsAgeSec) : "Desativado"}</span>
                        </div>
                        {config.news.enabled && (
                          <div style={{ fontSize: "11px", color: t.textSub }}>{boardStatus.newsStatus}</div>
                        )}
                      </div>

                      <div style={{ padding: "10px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
                          <span style={{ color: t.textMuted, fontWeight: "700" }}>Texto Diário JW</span>
                          <span style={{ color: boardStatus.jwReady ? t.success : t.accent, fontWeight: "700" }}>
                            {config.jw.dailyEnabled ? (boardStatus.jwReady ? `Ativo (${formatYmd(boardStatus.jwDate)})` : "Pendente") : "Desativado"}
                          </span>
                        </div>
                        {config.jw.dailyEnabled && (
                          <div style={{ fontSize: "11px", color: t.textSub }}>{boardStatus.jwStatus}</div>
                        )}
                      </div>

                      <div style={{ padding: "8px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11px" }}>
                        <span style={{ color: t.textMuted, fontWeight: "700" }}>Wi-Fi: <strong style={{ color: t.textMain }}>{boardStatus.wifiSsid || "Conectado"}</strong></span>
                        <span style={{ color: boardStatus.nightActive ? t.accent : t.textSub, fontWeight: "700" }}>
                          {boardStatus.musicPlaying ? "🎵 Música Ativa • " : ""}
                          {boardStatus.nightActive ? "🌙 Brilho Mínimo (0)" : `☀️ Brilho ${boardStatus.activeBrightness ?? config.general.brightness}`}
                        </span>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px", color: t.textMuted, padding: "2px 4px", gap: "6px" }}>
                        <span>Ativo há {formatTime(boardStatus.uptimeSec)}{boardStatus.resetReason ? ` • Boot: ${boardStatus.resetReason}` : ""}</span>
                        <span>RAM: {(boardStatus.freeHeap / 1024).toFixed(1)} KB (SSL: {(boardStatus.maxBlock / 1024).toFixed(1)} KB)</span>
                      </div>
                    </div>

                    <button
                      disabled={isForcingSync}
                      onClick={() => handleForceBoardSync('all')}
                      style={{ width: "100%", padding: "13px", backgroundColor: isForcingSync ? t.borderInput : t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "12px", boxShadow: isForcingSync ? "none" : `0 4px 12px ${t.accent}40` }}
                    >
                      {isForcingSync ? "Placa buscando dados na internet..." : "Forçar Auto-Atualização pela Placa Agora"}
                    </button>
                  </>
                ) : (
                  <p style={{ fontSize: "12px", color: t.textMuted, margin: 0, lineHeight: "1.5" }}>
                    Conecte-se ao IP do letreiro no topo da tela para visualizar há quanto tempo a placa se auto-atualizou pela internet.
                  </p>
                )}
              </div>

              {/* COFRE MULTI-WI-FI (CASA / TRABALHO / ATÉ 5 REDES) */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.border}` }}>
                <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 8px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Wifi size={15}/> REDES WI-FI MEMORIZADAS ({boardStatus?.savedWifis?.length ?? 0}/5)
                </h3>
                <p style={{ fontSize: "12px", color: t.textSub, margin: "0 0 14px 0", lineHeight: "1.5", textAlign: "justify" }}>
                  O letreiro memoriza automaticamente até 5 redes por onde passa (Casa, Trabalho, Roteador) e conecta sozinho na disponível ao ligar. Você também pode pré-cadastrar outra rede abaixo:
                </p>

                {connStatus === 'success' ? (
                  <>
                    {boardStatus?.savedWifis && boardStatus.savedWifis.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "14px" }}>
                        {boardStatus.savedWifis.map((ssid) => (
                          <div key={ssid} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${boardStatus.wifiSsid === ssid ? t.success : t.borderInput}` }}>
                            <div style={{ fontSize: "13px", fontWeight: "700", color: t.textMain }}>
                              {ssid} {boardStatus.wifiSsid === ssid && <span style={{ fontSize: "10.5px", color: t.success, marginLeft: "6px" }}>● Em uso</span>}
                            </div>
                            {boardStatus.wifiSsid !== ssid && (
                              <button onClick={() => handleRemoveSavedWifi(ssid)} style={{ background: `${t.error}20`, color: t.error, border: "none", borderRadius: "8px", padding: "7px", display: "flex" }}>
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <input
                        type="text"
                        value={newWifiSsid}
                        onChange={(e) => setNewWifiSsid(e.target.value)}
                        placeholder="Nome do Wi-Fi (SSID exato)"
                        style={{ width: "100%", padding: "12px 14px", borderRadius: "10px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
                      />
                      <input
                        type="password"
                        value={newWifiPass}
                        onChange={(e) => setNewWifiPass(e.target.value)}
                        placeholder="Senha do Wi-Fi"
                        style={{ width: "100%", padding: "12px 14px", borderRadius: "10px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
                      />
                      <button
                        disabled={isSavingWifi}
                        onClick={handleAddSavedWifi}
                        style={{ width: "100%", padding: "13px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "12.5px" }}
                      >
                        {isSavingWifi ? "Salvando na EEPROM..." : "Pré-Cadastrar Rede Wi-Fi na Placa"}
                      </button>
                    </div>

                    {wifiMgrMsg && (
                      <div style={{ marginTop: "10px", padding: "9px 12px", borderRadius: "8px", backgroundColor: `${t.accent}15`, color: t.accent, fontSize: "11.5px", fontWeight: "700", lineHeight: "1.4" }}>
                        {wifiMgrMsg}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: t.bgCardInner, fontSize: "11.5px", color: t.textMuted }}>
                    Conecte ao IP do letreiro para ver ou pré-cadastrar redes salvas.
                  </div>
                )}
              </div>

              {/* MÓDULO DE GRAVAÇÃO DE FIRMWARE VIA CABO USB (OTG / ESPTOOL) */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.accent}40` }}>
                <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 10px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Cpu size={15}/> {isDesktop ? "GRAVAR FIRMWARE VIA CABO USB (ESPTOOL)" : "GRAVAR FIRMWARE VIA CABO USB (OTG)"}
                </h3>
                <p style={{ fontSize: "12px", color: t.textSub, margin: "0 0 15px 0", lineHeight: "1.5", textAlign: "justify" }}>
                  {isDesktop
                    ? "Conecte a placa ESP8266 em uma porta USB do computador para gravar ou atualizar o firmware unificado v2.0.0 automaticamente."
                    : "Inicie o assistente interativo passo a passo para conectar o cabo OTG, gravar ou atualizar o código do letreiro e validar o Wi-Fi até 100% sem precisar de computador."}
                </p>
                <button
                  onClick={handleOpenUsbModal}
                  style={{ width: "100%", padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "13px", boxShadow: `0 4px 12px ${t.accent}40` }}
                >
                  {isDesktop ? "Abrir Gravador USB (Windows)" : "Abrir Gravador USB OTG"}
                </button>
              </div>

              {/* MÓDULO DE SEGURANÇA: RESET DE REDE */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.error}40` }}>
                <h3 style={{ fontSize: "12px", color: t.error, margin: "0 0 10px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}><Wifi size={15}/> ESQUECER REDE WI-FI</h3>
                <p style={{ fontSize: "12px", color: t.textSub, margin: "0 0 15px 0", lineHeight: "1.5", textAlign: "justify" }}>
                  Use esta função se você trocou a senha da sua internet, comprou um roteador novo ou vai levar o letreiro para outro local. A placa será reiniciada e voltará ao modo de fábrica (Ponto de Acesso).
                </p>
                <button 
                  onClick={handleResetWifi}
                  style={{ width: "100%", padding: "14px", backgroundColor: `${t.error}15`, color: t.error, border: `1px solid ${t.error}`, borderRadius: "10px", fontWeight: "bold", fontSize: "13px" }}
                >
                  Desconectar Letreiro
                </button>
              </div>

            </div>
          )}

          {activeTab === "about" && (
            <div className={slideAnim} style={{ display: "flex", flexDirection: "column", flex: 1 }} key="about">
              
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "15px", paddingBottom: "20px" }}>
                <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", border: `1px solid ${t.border}`, lineHeight: "1.6", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <p style={{ margin: "0 0 15px 0", fontSize: "13px", color: t.textMain, textAlign: "justify" }}>
                    O <strong>Matrix Hub 2.0</strong> é um ecossistema IoT multiplataforma (<strong>Android & Windows Desktop</strong>) de controle e orquestração para letreiros de matriz de LED (8x64) com ESP8266. Combina transição contínua em tempo real entre computador e celular com um motor 100% autônomo gravado em memória permanente (EEPROM).
                  </p>
                  
                  <h3 style={{ fontSize: "13px", color: t.accent, borderBottom: `1px solid ${t.borderInput}`, paddingBottom: "5px", marginBottom: "10px", fontWeight: "800", textAlign: "center" }}>🚀 Principais Funcionalidades</h3>
                  <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "13px", color: t.textSub, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <li><strong style={{ color: t.textMain }}>Handoff Contínuo PC ↔ Celular:</strong> A placa atua como fonte única da verdade (SSOT), espelhando ajustes instantaneamente entre o Windows e o Android sem sobrescritas.</li>
                    <li><strong style={{ color: t.textMain }}>Clima, Portal G1 & Texto Diário:</strong> Coleta direta pela própria placa ESP8266 da estação OpenWeatherMap (atual + mín/máx), manchetes do G1 e biblioteca JW.org via NTP.</li>
                    <li><strong style={{ color: t.textMain }}>Alertas & Modo Musical:</strong> Espelha mensagens de WhatsApp, App Territórios (PWA), SMS, Telegram, E-mails e Entregas com limpeza automática ao ler, além de faixas do Spotify/YouTube Music.</li>
                    <li><strong style={{ color: t.textMain }}>Mensagens, Brilho & Modo Noturno:</strong> Saudações por horário, playlist de até 15 avisos, ajuste fino de brilho (0–15) e redução automática de madrugada.</li>
                  </ul>

                  <h3 style={{ fontSize: "13px", color: t.accent, borderBottom: `1px solid ${t.borderInput}`, paddingBottom: "5px", marginTop: "20px", marginBottom: "10px", fontWeight: "800", textAlign: "center" }}>🛠️ Ferramentas Integradas</h3>
                  <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "13px", color: t.textSub, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <li><strong style={{ color: t.textMain }}>Gravador USB OTG & Desktop:</strong> Firmware oficial unificado para gravação física tanto pelo cabo USB do celular (SLIP) quanto pelo PC (esptool).</li>
                    <li><strong style={{ color: t.textMain }}>Cofre Multi-Wi-Fi (Casa & Trabalho):</strong> Memoriza até 5 redes visitadas na EEPROM com reconexão autônoma e provisionamento In-App.</li>
                    <li><strong style={{ color: t.textMain }}>Pixel Art, Widget & System Tray:</strong> 11 animações clássicas no relógio (Tetris, Pac-Man, Pong, Invader), Widget nativo no Android e Bandeja do Sistema no Windows.</li>
                    <li><strong style={{ color: t.textMain }}>Auto-Atualização Remota (OTA):</strong> Verifica, baixa e instala novas versões publicadas no GitHub Releases no celular e no computador.</li>
                  </ul>
                </div>
              </div>

              {/* BOTÕES FIXOS NA BASE DA TELA SOBRE */}
              <div style={isDesktop ? { marginTop: "auto", paddingTop: "10px" } : { position: "sticky", bottom: "-100px", margin: "0 -20px -100px -20px", padding: "10px 20px 100px 20px", backgroundColor: t.bgApp, zIndex: 5 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <button onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.92)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} onClick={() => setShowChangelog(true)} style={{ padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "12px", fontWeight: "700", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", fontSize: "12px", transition: "transform 0.15s ease" }}>
                    <Info size={20} color={t.accent} /> Versão {APP_VERSION}
                  </button>
                  <button onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.92)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} onClick={() => setShowTechStack(true)} style={{ padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "12px", fontWeight: "700", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", fontSize: "12px", transition: "transform 0.15s ease" }}>
                    <Monitor size={20} color={t.accent} /> Tech Stack
                  </button>
                  <button onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.92)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} onClick={() => setShowDevProfile(true)} style={{ padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "12px", fontWeight: "700", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", fontSize: "12px", transition: "transform 0.15s ease" }}>
                    <Info size={20} color={t.accent} /> Desenvolvedor
                  </button>
                  <button onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.92)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} onClick={handleOpenOnboardingWizard} style={{ padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "12px", fontWeight: "700", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", fontSize: "12px", textAlign: "center", transition: "transform 0.15s ease" }}>
                    <MapPin size={20} color={t.accent} /> Instalação
                  </button>
                </div>
              </div>

            </div>
          )}

          {activeTab === "notifications" && (
            <div className={slideAnim} key="notifications">
              {isDesktop && (
                <div style={{ backgroundColor: `${t.accent}14`, padding: "13px 16px", borderRadius: "14px", marginBottom: "18px", border: `1px solid ${t.accent}45`, fontSize: "12px", color: t.textSub, lineHeight: "1.5" }}>
                  <strong style={{ color: t.accent }}>💻 Modo Windows Desktop:</strong> O <strong>Texto Diário (JW.org)</strong> é sincronizado diretamente com a EEPROM do letreiro por aqui. Já os alertas de aplicativos (WhatsApp, SMS, E-mails) e o Modo Musical operam automaticamente em 2º plano pelo aplicativo Android.
                </div>
              )}

              {/* ALERTA INTELIGENTE DE PERMISSÃO/SERVIÇO ANDROID (OCULTO QUANDO JÁ ATIVO E CONECTADO) */}
              {isAndroidNative() && notifDiag.checked && (!notifDiag.granted || !notifDiag.connected) && (
                <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "16px 18px", borderRadius: "16px", marginBottom: "20px", border: `1px solid ${!notifDiag.granted ? t.error : t.accent}`, boxShadow: `0 4px 15px rgba(0,0,0,0.04)` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                    <span style={{ fontSize: "12px", fontWeight: "800", color: !notifDiag.granted ? t.error : t.accent, display: "flex", alignItems: "center", gap: "6px" }}>
                      <ShieldAlert size={16} />
                      {!notifDiag.granted ? "Permissão do Android Necessária" : "Serviço em Segundo Plano Pendente"}
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      {notifDiag.granted && !notifDiag.connected && (
                        <button
                          disabled={isRebindingSvc}
                          onClick={handleForceServiceRebind}
                          style={{ padding: "7px 10px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "8px", fontSize: "11px", fontWeight: "800", whiteSpace: "nowrap" }}
                        >
                          {isRebindingSvc ? "Reconectando..." : "Reconectar"}
                        </button>
                      )}
                      <button
                        onClick={async () => { try { await MatrixNative.openNotifSettings(); } catch {} }}
                        style={{ padding: "7px 10px", backgroundColor: !notifDiag.granted ? t.error : t.bgCardInner, color: !notifDiag.granted ? "#fff" : t.textMain, border: !notifDiag.granted ? "none" : `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "800", whiteSpace: "nowrap" }}
                      >
                        {!notifDiag.granted ? "Autorizar" : "Ajustes"}
                      </button>
                    </div>
                  </div>
                  <p style={{ fontSize: "11.5px", color: t.textSub, margin: 0, lineHeight: "1.45" }}>
                    {!notifDiag.granted
                      ? "Ative o acesso para 'Matrix Hub Alertas' nas configurações do Android para liberar a leitura de notificações e músicas."
                      : "Toque em 'Reconectar' para destravar o serviço sem sair do app (ou em 'Ajustes' para desligar e religar a chave uma vez)."}
                  </p>
                </div>
              )}

              {/* LABORATÓRIO SECRETO DE DIAGNÓSTICO E BANCADA DE TESTES (3 TOQUES EM "NOTIFICAÇÕES") */}
              {diagUnlocked && (
                <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "18px", borderRadius: "16px", marginBottom: "20px", border: `2px dashed ${t.accent}`, boxShadow: "0 8px 25px rgba(0,0,0,0.08)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                    <span style={{ fontSize: "12px", fontWeight: "800", color: t.accent, display: "flex", alignItems: "center", gap: "6px" }}>
                      <Activity size={16} /> LABORATÓRIO DE DIAGNÓSTICO & TESTES
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button onClick={refreshNotifDiag} style={{ padding: "6px 8px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", display: "flex", alignItems: "center" }}>
                        <RefreshCw size={13} />
                      </button>
                      <button onClick={() => { setDiagUnlocked(false); setDiagTaps(0); }} style={{ padding: "6px 10px", backgroundColor: t.bgCardInner, color: t.textMuted, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>
                        Ocultar
                      </button>
                    </div>
                  </div>

                  {/* 1. TELEMETRIA DO SERVIÇO NATIVO ANDROID */}
                  <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}`, fontSize: "11px", color: t.textSub, lineHeight: "1.55", marginBottom: "12px", wordBreak: "break-word" }}>
                    <div><strong>Permissão OS:</strong> <span style={{ color: notifDiag.granted ? t.success : t.error, fontWeight: "800" }}>{notifDiag.granted ? "ATIVA" : "PENDENTE"}</span> • <strong>Listener:</strong> <span style={{ color: notifDiag.connected ? t.success : t.error, fontWeight: "800" }}>{notifDiag.connected ? "CONECTADO" : "DESCONECTADO"}</span></div>
                    <div><strong>Storage Java:</strong> IP=<code style={{ color: t.textMain }}>{notifDiag.storedIp || "(vazio)"}</code> | Alertas=<strong style={{ color: notifDiag.storedNotifEnabled ? t.success : t.textMuted }}>{notifDiag.storedNotifEnabled ? "ON" : "OFF"}</strong> | Música=<strong style={{ color: notifDiag.storedMusicEnabled ? t.success : t.textMuted }}>{notifDiag.storedMusicEnabled ? "ON" : "OFF"}</strong></div>
                    <div><strong>Bateria 2º Plano:</strong> <span style={{ color: notifDiag.ignoringBatteryOpt ? t.success : t.accent, fontWeight: "700" }}>{notifDiag.ignoringBatteryOpt ? "Sem restrição (Ideal)" : "Otimizada pelo Android"}</span> {notifDiag.defaultSmsPkg ? `• SMS: ${notifDiag.defaultSmsPkg}` : ""}</div>
                    <div style={{ marginTop: "4px" }}><strong>Sessões de Mídia Agora:</strong> <span style={{ color: t.accent }}>{notifDiag.activeMediaInfo || "Nenhuma"}</span></div>
                  </div>

                  {isAndroidNative() && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "12px" }}>
                      <button disabled={isRebindingSvc} onClick={handleForceServiceRebind} style={{ padding: "10px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "9px", fontSize: "11px", fontWeight: "800" }}>
                        {isRebindingSvc ? "Reconectando..." : "🔄 Forçar Rebind Serviço"}
                      </button>
                      <button onClick={() => { MatrixNative.openAppBatterySettings().catch(() => {}); }} style={{ padding: "10px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "9px", fontSize: "11px", fontWeight: "700" }}>
                        🔋 Bateria / App Android
                      </button>
                    </div>
                  )}

                  {/* 2. BANCADA COMPLETA DE TESTES DO LETREIRO */}
                  <label style={{ display: "block", fontSize: "10.5px", color: t.textMuted, fontWeight: "800", marginBottom: "8px", textTransform: "uppercase" }}>
                    Testar Funções Ponta a Ponta no Letreiro
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "7px", marginBottom: "12px" }}>
                    <button onClick={() => runDiagBoardTest('ssot_pull')} style={{ gridColumn: "span 2", padding: "9px", backgroundColor: `${t.success}20`, color: t.success, border: `1px solid ${t.success}60`, borderRadius: "8px", fontSize: "11px", fontWeight: "800" }}>🔄 Testar Leitura SSOT da EEPROM (get_config)</button>
                    <button onClick={() => runDiagBoardTest('native_os_notif')} style={{ padding: "9px", backgroundColor: `${t.accent}20`, color: t.accent, border: `1px solid ${t.accent}50`, borderRadius: "8px", fontSize: "11px", fontWeight: "800" }}>🔔 Alerta Real Android</button>
                    <button onClick={() => runDiagBoardTest('wpp_alert')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>💬 Simular WhatsApp</button>
                    <button onClick={() => runDiagBoardTest('music_play')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>🎵 Play Música (1x)</button>
                    <button onClick={() => runDiagBoardTest('music_stop')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>⏹ Parar Música</button>
                    <button onClick={() => runDiagBoardTest('weather_sim')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>☀️ Card de Clima</button>
                    <button onClick={() => runDiagBoardTest('news_sim')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>📰 Manchete G1</button>
                    <button onClick={() => runDiagBoardTest('jw_sim')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>📖 Logo + Texto JW</button>
                    <button onClick={() => runDiagBoardTest('mega_cycle')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>🔄 Mega Ciclo Fila</button>
                    <button onClick={() => runDiagBoardTest('clear_notif')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>🧹 Limpar Alerta</button>
                    <button onClick={() => runDiagBoardTest('clock_now')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>🕒 Voltar Relógio</button>
                    <button onClick={() => runDiagBoardTest('udp_radar')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>📡 Radar UDP 8888</button>
                    <button onClick={() => runDiagBoardTest('force_web')} style={{ padding: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontSize: "11px", fontWeight: "700" }}>🌐 Sync Web Placa</button>
                  </div>

                  {diagFeedback && (
                    <div style={{ marginBottom: "10px", padding: "9px 11px", borderRadius: "8px", backgroundColor: `${t.accent}15`, color: t.accent, fontSize: "11px", fontWeight: "700", lineHeight: "1.4" }}>
                      {diagFeedback}
                    </div>
                  )}

                  {/* 3. CONSOLE HISTÓRICO DO SERVIÇO EM BACKGROUND */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "5px" }}>
                    <span style={{ fontSize: "10.5px", color: t.textMuted, fontWeight: "800" }}>CONSOLE NATIVO (ÚLTIMOS 15 EVENTOS)</span>
                    <button
                      onClick={async () => {
                        if (isAndroidNative()) {
                          await MatrixNative.clearNotifDiagLogs();
                          refreshNotifDiag();
                        }
                      }}
                      style={{ background: "transparent", border: "none", color: t.textMuted, fontSize: "10.5px", fontWeight: "700", padding: 0 }}
                    >
                      Limpar
                    </button>
                  </div>
                  <div className="no-scrollbar" style={{ padding: "10px", borderRadius: "10px", backgroundColor: "#0d0d14", border: `1px solid ${t.borderInput}`, maxHeight: "135px", overflowY: "auto", fontFamily: "monospace", fontSize: "10.5px", color: "#cdd6f4", lineHeight: "1.5", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    {notifDiag.logHistory || notifDiag.lastLog}
                  </div>
                </div>
              )}

              {/* MÓDULO TOCANDO AGORA (LIMPO, SEM BOTÕES DE TESTE) */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.border}` }}>
                <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 8px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Music size={15}/> TOCANDO AGORA (SPOTIFY & MÚSICA)
                </h3>
                <p style={{ fontSize: "12px", color: t.textSub, margin: "0 0 14px 0", lineHeight: "1.5", textAlign: "justify" }}>
                  Rola o artista e a música <strong>1 única vez</strong> ao trocar de faixa e exibe uma <strong>nota musical animada</strong> no relógio somente enquanto a música estiver tocando.
                </p>
                <Toggle
                  label="Ativar Modo Musical Dinâmico"
                  checked={config.notif.musicEnabled ?? false}
                  onChange={(v: boolean) => setConfig({ ...config, notif: { ...config.notif, musicEnabled: v } })}
                />
              </div>

              {/* MÓDULO TEXTO DIÁRIO JW.ORG (SEMPRE VISÍVEL E INTEGRADO) */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.border}` }}>
                <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 8px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
                  <BookOpen size={15}/> TEXTO DIÁRIO (JW.ORG)
                </h3>
                <p style={{ fontSize: "12px", color: t.textSub, margin: "0 0 14px 0", lineHeight: "1.5", textAlign: "justify" }}>
                  Exibe a escritura do dia no ciclo do letreiro com logotipo dedicado e renovação diária automática via internet.
                </p>
                <Toggle
                  label="Texto Diário (Biblioteca)"
                  checked={config.jw.dailyEnabled}
                  onChange={(v: boolean) => setConfig({ ...config, jw: { ...config.jw, dailyEnabled: v } })}
                />
                {config.jw.dailyEnabled && connStatus === 'success' && boardStatus && (
                  <div style={{ marginTop: "8px", padding: "8px 12px", borderRadius: "8px", backgroundColor: t.bgCardInner, fontSize: "11px", color: t.textSub }}>
                    Data ativa na placa: <strong style={{ color: boardStatus.jwReady ? t.success : t.accent }}>{formatYmd(boardStatus.jwDate)}</strong> ({boardStatus.jwStatus})
                  </div>
                )}
                {config.jw.dailyEnabled && jwLog && (
                  <div style={{ marginTop: "8px", padding: "8px 12px", borderRadius: "8px", backgroundColor: `${t.error}15`, color: t.error, fontSize: "11px", fontWeight: "700" }}>
                    {jwLog}
                  </div>
                )}
              </div>

              {/* MÓDULO DE ESPELHAMENTO DE ALERTAS DO CELULAR */}
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)`, border: `1px solid ${t.border}` }}>
                <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 8px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Bell size={15}/> ALERTAS DE APLICATIVOS
                </h3>
                <p style={{ fontSize: "12px", color: t.textSub, textAlign: "justify", margin: "0 0 14px 0", lineHeight: "1.5" }}>
                  Espelha notificações recebidas no celular em tempo real e limpa o aviso do relógio automaticamente assim que você lê a mensagem.
                </p>
                <Toggle label="Habilitar Leitura de Alertas" checked={config.notif.enabled} onChange={(v:any) => setConfig({...config, notif: {...config.notif, enabled: v}})} />
              </div>

              {config.notif.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "15px", borderRadius: "16px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <h3 style={{ fontSize: "11px", color: t.textMuted, margin: "0 0 12px 0", fontWeight: "800", textTransform: "uppercase" }}>Aplicativos Principais</h3>
                  <Toggle label="WhatsApp (Normal e Business)" checked={config.notif.apps["com.whatsapp"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "com.whatsapp": v}}})} />
                  <Toggle label="App Territórios (PWA)" checked={config.notif.apps["territorios"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "territorios": v}}})} />
                  <Toggle label="Mensagens SMS" checked={config.notif.apps["sms"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "sms": v}}})} />
                  <Toggle label="Telegram" checked={config.notif.apps["telegram"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "telegram": v}}})} />

                  <h3 style={{ fontSize: "11px", color: t.textMuted, margin: "20px 0 12px 0", fontWeight: "800", textTransform: "uppercase" }}>E-mails</h3>
                  <p style={{ fontSize: "11px", color: t.textMuted, marginTop: "-5px", marginBottom: "10px", lineHeight: "1.4" }}>Nota: Certifique-se de que as notificações do aplicativo não estão silenciadas no Android.</p>
                  <Toggle label="Gmail" checked={config.notif.apps["gmail"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "gmail": v}}})} />
                  <Toggle label="Outlook" checked={config.notif.apps["outlook"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "outlook": v}}})} />

                  <h3 style={{ fontSize: "11px", color: t.textMuted, margin: "20px 0 12px 0", fontWeight: "800", textTransform: "uppercase" }}>Entregas e Compras</h3>
                  <Toggle label="iFood" checked={config.notif.apps["ifood"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "ifood": v}}})} />
                  <Toggle label="Mercado Livre" checked={config.notif.apps["mercadolivre"]} onChange={(v:any) => setConfig({...config, notif: {...config.notif, apps: {...config.notif.apps, "mercadolivre": v}}})} />
                </div>
              )}
            </div>
          )}

        </div>

        {/* BOTTOM NAV BAR (EXCLUSIVA MOBILE) */}
        {!isDesktop && (
          <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}`, paddingBottom: "env(safe-area-inset-bottom)", zIndex: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-around", padding: "12px 5px" }}>
              {[
                { id: "weather", icon: CloudSun, label: "Clima" },
                { id: "news", icon: Newspaper, label: "Notícias" },
                { id: "phrases", icon: MessageSquare, label: "Mensagens" },
                { id: "notifications", icon: Bell, label: "Avisos" },
                { id: "settings", icon: Settings, label: "Ajustes" }
              ].map(tab => (
                <button 
                  key={tab.id} onClick={() => handleTabChange(tab.id)} 
                  style={{ background: "transparent", border: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", color: activeTab === tab.id ? t.accent : t.textMuted, transition: "color 0.3s" }}
                >
                  <tab.icon size={22} strokeWidth={activeTab === tab.id ? 2.5 : 2} /> 
                  <span style={{ fontSize: "10px", fontWeight: activeTab === tab.id ? "800" : "600" }}>{tab.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* MODAL DE MENSAGEM URGENTE (BANDEJA DO WINDOWS / ATALHO DESKTOP) */}
        {showUrgentModal && (
          <div
            onClick={() => setShowUrgentModal(false)}
            style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.8)", zIndex: 10003, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(6px)" }}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="animate-slide-up"
              style={{ backgroundColor: t.bgCard, padding: "26px 22px", borderRadius: "18px", width: "90%", maxWidth: "430px", border: `1px solid ${t.accent}`, boxShadow: "0 25px 50px rgba(0,0,0,0.45)", display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <div style={{ textAlign: "center" }}>
                <h2 style={{ margin: "0 0 6px 0", color: t.accent, fontSize: "19px", fontWeight: "800" }}>
                  ⚡ Enviar Mensagem Urgente
                </h2>
                <p style={{ margin: 0, color: t.textSub, fontSize: "12.5px", lineHeight: "1.45" }}>
                  Interrompe o ciclo atual do letreiro imediatamente para exibir seu aviso (sem alterar a playlist salva).
                </p>
              </div>

              <input
                autoFocus
                type="text"
                value={urgentText}
                onChange={e => setUrgentText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") handleSendUrgentFromModal();
                  if (e.key === "Escape") setShowUrgentModal(false);
                }}
                placeholder="Digite o alerta e pressione Enter..."
                style={{ width: "100%", padding: "14px", borderRadius: "10px", border: `2px solid ${t.accent}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "14px", outline: "none", boxSizing: "border-box" }}
              />

              <div style={{ display: "flex", gap: "10px" }}>
                <button
                  onClick={() => setShowUrgentModal(false)}
                  style={{ flex: 1, padding: "13px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "700", fontSize: "13px" }}
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSendUrgentFromModal}
                  style={{ flex: 1.3, padding: "13px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                >
                  Exibir Agora
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL DE ESQUECER WI-FI COM ANIMAÇÃO */}
        {showResetModal && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "30px 20px", borderRadius: "20px", width: "85%", maxWidth: "380px", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
              
              {!isResetting ? (
                <>
                  <div style={{ width: "60px", height: "60px", borderRadius: "50%", backgroundColor: `${t.error}20`, display: "flex", justifyContent: "center", alignItems: "center", marginBottom: "20px" }}>
                    <WifiOff size={30} color={t.error} />
                  </div>
                  <h2 style={{ margin: "0 0 10px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>ATENÇÃO!</h2>
                  <p style={{ margin: "0 0 25px 0", color: t.textSub, fontSize: "14px", lineHeight: "1.5" }}>
                    Isso fará o letreiro esquecer a rede Wi-Fi atual e reiniciar.<br/><br/>
                    Você precisará conectar na rede <b style={{color: t.textMain}}>'Painel_Matrix'</b> novamente para configurá-lo.<br/><br/>Deseja continuar?
                  </p>
                  <div style={{ display: "flex", gap: "10px", width: "100%" }}>
                    <button onClick={() => setShowResetModal(false)} onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} style={{ flex: 1, padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "bold", fontSize: "14px", transition: "transform 0.15s ease" }}>Cancelar</button>
                    <button onClick={confirmResetWifi} onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"} style={{ flex: 1, padding: "14px", backgroundColor: t.error, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px", boxShadow: `0 4px 15px ${t.error}40`, transition: "transform 0.15s ease" }}>Sim, Esquecer</button>
                  </div>
                </>
              ) : (
                <div style={{ padding: "20px 0", display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ width: "80px", height: "80px", borderRadius: "50%", backgroundColor: `${t.error}20`, display: "flex", justifyContent: "center", alignItems: "center", marginBottom: "25px", animation: "pulseError 1.5s infinite" }}>
                    <Wifi size={40} color={t.error} style={{ animation: "wifiFadeOut 2.5s forwards" }} />
                  </div>
                  <h2 style={{ margin: "0", color: t.textMain, fontSize: "18px", fontWeight: "800", animation: "fadeSlideUp 0.5s ease" }}>Desconectando...</h2>
                  <p style={{ margin: "10px 0 0 0", color: t.textSub, fontSize: "13px", animation: "fadeSlideUp 0.7s ease" }}>Apagando credenciais de rede.</p>
                </div>
              )}

            </div>
          </div>
        )}

        {/* MODAL AUTOMÁTICO DE PERMISSÃO / SERVIÇO ANDROID */}
        {showNotifPermModal && isAndroidNative() && (!notifDiag.granted || !notifDiag.connected) && (
          <div
            onClick={dismissNotifPermModal}
            style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.8)", zIndex: 10002, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(6px)" }}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="animate-slide-up"
              style={{ backgroundColor: t.bgCard, padding: "26px 22px", borderRadius: "20px", width: "90%", maxWidth: "410px", border: `1px solid ${!notifDiag.granted ? t.error : t.accent}`, boxShadow: "0 25px 50px rgba(0,0,0,0.45)", display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <div style={{ textAlign: "center" }}>
                <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: `${!notifDiag.granted ? t.error : t.accent}20`, display: "flex", justifyContent: "center", alignItems: "center", margin: "0 auto 12px auto" }}>
                  <ShieldAlert size={28} color={!notifDiag.granted ? t.error : t.accent} />
                </div>
                <h2 style={{ margin: "0 0 8px 0", color: t.textMain, fontSize: "19px", fontWeight: "800" }}>
                  {!notifDiag.granted ? "Permissão do Android Necessária" : "Serviço em Segundo Plano Pendente"}
                </h2>
                <p style={{ margin: 0, color: t.textSub, fontSize: "13px", lineHeight: "1.5", textAlign: "justify" }}>
                  {!notifDiag.granted
                    ? "Ative o acesso para 'Matrix Hub Alertas' nas configurações do Android para liberar a leitura de notificações e músicas no letreiro."
                    : "A permissão está ativa, mas o serviço de segundo plano precisa ser reconectado. Toque em 'Reconectar' ou abra os ajustes para desligar e religar a chave uma vez."}
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {notifDiag.granted && !notifDiag.connected && (
                  <button
                    disabled={isRebindingSvc}
                    onClick={async () => {
                      await handleForceServiceRebind();
                      await refreshNotifDiag();
                    }}
                    style={{ width: "100%", padding: "13px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                  >
                    {isRebindingSvc ? "Reconectando Serviço..." : "🔄 Reconectar Serviço Agora"}
                  </button>
                )}

                <button
                  onClick={async () => {
                    try { await MatrixNative.openNotifSettings(); } catch {}
                  }}
                  style={{ width: "100%", padding: "13px", backgroundColor: !notifDiag.granted ? t.error : t.bgCardInner, color: !notifDiag.granted ? "#fff" : t.textMain, border: !notifDiag.granted ? "none" : `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                >
                  {!notifDiag.granted ? "Autorizar nas Configurações" : "Abrir Ajustes de Notificações"}
                </button>

                <button
                  onClick={dismissNotifPermModal}
                  style={{ width: "100%", padding: "11px", backgroundColor: "transparent", color: t.textMuted, border: "none", borderRadius: "10px", fontWeight: "700", fontSize: "12px" }}
                >
                  Depois
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL DE ATUALIZAÇÃO AUTOMÁTICA (OTA) DIRETO DO GITHUB */}
        {updateState.show && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.75)", zIndex: 10001, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(6px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "28px 24px", borderRadius: "18px", width: "90%", maxWidth: "430px", border: `1px solid ${t.border}`, boxShadow: "0 20px 40px rgba(0,0,0,0.4)", display: "flex", flexDirection: "column", gap: "18px" }}>
              <div style={{ textAlign: "center" }}>
                <h2 style={{ margin: "0 0 8px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>
                  {updateState.type === 'checking' && "🔄 Verificando Atualizações..."}
                  {updateState.type === 'available' && `🚀 Nova Versão v${updateState.version}`}
                  {updateState.type === 'downloading' && "⬇️ Baixando Atualização..."}
                  {updateState.type === 'permission' && "🔐 Autorizar Instalação"}
                  {updateState.type === 'installing' && "📦 Pronto para Atualizar"}
                  {updateState.type === 'up-to-date' && "✨ Aplicativo Atualizado"}
                  {updateState.type === 'error' && "❌ Falha na Atualização"}
                </h2>
                <p style={{ margin: 0, color: t.textSub, fontSize: "13.5px", lineHeight: "1.5" }}>
                  {updateState.type === 'checking' && "Consultando o repositório oficial no GitHub..."}
                  {updateState.type === 'available' && "Uma nova versão do Matrix Hub foi encontrada e está pronta para instalar."}
                  {updateState.type === 'downloading' && `Transferindo pacote (${updateState.downloadedMb} MB de ${updateState.totalMb} MB)...`}
                  {updateState.type === 'permission' && "Ative 'Permitir desta fonte' para o Matrix Hub nas configurações do Android e volte para concluir."}
                  {updateState.type === 'installing' && (isDesktop ? "Instalador iniciado! O aplicativo será atualizado em instantes." : "Confirme em 'Atualizar' na janela do Android para concluir a instalação.")}
                  {updateState.type === 'up-to-date' && `Você já está utilizando a versão mais recente (v${APP_VERSION}).`}
                  {updateState.type === 'error' && "Não foi possível concluir a atualização automática."}
                </p>
              </div>

              {updateState.type === 'downloading' && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: "800", marginBottom: "6px", color: t.accent }}>
                    <span>Progresso</span>
                    <span>{updateState.progress}%</span>
                  </div>
                  <div style={{ width: "100%", height: "12px", backgroundColor: t.bgCardInner, borderRadius: "8px", overflow: "hidden", border: `1px solid ${t.borderInput}` }}>
                    <div style={{ width: `${updateState.progress}%`, height: "100%", backgroundColor: t.accent, transition: "width 0.2s ease" }} />
                  </div>
                </div>
              )}

              {updateState.type === 'available' && updateState.notes && (
                <div className="no-scrollbar" style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", border: `1px solid ${t.borderInput}`, fontSize: "12.5px", color: t.textMain, maxHeight: "130px", overflowY: "auto", lineHeight: "1.5" }}>
                  <strong style={{ color: t.accent }}>O que há de novo:</strong><br/>
                  <span style={{ whiteSpace: "pre-line" }}>{updateState.notes}</span>
                </div>
              )}

              {updateState.type === 'error' && updateState.notes && (
                <div style={{ backgroundColor: `${t.error}15`, padding: "12px", borderRadius: "10px", border: `1px solid ${t.error}40`, fontSize: "12px", color: t.error, lineHeight: "1.45" }}>
                  {updateState.notes}
                </div>
              )}

              <div style={{ display: "flex", gap: "10px" }}>
                {(updateState.type === 'up-to-date' || updateState.type === 'error' || updateState.type === 'installing') && (
                  <>
                    <button
                      onClick={() => setUpdateState(prev => ({ ...prev, show: false }))}
                      style={{ flex: 1, padding: "14px", backgroundColor: (updateState.type === 'error' && updateState.downloadUrl) ? t.bgCardInner : t.accent, color: (updateState.type === 'error' && updateState.downloadUrl) ? t.textMain : "#fff", border: (updateState.type === 'error' && updateState.downloadUrl) ? `1px solid ${t.borderInput}` : "none", borderRadius: "10px", fontWeight: "800", fontSize: "13.5px" }}
                    >
                      Fechar
                    </button>
                    {updateState.type === 'error' && updateState.downloadUrl && (
                      <button
                        onClick={() => { openExternalLink(updateState.downloadUrl); setUpdateState(prev => ({ ...prev, show: false })); }}
                        style={{ flex: 1.3, padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                      >
                        Baixar no Navegador
                      </button>
                    )}
                  </>
                )}

                {updateState.type === 'permission' && (
                  <>
                    <button
                      onClick={() => setUpdateState(prev => ({ ...prev, show: false }))}
                      style={{ flex: 1, padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "700", fontSize: "13px" }}
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={handleRetryPendingInstall}
                      style={{ flex: 1.3, padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                    >
                      Instalar Agora
                    </button>
                  </>
                )}

                {updateState.type === 'available' && (
                  <>
                    <button
                      onClick={() => setUpdateState(prev => ({ ...prev, show: false }))}
                      style={{ flex: 1, padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "700", fontSize: "13px" }}
                    >
                      Depois
                    </button>
                    <button
                      onClick={handleStartDownload}
                      style={{ flex: 1.4, padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13.5px", boxShadow: `0 4px 12px ${t.accent}40` }}
                    >
                      Baixar e Instalar
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 0. MODAL DE AJUDA DA API DE CLIMA */}
        {showWeatherHelp && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "90%", maxWidth: "400px", maxHeight: "85vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              
              <div style={{ padding: "30px 20px 20px 20px", backgroundColor: t.bgHeader, textAlign: "center", borderBottom: `1px solid ${t.border}` }}>
                <div style={{ width: "60px", height: "60px", borderRadius: "50%", backgroundColor: `${t.accent}20`, display: "flex", justifyContent: "center", alignItems: "center", margin: "0 auto 15px auto" }}>
                  <CloudSun size={30} color={t.accent} />
                </div>
                <h2 style={{ margin: "0 0 8px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>Como obter sua API Key</h2>
                <p style={{ margin: "0", color: t.textSub, fontSize: "13px", lineHeight: "1.5" }}>
                  Siga os passos abaixo para gerar sua chave gratuita do OpenWeatherMap.
                </p>
              </div>

              <div className="no-scrollbar" style={{ flex: 1, padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px", color: t.textMain, lineHeight: "1.5", backgroundColor: t.bgCardInner }}>
                <div style={{ backgroundColor: t.bgCard, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}`, boxShadow: `0 2px 4px rgba(0,0,0,0.02)` }}>
                  <strong>Passo 1:</strong> Acesse o site oficial <b>openweathermap.org</b> pelo computador ou celular e clique em <i>"Create an Account"</i>.
                </div>
                <div style={{ backgroundColor: t.bgCard, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}`, boxShadow: `0 2px 4px rgba(0,0,0,0.02)` }}>
                  <strong>Passo 2:</strong> Preencha o formulário com seu e-mail e crie uma senha para registrar-se.
                </div>
                <div style={{ backgroundColor: t.bgCard, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}`, boxShadow: `0 2px 4px rgba(0,0,0,0.02)` }}>
                  <strong>Passo 3:</strong> Após o login, clique no seu nome de usuário no canto superior direito e selecione o menu <i>"My API keys"</i>.
                </div>
                <div style={{ backgroundColor: t.bgCard, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}`, boxShadow: `0 2px 4px rgba(0,0,0,0.02)` }}>
                  <strong>Passo 4:</strong> Você verá uma chave padrão na tela. Copie essa longa sequência de letras e números.
                </div>
                <div style={{ backgroundColor: t.bgCard, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.success}`, boxShadow: `0 2px 4px rgba(0,0,0,0.02)` }}>
                  <strong>Passo 5:</strong> Cole a chave no campo do aplicativo! <br/><br/><span style={{ fontSize: "11px", color: t.textMuted }}>Nota: É normal que a nuvem do OpenWeather demore até 2 horas para ativar uma chave recém-criada.</span>
                </div>
              </div>

              <div style={{ padding: "15px", backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}` }}>
                <button 
                  onClick={() => setShowWeatherHelp(false)}
                  style={{ width: "100%", padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px" }}
                >
                  Entendi, Fechar
                </button>
              </div>

            </div>
          </div>
        )}

        {/* 1. ASSISTENTE PASSO A PASSO DE CARTÃO ÚNICO (1º ACESSO + INSTALAÇÃO + GRAVADOR USB OTG) */}
        {showTutorial && (() => {
          const s1Ok = wizStep1Done || usbStatus.connected;
          const s2Ok = wizStep2Done || flashState.done;
          const s3Ok = wizStep3Done || (wizStep === 4 && connStatus === 'success');
          const s4Ok = wizStep === 4 && connStatus === 'success';
          const stepStates = [s1Ok, s2Ok, s3Ok, s4Ok];
          const progressPct = s4Ok ? 100 : (wizStep - 1) * 25 + (stepStates[wizStep - 1] ? 25 : 0);

          return (
            <div
              onClick={() => { if (!flashState.active) handleFinishOnboarding(); }}
              style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.86)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}
            >
              <div
                onClick={e => e.stopPropagation()}
                className="animate-slide-up"
                style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "92%", maxWidth: "450px", maxHeight: "88vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }}
              >
                {/* CABEÇALHO COM PROGRESSO DE 4 ETAPAS */}
                <div style={{ padding: "18px 18px 14px 18px", backgroundColor: t.bgHeader, borderBottom: `1px solid ${t.border}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                    <span style={{ fontSize: "11px", fontWeight: "800", color: s4Ok ? t.success : t.accent, textTransform: "uppercase" }}>
                      {s4Ok ? "✅ 100% Concluído" : `Passo ${wizStep} de 4 • ${progressPct}%`}
                    </span>
                    <button
                      disabled={flashState.active}
                      onClick={handleFinishOnboarding}
                      style={{ background: "transparent", border: "none", color: t.textMuted, fontSize: "16px", fontWeight: "800", padding: "2px 6px", opacity: flashState.active ? 0.35 : 1 }}
                    >
                      ✕
                    </button>
                  </div>

                  <h2
                    onClick={wizStep === 2 ? handleUsbSecretTap : undefined}
                    style={{ margin: "0 0 10px 0", color: t.textMain, fontSize: "18.5px", fontWeight: "800", userSelect: "none", cursor: wizStep === 2 ? "pointer" : "default" }}
                  >
                    {wizMode === 'flasher' ? "Gravador Guiado USB OTG" : "Instalação Guiada Matrix Hub"}
                  </h2>

                  <div style={{ display: "flex", gap: "6px" }}>
                    {[1, 2, 3, 4].map((stNum, idx) => {
                      const isDone = stepStates[idx];
                      const isCurrent = wizStep === stNum;
                      const canJump = !flashState.active && (stNum < wizStep || (idx > 0 && stepStates[idx - 1]));
                      return (
                        <div
                          key={stNum}
                          onClick={() => { if (canJump) goToWizStep(stNum as 1 | 2 | 3 | 4); }}
                          style={{
                            flex: 1,
                            height: "6px",
                            borderRadius: "4px",
                            cursor: canJump ? "pointer" : "default",
                            backgroundColor: isDone ? t.success : isCurrent ? t.accent : `${t.accent}25`,
                            transition: "all 0.3s ease"
                          }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* ÁREA CENTRAL: EXIBE APENAS 1 CARTÃO POR VEZ */}
                <div className="no-scrollbar" style={{ flex: 1, padding: "16px", overflowY: "auto", backgroundColor: t.bgCardInner, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                  
                  {/* CARTÃO 1: CONECTAR CABO USB OTG */}
                  {wizStep === 1 && (
                    <div key="wiz-card-1" className={wizAnim} style={{ backgroundColor: s1Ok ? `${t.success}0D` : t.bgCard, padding: "18px 16px", borderRadius: "16px", border: `2px solid ${s1Ok ? t.success : t.accent}`, transition: "border-color 0.3s ease, background-color 0.3s ease" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontWeight: "800", fontSize: "14px", color: s1Ok ? t.success : t.textMain, display: "flex", alignItems: "center", gap: "6px" }}>
                          {s1Ok && <CheckBadgeIcon size={17} color={t.success} />}
                          1. Conectar Cabo USB OTG
                        </span>
                        <span style={{ fontSize: "10px", fontWeight: "800", padding: "4px 9px", borderRadius: "10px", backgroundColor: s1Ok ? `${t.success}20` : `${t.accent}20`, color: s1Ok ? t.success : t.accent }}>
                          {s1Ok ? "VERIFICADO" : "AGUARDANDO"}
                        </span>
                      </div>

                      <WizardStepGraphic step={1} done={s1Ok} activeColor={s1Ok ? t.success : t.accent} mutedColor={t.textMuted} bgInner={t.bgCardInner} />

                      <p style={{ margin: "0 0 12px 0", fontSize: "13px", color: t.textSub, lineHeight: "1.5", textAlign: "justify" }}>
                        Plugue um <strong>adaptador OTG</strong> na entrada do seu celular e conecte o <strong>cabo USB de dados</strong> diretamente na placa do letreiro.
                      </p>

                      <div style={{ padding: "11px 12px", borderRadius: "10px", backgroundColor: s1Ok ? `${t.success}15` : t.bgCardInner, border: `1px solid ${s1Ok ? `${t.success}55` : t.borderInput}`, color: s1Ok ? t.success : t.textMuted, fontSize: "12px", fontWeight: "700", lineHeight: "1.45" }}>
                        {wizAutoTransitionMsg || (s1Ok
                          ? `✅ Letreiro detectado (${usbStatus.chipName || "USB OK"})!`
                          : "🔌 Aguardando conexão física do cabo USB... Assim que plugar, este cartão ficará verde automaticamente.")}
                      </div>

                      {!s1Ok && (
                        <p style={{ margin: "10px 0 0 0", fontSize: "11px", color: t.textMuted, lineHeight: "1.4" }}>
                          Dica: Caso os LEDs acendam mas o cartão não fique verde, troque o cabo USB (alguns cabos possuem apenas fios de carga, sem dados).
                        </p>
                      )}

                      {wizMode === 'install' && !s1Ok && (
                        <button
                          onClick={() => {
                            setWizStep1Done(true);
                            setWizStep2Done(true);
                            goToWizStep(3);
                          }}
                          style={{ width: "100%", marginTop: "12px", padding: "9px", background: "transparent", border: `1px dashed ${t.borderInput}`, borderRadius: "9px", color: t.textSub, fontSize: "11.5px", fontWeight: "700" }}
                        >
                          Meu letreiro já tem o código gravado → Verificar Wi-Fi
                        </button>
                      )}
                    </div>
                  )}

                  {/* CARTÃO 2: DESCARREGAR O CÓDIGO NO LETREIRO (+ EASTER EGG DEV 3 TOQUES) */}
                  {wizStep === 2 && (
                    <div key="wiz-card-2" className={wizAnim} style={{ backgroundColor: s2Ok ? `${t.success}0D` : t.bgCard, padding: "18px 16px", borderRadius: "16px", border: `2px solid ${flashState.error ? t.error : s2Ok ? t.success : t.accent}`, transition: "border-color 0.3s ease, background-color 0.3s ease" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                        <span
                          onClick={handleUsbSecretTap}
                          style={{ fontWeight: "800", fontSize: "14px", color: s2Ok ? t.success : t.textMain, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", userSelect: "none" }}
                        >
                          {s2Ok ? <CheckBadgeIcon size={17} color={t.success} /> : <Cpu size={16} color={t.accent} />}
                          2. Descarregar Código
                        </span>
                        <span style={{ fontSize: "10px", fontWeight: "800", padding: "4px 9px", borderRadius: "10px", backgroundColor: s2Ok ? `${t.success}20` : usbDevUnlocked ? `${t.accent}25` : `${t.accent}15`, color: s2Ok ? t.success : t.accent }}>
                          {s2Ok ? "GRAVADO" : usbDevUnlocked ? "🛠️ DEV ATIVO" : "PRONTO"}
                        </span>
                      </div>

                      <WizardStepGraphic step={2} done={s2Ok} activeColor={s2Ok ? t.success : t.accent} mutedColor={t.textMuted} bgInner={t.bgCardInner} />

                      {!usbDevUnlocked ? (
                        <p style={{ margin: "0 0 12px 0", fontSize: "13px", color: t.textSub, lineHeight: "1.5", textAlign: "justify" }}>
                          O firmware oficial já está embutido no aplicativo. Toque abaixo para transferir o sistema para o letreiro e aguarde concluir em <strong>100%</strong>.
                        </p>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "12px" }}>
                          <div style={{ padding: "10px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}` }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                              <span style={{ fontSize: "11px", fontWeight: "800", color: usbStatus.connected ? t.success : t.textMuted }}>
                                {usbStatus.connected ? `✅ ${usbStatus.chipName}` : "🔌 Sem Placa USB"}
                              </span>
                              <div style={{ display: "flex", gap: "6px" }}>
                                <button disabled={flashState.active} onClick={handleCheckUsb} style={{ padding: "5px 9px", backgroundColor: t.bgCard, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "7px", fontSize: "10.5px", fontWeight: "700" }}>Detectar</button>
                                {usbStatus.connected && !usbStatus.hasPermission && (
                                  <button disabled={flashState.active} onClick={handleRequestUsbPerm} style={{ padding: "5px 9px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "7px", fontSize: "10.5px", fontWeight: "700" }}>Autorizar</button>
                                )}
                              </div>
                            </div>
                            <SegmentedOption
                              label1="Oficial Embutido"
                              label2=".bin Externo"
                              isFirstSelected={fwSource === 'bundled'}
                              onChange={(isFirst: boolean) => { if (!flashState.active) setFwSource(isFirst ? 'bundled' : 'external'); }}
                            />
                            {fwSource === 'external' && (
                              <div style={{ marginTop: "8px" }}>
                                <input id="binFileInputWiz" type="file" accept=".bin,.gz,application/octet-stream" onChange={handleSelectBinFile} style={{ display: "none" }} />
                                <button
                                  disabled={flashState.active}
                                  onClick={() => document.getElementById('binFileInputWiz')?.click()}
                                  style={{ width: "100%", padding: "10px", backgroundColor: t.bgCard, color: t.textMain, border: `1px dashed ${t.accent}`, borderRadius: "8px", fontSize: "11.5px", fontWeight: "700", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                                >
                                  <Upload size={14} color={t.accent} />
                                  {externalBin ? `${externalBin.name} (${externalBin.sizeKb} KB)` : "Escolher arquivo .bin / .bin.gz"}
                                </button>
                              </div>
                            )}
                          </div>

                          <div style={{ padding: "10px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}` }}>
                            <label style={{ display: "block", fontSize: "10.5px", color: t.textMuted, fontWeight: "800", marginBottom: "6px" }}>VELOCIDADE SERIAL (BAUD RATE)</label>
                            <SegmentedOption
                              label1="Segura (115.200)"
                              label2="Rápida (230.400)"
                              isFirstSelected={usbBaud === 115200}
                              onChange={(isFirst: boolean) => { if (!flashState.active) setUsbBaud(isFirst ? 115200 : 230400); }}
                            />
                            <div style={{ marginTop: "8px" }}>
                              <Toggle label="Boot Manual (Botão FLASH)" checked={manualBoot} onChange={(v: boolean) => { if (!flashState.active) setManualBoot(v); }} />
                            </div>
                          </div>
                        </div>
                      )}

                      {(flashState.active || s2Ok || flashState.error) && (
                        <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: t.bgCardInner, border: `1px solid ${flashState.error ? t.error : s2Ok ? `${t.success}60` : t.borderInput}`, marginBottom: "12px" }}>
                          {!flashState.error && (
                            <>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: "800", marginBottom: "6px", color: s2Ok ? t.success : t.accent }}>
                                <span>{s2Ok ? "✅ Gravação Concluída!" : "⏳ Gravando no Letreiro..."}</span>
                                <span>{s2Ok ? 100 : flashState.progress}%</span>
                              </div>
                              <div style={{ width: "100%", height: "11px", backgroundColor: t.bgCard, borderRadius: "6px", overflow: "hidden", border: `1px solid ${t.borderInput}` }}>
                                <div style={{ width: `${s2Ok ? 100 : flashState.progress}%`, height: "100%", backgroundColor: s2Ok ? t.success : t.accent, transition: "width 0.25s ease" }} />
                              </div>
                            </>
                          )}
                          {(wizAutoTransitionMsg || flashState.statusMsg) && !flashState.error && (
                            <p style={{ margin: "8px 0 0 0", fontSize: "11.5px", color: s2Ok ? t.success : t.textSub, fontWeight: "700" }}>
                              {wizAutoTransitionMsg || flashState.statusMsg}
                            </p>
                          )}
                          {flashState.active && (
                            <p style={{ margin: "6px 0 0 0", fontSize: "11px", color: t.accent, fontWeight: "700" }}>
                              Não desconecte o cabo USB até chegar em 100%.
                            </p>
                          )}
                          {flashState.error && (
                            <div style={{ color: t.error, fontSize: "11.5px", fontWeight: "700", lineHeight: "1.45" }}>
                              ❌ {flashState.error}
                            </div>
                          )}
                        </div>
                      )}

                      {usbDevUnlocked && flashState.logs.length > 0 && (
                        <div className="no-scrollbar" style={{ padding: "9px 10px", borderRadius: "8px", backgroundColor: "#0d0d14", border: `1px solid ${t.borderInput}`, maxHeight: "100px", overflowY: "auto", fontFamily: "monospace", fontSize: "10px", color: "#cdd6f4", lineHeight: "1.45", marginBottom: "12px" }}>
                          {flashState.logs.map((ln, idx) => (
                            <div key={idx} style={{ color: ln.includes("[ERRO]") ? "#f38ba8" : ln.includes("[OK]") ? "#a6e3a1" : "#cdd6f4" }}>{ln}</div>
                          ))}
                        </div>
                      )}

                      <button
                        disabled={flashState.active}
                        onClick={handleWizardFlash}
                        style={{ width: "100%", padding: "13px", backgroundColor: flashState.active ? t.borderInput : s2Ok ? t.bgCardInner : t.accent, color: s2Ok ? t.textMain : "#fff", border: s2Ok ? `1px solid ${t.borderInput}` : "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px", boxShadow: (flashState.active || s2Ok) ? "none" : `0 4px 12px ${t.accent}40` }}
                      >
                        {flashState.active ? "Transferindo Código..." : s2Ok ? "Gravar Código Novamente" : "Iniciar Gravação no Letreiro"}
                      </button>

                      {!flashState.active && !s2Ok && (
                        <button
                          onClick={() => {
                            setWizStep2Done(true);
                            goToWizStep(3);
                          }}
                          style={{ width: "100%", marginTop: "10px", padding: "8px", background: "transparent", border: "none", color: t.textMuted, fontSize: "11.5px", fontWeight: "700" }}
                        >
                          Código já instalado → Verificar Wi-Fi
                        </button>
                      )}
                    </div>
                  )}

                  {/* CARTÃO 3: CONECTAR AO PAINEL_MATRIX IN-APP + ESCOLHER WI-FI 2.4 GHZ */}
                  {wizStep === 3 && (
                    <div key="wiz-card-3" className={wizAnim} style={{ backgroundColor: s3Ok ? `${t.success}0D` : t.bgCard, padding: "18px 16px", borderRadius: "16px", border: `2px solid ${s3Ok ? t.success : t.accent}`, transition: "border-color 0.3s ease, background-color 0.3s ease" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontWeight: "800", fontSize: "14px", color: s3Ok ? t.success : t.textMain, display: "flex", alignItems: "center", gap: "6px" }}>
                          {s3Ok && <CheckBadgeIcon size={17} color={t.success} />}
                          3. Wi-Fi do Ambiente (2.4 GHz)
                        </span>
                        <span style={{ fontSize: "10px", fontWeight: "800", padding: "4px 9px", borderRadius: "10px", backgroundColor: (s3Ok || wizApConnected) ? `${t.success}20` : `${t.accent}20`, color: (s3Ok || wizApConnected) ? t.success : t.accent }}>
                          {s3Ok ? "CONECTADO" : wizApConnected ? "NO LETREIRO" : wizWifiBusy !== 'idle' ? "CONECTANDO..." : "AGUARDANDO"}
                        </span>
                      </div>

                      <WizardStepGraphic step={3} done={s3Ok} activeColor={s3Ok ? t.success : t.accent} mutedColor={t.textMuted} bgInner={t.bgCardInner} />

                      {s3Ok ? (
                        <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: `${t.success}15`, border: `1px solid ${t.success}55`, color: t.success, fontSize: "12.5px", fontWeight: "800", lineHeight: "1.45" }}>
                          {wizAutoTransitionMsg || wizWifiMsg || "✅ Wi-Fi confirmado com sucesso!"}
                        </div>
                      ) : !wizApConnected ? (
                        <>
                          <p style={{ margin: "0 0 12px 0", fontSize: "12.5px", color: t.textSub, lineHeight: "1.5", textAlign: "justify" }}>
                            Desconecte o cabo OTG do celular e ligue o letreiro na <strong>fonte USB 5V</strong>. Se o visor exibir <strong>"Painel_Matrix"</strong>, toque abaixo para configurar o Wi-Fi sem sair desta tela:
                          </p>

                          <button
                            disabled={wizWifiBusy !== 'idle'}
                            onClick={handleWizardConnectAp}
                            style={{ width: "100%", padding: "13px", backgroundColor: wizWifiBusy === 'ap_connecting' ? t.borderInput : t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px", boxShadow: wizWifiBusy === 'ap_connecting' ? "none" : `0 4px 12px ${t.accent}40` }}
                          >
                            {wizWifiBusy === 'ap_connecting' ? "Confirme na janela do Android..." : "📡 Conectar ao Letreiro (Painel_Matrix)"}
                          </button>

                          <div style={{ marginTop: "10px", padding: "10px 11px", borderRadius: "9px", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                            <span style={{ fontSize: "11px", color: t.textMuted, lineHeight: "1.35" }}>
                              🔄 Caso o letreiro já conheça o Wi-Fi local, ele será detectado sozinho aqui.
                            </span>
                            <button
                              disabled={wizWifiBusy !== 'idle'}
                              onClick={() => checkWizardLanSilently(true)}
                              style={{ padding: "6px 10px", backgroundColor: t.bgCard, color: t.accent, border: `1px solid ${t.accent}50`, borderRadius: "7px", fontSize: "11px", fontWeight: "800", whiteSpace: "nowrap" }}
                            >
                              {wizWifiBusy === 'checking' ? "Buscando..." : "Verificar"}
                            </button>
                          </div>

                          {wizWifiMsg && (
                            <div style={{ marginTop: "10px", padding: "9px 11px", borderRadius: "8px", backgroundColor: `${t.accent}15`, color: t.textMain, fontSize: "11.5px", fontWeight: "700", lineHeight: "1.4" }}>
                              {wizWifiMsg}
                            </div>
                          )}

                          {!wizShowApFallback ? (
                            <button
                              onClick={() => setWizShowApFallback(true)}
                              style={{ width: "100%", marginTop: "10px", padding: "6px", background: "transparent", border: "none", color: t.textMuted, fontSize: "11px", fontWeight: "700" }}
                            >
                              Prefere abrir os Ajustes Wi-Fi do celular manualmente?
                            </button>
                          ) : (
                            <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                              {isAndroidNative() && (
                                <button
                                  onClick={() => { MatrixNative.openWifiSettings().catch(() => {}); }}
                                  style={{ flex: 1, padding: "10px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontWeight: "700", fontSize: "11.5px" }}
                                >
                                  Abrir Ajustes Wi-Fi
                                </button>
                              )}
                              <button
                                onClick={() => checkWizardLanSilently(true)}
                                style={{ flex: 1, padding: "10px", backgroundColor: t.bgCardInner, color: t.accent, border: `1px solid ${t.accent}50`, borderRadius: "8px", fontWeight: "800", fontSize: "11.5px" }}
                              >
                                Já Configurei →
                              </button>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {/* CONECTADO AO PAINEL_MATRIX DENTRO DO CARD 3 */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 11px", borderRadius: "9px", backgroundColor: `${t.success}15`, border: `1px solid ${t.success}45`, marginBottom: "10px" }}>
                            <span style={{ fontSize: "11.5px", fontWeight: "800", color: t.success }}>
                              ✅ Vinculado ao Painel_Matrix
                            </span>
                            <button
                              disabled={wizWifiBusy !== 'idle'}
                              onClick={handleWizardRescanAp}
                              style={{ padding: "5px 9px", backgroundColor: t.bgCard, color: t.accent, border: `1px solid ${t.borderInput}`, borderRadius: "7px", fontSize: "10.5px", fontWeight: "800" }}
                            >
                              {wizWifiBusy === 'scanning' ? "Buscando..." : "🔄 Rebuscar"}
                            </button>
                          </div>

                          {wizUsbNets.length > 0 && (
                            <div className="no-scrollbar" style={{ display: "flex", flexWrap: "wrap", gap: "6px", maxHeight: "115px", overflowY: "auto", marginBottom: "10px", padding: "2px 0" }}>
                              {wizUsbNets.map((net) => {
                                const hasKnownPass = Boolean(wifiPassVault[net.ssid]) || Boolean(net.savedOnBoard);
                                const isSelected = wizWifiSsid === net.ssid;
                                return (
                                  <button
                                    key={net.ssid}
                                    onClick={() => handleSelectWizardNetwork(net)}
                                    style={{ padding: "7px 11px", borderRadius: "16px", fontSize: "11.5px", fontWeight: "700", border: `1.5px solid ${isSelected ? t.accent : hasKnownPass ? `${t.success}70` : t.borderInput}`, backgroundColor: isSelected ? `${t.accent}22` : t.bgCardInner, color: isSelected ? t.accent : t.textMain, display: "flex", alignItems: "center", gap: "5px" }}
                                  >
                                    <span>📶 {net.ssid}</span>
                                    {hasKnownPass && <span title="Senha salva">🔑</span>}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                            <input
                              type="text"
                              value={wizWifiSsid}
                              onChange={(e) => {
                                const typed = e.target.value;
                                setWizWifiSsid(typed);
                                setWizSelectedSavedOnBoard(false);
                                if (wifiPassVault[typed.trim()]) {
                                  setWizWifiPass(wifiPassVault[typed.trim()]);
                                  setWizAutoFilledHint("🔑 Senha preenchida automaticamente.");
                                } else {
                                  setWizAutoFilledHint("");
                                }
                              }}
                              placeholder="Nome da rede Wi-Fi (2.4 GHz)"
                              style={{ width: "100%", padding: "12px", borderRadius: "9px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
                            />

                            <div style={{ display: "flex", alignItems: "center", backgroundColor: t.bgCardInner, border: `1px solid ${t.borderInput}`, borderRadius: "9px", paddingRight: "10px" }}>
                              <input
                                type={wizShowPass ? "text" : "password"}
                                value={wizWifiPass}
                                onChange={(e) => {
                                  setWizWifiPass(e.target.value);
                                  if (wizAutoFilledHint) setWizAutoFilledHint("");
                                }}
                                placeholder={wizSelectedSavedOnBoard ? "Senha salva no letreiro (opcional)" : "Senha do Wi-Fi"}
                                style={{ flex: 1, padding: "12px", border: "none", backgroundColor: "transparent", color: t.textMain, fontSize: "13px", outline: "none" }}
                              />
                              <button
                                type="button"
                                onClick={() => setWizShowPass(!wizShowPass)}
                                style={{ background: "transparent", border: "none", color: t.textMuted, padding: "4px", display: "flex" }}
                              >
                                {wizShowPass ? <EyeOff size={17} /> : <Eye size={17} />}
                              </button>
                            </div>

                            {wizAutoFilledHint && (
                              <div style={{ fontSize: "11px", color: t.success, fontWeight: "700", padding: "0 2px" }}>
                                {wizAutoFilledHint}
                              </div>
                            )}

                            <button
                              disabled={wizWifiBusy !== 'idle'}
                              onClick={handleWizardApConfigureWifi}
                              style={{ width: "100%", padding: "13px", backgroundColor: wizWifiBusy === 'connecting' ? t.borderInput : t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px", marginTop: "2px" }}
                            >
                              {wizWifiBusy === 'connecting' ? "Conectando letreiro ao roteador (~12s)..." : "Conectar Letreiro e Validar Wi-Fi"}
                            </button>
                          </div>

                          {wizWifiMsg && (
                            <div style={{ marginTop: "10px", padding: "9px 11px", borderRadius: "8px", backgroundColor: wizWifiMsg.startsWith("⚠️") ? `${t.error}15` : `${t.accent}15`, color: wizWifiMsg.startsWith("⚠️") ? t.error : t.textMain, fontSize: "11.5px", fontWeight: "700", lineHeight: "1.4" }}>
                              {wizWifiMsg}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* CARTÃO 4: PAREAMENTO FINAL E CONCLUSÃO 100% */}
                  {wizStep === 4 && (
                    <div key="wiz-card-4" className={wizAnim} style={{ backgroundColor: s4Ok ? `${t.success}0D` : t.bgCard, padding: "18px 16px", borderRadius: "16px", border: `2px solid ${s4Ok ? t.success : t.accent}`, transition: "border-color 0.3s ease, background-color 0.3s ease" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontWeight: "800", fontSize: "14px", color: s4Ok ? t.success : t.textMain, display: "flex", alignItems: "center", gap: "6px" }}>
                          {s4Ok && <CheckBadgeIcon size={17} color={t.success} />}
                          4. Vínculo Final Sem Fio
                        </span>
                        <span style={{ fontSize: "10px", fontWeight: "800", padding: "4px 9px", borderRadius: "10px", backgroundColor: s4Ok ? `${t.success}20` : `${t.accent}20`, color: s4Ok ? t.success : t.accent }}>
                          {s4Ok ? "100% ONLINE" : "VERIFICANDO..."}
                        </span>
                      </div>

                      <WizardStepGraphic step={4} done={s4Ok} activeColor={s4Ok ? t.success : t.accent} mutedColor={t.textMuted} bgInner={t.bgCardInner} />

                      {s4Ok ? (
                        <div style={{ padding: "14px 12px", borderRadius: "11px", backgroundColor: `${t.success}15`, border: `1px solid ${t.success}55`, color: t.success, fontWeight: "800", fontSize: "12.5px", lineHeight: "1.5", textAlign: "center" }}>
                          🎉 Procedimento 100% Concluído!<br/>
                          <span style={{ fontWeight: "600", color: t.textMain, fontSize: "12px" }}>
                            O letreiro está Online (<strong>{config.ip}</strong>) e sincronizado. Você já pode remover o cabo OTG do celular e mantê-lo na tomada 5V.
                          </span>
                        </div>
                      ) : (
                        <>
                          <p style={{ margin: "0 0 12px 0", fontSize: "12.5px", color: t.textSub, lineHeight: "1.5", textAlign: "justify" }}>
                            Validando comunicação sem fio com o letreiro na sua rede Wi-Fi (você já pode desconectar o cabo OTG e ligar o painel na fonte 5V):
                          </p>
                          <button
                            disabled={isScanningRadar || connStatus === 'testing'}
                            onClick={() => {
                              const ipTry = (wizDetectedIp || config.ip).trim();
                              if (ipTry) handleTestConnection(ipTry);
                              else handleRadarDiscovery();
                            }}
                            style={{ width: "100%", padding: "13px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "12.5px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
                          >
                            <RadarIcon size={17} spinning={isScanningRadar || connStatus === 'testing'} />
                            {(isScanningRadar || connStatus === 'testing') ? "Verificando conexão na rede..." : "Verificar e Conectar Agora"}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                </div>

                {/* RODAPÉ CONTEXTUAL */}
                <div style={{ padding: "14px 16px", backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}`, display: "flex", gap: "10px" }}>
                  {wizStep > 1 && !s4Ok ? (
                    <button
                      disabled={flashState.active}
                      onClick={() => goToWizStep((wizStep - 1) as 1 | 2 | 3)}
                      style={{ flex: 1, padding: "13px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "700", fontSize: "12.5px", opacity: flashState.active ? 0.45 : 1 }}
                    >
                      ← Passo Anterior
                    </button>
                  ) : !s4Ok ? (
                    <button
                      disabled={flashState.active}
                      onClick={handleFinishOnboarding}
                      style={{ flex: 1, padding: "13px", backgroundColor: t.bgCardInner, color: t.textMuted, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "700", fontSize: "12.5px", opacity: flashState.active ? 0.45 : 1 }}
                    >
                      Fechar
                    </button>
                  ) : null}

                  {wizStep < 4 && stepStates[wizStep - 1] && (
                    <button
                      disabled={flashState.active}
                      onClick={() => goToWizStep((wizStep + 1) as 2 | 3 | 4)}
                      style={{ flex: 1.4, padding: "13px", backgroundColor: t.success, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                    >
                      Próximo Passo →
                    </button>
                  )}

                  {wizStep === 4 && (
                    <button
                      onClick={handleFinishOnboarding}
                      style={{ flex: 1.5, padding: "13px", backgroundColor: s4Ok ? t.success : t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13.5px", boxShadow: s4Ok ? `0 4px 14px ${t.success}40` : "none" }}
                    >
                      {s4Ok ? "Concluir (100%)" : "Usar o Aplicativo"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 2. MODAL DA STACK TECNOLÓGICA (COM PAINEL LED ANIMADO) */}
        {showTechStack && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }} onClick={() => setShowTechStack(false)}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "90%", maxWidth: "450px", height: "80vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }} onClick={e => e.stopPropagation()}>
              
              <div style={{ padding: "30px 20px 20px 20px", backgroundColor: t.bgHeader, textAlign: "center", borderBottom: `1px solid ${t.border}` }}>
                
                {/* O LETREIRO ANIMADO AGORA É O PRÓPRIO TÍTULO DO MODAL */}
                <div className="marquee-wrapper">
                   <div className="marquee-content">
                      {['T','E','C','H',' ','S','T','A','C','K'].map((char, charIdx) => (
                        char === ' ' ? <div key={charIdx} style={{ width: "10px" }} /> :
                        <div key={charIdx} className="led-letter">
                          {LED_FONT[char].map((dot, dotIdx) => (
                            <div key={dotIdx} className="led-dot" style={{ backgroundColor: dot ? t.accent : '#11111b', boxShadow: dot ? `0 0 4px ${t.accent}` : 'none', opacity: dot ? 1 : 0.2 }} />
                          ))}
                        </div>
                      ))}
                   </div>
                </div>
              </div>

              <div className="no-scrollbar" style={{ flex: 1, padding: "15px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px", backgroundColor: t.bgApp }}>
                {[
                  { title: "Interface Unificada", desc: "React + TypeScript + Vite", version: "v19.2 / v6.0", icon: "⚛️" },
                  { title: "Design & Pixel Art", desc: "CSS-in-JS + Lucide Icons", version: "v1.29", icon: "🎨" },
                  { title: "Motores Nativos", desc: "Capacitor 8 & Tauri 2", version: "Java / Rust", icon: "📱" },
                  { title: "Gravação Física", desc: "USB OTG (SLIP) & esptool", version: "Android / Win", icon: "🔌" },
                  { title: "Sync Bidirecional", desc: "REST HTTP/1.1 + Radar UDP", version: "Port 80 / 8888", icon: "📡" },
                  { title: "Hardware & Core", desc: "ESP8266 + MAX7219 8x64", version: "EEPROM SSOT", icon: "⚙️" }
                ].map((item, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "15px", backgroundColor: t.bgCard, borderRadius: "12px", border: `1px solid ${t.borderInput}`, boxShadow: "0 2px 4px rgba(0,0,0,0.02)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <div style={{ fontSize: "22px" }}>{item.icon}</div>
                        <div style={{ display: "flex", flexDirection: "column" }}>
                          <span style={{ fontSize: "12px", color: t.accent, fontWeight: "800", textTransform: "uppercase" }}>{item.title}</span>
                          <span style={{ fontSize: "13px", color: t.textMain, fontWeight: "600" }}>{item.desc}</span>
                        </div>
                    </div>
                    <div style={{ padding: "4px 8px", backgroundColor: `${t.accent}15`, color: t.accent, borderRadius: "6px", fontSize: "10px", fontWeight: "800", border: `1px solid ${t.accent}40`, whiteSpace: "nowrap" }}>
                        {item.version}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ padding: "15px", backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}` }}>
                <button 
                  onClick={() => setShowTechStack(false)}
                  onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"}
                  style={{ width: "100%", padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px", transition: "transform 0.15s ease" }}
                >
                  Voltar
                </button>
              </div>

            </div>
          </div>
        )}

        {/* MODAL DO BACKLOG DE VERSÕES (SEMPRE EXIBE A MAIS ATUAL NO TOPO) */}
        {showChangelog && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "90%", maxWidth: "450px", height: "84vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              
              <div style={{ padding: "24px 20px 16px 20px", backgroundColor: t.bgHeader, textAlign: "center", borderBottom: `1px solid ${t.border}` }}>
                <h2 style={{ margin: "0 0 4px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>Histórico de Versões</h2>
                <p style={{ margin: "0", color: t.accent, fontSize: "12.5px", fontWeight: "700" }}>Versão Instalada: v{APP_VERSION}</p>
              </div>

              <div className="no-scrollbar" style={{ flex: 1, padding: "16px", overflowY: "auto", fontSize: "12.5px", color: t.textSub, lineHeight: "1.55", display: "flex", flexDirection: "column", gap: "14px", backgroundColor: t.bgCardInner }}>
                {RELEASE_HISTORY.map((rel, idx) => (
                  <div key={rel.version} style={{ backgroundColor: t.bgCard, padding: "16px", borderRadius: "14px", border: `1px solid ${idx === 0 ? t.accent : t.borderInput}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                      <span style={{ fontSize: "15px", fontWeight: "800", color: idx === 0 ? t.accent : t.textMain }}>
                        Versão {rel.version}
                      </span>
                      <span style={{ padding: "3px 8px", borderRadius: "8px", fontSize: "10px", fontWeight: "800", backgroundColor: idx === 0 ? `${t.accent}20` : t.bgCardInner, color: idx === 0 ? t.accent : t.textMuted, border: `1px solid ${idx === 0 ? `${t.accent}50` : t.borderInput}` }}>
                        {rel.tag}
                      </span>
                    </div>
                    <p style={{ margin: "0 0 10px 0", fontSize: "11.5px", color: t.textMuted, fontWeight: "600" }}>{rel.subtitle}</p>
                    <ul style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "7px", textAlign: "justify" }}>
                      {rel.items.map((it, i) => (
                        <li key={i}><strong style={{ color: t.textMain }}>{it.title}:</strong> {it.desc}</li>
                      ))}
                    </ul>
                  </div>
                ))}

                {signingInfo && (
                  <div style={{ padding: "12px", borderRadius: "12px", backgroundColor: t.bgCard, border: `1px solid ${t.borderInput}`, fontSize: "11px", textAlign: "left", lineHeight: "1.5", wordBreak: "break-all" }}>
                    <strong style={{ color: t.accent }}>🔐 Assinatura deste APK:</strong><br/>
                    <span>Modo: <strong style={{ color: t.textMain }}>{signingInfo.buildType}</strong> (Code {signingInfo.versionCode})</span><br/>
                    <span>SHA-256: <code style={{ color: t.textMain, fontSize: "10px" }}>{signingInfo.sha256}</code></span>
                  </div>
                )}
              </div>

              <div style={{ padding: "14px 16px", backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}`, display: "flex", gap: "10px" }}>
                <button 
                  onClick={() => setShowChangelog(false)}
                  style={{ flex: 1, padding: "13px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "700", fontSize: "13px" }}
                >
                  Fechar
                </button>
                <button 
                  onClick={() => { setShowChangelog(false); checkForUpdates(false); }}
                  style={{ flex: 1.4, padding: "13px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "800", fontSize: "13px" }}
                >
                  Procurar Atualização
                </button>
              </div>

            </div>
          </div>
        )}

        {/* 3. MODAL DO DESENVOLVEDOR (LINHA DO TEMPO CANON) */}
        {showDevProfile && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "90%", maxWidth: "450px", height: "80vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              
              <div style={{ padding: "30px 20px 20px 20px", backgroundColor: t.bgHeader, textAlign: "center", borderBottom: `1px solid ${t.border}` }}>
                <img src="/dev_profile.png" alt="Daniel Cunha" style={{ width: "100px", height: "100px", borderRadius: "50%", objectFit: "cover", border: `3px solid ${t.accent}`, margin: "0 auto 15px auto", display: "block" }} />
                <h2 style={{ margin: "0 0 5px 0", color: t.textMain, fontSize: "22px", fontWeight: "800" }}>Daniel Cunha</h2>
                <p style={{ margin: "0", color: t.accent, fontSize: "13px", fontWeight: "600" }}>Hardware & Software Engineer</p>
              </div>

              <div className="no-scrollbar" style={{ flex: 1, padding: "20px", overflowY: "auto", fontSize: "13px", color: t.textSub, lineHeight: "1.6", textAlign: "justify", display: "flex", flexDirection: "column", gap: "10px", backgroundColor: t.bgCardInner }}>
                <p style={{ margin: 0 }}>Formado Técnico Eletrônico pela ETE Júlio de Mesquita em 2003 e Bacharel em Ciência da Computação pela Estácio.</p>
                <p style={{ margin: 0 }}>Iniciou sua jornada na Canon do Brasil em 2003. Ao longo de 22 anos, atuou em diversas frentes críticas: da manutenção de fotônica, passando pelo treinamento da fábrica de reconstrução em Manaus, até a liderança de certificações junto à ANATEL.</p>
                <p style={{ margin: 0 }}>Em 2012, Daniel criou um sistema de controle baseado em web para o recebimento de equipamentos que revolucionou a logística interna. Essa iniciativa proativa lhe rendeu o honroso prêmio internacional <strong>Canon Spirit Awards</strong> em 2013.</p>
                <p style={{ margin: 0 }}>Atualmente, lidera projetos robustos mesclando Eletrônica, IoT e Engenharia de Software Full-Stack — unindo aplicações modernas em <strong>TypeScript</strong> (como o ecossistema mobile/embarcado <strong>Matrix Hub</strong>) a automações gerenciais com <strong>Python</strong>, <strong>Data Science</strong> (Pandas/Web Scraping) e Business Intelligence (Power BI).</p>
                <p style={{ margin: 0 }}>Entre seus principais sistemas corporativos destaca-se o <strong>Sistema Check-in (ERP Oficina Canon)</strong>: uma plataforma 100% em nuvem e Mobile-First (PWA) arquitetada em POO (<strong>Python/Flask</strong>, <strong>SQLAlchemy</strong> e <strong>PostgreSQL/Supabase</strong>) que integra <strong>Dashboard Executivo e Técnico</strong> em tempo real, check-in físico de ativos, Kanban de oficina MRO com requisições em PDF, Vitrine Comercial <em>Fast-Track</em>, motor automatizado de governança de SLA de faturamento e análise de viabilidade financeira.</p>
              </div>

              <div style={{ padding: "15px", backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}` }}>
                <button 
                  onClick={() => setShowDevProfile(false)}
                  onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"} onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"}
                  style={{ width: "100%", padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px", transition: "transform 0.15s ease" }}
                >
                  Voltar
                </button>
              </div>

            </div>
          </div>
        )}
      </div>
    </>
  );
}