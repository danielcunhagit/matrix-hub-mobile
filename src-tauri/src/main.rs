#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::{State, Emitter, Manager};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::CommandEvent;

struct AppState {
    matrix_ip: Mutex<String>,
    weather_api_key: Mutex<String>,
}

#[tauri::command]
fn set_config(state: State<AppState>, ip: String, api_key: String) -> String {
    let msg = ["Configuração atualizada: IP ", ip.as_str()].concat();
    *state.matrix_ip.lock().unwrap() = ip;
    *state.weather_api_key.lock().unwrap() = api_key;
    msg
}

#[tauri::command]
fn get_config(state: State<AppState>) -> (String, String) {
    let ip = state.matrix_ip.lock().unwrap().clone();
    let key = state.weather_api_key.lock().unwrap().clone();
    (ip, key)
}

#[derive(serde::Serialize)]
struct NativeHttpResponse {
    status: u16,
    data: String,
}

// Ponte HTTP/HTTPS nativa para Windows (elimina CORS em G1/JW.org e garante timeout exato na LAN)
#[tauri::command]
async fn native_http_request(
    method: String,
    url: String,
    body: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<NativeHttpResponse, String> {
    let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(6000));
    let client = reqwest::Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| format!("Erro ao criar cliente HTTP: {}", e))?;

    let req_builder = if method.eq_ignore_ascii_case("POST") {
        let mut rb = client
            .post(&url)
            .header("Content-Type", "application/json; charset=UTF-8");
        if let Some(b) = body {
            rb = rb.body(b);
        }
        rb
    } else {
        client
            .get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) MatrixHub/2.0")
            .header("Cache-Control", "no-cache, no-store, must-revalidate")
    };

    let res = req_builder
        .send()
        .await
        .map_err(|e| format!("Falha HTTP ({}): {}", url, e))?;

    let status = res.status().as_u16();
    let data = res
        .text()
        .await
        .map_err(|e| format!("Erro ao ler resposta HTTP: {}", e))?;

    Ok(NativeHttpResponse { status, data })
}

// Busca o Clima exato por Coordenadas (OpenWeatherMap)
#[tauri::command]
async fn fetch_weather(lat: String, lon: String, api_key: String) -> Result<serde_json::Value, String> {
    if api_key.is_empty() { 
        return Err("API Key vazia. Configure na interface.".to_string()); 
    }
    
    // Monta a URL da API pedindo os dados em Celsius (metric) e em Português (pt_br)
    let url = format!(
        "https://api.openweathermap.org/data/2.5/weather?lat={}&lon={}&units=metric&lang=pt_br&appid={}", 
        lat, lon, api_key
    );
    
    let client = reqwest::Client::new();
    let res = client.get(&url).send().await.map_err(|e| format!("Erro de rede: {}", e))?;
    let json: serde_json::Value = res.json().await.map_err(|e| format!("Erro ao ler JSON: {}", e))?;
    
    Ok(json)
}

// Autocomplete de Cidades (Geocoding API)
#[tauri::command]
async fn search_city(query: String, api_key: String) -> Result<serde_json::Value, String> {
    if api_key.is_empty() { return Err("Coloque a API Key primeiro!".to_string()); }
    if query.len() < 3 { return Ok(serde_json::json!([])); }
    
    let url = format!(
        "http://api.openweathermap.org/geo/1.0/direct?q={}&limit=5&appid={}", 
        query, api_key
    );
    
    let client = reqwest::Client::new();
    let res = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    Ok(json)
}

// Envia os pacotes finais para a Placa ESP8266 (com timeout seguro de 5s)
#[tauri::command]
async fn send_payload_to_matrix(state: State<'_, AppState>, payload: serde_json::Value) -> Result<String, String> {
    let ip = state.matrix_ip.lock().unwrap().clone();
    if ip.is_empty() { return Err("IP não configurado".to_string()); }

    let url = format!("http://{}/api/message", ip);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|e| e.to_string())?;

    match client.post(&url).json(&payload).send().await {
        Ok(resp) if resp.status().is_success() => Ok("Enviado com sucesso".to_string()),
        Ok(resp) => Err(format!("Placa retornou HTTP {}", resp.status().as_u16())),
        Err(e) => Err(e.to_string()),
    }
}

