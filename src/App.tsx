import { useState, useEffect } from "react";
import { CloudSun, Newspaper, MessageSquare, Settings, Info, RefreshCw, Send, Trash2, Plus, Wifi, Plug, MapPin, Usb, Sun, Moon, Monitor, HelpCircle } from "lucide-react";
import { CapacitorHttp } from '@capacitor/core';
import { ESPLoader } from "esptool-js";

// DECLARAÇÃO DOS PLUGINS NATIVOS
declare let serial: any;
declare let cordova: any;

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

  @keyframes fadeSlideUp {
    from { opacity: 0; transform: translateY(20px) scale(0.98); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .tab-anim { animation: fadeSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }

  /* Animação da Tela de Abertura (Splash) */
  @keyframes blinkDot {
    0% { opacity: 0; transform: scale(0.5); }
    100% { opacity: 1; transform: scale(1); box-shadow: 0 0 5px var(--accent); }
  }
  @keyframes fadeOutSplash {
    from { opacity: 1; }
    to { opacity: 0; visibility: hidden; }
  }
  .splash-screen {
    position: fixed; top: 0; left: 0; right: 0; bottom: 0;
    background-color: #11111b; z-index: 9999;
    display: flex; justify-content: center; align-items: center; 
    flex-direction: column;
    animation: fadeOutSplash 0.5s ease 2.5s forwards; 
  }
  .led-text-container {
    display: flex; gap: 8px; margin-bottom: 20px;
  }
  .led-letter {
    display: grid; grid-template-columns: repeat(3, 8px); gap: 2px;
  }
  .led-dot {
    width: 8px; height: 8px; border-radius: 50%;
    background-color: var(--accent);
    opacity: 0; 
  }

  input[type=range] { -webkit-appearance: none; width: 100%; background: transparent; margin: 10px 0; }
  input[type=range]:focus { outline: none; }
  input[type=range]::-webkit-slider-runnable-track { width: 100%; height: 6px; cursor: pointer; background: var(--borderInput); border-radius: 4px; transition: all 0.3s ease; }
  input[type=range]::-webkit-slider-thumb { height: 22px; width: 22px; border-radius: 50%; background: var(--accent); cursor: pointer; -webkit-appearance: none; margin-top: -8px; box-shadow: 0 4px 10px rgba(0,0,0,0.3); transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
  input[type=range]::-webkit-slider-thumb:active { transform: scale(1.2); }
`;

// ALFABETO 3x5 PIXEL ART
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
};

const THEMES = {
  dark: { bgApp: "#11111b", bgHeader: "#1e1e2e", bgCard: "#1e1e2e", bgCardInner: "#181825", textMain: "#cdd6f4", textSub: "#a6adc8", textMuted: "#6c7086", accent: "#89b4fa", border: "#313244", borderInput: "#45475a", toggleOnBg: "#a6e3a1", toggleOffBg: "#45475a", toggleKnob: "#fff", success: "#a6e3a1", error: "#f38ba8" },
  light: { bgApp: "#f4f5f7", bgHeader: "#ffffff", bgCard: "#ffffff", bgCardInner: "#f9fafb", textMain: "#2d3142", textSub: "#4c4f69", textMuted: "#8c8fa1", accent: "#1e66f5", border: "#e5e7eb", borderInput: "#d1d5db", toggleOnBg: "#40a02b", toggleOffBg: "#d1d5db", toggleKnob: "#ffffff", success: "#40a02b", error: "#d20f39" }
};

// ==========================================
// TRADUTOR: ESPTOOL-JS <---> CORDOVA SERIAL
// ==========================================
class CordovaTransport {
  public leftOver = new Uint8Array(0);
  private readBuffer: number[] = [];
  private readResolver: ((value: Uint8Array) => void) | null = null;
  private readBytesRequested: number = 0;
  private readTimeout: any = null; 
  public baudrate: number = 115200; 
  public slipReaderEnabled: boolean = false; 

  constructor() {
    console.log("[DEBUG] Transporte Iniciado. Escutando porta...");
    serial.registerReadCallback(
      (data: any) => {
        if (data && data.registerReadCallback) return;
        let view: Uint8Array;
        if (data instanceof ArrayBuffer) {
          view = new Uint8Array(data);
        } else if (typeof data === 'string') {
          const bin = atob(data);
          view = new Uint8Array(bin.length);
          for(let i=0; i<bin.length; i++) view[i] = bin.charCodeAt(i);
        } else if (data && typeof data === 'object') {
          const arr = Object.values(data);
          view = new Uint8Array(arr as number[]);
        } else {
          view = new Uint8Array(data);
        }
        if (view.length > 0) {
          console.log("[DEBUG] RX (Recebido):", view.length, "bytes.");
          for (let i = 0; i < view.length; i++) this.readBuffer.push(view[i]);
          this.checkRead();
        }
      },
      (err: any) => console.error("[DEBUG] Erro na leitura física:", err)
    );
  }

  private checkRead() {
    if (this.readResolver && this.readBuffer.length >= this.readBytesRequested) {
      if (this.readTimeout) clearTimeout(this.readTimeout); 
      const result = new Uint8Array(this.readBuffer.splice(0, this.readBuffer.length));
      const resolver = this.readResolver;
      this.readResolver = null;
      resolver(result);
    }
  }

  async connect(baudrate = 115200) { 
    this.baudrate = baudrate;
    console.log("[DEBUG] connect() chamado"); 
  }
  
  async disconnect() { 
    return new Promise((resolve) => serial.close(resolve, resolve)); 
  }

  async write(data: Uint8Array) {
    console.log("[DEBUG] TX (Enviado):", data.length, "bytes.");
    return new Promise<void>((resolve, reject) => {
      let hexString = '';
      for (let i = 0; i < data.length; i++) {
        let hex = data[i].toString(16);
        if (hex.length < 2) hex = '0' + hex;
        hexString += hex;
      }
      serial.writeHex(hexString, resolve, reject);
    });
  }

  async read(timeout = 5000, minData = 1): Promise<Uint8Array> {
    return new Promise((resolve) => {
      this.readBytesRequested = minData;
      this.readResolver = resolve;
      if (this.readTimeout) clearTimeout(this.readTimeout);
      this.readTimeout = setTimeout(() => {
        if (this.readResolver) {
          const result = new Uint8Array(this.readBuffer.splice(0, this.readBuffer.length));
          this.readResolver = null;
          resolve(result);
        }
      }, timeout);
      this.checkRead();
    });
  }

  // --- Retornamos os comandos para chamada simples (O segredo estará no ESPLoader abaixo) ---
  async setDTR(state: boolean) {
    return new Promise<void>(resolve => cordova.exec(resolve, resolve, "Serial", "setControlLines", [{ opts: { dtr: state } }]));
  }

  async setRTS(state: boolean) {
    return new Promise<void>(resolve => cordova.exec(resolve, resolve, "Serial", "setControlLines", [{ opts: { rts: state } }]));
  }

  getInfo() { return "Cordova USB Serial"; }
  getPid() { return 0x7523; }
  getVid() { return 0x1A86; }
  get device() { return { vendorId: 0x1A86, productId: 0x7523 }; }
  async readLoop() {}
  async waitForUnlock(_timeout: number) { return Promise.resolve(); }
  peek() { return new Uint8Array(this.readBuffer); }
  flushInput() { this.readBuffer = []; this.leftOver = new Uint8Array(0); }
  clearReadBuffer() { this.flushInput(); }
  async flushOutput() {}
  inWaiting() { return this.readBuffer.length; }
  trace(_msg: string) {}
}

// Relógios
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

type Phrase = { id: string; text: string };
const defaultConfig = {
  ip: "", general: { cycleInterval: 60, clockSlide: true, showSeconds: true, scrollSpeed: 25, clockIcon: "relogio" },
  weather: { enabled: false, apiKey: "", cityQuery: "", cityNameOnly: "", lat: "", lon: "", showCity: true, showTemp: true, showDesc: true, showMinMax: true },
  news: { enabled: false, source: "g1", newsUpdateInterval: 30 },
  phrases: { enabled: false, list: [] as Phrase[], randomOrder: false },
  greetings: { bomDia: { enabled: false, text: "" }, boaTarde: { enabled: false, text: "" }, boaNoite: { enabled: false, text: "" } }
};

export default function App() {
  const [activeTab, setActiveTab] = useState("weather");
  const [connStatus, setConnStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [cityResults, setCityResults] = useState<any[]>([]);
  const [newsPreview, setNewsPreview] = useState<string[]>([]);
  const [newPhrase, setNewPhrase] = useState("");
  const [showSplash, setShowSplash] = useState(true);

  // NOVOS ESTADOS PARA V1.0.0
  const [showTutorial, setShowTutorial] = useState(() => !localStorage.getItem("matrix_mobile_config")); // Abre se for a primeira vez
  const [showTechStack, setShowTechStack] = useState(false);
  const [showDevProfile, setShowDevProfile] = useState(false);
  const [showWeatherHelp, setShowWeatherHelp] = useState(false); // Modal da API Key
  const [taskLog, setTaskLog] = useState("");

  const [updateState, setUpdateState] = useState<{
    show: boolean; type: 'checking' | 'available' | 'success' | 'up-to-date' | 'error';
    version: string; notes: string; downloadUrl: string;
  }>({ show: false, type: 'checking', version: '', notes: '', downloadUrl: '' });

  const [flashState, setFlashState] = useState<{
    show: boolean; step: 'idle' | 'connecting' | 'flashing' | 'success' | 'error';
    progress: number; log: string;
  }>({ show: false, step: 'idle', progress: 0, log: 'Aguardando conexão OTG...' });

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

  const [config, setConfig] = useState<typeof defaultConfig>(() => {
    const saved = localStorage.getItem("matrix_mobile_config");
    if (saved) { try { return { ...defaultConfig, ...JSON.parse(saved) }; } catch (e) {} }
    return defaultConfig;
  });

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', t.accent);
    document.documentElement.style.setProperty('--borderInput', t.borderInput);
  }, [t]);

  useEffect(() => {
    if (showSplash) {
      const timer = setTimeout(() => setShowSplash(false), 2800);
      return () => clearTimeout(timer);
    }
  }, [showSplash]); 

  useEffect(() => {
    localStorage.setItem("matrix_mobile_config", JSON.stringify(config));
    if (connStatus === 'success') {
      const timeoutId = setTimeout(() => handleSyncToMatrix(), 800);
      return () => clearTimeout(timeoutId);
    }
  }, [config, connStatus]);

  useEffect(() => { if (config.ip) handleTestConnection(); }, []);

  const removeAcentos = (str: string) => str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

  const handleTestConnection = async () => {
    if (!config.ip) return;
    setConnStatus('testing'); 
    setTaskLog("Procurando letreiro na rede...");
    try {
      const res = await CapacitorHttp.post({ url: `http://${config.ip}/api/message`, headers: { "Content-Type": "application/json" }, data: { mode: "ping" } });
      if (res.status === 200) { 
        setConnStatus('success'); 
        setTaskLog("Conectado com sucesso!");
        setTimeout(() => setTaskLog(""), 3000); // Apaga após 3 seg
      }
      else { 
        setConnStatus('error'); 
        setTaskLog("Dispositivo recusou a conexão.");
      }
    } catch (error) { 
      setConnStatus('error'); 
      setTaskLog("Dispositivo offline ou IP incorreto."); 
    }
  };

  const handleSyncToMatrix = async () => {
    if (connStatus !== 'success') return;
    setTaskLog("Sincronizando configurações...");
    // ... payload continua igual ...
    const payload = {
      mode: "config", cycleDuration: config.general.cycleInterval, weatherEnabled: config.weather.enabled, newsEnabled: config.news.enabled, newsInterval: config.news.newsUpdateInterval, apiKey: config.weather.apiKey, lat: config.weather.lat, lon: config.weather.lon, cityName: config.weather.cityNameOnly, showCity: config.weather.showCity, showTemp: config.weather.showTemp, showDesc: config.weather.showDesc, showMinMax: config.weather.showMinMax, clockSlide: config.general.clockSlide, showSeconds: config.general.showSeconds, scrollSpeed: config.general.scrollSpeed, clockIcon: config.general.clockIcon, utcOffset: (new Date().getTimezoneOffset()) * -60, greetings: config.greetings, phrasesEnabled: config.phrases.enabled, randomPhrases: config.phrases.randomOrder,
      phrase1: config.phrases.list[0] ? removeAcentos(config.phrases.list[0].text).toUpperCase() : "", phrase2: config.phrases.list[1] ? removeAcentos(config.phrases.list[1].text).toUpperCase() : "", phrase3: config.phrases.list[2] ? removeAcentos(config.phrases.list[2].text).toUpperCase() : "", phrase4: config.phrases.list[3] ? removeAcentos(config.phrases.list[3].text).toUpperCase() : "", phrase5: config.phrases.list[4] ? removeAcentos(config.phrases.list[4].text).toUpperCase() : "",
    };
    try { 
      await CapacitorHttp.post({ url: `http://${config.ip}/api/message`, headers: { "Content-Type": "application/json" }, data: payload }); 
      setTaskLog("Placa sincronizada!");
    } catch (e) {
      setTaskLog("Erro ao sincronizar.");
    } finally { 
      setTimeout(() => setTaskLog(""), 3000);
    }
  };

  const handleSendImmediate = async (text: string) => {
    if (connStatus !== 'success') return;
    try { await CapacitorHttp.post({ url: `http://${config.ip}/api/message`, headers: { "Content-Type": "application/json" }, data: { mode: "phrase", text: removeAcentos(text).toUpperCase() } }); } catch (e) {}
  };

  useEffect(() => {
    const checkUpdateSilently = async () => {
      try {
        // Versão atual do aplicativo
        const currentVersion = "1.0.0"; 
        
        // Link real da API do GitHub
        const githubApiUrl = "https://api.github.com/repos/danielcunhagit/matrix-hub-mobile/releases/latest";
        
        const response = await CapacitorHttp.get({ url: githubApiUrl });
        
        if (response.status === 200 && response.data) {
          const latestVersion = response.data.tag_name.replace('v', ''); 
          const releaseNotes = response.data.body;
          const downloadUrl = response.data.assets && response.data.assets.length > 0 
                              ? response.data.assets[0].browser_download_url 
                              : response.data.html_url;

          // Se a versão for maior/diferente da 1.0.0, exibe o modal
          if (latestVersion !== currentVersion) {
            setUpdateState({ 
              show: true, 
              type: 'available', 
              version: latestVersion, 
              notes: releaseNotes || 'Nova atualização disponível no GitHub!',
              downloadUrl: downloadUrl 
            });
          }
        }
      } catch (error) {
        // Falha silenciosa: Repositório não encontrado ou sem internet. O App inicia normalmente.
      }
    };
    
    // Dá 5 segundos de fôlego para não travar a abertura inicial do App
    const timer = setTimeout(checkUpdateSilently, 5000);
    return () => clearTimeout(timer);
  }, []); 

  const handleStartDownload = () => {
    window.open(updateState.downloadUrl, '_blank');
    setUpdateState({ show: true, type: 'success', version: '', notes: '', downloadUrl: '' });
  };

  // INÍCIO DO PROCESSO DE GRAVAÇÃO OTG (CONEXÃO FÍSICA) - COM DEBUG
  const handleStartFlash = async () => {
    console.log("[DEBUG] handleStartFlash clicado!");
    setFlashState(prev => ({ ...prev, step: 'connecting', log: 'Carregando firmware interno...', progress: 2 }));
    
    let firmwareBuffer: ArrayBuffer;
    try {
      const response = await fetch('/MatrixHub.bin');
      if (!response.ok) throw new Error("Arquivo não encontrado.");
      firmwareBuffer = await response.arrayBuffer();
    } catch (err: any) {
      setFlashState({ show: true, step: 'error', progress: 0, log: `Erro interno: ${err.message}` });
      return;
    }

    setFlashState(prev => ({ ...prev, log: `Firmware lido. Solicitando USB...`, progress: 5 }));

    if (typeof serial === 'undefined') {
      setFlashState({ show: true, step: 'error', progress: 0, log: 'Driver nativo ausente. Teste via cabo OTG.' });
      return;
    }

    // 1. O Android pede acesso ao hardware
    serial.requestPermission(
      { baudRate: 115200 },
      () => {
        setFlashState(prev => ({ ...prev, log: 'Permissão concedida. Abrindo porta...', progress: 15 }));
        
        // 2. Abre a comporta
        serial.open(
          { baudRate: 115200, dtr: false, rts: false },
          async () => {
            setFlashState(prev => ({ ...prev, step: 'flashing', log: 'Hardware pronto! Iniciando ESPLoader...', progress: 25 }));
            
            try {
              console.log("[DEBUG] Convertendo arquivo em blocos...");
              // Converte o arquivo binário de forma otimizada
              let binaryStr = '';
              const bytes = new Uint8Array(firmwareBuffer);
              const chunkSize = 8192;
              for (let i = 0; i < bytes.length; i += chunkSize) {
                binaryStr += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
              }
              
              const fileArray = [{ data: binaryStr, address: 0x0000 }];
              
              console.log("[DEBUG] Instanciando Transport e ESPLoader...");
              const transport = new CordovaTransport();
              
              const esploader = new ESPLoader({
                transport,
                baudrate: 115200,
                syncTimeout: 2000, // Dá 2 segundos de tolerância para o cabo OTG
                terminal: {
                  clean: () => {},
                  writeLine: (data: string) => {
                    console.log("[ESPTOOL]:", data);
                    if(data.includes("Writing") || data.includes("Erasing") || data.includes("Compressed")) {
                       setFlashState(prev => ({ ...prev, log: data.substring(0, 45) + "..." }));
                    } else if (data.length > 3) {
                       setFlashState(prev => ({ ...prev, log: data.substring(0, 45) }));
                    }
                  },
                  write: (_data: string) => {}
                },
                // ===============================================
                // MODO OURO (v4.0)
                // ===============================================
                resetConstructors: {
                  classicReset: (_transport: any, _resetDelay: number) => {
                    return {
                      reset: async () => {
                        console.log("[DEBUG 4.0] Enviando ordem de reset para o Java...");
                        
                        // 1. Executa a coreografia nativa sem travar o JS
                        await new Promise<void>((resolve, reject) => {
                          cordova.exec(resolve, reject, "Serial", "resetBoard", [{ opts: {} }]);
                        });

                        console.log("[DEBUG 4.0] Placa reiniciada. Aguardando 1.5s para a poeira baixar...");
                        
                        // 2. Aguarda a placa mandar todo o texto de boot (1.5 segundos garantidos)
                        await new Promise(r => setTimeout(r, 1500));
                        
                        // 3. Joga o lixo de boot fora do buffer
                        _transport.flushInput(); 
                        
                        console.log("[DEBUG 4.0] Buffer JS limpo! Sincronizando...");
                      }
                    };
                  }
                }
              } as any);

              setFlashState(prev => ({ ...prev, log: 'Conectando ao chip CH340...', progress: 30 }));
              console.log("[DEBUG] Chamando esploader.main()");
              await esploader.main();
              
              console.log("[DEBUG] main() finalizado. Apagando flash...");
              setFlashState(prev => ({ ...prev, log: 'Limpando memória Flash...', progress: 35 }));
              
              // @ts-ignore
              await esploader.write_flash(
                fileArray,
                'keep', 'keep', 'keep', false, true,
                (_fileIndex: number, written: number, total: number) => {
                  const pct = Math.round((written / total) * 100);
                  const overall = 35 + Math.round(pct * 0.65); 
                  setFlashState(prev => ({ ...prev, progress: overall, log: `Enviando bytes... ${pct}%` }));
                }
              );

              console.log("[DEBUG] Gravação concluída. Reiniciando...");
              // 4. Limpa os pinos e reinicia a placa
              await transport.setDTR(false);
              await transport.setRTS(false);
              setFlashState({ show: true, step: 'success', progress: 100, log: 'Firmware gravado com sucesso!' });

            } catch (err: any) {
              console.error("[DEBUG] Ocorreu um erro no bloco de Flash:", err);
              setFlashState({ show: true, step: 'error', progress: 0, log: `Erro na gravação: ${err.message || err}` });
            }
          },
          (err: any) => setFlashState({ show: true, step: 'error', progress: 0, log: `Falha ao abrir porta: ${err}` })
        );
      },
      (err: any) => setFlashState({ show: true, step: 'error', progress: 0, log: `Acesso negado: ${err}` })
    );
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
      try {
        const response = await CapacitorHttp.get({ url: "https://api.rss2json.com/v1/api.json?rss_url=https://g1.globo.com/rss/g1/" });
        if (response.status === 200 && response.data?.items) {
          setNewsPreview(response.data.items.slice(0, 3).map((i: any) => i.title));
        }
      } catch (err) { console.error("Falha ao carregar preview das notícias", err); }
    };
    
    fetchNewsPreview(); 
    const interval = setInterval(fetchNewsPreview, 300000); 
    return () => clearInterval(interval);
  }, [config.news.enabled]);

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

  return (
    <>
      <style>{globalStyles}</style>

      {/* TELA DE ABERTURA ANIMADA */}
      {showSplash && (
        <div className="splash-screen" style={{ backgroundColor: t.bgApp }}>
          <div style={{ display: "flex", gap: "15px" }}>
            {/* Escreve MATRIX */}
            {['M','A','T','R','I','X'].map((char, charIdx) => (
              <div key={charIdx} className="led-letter">
                {LED_FONT[char].map((dot, dotIdx) => (
                  <div key={dotIdx} className="led-dot" style={{ 
                    backgroundColor: dot ? t.accent : 'transparent',
                    animation: dot ? `blinkDot 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275) ${charIdx * 0.15 + dotIdx * 0.02}s forwards` : 'none' 
                  }} />
                ))}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: "15px", marginTop: "15px" }}>
            {/* Escreve HUB com atraso */}
            {['H','U','B'].map((char, charIdx) => (
              <div key={charIdx} className="led-letter">
                {LED_FONT[char].map((dot, dotIdx) => (
                  <div key={dotIdx} className="led-dot" style={{ 
                    backgroundColor: dot ? t.accent : 'transparent',
                    animation: dot ? `blinkDot 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275) ${1 + charIdx * 0.15 + dotIdx * 0.02}s forwards` : 'none' 
                  }} />
                ))}
              </div>
            ))}
          </div>
          <div style={{ marginTop: "40px", fontSize: "12px", color: t.textMuted, fontWeight: "bold", opacity: 0, animation: "blinkDot 0.5s 2s forwards" }}>
            Iniciando Orquestrador...
          </div>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", height: "100vh", backgroundColor: t.bgApp, color: t.textMain }}>
        {/* HEADER MODERNO */}
        <div style={{ paddingTop: "env(safe-area-inset-top)", backgroundColor: t.bgHeader, zIndex: 10, boxShadow: `0 4px 20px rgba(0,0,0,0.05)`, paddingBottom: "15px", borderRadius: "0 0 20px 20px" }}>
          <div style={{ padding: "20px 20px 0 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ width: "70px" }}></div> {/* Espaçador fantasma para centralizar o texto perfeitamente */}
            
            <h2 onClick={() => setShowSplash(true)} style={{ margin: 0, fontSize: "22px", color: t.accent, fontWeight: "800", letterSpacing: "-0.5px", cursor: "pointer", textShadow: `0 0 10px ${t.accent}40` }}>
              MATRIX HUB
            </h2>
            
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: connStatus === 'success' ? t.success : t.textMuted, fontWeight: "700", backgroundColor: `${connStatus === 'success' ? t.success : t.textMuted}15`, padding: "6px 12px", borderRadius: "20px", width: "70px", justifyContent: "center" }}>
              <Wifi size={14} /> {connStatus === 'success' ? "Online" : "Offline"}
            </div>
          </div>

          <div style={{ padding: "15px 20px 0 20px", display: "flex", gap: "10px" }}>
            <input 
              type="text" 
              value={config.ip} 
              disabled={connStatus === 'success'}
              onChange={e => { setConfig({...config, ip: e.target.value}); setConnStatus('idle'); }} 
              placeholder="IP (Ex: 192.168.0.15)" 
              style={{ flex: 1, padding: "14px 16px", borderRadius: "12px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "15px", fontWeight: "600", outline: "none", opacity: connStatus === 'success' ? 0.6 : 1 }} 
            />
            <button 
              onClick={() => {
                if(connStatus === 'success') { setConnStatus('idle'); setTaskLog("Desconectado manualmente."); setTimeout(() => setTaskLog(""), 3000); }
                else handleTestConnection();
              }} 
              style={{ padding: "0 18px", backgroundColor: connStatus === 'success' ? t.success : t.accent, color: "#fff", border: "none", borderRadius: "12px", boxShadow: `0 4px 15px ${connStatus === 'success' ? t.success : t.accent}40`, transition: "transform 0.1s" }} 
              onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"}
              onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"}
            >
              {connStatus === 'testing' ? <RefreshCw size={20} className="animate-spin" /> : connStatus === 'success' ? <Plug size={20} /> : <Wifi size={20} />}
            </button>
          </div>

          <div style={{ display: "flex", justifyContent: "center", padding: "10px 24px 0 24px", fontSize: "11px", fontWeight: "600", minHeight: "15px" }}>
            {taskLog && <span style={{ color: t.accent, animation: "fadeSlideUp 0.3s ease" }}>{taskLog}</span>}
          </div>
        </div>

        {/* ÁREA COM ROLAGEM */}
        <div className="no-scrollbar" style={{ flex: 1, overflowY: "auto", padding: "20px", paddingBottom: "100px" }}>
          
          {activeTab === "weather" && (
            <div className="tab-anim" key="weather">
              <div style={{ textAlign: "center", marginBottom: "20px" }}>
                <h1 style={{ fontSize: "26px", margin: "0 0 5px 0", color: t.textMain, fontWeight: "800" }}>Clima</h1>
                <p style={{ color: t.textSub, fontSize: "13px", margin: 0 }}>Informações climáticas em tempo real.</p>
              </div>
              
              <Toggle label="Habilitar Módulo de Clima" checked={config.weather.enabled} onChange={(v:any) => setConfig({...config, weather: {...config.weather, enabled: v}})} />
              
              {config.weather.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginTop: "15px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <label style={{ fontSize: "11px", color: t.textMuted, fontWeight: "700", margin: 0 }}>API KEY OPENWEATHERMAP</label>
                    <button onClick={() => setShowWeatherHelp(true)} style={{ background: "transparent", border: "none", color: t.accent, padding: 0, cursor: "pointer", display: "flex" }}>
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
                </div>
              )}
            </div>
          )}

          {activeTab === "news" && (
            <div className="tab-anim" key="news">
              <div style={{ textAlign: "center", marginBottom: "20px" }}>
                <h1 style={{ fontSize: "26px", margin: "0 0 5px 0", color: t.textMain, fontWeight: "800" }}>Notícias</h1>
                <p style={{ color: t.textSub, fontSize: "13px", margin: 0 }}>Exiba as últimas 3 manchetes do portal G1.</p>
              </div>

              <Toggle label="Habilitar Manchetes" checked={config.news.enabled} onChange={(v:any) => setConfig({...config, news: {...config.news, enabled: v}})} />
              
              {config.news.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginTop: "15px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "5px" }}>INTERVALO DE BUSCA (MINUTOS)</label>
                  <input type="range" min="10" max="120" step="5" value={config.news.newsUpdateInterval} onChange={(e) => setConfig({...config, news: {...config.news, newsUpdateInterval: parseInt(e.target.value)}})} />
                  <div style={{ textAlign: "center", fontSize: "15px", color: t.accent, fontWeight: "800", marginBottom: "20px" }}>{config.news.newsUpdateInterval} min</div>
                  
                  {newsPreview.length > 0 ? (
                    <div style={{ marginTop: "15px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      <p style={{ fontSize: "11px", color: t.accent, fontWeight: "bold", textTransform: "uppercase", margin: "10px 0 5px 0" }}>Próximas manchetes no letreiro:</p>
                      {newsPreview.map((news, idx) => <div key={idx} style={{ padding: "12px", backgroundColor: t.bgCardInner, borderRadius: "8px", fontSize: "13px", borderLeft: `4px solid ${t.accent}` }}>{news}</div>)}
                    </div>
                  ) : (
                    <div style={{ marginTop: "15px", padding: "12px", textAlign: "center", color: t.textMuted, fontSize: "12px", backgroundColor: t.bgCardInner, borderRadius: "8px" }}>
                      ⏳ Sincronizando manchetes do G1...
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "phrases" && (
            <div className="tab-anim" key="phrases">
               <div style={{ textAlign: "center", marginBottom: "20px" }}>
                 <h1 style={{ fontSize: "26px", margin: "0 0 5px 0", color: t.textMain, fontWeight: "800" }}>Mensagens</h1>
                 <p style={{ color: t.textSub, fontSize: "13px", margin: 0 }}>Saudações e playlist de avisos.</p>
               </div>

              {/* WIDGET: MENSAGEM EXPRESSA */}
              <div style={{ backgroundColor: t.bgCard, padding: "18px", borderRadius: "16px", marginBottom: "20px", border: `2px solid ${t.accent}40`, boxShadow: `0 8px 20px rgba(0,0,0,0.05)` }}>
                 <h3 style={{ fontSize: "12px", color: t.accent, margin: "0 0 12px 0", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}><Send size={15}/> WIDGET: DISPARO RÁPIDO</h3>
                 
                 <div style={{ display: "flex", gap: "8px", marginBottom: config.phrases.list.length > 0 ? "15px" : "0" }}>
                    <input type="text" id="expressMsg" placeholder="Enviar alerta urgente agora..." style={{ flex: 1, padding: "12px", borderRadius: "10px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "14px", outline: "none", boxShadow: "inset 0 2px 4px rgba(0,0,0,0.02)" }} />
                    <button onClick={() => {
                        const input = document.getElementById('expressMsg') as HTMLInputElement;
                        if(input.value) { handleSendImmediate(input.value); input.value = ""; }
                      }} 
                      style={{ padding: "0 18px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", boxShadow: `0 4px 10px ${t.accent}40`, transition: "transform 0.1s" }}
                      onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"}
                      onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"}
                    >
                      <Send size={18} />
                    </button>
                 </div>

                 {/* Botões rápidos das frases cadastradas */}
                 {config.phrases.list.length > 0 && (
                   <div>
                     <p style={{ fontSize: "10px", color: t.textMuted, fontWeight: "700", textTransform: "uppercase", marginBottom: "10px", borderTop: `1px solid ${t.borderInput}`, paddingTop: "12px" }}>Atalhos Salvos</p>
                     <div className="no-scrollbar" style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "5px" }}>
                       {config.phrases.list.map(phrase => (
                         <button 
                           key={phrase.id} 
                           onClick={() => handleSendImmediate(phrase.text)}
                           style={{ whiteSpace: "nowrap", padding: "10px 14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "20px", fontSize: "12px", fontWeight: "600", display: "flex", alignItems: "center", gap: "6px", transition: "all 0.2s" }}
                           onTouchStart={(e:any) => e.currentTarget.style.transform = "scale(0.95)"}
                           onTouchEnd={(e:any) => e.currentTarget.style.transform = "scale(1)"}
                         >
                           <MessageSquare size={14} color={t.accent} /> {phrase.text}
                         </button>
                       ))}
                     </div>
                   </div>
                 )}
              </div>

              {/* PLAYLIST CUSTOMIZADA (AGORA EM CIMA) */}
              <Toggle label="Ativar Playlist Customizada" checked={config.phrases.enabled} onChange={(v:any) => setConfig({...config, phrases: {...config.phrases, enabled: v}})} />
              {config.phrases.enabled && (
                <div style={{ backgroundColor: t.bgCard, padding: "15px", borderRadius: "16px", marginTop: "10px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <Toggle label="Sorteio Aleatório" checked={config.phrases.randomOrder} onChange={(v:any) => setConfig({...config, phrases: {...config.phrases, randomOrder: v}})} />
                  
                  <div style={{ display: "flex", gap: "8px", margin: "15px 0" }}>
                    <input type="text" value={newPhrase} onChange={(e) => setNewPhrase(e.target.value)} placeholder="Nova mensagem..." style={{ flex: 1, padding: "10px", borderRadius: "8px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "13px", outline: "none" }} />
                    <button onClick={() => { if(newPhrase.trim() && config.phrases.list.length < 5) { setConfig({ ...config, phrases: { ...config.phrases, list: [...config.phrases.list, { id: Date.now().toString(), text: newPhrase.trim() }] } }); setNewPhrase(""); } }} style={{ padding: "0 15px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "8px" }}><Plus size={18} /></button>
                  </div>
                  
                  <p style={{ fontSize: "11px", color: t.textMuted, margin: "0 0 10px 0" }}>{config.phrases.list.length}/5 Mensagens Gravadas</p>
                  
                  {config.phrases.list.map((phrase, idx) => (
                    <div key={phrase.id} style={{ display: "flex", alignItems: "center", padding: "8px 12px", backgroundColor: t.bgCardInner, borderRadius: "8px", marginBottom: "6px", border: `1px solid ${t.borderInput}` }}>
                      <span style={{ flex: 1, fontSize: "12px", fontWeight: "500" }}>{phrase.text}</span>
                      <button onClick={() => handleSendImmediate(phrase.text)} style={{ background: "transparent", border: "none", color: t.accent, padding: "4px" }}><Send size={14} /></button>
                      <button onClick={() => setConfig({ ...config, phrases: { ...config.phrases, list: config.phrases.list.filter((_, i) => i !== idx) } })} style={{ background: "transparent", border: "none", color: t.error, padding: "4px" }}><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              )}

              {/* SAUDAÇÕES AUTOMÁTICAS (AGORA EMBAIXO) */}
              <div style={{ backgroundColor: t.bgCard, padding: "15px", borderRadius: "16px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                <h3 style={{ fontSize: "11px", color: t.textMuted, margin: "0 0 12px 0", fontWeight: "800" }}>SAUDAÇÕES POR HORÁRIO</h3>
                {(['bomDia', 'boaTarde', 'boaNoite'] as const).map(key => (
                  <div key={key} style={{ marginBottom: '10px' }}>
                    <Toggle label={key === 'bomDia' ? 'Bom dia (00-11h)' : key === 'boaTarde' ? 'Boa tarde (12-17h)' : 'Boa noite (18-23h)'} checked={config.greetings[key].enabled} onChange={(v:any) => setConfig({...config, greetings: {...config.greetings, [key]: {...config.greetings[key], enabled: v}}})} />
                    {config.greetings[key].enabled && (
                      <input type="text" value={config.greetings[key].text} onChange={e => setConfig({...config, greetings: {...config.greetings, [key]: {...config.greetings[key], text: e.target.value}}})} placeholder="Complemento (Ex: Equipe!)" style={{ width: "100%", padding: "10px", borderRadius: "8px", border: `1px solid ${t.borderInput}`, backgroundColor: t.bgCardInner, color: t.textMain, fontSize: "12px", boxSizing: "border-box", outline: "none", marginTop: "4px" }} />
                    )}
                  </div>
                ))}
              </div>

            </div>
          )}

          {activeTab === "settings" && (
            <div className="tab-anim" key="settings">
              <div style={{ textAlign: "center", marginBottom: "20px" }}>
                <h1 style={{ fontSize: "26px", margin: "0 0 5px 0", color: t.textMain, fontWeight: "800" }}>Ajustes Visuais</h1>
                <p style={{ color: t.textSub, fontSize: "13px", margin: 0 }}>Ajuste o comportamento visual e o sistema.</p>
              </div>
              
              <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", marginBottom: "20px", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "12px" }}>TEMA DO APLICATIVO</label>
                <div style={{ display: "flex", gap: "10px", marginBottom: "25px" }}>
                  <ThemeBtn icon={Monitor} val="system" label="Sistema" />
                  <ThemeBtn icon={Sun} val="light" label="Claro" />
                  <ThemeBtn icon={Moon} val="dark" label="Escuro" />
                </div>

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px", textTransform: "uppercase" }}>Velocidade de Rolagem</label>
                <input type="range" min="10" max="40" step="5" value={50 - (config.general.scrollSpeed || 25)} onChange={(e) => setConfig({...config, general: { ...config.general, scrollSpeed: 50 - parseInt(e.target.value) }})} style={{ width: "100%", height: "4px", accentColor: t.accent, marginBottom: "25px" }} />

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px", textTransform: "uppercase" }}>Pausa Entre Ciclos: <span style={{color: t.accent, marginLeft: "4px"}}>{config.general.cycleInterval} Segundos</span></label>
                <input type="range" min="15" max="600" step="15" value={config.general.cycleInterval} onChange={(e) => setConfig({...config, general: { ...config.general, cycleInterval: parseInt(e.target.value) }})} style={{ width: "100%", height: "4px", accentColor: t.accent, marginBottom: "25px" }} />

                <label style={{ display: "block", fontSize: "11px", color: t.textMuted, fontWeight: "700", marginBottom: "10px" }}>PERSONALIZAÇÃO DO RELÓGIO</label>
                
                {/* GRADE DE ÍCONES (Igual ao Windows) */}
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
            </div>
          )}

          {activeTab === "about" && (
            <div className="tab-anim" key="about">
              <div style={{ textAlign: "center", marginBottom: "25px" }}>
                <h1 style={{ fontSize: "26px", margin: "0 0 5px 0", color: t.textMain, fontWeight: "800" }}>Sobre o Matrix Hub</h1>
                <p style={{ color: t.textSub, fontSize: "13px", margin: 0 }}>Orquestrador Executivo IoT</p>
              </div>
              
              <div style={{ display: "flex", flexDirection: "column", gap: "15px", paddingBottom: "20px" }}>
                <div style={{ backgroundColor: t.bgCard, padding: "20px", borderRadius: "16px", border: `1px solid ${t.border}`, lineHeight: "1.6", boxShadow: `0 4px 15px rgba(0,0,0,0.02)` }}>
                  <p style={{ margin: "0 0 15px 0", fontSize: "13px", color: t.textMain, textAlign: "justify" }}>
                    O <strong>Matrix Hub</strong> é um sistema de controle e orquestração para letreiros de matriz de LED integrados com placa ESP8266. Ele atua como um maestro, organizando informações em tempo real e sincronizando tudo através da sua rede Wi-Fi.
                  </p>
                  
                  <h3 style={{ fontSize: "13px", color: t.accent, borderBottom: `1px solid ${t.borderInput}`, paddingBottom: "5px", marginBottom: "10px", fontWeight: "800", textAlign: "center" }}>🚀 Principais Funcionalidades</h3>
                  <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "13px", color: t.textSub, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <li><strong style={{ color: t.textMain }}>Previsão do Tempo:</strong> Integração com a API do OpenWeatherMap. Exibe a temperatura atual, previsões de máxima e mínima e o clima com ícones dinâmicos.</li>
                    <li><strong style={{ color: t.textMain }}>Portal de Notícias:</strong> Varre automaticamente os feeds RSS do G1 Globo e injeta as 3 manchetes mais recentes do Brasil na tela do letreiro.</li>
                    <li><strong style={{ color: t.textMain }}>Saudações e Mensagens:</strong> Permite configurar saudações automáticas baseadas no relógio e criar playlists de avisos customizados.</li>
                    <li><strong style={{ color: t.textMain }}>Motor Autônomo (EEPROM):</strong> Ao salvar as configurações, o letreiro buscará o clima e as notícias da internet sozinho, mesmo que o aplicativo do celular seja fechado.</li>
                  </ul>

                  <h3 style={{ fontSize: "13px", color: t.accent, borderBottom: `1px solid ${t.borderInput}`, paddingBottom: "5px", marginTop: "20px", marginBottom: "10px", fontWeight: "800", textAlign: "center" }}>🛠️ Ferramentas Integradas</h3>
                  <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "13px", color: t.textSub, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <li><strong style={{ color: t.textMain }}>Personalização Pixel Art:</strong> Relógios com animações embutidas como Tetris, Pac-Man, Pong e Space Invaders.</li>
                    <li><strong style={{ color: t.textMain }}>Conexão Direta:</strong> Pareamento simplificado via IP diretamente na rede Wi-Fi local de forma segura e rápida.</li>
                    <li><strong style={{ color: t.textMain }}>Atualização Remota (OTA):</strong> O aplicativo procura atualizações em nuvem e permite a instalação de novas melhorias diretamente pela interface.</li>
                  </ul>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <button 
                    onClick={() => setShowTechStack(true)}
                    style={{ padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "12px", fontWeight: "700", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", fontSize: "12px" }}
                  >
                    <Monitor size={20} color={t.accent} /> Versão 1.0.0
                  </button>

                  <button 
                    onClick={() => setShowDevProfile(true)}
                    style={{ padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "12px", fontWeight: "700", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", fontSize: "12px" }}
                  >
                    <Info size={20} color={t.accent} /> Desenvolvedor
                  </button>
                </div>

                <button 
                  onClick={() => setShowTutorial(true)}
                  style={{ padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "12px", fontWeight: "700", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", boxShadow: `0 4px 15px ${t.accent}40`, marginTop: "10px" }}
                >
                  <MapPin size={18} /> Guia de Instalação (Arduino)
                </button>

                {/* BOTÃO OTG COMENTADO PARA FUTURAS VERSÕES
                <button 
                  onClick={() => setFlashState({ show: true, step: 'idle', progress: 0, log: 'Conecte o NodeMCU usando um cabo OTG.' })}
                  style={{ padding: "16px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "12px", fontWeight: "700", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", boxShadow: `0 4px 15px ${t.accent}40` }}
                >
                  <Usb size={20} /> Gravar Firmware na Placa (Cabo USB)
                </button> 
                */}

              </div>
            </div>
          )}

        </div>

        {/* BOTTOM NAV BAR */}
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}`, paddingBottom: "env(safe-area-inset-bottom)", zIndex: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-around", padding: "12px 5px" }}>
            {[
              { id: "weather", icon: CloudSun, label: "Clima" },
              { id: "news", icon: Newspaper, label: "Notícias" },
              { id: "phrases", icon: MessageSquare, label: "Mensagens" },
              { id: "settings", icon: Settings, label: "Ajustes" },
              { id: "about", icon: Info, label: "Sobre" }
            ].map(tab => (
              <button 
                key={tab.id} onClick={() => setActiveTab(tab.id)} 
                style={{ background: "transparent", border: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", color: activeTab === tab.id ? t.accent : t.textMuted, transition: "color 0.3s" }}
              >
                <tab.icon size={22} strokeWidth={activeTab === tab.id ? 2.5 : 2} /> 
                <span style={{ fontSize: "10px", fontWeight: activeTab === tab.id ? "800" : "600" }}>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* MODAL ESTILIZADO DE ATUALIZAÇÃO (OTA) ANDROID */}
        {updateState.show && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.7)", zIndex: 9999, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(5px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "30px", borderRadius: "16px", width: "90%", maxWidth: "450px", border: `1px solid ${t.border}`, boxShadow: "0 20px 40px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column", gap: "20px" }}>
              
              <div style={{ textAlign: "center" }}>
                <h2 style={{ margin: "0 0 10px 0", color: t.textMain, fontSize: "22px", display: "flex", justifyContent: "center", alignItems: "center", gap: "10px" }}>
                  {updateState.type === 'checking' && "🔄 Verificando..."}
                  {updateState.type === 'available' && "🚀 Atualização Disponível"}
                  {updateState.type === 'success' && "✅ Baixando..."}
                  {updateState.type === 'up-to-date' && "✨ Sistema Atualizado"}
                  {updateState.type === 'error' && "❌ Erro"}
                </h2>
                <p style={{ margin: 0, color: t.textSub, fontSize: "14px", lineHeight: "1.5" }}>
                  {updateState.type === 'checking' && "Conectando aos servidores do Matrix Hub."}
                  {updateState.type === 'available' && `A versão v${updateState.version} está pronta para ser baixada.`}
                  {updateState.type === 'success' && "O arquivo APK está sendo baixado no seu navegador. Quando terminar, abra o arquivo para instalar."}
                  {updateState.type === 'up-to-date' && "Você já está rodando a versão mais recente."}
                  {updateState.type === 'error' && "Falha ao buscar pacote de atualização."}
                </p>
              </div>

              {updateState.type === 'available' && updateState.notes && (
                <div className="no-scrollbar" style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "8px", border: `1px solid ${t.borderInput}`, fontSize: "13px", color: t.textMain, maxHeight: "120px", overflowY: "auto", lineHeight: "1.5" }}>
                  <strong style={{ color: t.accent }}>Novidades:</strong><br/>
                  <span style={{ whiteSpace: "pre-line" }}>{updateState.notes}</span>
                </div>
              )}

              {updateState.type === 'error' && updateState.notes && (
                <div style={{ backgroundColor: "#f38ba820", padding: "12px", borderRadius: "8px", border: `1px solid #f38ba8`, fontSize: "11px", color: "#f38ba8" }}>
                  {updateState.notes}
                </div>
              )}

              <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
                {(updateState.type === 'up-to-date' || updateState.type === 'error' || updateState.type === 'success') && (
                  <button 
                    onClick={() => setUpdateState({ ...updateState, show: false })}
                    style={{ flex: 1, padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold", fontSize: "14px" }}
                  >
                    OK, Fechar
                  </button>
                )}

                {updateState.type === 'available' && (
                  <>
                    <button 
                      onClick={() => setUpdateState({ ...updateState, show: false })}
                      style={{ flex: 1, padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "8px", fontWeight: "bold", fontSize: "14px" }}
                    >
                      Lembrar Depois
                    </button>
                    <button 
                      onClick={handleStartDownload}
                      style={{ flex: 1, padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold", fontSize: "14px" }}
                    >
                      Baixar APK
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MODAL DO GRAVADOR OTG (USB) */}
        {flashState.show && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "30px", borderRadius: "20px", width: "90%", maxWidth: "400px", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", gap: "20px" }}>
              
              <div style={{ textAlign: "center" }}>
                <div style={{ width: "60px", height: "60px", borderRadius: "50%", backgroundColor: flashState.step === 'error' ? `${t.error}20` : flashState.step === 'success' ? `${t.success}20` : `${t.accent}20`, display: "flex", justifyContent: "center", alignItems: "center", margin: "0 auto 15px auto" }}>
                  <Usb size={30} color={flashState.step === 'error' ? t.error : flashState.step === 'success' ? t.success : t.accent} />
                </div>
                <h2 style={{ margin: "0 0 8px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>
                  {flashState.step === 'idle' && "Instalador OTG"}
                  {flashState.step === 'connecting' && "Conectando..."}
                  {flashState.step === 'flashing' && "Gravando Sistema"}
                  {flashState.step === 'success' && "Tudo Pronto!"}
                  {flashState.step === 'error' && "Falha na Gravação"}
                </h2>
                <p style={{ margin: "0", color: t.textSub, fontSize: "13px", lineHeight: "1.5" }}>
                  {flashState.step === 'idle' && "1. Conecte um adaptador OTG no celular.\n2. Conecte o cabo USB na placa ESP8266.\n3. Autorize o acesso quando solicitado."}
                  {flashState.step === 'connecting' && "Estabelecendo comunicação Serial a 115200 baud..."}
                  {flashState.step === 'flashing' && "Não desconecte o cabo USB ou feche o aplicativo."}
                  {flashState.step === 'success' && "O letreiro de LED está pronto para ser configurado!"}
                  {flashState.step === 'error' && "Verifique o cabo e tente novamente."}
                </p>
              </div>

              {/* Barra de Progresso e Terminal */}
              {(flashState.step === 'flashing' || flashState.step === 'success' || flashState.step === 'error') && (
                <div style={{ backgroundColor: "#000", padding: "15px", borderRadius: "12px", border: `1px solid ${t.borderInput}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#00ff00", marginBottom: "8px", fontFamily: "monospace" }}>
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginRight: "10px" }}>$ {flashState.log}</span>
                    <span>{flashState.progress}%</span>
                  </div>
                  <div style={{ width: "100%", height: "8px", backgroundColor: "#333", borderRadius: "4px", overflow: "hidden" }}>
                    <div style={{ width: `${flashState.progress}%`, height: "100%", backgroundColor: flashState.step === 'error' ? t.error : "#00ff00", transition: "width 0.3s ease" }}></div>
                  </div>
                </div>
              )}

              {/* O INPUT FILE FOI REMOVIDO! O App lerá o binário oculto na pasta 'public' */}

              <div style={{ display: "flex", gap: "10px", marginTop: "5px" }}>
                {flashState.step !== 'flashing' && flashState.step !== 'connecting' && (
                  <button 
                    onClick={() => setFlashState(prev => ({ ...prev, show: false }))}
                    style={{ flex: 1, padding: "14px", backgroundColor: t.bgCardInner, color: t.textMain, border: `1px solid ${t.borderInput}`, borderRadius: "10px", fontWeight: "bold", fontSize: "14px" }}
                  >
                    {flashState.step === 'success' ? 'Concluir' : 'Cancelar'}
                  </button>
                )}

                {(flashState.step === 'idle' || flashState.step === 'error') && (
                  <button 
                    onClick={handleStartFlash}
                    style={{ flex: 1, padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px" }}
                  >
                    Iniciar Gravação
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
{/* ======================================================== */}

{/* ======================================================== */}
        {/* NOVOS MODAIS V1.0.0 (TUTORIAL, STACK E DEV)                */}
        {/* ======================================================== */}

        {/* 0. MODAL DE AJUDA DA API DE CLIMA */}
        {showWeatherHelp && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "90%", maxWidth: "400px", maxHeight: "85vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              
              {/* CABEÇALHO FIXO */}
              <div style={{ padding: "30px 20px 20px 20px", backgroundColor: t.bgHeader, textAlign: "center", borderBottom: `1px solid ${t.border}` }}>
                <div style={{ width: "60px", height: "60px", borderRadius: "50%", backgroundColor: `${t.accent}20`, display: "flex", justifyContent: "center", alignItems: "center", margin: "0 auto 15px auto" }}>
                  <CloudSun size={30} color={t.accent} />
                </div>
                <h2 style={{ margin: "0 0 8px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>Como obter sua API Key</h2>
                <p style={{ margin: "0", color: t.textSub, fontSize: "13px", lineHeight: "1.5" }}>
                  Siga os passos abaixo para gerar sua chave gratuita do OpenWeatherMap.
                </p>
              </div>

              {/* CORPO ROLÁVEL */}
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

              {/* BOTÃO FIXO NO RODAPÉ */}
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

        {/* 1. MODAL DO TUTORIAL */}
        {/* NOVOS MODAIS V1.0.0 (TUTORIAL, STACK E DEV)                */}
        {/* ======================================================== */}

        {/* 1. MODAL DO TUTORIAL */}
        {showTutorial && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up no-scrollbar" style={{ backgroundColor: t.bgCard, padding: "30px", borderRadius: "20px", width: "90%", maxWidth: "400px", maxHeight: "85vh", overflowY: "auto", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", gap: "20px" }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ width: "60px", height: "60px", borderRadius: "50%", backgroundColor: `${t.accent}20`, display: "flex", justifyContent: "center", alignItems: "center", margin: "0 auto 15px auto" }}>
                  <Plug size={30} color={t.accent} />
                </div>
                <h2 style={{ margin: "0 0 8px 0", color: t.textMain, fontSize: "20px", fontWeight: "800" }}>Primeiros Passos</h2>
                <p style={{ margin: "0", color: t.textSub, fontSize: "13px", lineHeight: "1.5" }}>
                  Como vincular o seu celular ao Letreiro Matrix.
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px", color: t.textMain, lineHeight: "1.5" }}>
                <div style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}` }}>
                  <strong>Passo 1:</strong> No computador, abra a IDE do Arduino e instale o pacote de placas do ESP8266.
                </div>
                <div style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}` }}>
                  <strong>Passo 2:</strong> Baixe o código fonte `MatrixHub.ino` no nosso repositório do GitHub.
                </div>
                <div style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}` }}>
                  <strong>Passo 3:</strong> Conecte a placa no PC via cabo USB, selecione a porta correta na IDE e clique em "Carregar" (Upload).
                </div>
                <div style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}` }}>
                  <strong>Passo 4:</strong> Após reiniciar, a placa vai criar uma rede Wi-Fi chamada "Matrix Hub". Conecte-se a ela com a senha <i>admin123</i>.
                </div>
                <div style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.accent}` }}>
                  <strong>Passo 5:</strong> Uma página abrirá no celular. Digite nela os dados do roteador Wi-Fi da sua casa.
                </div>
                <div style={{ backgroundColor: t.bgCardInner, padding: "12px", borderRadius: "10px", borderLeft: `4px solid ${t.success}` }}>
                  <strong>Pronto!</strong> A placa vai reiniciar conectada à sua rede. O letreiro vai exibir um número IP (ex: 192.168.x.x). Digite esse número na tela inicial deste App!
                </div>
              </div>

              <button 
                onClick={() => setShowTutorial(false)}
                style={{ padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px", marginTop: "10px" }}
              >
                Entendi, vamos lá!
              </button>
            </div>
          </div>
        )}

        {/* 2. MODAL DA STACK TECNOLÓGICA (MODERNIZADO) */}
        {showTechStack && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }} onClick={() => setShowTechStack(false)}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "25px", borderRadius: "20px", width: "85%", maxWidth: "350px", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)" }} onClick={e => e.stopPropagation()}>
              <h2 style={{ margin: "0 0 20px 0", color: t.textMain, fontSize: "18px", fontWeight: "800", textAlign: "center", display: "flex", justifyContent: "center", alignItems: "center", gap: "8px" }}><Monitor size={20} color={t.accent}/> Tech Stack</h2>
              
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {[
                  { title: "Interface", desc: "React + TypeScript (Vite)", icon: "⚛️" },
                  { title: "Estilização", desc: "CSS in JS + Lucide Icons", icon: "🎨" },
                  { title: "Motor Nativo", desc: "CapacitorJS (Android)", icon: "📱" },
                  { title: "Comunicação", desc: "API RESTful Http", icon: "🔌" },
                  { title: "Hardware Alvo", desc: "ESP8266 + MAX7219", icon: "⚙️" },
                  { title: "Firmware", desc: "C++ (Arduino Core)", icon: "💻" }
                ].map((item, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px", backgroundColor: t.bgCardInner, borderRadius: "10px", border: `1px solid ${t.borderInput}` }}>
                    <div style={{ fontSize: "20px" }}>{item.icon}</div>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <span style={{ fontSize: "11px", color: t.accent, fontWeight: "800", textTransform: "uppercase" }}>{item.title}</span>
                      <span style={{ fontSize: "13px", color: t.textMain, fontWeight: "500" }}>{item.desc}</span>
                    </div>
                  </div>
                ))}
              </div>

              <button onClick={() => setShowTechStack(false)} style={{ width: "100%", padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "12px", fontWeight: "bold", marginTop: "20px" }}>Voltar</button>
            </div>
          </div>
        )}

        {/* 3. MODAL DO DESENVOLVEDOR (FOTO REDONDA FIXADA E BOTÃO FIXO) */}
        {showDevProfile && (
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)" }}>
            <div className="animate-slide-up" style={{ backgroundColor: t.bgCard, padding: "0", borderRadius: "20px", width: "90%", maxWidth: "450px", height: "80vh", border: `1px solid ${t.border}`, boxShadow: "0 25px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              
              {/* CABEÇALHO FIXO COM A FOTO */}
              <div style={{ padding: "30px 20px 20px 20px", backgroundColor: t.bgHeader, textAlign: "center", borderBottom: `1px solid ${t.border}` }}>
                <img src="/dev_profile.png" alt="Daniel Cunha" style={{ width: "100px", height: "100px", borderRadius: "50%", objectFit: "cover", border: `3px solid ${t.accent}`, margin: "0 auto 15px auto", display: "block" }} />
                <h2 style={{ margin: "0 0 5px 0", color: t.textMain, fontSize: "22px", fontWeight: "800" }}>Daniel Cunha</h2>
                <p style={{ margin: "0", color: t.accent, fontSize: "13px", fontWeight: "600" }}>Hardware & Software Engineer</p>
              </div>

              {/* CORPO ROLÁVEL (A FOTO NÃO SOME) */}
              <div className="no-scrollbar" style={{ flex: 1, padding: "20px", overflowY: "auto", fontSize: "13px", color: t.textSub, lineHeight: "1.6", textAlign: "justify", display: "flex", flexDirection: "column", gap: "10px", backgroundColor: t.bgCardInner }}>
                <p style={{ margin: 0 }}>
                  Formado Técnico Eletrônico pela ETE Júlio de Mesquita em 2003 e Bacharel em Ciência da Computação pela Estácio.
                </p>
                <p style={{ margin: 0 }}>
                  Iniciou sua jornada na Canon do Brasil em 2003. Ao longo de 22 anos, atuou em diversas frentes críticas: da manutenção de fotônica, passando pelo treinamento da fábrica de reconstrução em Manaus, até a liderança de certificações junto à ANATEL.
                </p>
                <p style={{ margin: 0 }}>
                  Em 2012, Daniel criou um sistema de controle baseado em web para o recebimento de equipamentos que revolucionou a logística interna. Essa iniciativa proativa lhe rendeu o honroso prêmio internacional <strong>Canon Spirit Awards</strong> em 2013[cite: 19].
                </p>
                <p style={{ margin: 0 }}>
                  Atualmente, lidera projetos robustos mesclando Eletrônica e Software, sendo especialista no desenvolvimento de automações gerenciais com <strong>Python</strong>, <strong>Data Science</strong> (Pandas/Web Scraping) e Business Intelligence (Power BI).
                </p>
                <p style={{ margin: 0 }}>
                  Apaixonado por aviação (membro da VATSIM), dedica seu tempo livre à construção de um cockpit caseiro de um Boeing 737-800NG, integrando programação e hardware embarcado.
                </p>
              </div>

              {/* BOTÃO FIXO NO RODAPÉ DO MODAL */}
              <div style={{ padding: "15px", backgroundColor: t.bgHeader, borderTop: `1px solid ${t.border}` }}>
                <button 
                  onClick={() => setShowDevProfile(false)}
                  style={{ width: "100%", padding: "14px", backgroundColor: t.accent, color: "#fff", border: "none", borderRadius: "10px", fontWeight: "bold", fontSize: "14px" }}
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