// Radar UDP na porta 8888 (detecta automaticamente a sub-rede ativa do PC sem travar a thread principal)
#[tauri::command]
async fn discover_matrix() -> Result<String, String> {
    tokio::task::spawn_blocking(|| {
        let socket = std::net::UdpSocket::bind("0.0.0.0:0").map_err(|e| format!("Erro socket UDP: {}", e))?;
        socket.set_broadcast(true).map_err(|e| format!("Erro broadcast UDP: {}", e))?;
        socket.set_read_timeout(Some(std::time::Duration::from_millis(320))).map_err(|e| format!("Erro timeout UDP: {}", e))?;

        let mut targets = vec![
            "255.255.255.255:8888".to_string(),
            "192.168.0.255:8888".to_string(),
            "192.168.1.255:8888".to_string(),
            "192.168.15.255:8888".to_string(),
            "10.0.0.255:8888".to_string(),
        ];

        // 1. Coleta todas as sub-redes IPv4 locais dos adaptadores ativos do Windows
        if let Ok(host) = std::env::var("COMPUTERNAME") {
            use std::net::ToSocketAddrs;
            if let Ok(addrs) = format!("{}:0", host).to_socket_addrs() {
                for addr in addrs {
                    if let std::net::IpAddr::V4(ipv4) = addr.ip() {
                        let oct = ipv4.octets();
                        if !ipv4.is_loopback() && oct[0] != 169 {
                            let bcast = format!("{}.{}.{}.255:8888", oct[0], oct[1], oct[2]);
                            if !targets.contains(&bcast) {
                                targets.insert(0, bcast);
                            }
                        }
                    }
                }
            }
        }

        // 2. Prioriza no topo a interface de saída padrão de internet
        if let Ok(probe) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if probe.connect("8.8.8.8:80").is_ok() {
                if let Ok(local_addr) = probe.local_addr() {
                    if let std::net::IpAddr::V4(ipv4) = local_addr.ip() {
                        let oct = ipv4.octets();
                        let dynamic_bcast = format!("{}.{}.{}.255:8888", oct[0], oct[1], oct[2]);
                        if !targets.contains(&dynamic_bcast) {
                            targets.insert(0, dynamic_bcast);
                        }
                    }
                }
            }
        }

        let msg = b"MATRIX_PING";
        let mut buf = [0u8; 256];

        for _attempt in 0..4 {
            for target in targets.iter() {
                let _ = socket.send_to(msg, target);
            }
            let deadline = std::time::Instant::now() + std::time::Duration::from_millis(900);
            while std::time::Instant::now() < deadline {
                match socket.recv_from(&mut buf) {
                    Ok((amt, src)) => {
                        let reply = String::from_utf8_lossy(&buf[..amt]);
                        if reply.contains("MATRIX_PONG") {
                            let found_ip = src.ip().to_string();
                            if !found_ip.starts_with("192.168.4.") {
                                return Ok(found_ip);
                            }
                        }
                    }
                    Err(_) => break,
                }
            }
        }

        Err("Letreiro não encontrado na rede Wi-Fi/LAN. Verifique se está ligado ou se o Firewall do Windows bloqueou a porta UDP 8888.".to_string())
    })
    .await
    .map_err(|e| format!("Erro na thread do Radar UDP: {}", e))?
}

// Envia um ping super leve via UDP direto para a porta 8888 da placa
#[tauri::command]
async fn ping_matrix_udp(ip: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let socket = std::net::UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
        socket.set_read_timeout(Some(std::time::Duration::from_secs(2))).map_err(|e| e.to_string())?;

        let target = format!("{}:8888", ip);
        let msg = b"MATRIX_PING";
        socket.send_to(msg, &target).map_err(|e| e.to_string())?;

        let mut buf = [0u8; 64];
        match socket.recv_from(&mut buf) {
            Ok((amt, _src)) => {
                let reply = String::from_utf8_lossy(&buf[..amt]);
                if reply.contains("MATRIX_PONG") {
                    Ok("Pong recebido".to_string())
                } else {
                    Err("Resposta inválida".to_string())
                }
            }
            Err(_) => Err("Timeout do Ping UDP".to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

// Gravador USB unificado (lê public/firmware/matrix_hub.bin ou binário customizado em modo Dev)
#[tauri::command]
async fn flash_firmware(
    app_handle: tauri::AppHandle,
    baud_rate: Option<u32>,
    custom_bin_bytes: Option<Vec<u8>>,
) -> Result<String, String> {
    let bin_path = if let Some(bytes) = custom_bin_bytes {
        if bytes.len() < 4096 {
            return Err("Arquivo .bin inválido ou muito pequeno.".to_string());
        }
        if bytes[0] != 0xE9 {
            return Err(format!("Byte mágico inválido (0x{:02X}, esperado 0xE9 para ESP8266).", bytes[0]));
        }
        let temp_bin = std::env::temp_dir().join("matrix_hub_custom_fw.bin");
        std::fs::write(&temp_bin, &bytes).map_err(|e| format!("Falha ao preparar .bin temporário: {}", e))?;
        temp_bin
    } else {
        let mut resolved = app_handle
            .path()
            .resolve("firmware/matrix_hub.bin", tauri::path::BaseDirectory::Resource)
            .unwrap_or_else(|_| std::path::PathBuf::from("../public/firmware/matrix_hub.bin"));

        if !resolved.exists() {
            let dev_fallback = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("..")
                .join("public")
                .join("firmware")
                .join("matrix_hub.bin");
            if dev_fallback.exists() {
                resolved = dev_fallback;
            } else {
                return Err(format!(
                    "Binário oficial não encontrado em public/firmware/matrix_hub.bin (caminho verificado: {})",
                    resolved.display()
                ));
            }
        }
        resolved
    };

    let baud_str = baud_rate.unwrap_or(115200).to_string();
    let bin_path_str = bin_path.to_string_lossy().to_string();

    let (mut rx, _child) = app_handle
        .shell()
        .sidecar("esptool")
        .map_err(|e| format!("Falha ao iniciar sidecar esptool: {}", e))?
        .args([
            "--baud",
            &baud_str,
            "write_flash",
            "-fm",
            "dout",
            "0x00000",
            &bin_path_str,
        ])
        .spawn()
        .map_err(|e| format!("Falha ao executar esptool: {}", e))?;

    let mut exit_code: Option<i32> = None;
    let mut last_err_line = String::new();

    while let Some(event) = rx.recv().await {
        match event {
            CommandEvent::Stdout(line_bytes) => {
                let line = String::from_utf8_lossy(&line_bytes).to_string();
                let _ = app_handle.emit("flash-log", line);
            }
            CommandEvent::Stderr(line_bytes) => {
                let line = String::from_utf8_lossy(&line_bytes).to_string();
                if !line.trim().is_empty() {
                    last_err_line = line.trim().to_string();
                }
                let _ = app_handle.emit("flash-log", line);
            }
            CommandEvent::Error(err) => {
                last_err_line = err.clone();
                let _ = app_handle.emit("flash-log", format!("[ERRO] {}", err));
            }
            CommandEvent::Terminated(payload) => {
                exit_code = payload.code;
            }
            _ => {}
        }
    }

    if exit_code == Some(0) {
        Ok("Gravação Concluída!".to_string())
    } else {
        let detail = if last_err_line.is_empty() {
            let code_str = match exit_code {
                Some(c) => c.to_string(),
                None => "desconhecido".to_string(),
            };
            [
                "esptool encerrou com código ",
                code_str.as_str(),
                ". Verifique o cabo USB e feche o Monitor Serial.",
            ]
            .concat()
        } else {
            last_err_line
        };
        Err(["Falha na gravação USB: ", detail.as_str()].concat())
    }
}

// Atualiza dinamicamente o ícone e o texto do menu da bandeja
#[tauri::command]
fn set_tray_status(app: tauri::AppHandle, running: bool, ip: String) {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};

    if let Some(tray) = app.tray_by_id("main") {
        let icon_bytes = if running {
            include_bytes!("../icons/icon-on.png").as_slice()
        } else {
            include_bytes!("../icons/icon-off.png").as_slice()
        };
        
        if let Ok(image) = tauri::image::Image::from_bytes(icon_bytes) {
            let _ = tray.set_icon(Some(image));
        }

        let status_text = if running {
            ["Status: Conectado (", ip.as_str(), ")"].concat()
        } else {
            "Status: Desconectado".to_string()
        };
        
        // Constrói os itens principais
        if let (Ok(status_item), Ok(sep1), Ok(urgent_item), Ok(sep2), Ok(show_menu), Ok(quit_menu)) = (
            MenuItem::with_id(&app, "status", &status_text, false, None::<&str>),
            PredefinedMenuItem::separator(&app),
            MenuItem::with_id(&app, "urgent", "⚡ Enviar Mensagem Urgente...", true, None::<&str>),
            PredefinedMenuItem::separator(&app),
            MenuItem::with_id(&app, "show", "Abrir Matrix Hub", true, None::<&str>),
            MenuItem::with_id(&app, "quit", "Encerrar Orquestrador", true, None::<&str>)
        ) {
            // Constrói os itens do Submenu de Ícones
            let i1 = MenuItem::with_id(&app, "icon_relogio", "⌚ Relógio Clássico", true, None::<&str>).unwrap();
            let i2 = MenuItem::with_id(&app, "icon_tetris", "🧱 Tetris", true, None::<&str>).unwrap();
            let i3 = MenuItem::with_id(&app, "icon_pong", "🏓 Pong Game", true, None::<&str>).unwrap();
            let i4 = MenuItem::with_id(&app, "icon_pacman", "🟡 Pac-man", true, None::<&str>).unwrap();
            let i5 = MenuItem::with_id(&app, "icon_dog", "🐕 Cachorro", true, None::<&str>).unwrap();
            let i6 = MenuItem::with_id(&app, "icon_water", "🌊 Ondas na Água", true, None::<&str>).unwrap();
            let i7 = MenuItem::with_id(&app, "icon_invader", "👾 Space Invader", true, None::<&str>).unwrap();
            let i8 = MenuItem::with_id(&app, "icon_skull", "💀 Caveira", true, None::<&str>).unwrap();
            let i9 = MenuItem::with_id(&app, "icon_smile", "😀 Sorriso", true, None::<&str>).unwrap();
            let i10 = MenuItem::with_id(&app, "icon_coracao", "❤️ Coração", true, None::<&str>).unwrap();
            let i11 = MenuItem::with_id(&app, "icon_ghost", "👻 Fantasma", true, None::<&str>).unwrap();

            // Agrupa no Submenu
            if let Ok(submenu_icons) = Submenu::with_items(&app, "🎨 Trocar Ícone do Relógio", true, &[&i1, &i2, &i3, &i4, &i5, &i6, &i7, &i8, &i9, &i10, &i11]) {
                // Monta o Menu Final com o Submenu embutido
                if let Ok(menu) = Menu::with_items(&app, &[&status_item, &sep1, &submenu_icons, &urgent_item, &sep2, &show_menu, &quit_menu]) {
                    let _ = tray.set_menu(Some(menu));
                }
            }
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_shell::init()) 
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(AppState {
            matrix_ip: std::sync::Mutex::new(String::new()),
            weather_api_key: std::sync::Mutex::new(String::new()),
        })
        .setup(|app| {
            use tauri::Manager;
            use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
            
            // Construção inicial do menu (IDÊNTICO ao set_tray_status)
            let status_item = MenuItem::with_id(app, "status", "Status: Desconectado", false, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let urgent_item = MenuItem::with_id(app, "urgent", "⚡ Enviar Mensagem Urgente...", true, None::<&str>)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let show_menu = MenuItem::with_id(app, "show", "Abrir Matrix Hub", true, None::<&str>)?;
            let quit_menu = MenuItem::with_id(app, "quit", "Encerrar Orquestrador", true, None::<&str>)?;
            
            let i1 = MenuItem::with_id(app, "icon_relogio", "⌚ Relógio Clássico", true, None::<&str>).unwrap();
            let i2 = MenuItem::with_id(app, "icon_tetris", "🧱 Tetris", true, None::<&str>).unwrap();
            let i3 = MenuItem::with_id(app, "icon_pong", "🏓 Pong Game", true, None::<&str>).unwrap();
            let i4 = MenuItem::with_id(app, "icon_pacman", "🟡 Pac-man", true, None::<&str>).unwrap();
            let i5 = MenuItem::with_id(app, "icon_dog", "🐕 Cachorro", true, None::<&str>).unwrap();
            let i6 = MenuItem::with_id(app, "icon_water", "🌊 Ondas na Água", true, None::<&str>).unwrap();
            let i7 = MenuItem::with_id(app, "icon_invader", "👾 Space Invader", true, None::<&str>).unwrap();
            let i8 = MenuItem::with_id(app, "icon_skull", "💀 Caveira", true, None::<&str>).unwrap();
            let i9 = MenuItem::with_id(app, "icon_smile", "😀 Sorriso", true, None::<&str>).unwrap();
            let i10 = MenuItem::with_id(app, "icon_coracao", "❤️ Coração", true, None::<&str>).unwrap();
            let i11 = MenuItem::with_id(app, "icon_ghost", "👻 Fantasma", true, None::<&str>).unwrap();

            let submenu_icons = Submenu::with_items(app, "🎨 Trocar Ícone do Relógio", true, &[&i1, &i2, &i3, &i4, &i5, &i6, &i7, &i8, &i9, &i10, &i11])?;

            let menu = Menu::with_items(app, &[&status_item, &sep1, &submenu_icons, &urgent_item, &sep2, &show_menu, &quit_menu])?;

            let _tray = tauri::tray::TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Matrix Hub 2.0 — Orquestrador IoT")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app: &tauri::AppHandle, event| {
                    let id = event.id.as_ref();
                    
                    // INTERCEPTA O CLIQUE DOS ÍCONES
                    if id.starts_with("icon_") {
                        let icon_name = id.replace("icon_", "");
                        // Envia para o React qual ícone foi clicado
                        let _ = app.emit("tray-change-icon", icon_name);
                    } else {
                        match id {
                            "show" => {
                                if let Some(window) = app.get_webview_window("main") {
                                    let _ = window.unminimize();
                                    let _ = window.show();
                                    let _ = window.set_focus();
                                }
                            }
                            "urgent" => {
                                if let Some(window) = app.get_webview_window("main") {
                                    let _ = window.unminimize();
                                    let _ = window.show();
                                    let _ = window.set_focus();
                                    let _ = window.emit("show-urgent-dialog", ());
                                }
                            }
                            "quit" => std::process::exit(0),
                            _ => {}
                        }
                    }
                })
                .on_tray_icon_event(|tray: &tauri::tray::TrayIcon, event| match event {
                    tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } => {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            set_config, get_config, native_http_request, fetch_weather, send_payload_to_matrix,
            search_city, discover_matrix, flash_firmware, set_tray_status, ping_matrix_udp
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}