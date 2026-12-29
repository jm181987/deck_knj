// i18n de widgets y plantillas de Deck KNJ (v0.17.0: 170 widgets).
//
// Español es el original (registro en src/widgets.js y plantillas en
// src/config.js); acá viven pt/en por id, listos para sumar idiomas
// agregando una clave más en cada diccionario. Fallback siempre a es.
// WIDGET_PHRASES traduce los textos internos de public/js/widgets.js
// (la clave es la frase en español, igual que t() de i18n.js).

export const WIDGET_CATEGORIES_I18N = {
 "pt": {
  "Este dispositivo": "Este dispositivo",
  "Esta PC / Servidor": "Este PC / Servidor",
  "Tiempo": "Tempo",
  "Productividad": "Produtividade",
  "Web y datos": "Web e dados",
  "Control": "Controle",
  "IA": "IA",
  "Automatización / Casa": "Automação / Casa",
  "Streaming / OBS": "Streaming / OBS",
  "KNJ": "KNJ"
 },
 "en": {
  "Este dispositivo": "This device",
  "Esta PC / Servidor": "This PC / Server",
  "Tiempo": "Time",
  "Productividad": "Productivity",
  "Web y datos": "Web and data",
  "Control": "Control",
  "IA": "AI",
  "Automatización / Casa": "Automation / Home",
  "Streaming / OBS": "Streaming / OBS",
  "KNJ": "KNJ"
 }
};

export const WIDGET_I18N = {
 "pt": {
  "clock": {
   "name": "Relógio e data",
   "description": "Hora e data deste dispositivo."
  },
  "battery": {
   "name": "Bateria",
   "description": "Nível e carga deste dispositivo."
  },
  "connection": {
   "name": "Conexão",
   "description": "Rede deste dispositivo: Wi-Fi/dados e velocidade aprox."
  },
  "device-memory": {
   "name": "Memória e núcleos",
   "description": "Memória e núcleos deste dispositivo."
  },
  "storage": {
   "name": "Armazenamento",
   "description": "Espaço que este app usa neste dispositivo."
  },
  "screen": {
   "name": "Tela",
   "description": "Resolução e orientação deste dispositivo."
  },
  "device-system": {
   "name": "Sistema do dispositivo",
   "description": "Plataforma, idioma e fuso horário."
  },
  "ping": {
   "name": "Ping ao agente",
   "description": "Latência real até o agente Deck KNJ."
  },
  "orientation": {
   "name": "Orientação",
   "description": "Vertical/horizontal e ângulo deste dispositivo."
  },
  "geolocation": {
   "name": "Localização",
   "description": "Coordenadas GPS deste dispositivo, com sua permissão."
  },
  "wake-lock": {
   "name": "Tela acesa",
   "description": "Mantém a tela acordada enquanto o painel está aberto."
  },
  "fullscreen": {
   "name": "Tela cheia",
   "description": "Entra ou sai da tela cheia."
  },
  "vibrate": {
   "name": "Vibrar",
   "description": "Faz este dispositivo vibrar."
  },
  "torch": {
   "name": "Lanterna",
   "description": "Lanterna da câmera, se o navegador expõe."
  },
  "session-time": {
   "name": "Tempo de sessão",
   "description": "Há quanto tempo o painel está aberto neste dispositivo."
  },
  "cpu": {
   "name": "CPU",
   "description": "Uso de processador do servidor ou do PC do agente."
  },
  "ram": {
   "name": "RAM",
   "description": "Memória do servidor ou do PC do agente."
  },
  "disk": {
   "name": "Disco",
   "description": "Disco do servidor ou do PC do agente."
  },
  "network": {
   "name": "Rede",
   "description": "IP e tráfego do servidor ou do PC do agente."
  },
  "system": {
   "name": "Sistema",
   "description": "Equipamento e uptime do servidor ou do PC do agente."
  },
  "processes": {
   "name": "Processos",
   "description": "Processos que mais consomem no PC/servidor."
  },
  "temperature": {
   "name": "Temperatura",
   "description": "Temperatura do equipamento, se o sistema expõe."
  },
  "gpu": {
   "name": "GPU",
   "description": "GPU NVIDIA via nvidia-smi, se estiver presente."
  },
  "pc-battery": {
   "name": "Bateria do PC",
   "description": "Bateria do notebook/servidor, se existir."
  },
  "load": {
   "name": "Carga do sistema",
   "description": "Load average 1/5/15 min do PC/servidor."
  },
  "uptime": {
   "name": "Uptime",
   "description": "Tempo ligado do PC/servidor."
  },
  "top-process": {
   "name": "Processo principal",
   "description": "O processo que mais consome agora."
  },
  "traffic": {
   "name": "Tráfego de rede",
   "description": "Upload e download atuais do PC/servidor."
  },
  "cpu-model": {
   "name": "Processador",
   "description": "Modelo e núcleos do PC/servidor."
  },
  "date": {
   "name": "Data",
   "description": "Dia, data e semana do ano."
  },
  "stopwatch": {
   "name": "Cronômetro",
   "description": "Cronômetro com voltas neste dispositivo."
  },
  "timer": {
   "name": "Temporizador",
   "description": "Contagem regressiva configurável com aviso por vibração."
  },
  "countdown": {
   "name": "Contagem regressiva",
   "description": "Dias e horas até uma data que você escolher."
  },
  "world-clock": {
   "name": "Hora mundial",
   "description": "Hora em outro fuso horário."
  },
  "calendar": {
   "name": "Calendário do mês",
   "description": "Mês atual com hoje marcado."
  },
  "year-progress": {
   "name": "Progresso do ano",
   "description": "Quanto do ano já passou."
  },
  "pomodoro": {
   "name": "Pomodoro",
   "description": "Temporizador de foco 25/5."
  },
  "notes": {
   "name": "Notas",
   "description": "Nota editável que fica no telefone."
  },
  "checklist": {
   "name": "Checklist",
   "description": "Lista de tarefas marcável no telefone."
  },
  "habits": {
   "name": "Hábitos da semana",
   "description": "Hábitos diários marcáveis, reiniciam a cada semana."
  },
  "counter": {
   "name": "Contador",
   "description": "Contador +/− guardado no telefone."
  },
  "dice": {
   "name": "Dado",
   "description": "Joga um dado de 6 faces."
  },
  "coin": {
   "name": "Moeda",
   "description": "Cara ou coroa."
  },
  "calculator": {
   "name": "Calculadora rápida",
   "description": "Operações básicas sem sair do painel."
  },
  "converter": {
   "name": "Conversor de unidades",
   "description": "Comprimento, peso, temperatura e dados."
  },
  "password-gen": {
   "name": "Gerador de senhas",
   "description": "Senha segura gerada neste dispositivo."
  },
  "uuid-gen": {
   "name": "Gerador UUID",
   "description": "UUID v4 gerado neste dispositivo."
  },
  "qr-code": {
   "name": "Código QR",
   "description": "QR de um texto ou URL, gerado pelo agente."
  },
  "image": {
   "name": "Imagem",
   "description": "Uma imagem a partir de uma URL."
  },
  "text": {
   "name": "Texto livre",
   "description": "Um texto fixo do seu jeito."
  },
  "weather": {
   "name": "Clima",
   "description": "Clima atual e de hoje, Open-Meteo sem chave."
  },
  "crypto": {
   "name": "Cripto",
   "description": "Preço de uma criptomoeda em USD, sem chave."
  },
  "fx": {
   "name": "Cotação de moeda",
   "description": "Taxa de câmbio entre duas moedas, sem chave."
  },
  "rss": {
   "name": "Manchetes RSS",
   "description": "Últimas manchetes de um feed RSS/Atom."
  },
  "site-status": {
   "name": "Estado de um site",
   "description": "Se um site responde e quanto demora."
  },
  "github-repo": {
   "name": "Repo do GitHub",
   "description": "Estrelas, issues e último push de um repo público."
  },
  "webhook": {
   "name": "Valor webhook",
   "description": "Último valor recebido por webhook."
  },
  "shortcut": {
   "name": "Atalho web",
   "description": "Abre uma URL no PC (navegador do agente local)."
  },
  "action": {
   "name": "Botão de ação",
   "description": "Executa uma ação permitida no PC."
  },
  "macro": {
   "name": "Macro de ações",
   "description": "Executa várias ações permitidas em sequência."
  },
  "media": {
   "name": "Mídia e volume",
   "description": "Play/pausa, próxima, anterior e volume do PC."
  },
  "media-play": {
   "name": "Play / Pausa",
   "description": "Botão grande de play/pausa do PC."
  },
  "volume": {
   "name": "Volume",
   "description": "Aumentar, diminuir e silenciar o PC."
  },
  "webhook-post": {
   "name": "Botão webhook",
   "description": "Envia um POST a uma URL ao tocar."
  },
  "clipboard": {
   "name": "Área de transferência",
   "description": "Cola o texto da área de transferência deste dispositivo."
  },
  "share": {
   "name": "Compartilhar",
   "description": "Compartilha um texto/URL com os apps do telefone."
  },
  "ai-chat": {
   "name": "Chat com IA",
   "description": "Chat rápido com seu provedor de IA pelo telefone. A chave vive no agente."
  },
  "ai-usage": {
   "name": "Cota e uso de IA",
   "description": "Tokens, pedidos e custo estimado do mês, com aviso em 80/100%."
  },
  "ai-status": {
   "name": "Estado de provedores IA",
   "description": "Semáforo, latência e último erro de cada provedor configurado."
  },
  "ai-sessions": {
   "name": "Sessões de IA",
   "description": "Sessões guardadas no agente: continuar, renomear ou excluir."
  },
  "ai-approvals": {
   "name": "Aprovações de IA",
   "description": "Ações sensíveis propostas pela IA: você aprova ou rejeita, nunca executam sozinhas."
  },
  "automation-status": {
   "name": "Automação",
   "description": "Regras ativas e último disparo do agente."
  },
  "automation-history": {
   "name": "Histórico de regras",
   "description": "Últimas execuções de regras e webhooks."
  },
  "rule-run": {
   "name": "Executar regra",
   "description": "Dispara uma regra de automação ao tocar."
  },
  "notifications": {
   "name": "Notificações",
   "description": "Avisos de regras e do agente no painel."
  },
  "mqtt-status": {
   "name": "Estado MQTT",
   "description": "Conexão com o broker MQTT do agente."
  },
  "mqtt-value": {
   "name": "Valor MQTT",
   "description": "Último valor de um topic MQTT."
  },
  "mqtt-publish": {
   "name": "Publicar MQTT",
   "description": "Publica um payload em um topic ao tocar."
  },
  "ha-status": {
   "name": "Estado Home Assistant",
   "description": "Se o Home Assistant está configurado e responde."
  },
  "ha-entity": {
   "name": "Entidade Home Assistant",
   "description": "Estado de uma entidade da sua casa."
  },
  "ha-switch": {
   "name": "Interruptor HA",
   "description": "Ligar/desligar um interruptor do Home Assistant."
  },
  "ha-light": {
   "name": "Luz HA",
   "description": "Luz do Home Assistant com brilho."
  },
  "ha-scene": {
   "name": "Cena / script HA",
   "description": "Ativa uma cena ou script do Home Assistant."
  },
  "ha-climate": {
   "name": "Clima HA",
   "description": "Termostato do Home Assistant: atual e objetivo."
  },
  "knj-ai-status": {
   "name": "IA do KNJ BOT CLOUD",
   "description": "Saúde geral de bots.knjpro.site (o semáforo interno de IA não é público)."
  },
  "knj-bots": {
   "name": "Estado bots KNJ",
   "description": "Saúde do KNJ BOT CLOUD (bots.knjpro.site)."
  },
  "smart-stack": {
   "name": "Pilha inteligente",
   "description": "Vários widgets em um: giram sozinhos e troca tocando ou deslizando."
  },
  "radio": {
   "name": "Rádio",
   "description": "Rádio pela internet com play, pausa e volume."
  },
  "now-playing": {
   "name": "Tocando agora",
   "description": "O que toca neste dispositivo, se o navegador expõe."
  },
  "external-ping": {
   "name": "Ping externo",
   "description": "Latência TCP até um host e porta que você escolher, via agente."
  },
  "github-ci": {
   "name": "CI do GitHub",
   "description": "Últimas execuções do GitHub Actions de um repo público."
  },
  "github-reviews": {
   "name": "PRs do GitHub",
   "description": "Pull requests abertas e revisões pedidas de um repo público."
  },
  "prayer-times": {
   "name": "Horários de oração",
   "description": "Horários de oração do dia e a próxima, Aladhan sem chave."
  },
  "notification-center": {
   "name": "Centro de notificações",
   "description": "Avisos persistentes do agente: não lidas, tocar marca como lida."
  },
  "process-control": {
   "name": "Controle de processos",
   "description": "Encerrar, matar, suspender ou retomar processos do PC local."
  },
  "key-combo": {
   "name": "Atalhos de teclado",
   "description": "Combinações de teclas permitidas no PC local."
  },
  "history-chart": {
   "name": "Gráfico histórico",
   "description": "Última hora de CPU, RAM, rede ou bateria em um gráfico."
  },
  "knj-links": {
   "name": "Acessos KNJ",
   "description": "Acessos rápidos ao KNJ: web, bots e WhatsApp."
  },
  "obs-scene": {"name": "Cenas OBS", "description": "Cena em programa e troca de cena no OBS (obs-websocket v5)."},
  "obs-record": {"name": "Gravar OBS", "description": "Iniciar/parar a gravação do OBS com seu tempo."},
  "obs-stream": {"name": "Stream OBS", "description": "Iniciar/parar a transmissão do OBS com seu tempo."},
  "obs-mic": {"name": "Microfone OBS", "description": "Silenciar/ativar o microfone dentro do OBS."},
  "audio-control": {"name": "Áudio do PC", "description": "Volume de saída e mudo do microfone do PC local."},
  "local-ai-sessions": {"name": "Sessões IA locais", "description": "Sessões do Claude Code e Codex no PC local, só metadados."},
  "knj-status": {"name": "Estado KNJ (CRM)", "description": "Resumo do seu JSON de estado KNJ: CRM, prospecção e bots, token só no agente."}
 },
 "en": {
  "clock": {
   "name": "Clock and date",
   "description": "Time and date on this device."
  },
  "battery": {
   "name": "Battery",
   "description": "Level and charging of this device."
  },
  "connection": {
   "name": "Connection",
   "description": "This device network: Wi-Fi/data and approx. speed."
  },
  "device-memory": {
   "name": "Memory and cores",
   "description": "Memory and cores of this device."
  },
  "storage": {
   "name": "Storage",
   "description": "Space this app uses on this device."
  },
  "screen": {
   "name": "Screen",
   "description": "Resolution and orientation of this device."
  },
  "device-system": {
   "name": "Device system",
   "description": "Platform, language and time zone."
  },
  "ping": {
   "name": "Agent ping",
   "description": "Real latency to the Deck KNJ agent."
  },
  "orientation": {
   "name": "Orientation",
   "description": "Portrait/landscape and angle of this device."
  },
  "geolocation": {
   "name": "Location",
   "description": "GPS coordinates of this device, with your permission."
  },
  "wake-lock": {
   "name": "Screen awake",
   "description": "Keeps the screen awake while the panel is open."
  },
  "fullscreen": {
   "name": "Fullscreen",
   "description": "Enter or exit fullscreen."
  },
  "vibrate": {
   "name": "Vibrate",
   "description": "Makes this device vibrate."
  },
  "torch": {
   "name": "Torch",
   "description": "Camera torch, if the browser exposes it."
  },
  "session-time": {
   "name": "Session time",
   "description": "How long the panel has been open on this device."
  },
  "cpu": {
   "name": "CPU",
   "description": "Processor usage of the server or agent PC."
  },
  "ram": {
   "name": "RAM",
   "description": "Memory of the server or agent PC."
  },
  "disk": {
   "name": "Disk",
   "description": "Disk of the server or agent PC."
  },
  "network": {
   "name": "Network",
   "description": "IP and traffic of the server or agent PC."
  },
  "system": {
   "name": "System",
   "description": "Machine and uptime of the server or agent PC."
  },
  "processes": {
   "name": "Processes",
   "description": "Top consuming processes on the PC/server."
  },
  "temperature": {
   "name": "Temperature",
   "description": "Machine temperature, if the system exposes it."
  },
  "gpu": {
   "name": "GPU",
   "description": "NVIDIA GPU via nvidia-smi, if present."
  },
  "pc-battery": {
   "name": "PC battery",
   "description": "Laptop/server battery, if it exists."
  },
  "load": {
   "name": "System load",
   "description": "Load average 1/5/15 min of the PC/server."
  },
  "uptime": {
   "name": "Uptime",
   "description": "How long the PC/server has been on."
  },
  "top-process": {
   "name": "Top process",
   "description": "The process consuming the most right now."
  },
  "traffic": {
   "name": "Network traffic",
   "description": "Current upload and download of the PC/server."
  },
  "cpu-model": {
   "name": "Processor",
   "description": "Model and cores of the PC/server."
  },
  "date": {
   "name": "Date",
   "description": "Day, date and week of the year."
  },
  "stopwatch": {
   "name": "Stopwatch",
   "description": "Stopwatch with laps on this device."
  },
  "timer": {
   "name": "Timer",
   "description": "Configurable countdown with vibration alert."
  },
  "countdown": {
   "name": "Countdown",
   "description": "Days and hours until a date you pick."
  },
  "world-clock": {
   "name": "World clock",
   "description": "Time in another time zone."
  },
  "calendar": {
   "name": "Month calendar",
   "description": "Current month with today marked."
  },
  "year-progress": {
   "name": "Year progress",
   "description": "How much of the year has passed."
  },
  "pomodoro": {
   "name": "Pomodoro",
   "description": "25/5 focus timer."
  },
  "notes": {
   "name": "Notes",
   "description": "Editable note kept on the phone."
  },
  "checklist": {
   "name": "Checklist",
   "description": "Checkable task list on the phone."
  },
  "habits": {
   "name": "Weekly habits",
   "description": "Daily checkable habits, reset every week."
  },
  "counter": {
   "name": "Counter",
   "description": "+/− counter saved on the phone."
  },
  "dice": {
   "name": "Dice",
   "description": "Rolls a 6-sided die."
  },
  "coin": {
   "name": "Coin",
   "description": "Heads or tails."
  },
  "calculator": {
   "name": "Quick calculator",
   "description": "Basic operations without leaving the panel."
  },
  "converter": {
   "name": "Unit converter",
   "description": "Length, weight, temperature and data."
  },
  "password-gen": {
   "name": "Password generator",
   "description": "Secure password generated on this device."
  },
  "uuid-gen": {
   "name": "UUID generator",
   "description": "UUID v4 generated on this device."
  },
  "qr-code": {
   "name": "QR code",
   "description": "QR of a text or URL, generated by the agent."
  },
  "image": {
   "name": "Image",
   "description": "An image from a URL."
  },
  "text": {
   "name": "Free text",
   "description": "A fixed text your way."
  },
  "weather": {
   "name": "Weather",
   "description": "Current and today weather, Open-Meteo without a key."
  },
  "crypto": {
   "name": "Crypto",
   "description": "Price of a cryptocurrency in USD, without a key."
  },
  "fx": {
   "name": "Currency rate",
   "description": "Exchange rate between two currencies, without a key."
  },
  "rss": {
   "name": "RSS headlines",
   "description": "Latest headlines from an RSS/Atom feed."
  },
  "site-status": {
   "name": "Site status",
   "description": "Whether a site responds and how long it takes."
  },
  "github-repo": {
   "name": "GitHub repo",
   "description": "Stars, issues and last push of a public repo."
  },
  "webhook": {
   "name": "Webhook value",
   "description": "Last value received by webhook."
  },
  "shortcut": {
   "name": "Web shortcut",
   "description": "Opens a URL on the PC (local agent browser)."
  },
  "action": {
   "name": "Action button",
   "description": "Runs an allowed action on the PC."
  },
  "macro": {
   "name": "Action macro",
   "description": "Runs several allowed actions in sequence."
  },
  "media": {
   "name": "Media and volume",
   "description": "Play/pause, next, previous and PC volume."
  },
  "media-play": {
   "name": "Play / Pause",
   "description": "Big PC play/pause button."
  },
  "volume": {
   "name": "Volume",
   "description": "Raise, lower and mute the PC."
  },
  "webhook-post": {
   "name": "Webhook button",
   "description": "Sends a POST to a URL when tapped."
  },
  "clipboard": {
   "name": "Clipboard",
   "description": "Pastes text from this device clipboard."
  },
  "share": {
   "name": "Share",
   "description": "Shares a text/URL with phone apps."
  },
  "ai-chat": {
   "name": "AI chat",
   "description": "Quick chat with your AI provider from the phone. The key lives in the agent."
  },
  "ai-usage": {
   "name": "AI quota and usage",
   "description": "Tokens, requests and estimated monthly cost, with 80/100% alerts."
  },
  "ai-status": {
   "name": "AI provider status",
   "description": "Status light, latency and last error of each configured provider."
  },
  "ai-sessions": {
   "name": "AI sessions",
   "description": "Sessions saved in the agent: continue, rename or delete."
  },
  "ai-approvals": {
   "name": "AI approvals",
   "description": "Sensitive actions proposed by AI: you approve or reject, they never run alone."
  },
  "automation-status": {
   "name": "Automation",
   "description": "Active rules and last agent trigger."
  },
  "automation-history": {
   "name": "Rule history",
   "description": "Latest rule and webhook executions."
  },
  "rule-run": {
   "name": "Run rule",
   "description": "Triggers an automation rule when tapped."
  },
  "notifications": {
   "name": "Notifications",
   "description": "Rule and agent notices on the panel."
  },
  "mqtt-status": {
   "name": "MQTT status",
   "description": "Connection to the agent MQTT broker."
  },
  "mqtt-value": {
   "name": "MQTT value",
   "description": "Last value of an MQTT topic."
  },
  "mqtt-publish": {
   "name": "Publish MQTT",
   "description": "Publishes a payload to a topic when tapped."
  },
  "ha-status": {
   "name": "Home Assistant status",
   "description": "Whether Home Assistant is configured and responding."
  },
  "ha-entity": {
   "name": "Home Assistant entity",
   "description": "State of an entity in your home."
  },
  "ha-switch": {
   "name": "HA switch",
   "description": "Turn a Home Assistant switch on/off."
  },
  "ha-light": {
   "name": "HA light",
   "description": "Home Assistant light with brightness."
  },
  "ha-scene": {
   "name": "HA scene / script",
   "description": "Activates a Home Assistant scene or script."
  },
  "ha-climate": {
   "name": "HA climate",
   "description": "Home Assistant thermostat: current and target."
  },
  "knj-ai-status": {
   "name": "KNJ BOT CLOUD AI",
   "description": "General health of bots.knjpro.site (the internal AI status light is not public)."
  },
  "knj-bots": {
   "name": "KNJ bots status",
   "description": "KNJ BOT CLOUD health (bots.knjpro.site)."
  },
  "smart-stack": {
   "name": "Smart stack",
   "description": "Several widgets in one: they rotate on their own, tap or swipe to switch."
  },
  "radio": {
   "name": "Radio",
   "description": "Internet radio with play, pause and volume."
  },
  "now-playing": {
   "name": "Now playing",
   "description": "What is playing on this device, if the browser exposes it."
  },
  "external-ping": {
   "name": "External ping",
   "description": "TCP latency to a host and port you pick, via the agent."
  },
  "github-ci": {
   "name": "GitHub CI",
   "description": "Latest GitHub Actions runs of a public repo."
  },
  "github-reviews": {
   "name": "GitHub PRs",
   "description": "Open pull requests and requested reviews of a public repo."
  },
  "prayer-times": {
   "name": "Prayer times",
   "description": "Today prayer times and the next one, Aladhan without a key."
  },
  "notification-center": {
   "name": "Notification center",
   "description": "Persistent agent notices: unread, tap to mark read."
  },
  "process-control": {
   "name": "Process control",
   "description": "Terminate, kill, suspend or resume local PC processes."
  },
  "key-combo": {
   "name": "Keyboard shortcuts",
   "description": "Allowed key combinations on the local PC."
  },
  "history-chart": {
   "name": "History chart",
   "description": "Last hour of CPU, RAM, network or battery in a chart."
  },
  "knj-links": {
   "name": "KNJ links",
   "description": "Quick KNJ links: web, bots and WhatsApp."
  },
  "obs-scene": {"name": "OBS scenes", "description": "Program scene and scene switching in OBS (obs-websocket v5)."},
  "obs-record": {"name": "OBS record", "description": "Start/stop OBS recording with its timecode."},
  "obs-stream": {"name": "OBS stream", "description": "Start/stop OBS streaming with its timecode."},
  "obs-mic": {"name": "OBS microphone", "description": "Mute/unmute the microphone inside OBS."},
  "audio-control": {"name": "PC audio", "description": "Output volume and microphone mute on the local PC."},
  "local-ai-sessions": {"name": "Local AI sessions", "description": "Claude Code and Codex sessions on the local PC, metadata only."},
  "knj-status": {"name": "KNJ status (CRM)", "description": "Summary of your KNJ status JSON: CRM, prospecting and bots, token only in the agent."}
 }
};

export const PROP_LABEL_I18N = {
 "pt": {
  "Minutos": "Minutos",
  "Qué esperás": "O que você espera",
  "Fecha (AAAA-MM-DD)": "Data (AAAA-MM-DD)",
  "Ciudad": "Cidade",
  "Zona horaria (ej. Europe/Madrid)": "Fuso horário (ex. Europe/Madrid)",
  "Hábitos separados por coma": "Hábitos separados por vírgula",
  "Qué contás": "O que você conta",
  "Título": "Título",
  "Nombre de la fuente (opcional)": "Nome da fonte (opcional)",
  "Texto o URL": "Texto ou URL",
  "URL de la imagen": "URL da imagem",
  "Texto": "Texto",
  "Lugar": "Lugar",
  "Latitud": "Latitude",
  "Longitud": "Longitude",
  "Moneda (bitcoin, ethereum…)": "Moeda (bitcoin, ethereum…)",
  "Desde (USD, BRL, UYU…)": "De (USD, BRL, UYU…)",
  "Hasta": "Para",
  "URL del feed": "URL do feed",
  "Nombre": "Nome",
  "URL": "URL",
  "owner/repo": "owner/repo",
  "Nombre del webhook": "Nome do webhook",
  "Texto del botón": "Texto do botão",
  "URL (https://…)": "URL (https://…)",
  "Acción de la PC": "Ação do PC",
  "Acciones de la PC": "Ações do PC",
  "URL destino": "URL de destino",
  "Cuerpo JSON (opcional)": "Corpo JSON (opcional)",
  "Texto a compartir": "Texto para compartilhar",
  "Proveedor": "Provedor",
  "Modelo (vacío = el del proveedor)": "Modelo (vazio = o do provedor)",
  "Instrucción de sistema (opcional)": "Instrução de sistema (opcional)",
  "Límite mensual de tokens (opcional)": "Limite mensal de tokens (opcional)",
  "Límite mensual de pedidos (opcional)": "Limite mensal de pedidos (opcional)",
  "Modelo (vacío = todos)": "Modelo (vazio = todos)",
  "Límite mensual de tokens": "Limite mensal de tokens",
  "Límite mensual de pedidos": "Limite mensal de pedidos",
  "Precio entrada / 1M tokens (opcional)": "Preço de entrada / 1M tokens (opcional)",
  "Precio salida / 1M tokens (opcional)": "Preço de saída / 1M tokens (opcional)",
  "Regla": "Regra",
  "Topic (ej. casa/temp)": "Topic (ex. casa/temp)",
  "Topic": "Topic",
  "Payload": "Payload",
  "Título (opcional)": "Título (opcional)",
  "Entidad": "Entidade",
  "Segundos por widget": "Segundos por widget",
  "Widgets de la pila": "Widgets da pilha",
  "Nombre de la radio": "Nome da rádio",
  "URL del stream": "URL do stream",
  "Host": "Host",
  "Puerto": "Porta",
  "Método de cálculo (Aladhan)": "Método de cálculo (Aladhan)",
  "Métrica (cpu, ram, network, battery)": "Métrica (cpu, ram, network, battery)"
 },
 "en": {
  "Minutos": "Minutes",
  "Qué esperás": "What you are waiting for",
  "Fecha (AAAA-MM-DD)": "Date (YYYY-MM-DD)",
  "Ciudad": "City",
  "Zona horaria (ej. Europe/Madrid)": "Time zone (e.g. Europe/Madrid)",
  "Hábitos separados por coma": "Comma-separated habits",
  "Qué contás": "What you count",
  "Título": "Title",
  "Nombre de la fuente (opcional)": "Source name (optional)",
  "Texto o URL": "Text or URL",
  "URL de la imagen": "Image URL",
  "Texto": "Text",
  "Lugar": "Place",
  "Latitud": "Latitude",
  "Longitud": "Longitude",
  "Moneda (bitcoin, ethereum…)": "Coin (bitcoin, ethereum…)",
  "Desde (USD, BRL, UYU…)": "From (USD, BRL, UYU…)",
  "Hasta": "To",
  "URL del feed": "Feed URL",
  "Nombre": "Name",
  "URL": "URL",
  "owner/repo": "owner/repo",
  "Nombre del webhook": "Webhook name",
  "Texto del botón": "Button text",
  "URL (https://…)": "URL (https://…)",
  "Acción de la PC": "PC action",
  "Acciones de la PC": "PC actions",
  "URL destino": "Destination URL",
  "Cuerpo JSON (opcional)": "JSON body (optional)",
  "Texto a compartir": "Text to share",
  "Proveedor": "Provider",
  "Modelo (vacío = el del proveedor)": "Model (empty = provider default)",
  "Instrucción de sistema (opcional)": "System instruction (optional)",
  "Límite mensual de tokens (opcional)": "Monthly token limit (optional)",
  "Límite mensual de pedidos (opcional)": "Monthly request limit (optional)",
  "Modelo (vacío = todos)": "Model (empty = all)",
  "Límite mensual de tokens": "Monthly token limit",
  "Límite mensual de pedidos": "Monthly request limit",
  "Precio entrada / 1M tokens (opcional)": "Input price / 1M tokens (optional)",
  "Precio salida / 1M tokens (opcional)": "Output price / 1M tokens (optional)",
  "Regla": "Rule",
  "Topic (ej. casa/temp)": "Topic (e.g. home/temp)",
  "Topic": "Topic",
  "Payload": "Payload",
  "Título (opcional)": "Title (optional)",
  "Entidad": "Entity",
  "Segundos por widget": "Seconds per widget",
  "Widgets de la pila": "Stack widgets",
  "Nombre de la radio": "Radio name",
  "URL del stream": "Stream URL",
  "Host": "Host",
  "Puerto": "Port",
  "Método de cálculo (Aladhan)": "Calculation method (Aladhan)",
  "Métrica (cpu, ram, network, battery)": "Metric (cpu, ram, network, battery)"
 }
};

export const TEMPLATE_I18N = {
 "pt": {
  "inicio": {
   "name": "Início",
   "description": "Relógio, bateria, conexão e notas para começar."
  },
  "sistema": {
   "name": "Este dispositivo",
   "description": "Dados do telefone que usa o app."
  },
  "esta-pc": {
   "name": "Este PC",
   "description": "CPU, RAM, GPU, disco e mídia do seu PC."
  },
  "servidor": {
   "name": "Servidor",
   "description": "Dados do servidor ou do PC do agente."
  },
  "control": {
   "name": "Controle",
   "description": "Mídia, volume e atalhos."
  },
  "productividad": {
   "name": "Produtividade",
   "description": "Pomodoro, tarefas e notas."
  },
  "clima-tiempo": {
   "name": "Clima e tempo",
   "description": "Clima, calendário e hora mundial."
  },
  "oficina": {
   "name": "Escritório",
   "description": "Tarefas, notas, calculadora e contador."
  },
  "streaming": {
   "name": "Streaming",
   "description": "Mídia e estado do PC para transmitir."
  },
  "programador": {
   "name": "Programador",
   "description": "Processos, GitHub, UUID e senhas."
  },
  "knj": {
   "name": "KNJ",
   "description": "Bots KNJ, acessos e estado do site."
  },
  "minimal": {
   "name": "Minimal",
   "description": "Só relógio grande e bateria."
  },
  "reloj-escritorio": {
   "name": "Relógio de mesa",
   "description": "Telefone velho como relógio de mesa."
  },
  "media": {
   "name": "Mídia",
   "description": "Controles de reprodução e volume."
  },
  "web-datos": {
   "name": "Web e dados",
   "description": "Clima, cripto, cotação e manchetes."
  },
  "foco": {
   "name": "Foco",
   "description": "Pomodoro, hábitos e temporizador."
  },
  "viaje": {
   "name": "Viagem",
   "description": "Localização, clima, cotação e conversor."
  },
  "ia": {
   "name": "IA",
   "description": "Chat, cota, estado, sessões e aprovações de IA."
  },
  "casa": {
   "name": "Casa",
   "description": "Home Assistant e MQTT: luzes, interruptores e clima."
  },
  "automatizacion": {
   "name": "Automação",
   "description": "Regras, notificações, histórico e aprovações."
  },
  "noche": {
   "name": "Noite",
   "description": "Relógio, lanterna e temporizador."
  },
  "radio-musica": {
   "name": "Rádio e música",
   "description": "Rádio, tocando agora, mídia e volume."
  },
  "noticias": {
   "name": "Notícias",
   "description": "Manchetes, clima e estado de sites."
  },
  "casa-avanzada": {
   "name": "Casa avançada",
   "description": "Home Assistant, avisos e pilha inteligente."
  },
  "oficina-pro": {
   "name": "Escritório pro",
   "description": "Avisos, calendário, tarefas e notas."
  },
  "gaming": {
   "name": "Gaming",
   "description": "CPU, GPU, processos e atalhos de teclado do PC."
  },
  "estudio": {
   "name": "Estudo",
   "description": "Pomodoro, tarefas, notas e progresso do ano."
  },
  "salud-habitos": {
   "name": "Saúde e hábitos",
   "description": "Hábitos, água, temporizador e horários do sol."
  },
  "finanzas": {
   "name": "Finanças",
   "description": "Cotações, cripto, calculadora e economia."
  },
  "desarrollador-pro": {
   "name": "Desenvolvedor pro",
   "description": "CI e revisões do GitHub, processos e ping."
  },
  "knj-ventas": {
   "name": "KNJ vendas",
   "description": "Bots, avisos, consultas e tarefas de venda."
  },
  "knj-soporte": {
   "name": "KNJ suporte",
   "description": "IA do KNJ, avisos, histórico e estado de bots."
  },
  "servidor-pro": {
   "name": "Servidor pro",
   "description": "Histórico, CPU, processos e rede do servidor."
  },
  "viaje-pro": {
   "name": "Viagem pro",
   "description": "Localização, clima, horários do sol e cotação."
  },
  "familia": {
   "name": "Família",
   "description": "Pilha com relógio e clima, tarefas, notas e avisos."
  },
  "minimal-pro": {
   "name": "Minimal pro",
   "description": "Uma pilha inteligente e bateria, nada mais."
  }
 },
 "en": {
  "inicio": {
   "name": "Home",
   "description": "Clock, battery, connection and notes to get started."
  },
  "sistema": {
   "name": "This device",
   "description": "Data from the phone using the app."
  },
  "esta-pc": {
   "name": "This PC",
   "description": "CPU, RAM, GPU, disk and media of your PC."
  },
  "servidor": {
   "name": "Server",
   "description": "Data from the server or agent PC."
  },
  "control": {
   "name": "Control",
   "description": "Media, volume and shortcuts."
  },
  "productividad": {
   "name": "Productivity",
   "description": "Pomodoro, tasks and notes."
  },
  "clima-tiempo": {
   "name": "Weather and time",
   "description": "Weather, calendar and world clock."
  },
  "oficina": {
   "name": "Office",
   "description": "Tasks, notes, calculator and counter."
  },
  "streaming": {
   "name": "Streaming",
   "description": "Media and PC status for streaming."
  },
  "programador": {
   "name": "Developer",
   "description": "Processes, GitHub, UUID and passwords."
  },
  "knj": {
   "name": "KNJ",
   "description": "KNJ bots, links and site status."
  },
  "minimal": {
   "name": "Minimal",
   "description": "Just a big clock and battery."
  },
  "reloj-escritorio": {
   "name": "Desk clock",
   "description": "Old phone as a desk clock."
  },
  "media": {
   "name": "Media",
   "description": "Playback and volume controls."
  },
  "web-datos": {
   "name": "Web and data",
   "description": "Weather, crypto, exchange rate and headlines."
  },
  "foco": {
   "name": "Focus",
   "description": "Pomodoro, habits and timer."
  },
  "viaje": {
   "name": "Travel",
   "description": "Location, weather, exchange rate and converter."
  },
  "ia": {
   "name": "AI",
   "description": "AI chat, quota, status, sessions and approvals."
  },
  "casa": {
   "name": "Home",
   "description": "Home Assistant and MQTT: lights, switches and climate."
  },
  "automatizacion": {
   "name": "Automation",
   "description": "Rules, notifications, history and approvals."
  },
  "noche": {
   "name": "Night",
   "description": "Clock, torch and timer."
  },
  "radio-musica": {
   "name": "Radio and music",
   "description": "Radio, now playing, media and volume."
  },
  "noticias": {
   "name": "News",
   "description": "Headlines, weather and site status."
  },
  "casa-avanzada": {
   "name": "Advanced home",
   "description": "Home Assistant, notices and smart stack."
  },
  "oficina-pro": {
   "name": "Office pro",
   "description": "Notices, calendar, tasks and notes."
  },
  "gaming": {
   "name": "Gaming",
   "description": "PC CPU, GPU, processes and keyboard shortcuts."
  },
  "estudio": {
   "name": "Study",
   "description": "Pomodoro, tasks, notes and year progress."
  },
  "salud-habitos": {
   "name": "Health and habits",
   "description": "Habits, water, timer and sun times."
  },
  "finanzas": {
   "name": "Finance",
   "description": "Exchange rates, crypto, calculator and economy."
  },
  "desarrollador-pro": {
   "name": "Developer pro",
   "description": "GitHub CI and reviews, processes and ping."
  },
  "knj-ventas": {
   "name": "KNJ sales",
   "description": "Bots, notices, inquiries and sales tasks."
  },
  "knj-soporte": {
   "name": "KNJ support",
   "description": "KNJ AI, notices, history and bot status."
  },
  "servidor-pro": {
   "name": "Server pro",
   "description": "Server history, CPU, processes and network."
  },
  "viaje-pro": {
   "name": "Travel pro",
   "description": "Location, weather, sun times and exchange rate."
  },
  "familia": {
   "name": "Family",
   "description": "Stack with clock and weather, tasks, notes and notices."
  },
  "minimal-pro": {
   "name": "Minimal pro",
   "description": "One smart stack and battery, nothing else."
  }
 }
};

export const WIDGET_PHRASES = {
 "pt": {
  "Sin OBS configurado": "Sem OBS configurado",
  "Sin OBS configurado: configuralo en el editor → OBS.": "Sem OBS configurado: configure no editor → OBS.",
  "OBS desconectado: revisá la conexión en el editor → OBS.": "OBS desconectado: verifique a conexão no editor → OBS.",
  "OBS conectado": "OBS conectado",
  "Activo": "Ativo",
  "Detenido": "Parado",
  "En programa": "Em programa",
  "OBS no expone una fuente de micrófono.": "O OBS não expõe uma fonte de microfone.",
  "silenciado": "silenciado",
  "activo": "ativo",
  "Solo agente local": "Só agente local",
  "Volumen sin lectura en este SO": "Volume sem leitura neste SO",
  "micrófono": "microfone",
  "Silenciar salida": "Silenciar saída",
  "Por aplicación": "Por aplicativo",
  "¿Seguro que querés «{name}» en la PC?": "Tem certeza de que quer «{name}» no PC?",
  "La macro incluye acciones que piden confirmación. ¿Seguir?": "A macro inclui ações que pedem confirmação. Continuar?",
  "Elegí la acción en el editor": "Escolhe a ação no editor",
  "Elegí las acciones en el editor": "Escolhe as ações no editor",
  "Silenciar": "Silenciar",
  "Silenciar micrófono": "Silenciar microfone",
  "No encontré sesiones de Claude Code ni Codex en esta PC.": "Não encontrei sessões do Claude Code nem Codex neste PC.",
  "{n} activa(s) ahora": "{n} ativa(s) agora",
  "última": "última",
  "Solo metadatos: no se lee el contenido.": "Só metadados: o conteúdo não é lido.",
  "Sin estado KNJ configurado": "Sem estado KNJ configurado",
  "Tu JSON respondió, pero sin valores para resumir.": "Seu JSON respondeu, mas sem valores para resumir.",
  "OBS · Escenas": "OBS · Cenas",
  "Micrófono OBS": "Microfone OBS",
  "Audio de la PC": "Áudio do PC",
  "Sesiones IA locales": "Sessões IA locais",
  "Estado KNJ": "Estado KNJ",
  "Grabar OBS": "Gravar OBS",
  "Stream OBS": "Stream OBS",
  "(vacío)": "(vazio)",
  "Abrir": "Abrir",
  "Abrir URL": "Abrir URL",
  "Accesos KNJ": "Acessos KNJ",
  "Acción": "Ação",
  "Acción permitida": "Ação permitida",
  "Activado": "Ativado",
  "Activar": "Ativar",
  "Actualizado {hora}": "Atualizado {hora}",
  "Agregar": "Adicionar",
  "Aladhan no trajo horarios": "Aladhan não trouxe horários",
  "Almacenamiento": "Armazenamento",
  "Anterior": "Anterior",
  "Apagada": "Desligada",
  "Apagado": "Desligado",
  "Apagar": "Desligar",
  "Aprobaciones de IA": "Aprovações de IA",
  "Aprobar": "Aprovar",
  "Atajo": "Atalho",
  "Atajos de teclado": "Atalhos de teclado",
  "Automatización": "Automação",
  "Año {n}": "Ano {n}",
  "Bajar volumen": "Diminuir volume",
  "Batería": "Bateria",
  "Batería PC": "Bateria do PC",
  "Borrar": "Excluir",
  "Bots KNJ": "Bots KNJ",
  "Buscando señal GPS…": "Procurando sinal GPS…",
  "CI de GitHub": "CI do GitHub",
  "Calculadora": "Calculadora",
  "Cara": "Cara",
  "Cara o cruz": "Cara ou coroa",
  "Carga": "Carga",
  "Cargando / conectada": "Carregando / conectada",
  "Cargando…": "Carregando…",
  "Casa": "Casa",
  "Caído": "Fora do ar",
  "Centro de notificaciones": "Centro de notificações",
  "Cerca del límite mensual": "Perto do limite mensal",
  "Chaparrones": "Pancadas de chuva",
  "Chaparrones fuertes": "Pancadas fortes",
  "Chat con IA": "Chat com IA",
  "Clima": "Clima",
  "Clima HA": "Clima HA",
  "Compartir": "Compartilhar",
  "Conectado": "Conectado",
  "Conexión": "Conexão",
  "Configurá el topic en el editor": "Configure o topic no editor",
  "Configurá la URL de la imagen en el editor.": "Configure a URL da imagem no editor.",
  "Configurá la URL en el editor": "Configure a URL no editor",
  "Configurá los ids en el editor": "Configure os ids no editor",
  "Consultando…": "Consultando…",
  "Contador": "Contador",
  "Continuar en el chat": "Continuar no chat",
  "Contraseña copiada": "Senha copiada",
  "Contraseña segura": "Senha segura",
  "Control de procesos": "Controle de processos",
  "Conversión": "Conversão",
  "Conversor": "Conversor",
  "Copiado": "Copiado",
  "Copiado para compartir": "Copiado para compartilhar",
  "Copiar": "Copiar",
  "Costo estimado: {moneda} {monto}": "Custo estimado: {moneda} {monto}",
  "Cotización": "Cotação",
  "Cripto": "Cripto",
  "Cronómetro": "Cronômetro",
  "Cruz": "Coroa",
  "Cuenta regresiva": "Contagem regressiva",
  "Cuota de IA": "Cota de IA",
  "Cuota mensual alcanzada": "Cota mensal atingida",
  "Cámara trasera de este dispositivo": "Câmera traseira deste dispositivo",
  "Dado": "Dado",
  "De esta app · {usado} de {total}": "Deste app · {usado} de {total}",
  "Descanso": "Descanso",
  "Descargando": "Descarregando",
  "Despejado": "Limpo",
  "Disco": "Disco",
  "Dispara la regla ahora": "Dispara a regra agora",
  "Ejecutar": "Executar",
  "Ejecutar macro": "Executar macro",
  "Ejecutar regla": "Executar regra",
  "El almacenamiento": "O armazenamento",
  "El semáforo interno de IA de KNJ no es público: se ve en el panel de KNJ BOT CLOUD.": "O semáforo interno de IA do KNJ não é público: vê-se no painel do KNJ BOT CLOUD.",
  "Elegí el termostato en el editor": "Escolha o termostato no editor",
  "Elegí la entidad en el editor": "Escolha a entidade no editor",
  "Elegí la escena/script en el editor": "Escolha a cena/script no editor",
  "Elegí la regla en el editor": "Escolha a regra no editor",
  "En curso": "Em andamento",
  "En línea": "Online",
  "Encender": "Ligar",
  "Encendida": "Ligada",
  "Encendido": "Ligado",
  "Encendido {tiempo}": "Ligado há {tiempo}",
  "Enfoque": "Foco",
  "Entrenar,Leer,Sin azúcar": "Treinar,Ler,Sem açúcar",
  "Enviar": "Enviar",
  "Equipo": "Equipamento",
  "Error": "Erro",
  "Escena HA": "Cena HA",
  "Escribí a la IA…": "Escreva para a IA…",
  "Escribí acá…": "Escreva aqui…",
  "Escuchar": "Ouvir",
  "Esperando datos…": "Aguardando dados…",
  "Esperando tu aprobación": "Aguardando sua aprovação",
  "Esta PC": "Este PC",
  "Estado": "Estado",
  "Este dispositivo": "Este dispositivo",
  "Este equipo no expone temperatura": "Este equipamento não expõe temperatura",
  "Este equipo no reporta batería": "Este equipamento não reporta bateria",
  "Este widget no se pudo mostrar.": "Este widget não pôde ser mostrado.",
  "Fecha": "Data",
  "Fecha inválida: usá AAAA-MM-DD": "Data inválida: use AAAA-MM-DD",
  "GB → MB": "GB → MB",
  "GPS no disponible en este navegador": "GPS não disponível neste navegador",
  "Generar": "Gerar",
  "GitHub": "GitHub",
  "Hasta el agente Deck KNJ": "Até o agente Deck KNJ",
  "Hecho": "Pronto",
  "Historial": "Histórico",
  "Historial de CPU": "Histórico de CPU",
  "Historial de RAM": "Histórico de RAM",
  "Historial de batería": "Histórico de bateria",
  "Historial de la última hora": "Histórico da última hora",
  "Historial de red": "Histórico de rede",
  "Historial de reglas": "Histórico de regras",
  "Home Assistant": "Home Assistant",
  "Hora mundial": "Hora mundial",
  "Horarios de oración": "Horários de oração",
  "Horizontal": "Horizontal",
  "Humedad": "Umidade",
  "Hábitos": "Hábitos",
  "IA KNJ": "IA KNJ",
  "Igual podés controlar la media de la PC:": "Mesmo assim você pode controlar a mídia do PC:",
  "Imagen": "Imagem",
  "Iniciar": "Iniciar",
  "Interruptor": "Interruptor",
  "KNJ BOT CLOUD": "KNJ BOT CLOUD",
  "KNJ BOT CLOUD · IA": "KNJ BOT CLOUD · IA",
  "La IA propuso: {label}. Aprobala o rechazala en el widget Aprobaciones de IA.": "A IA propôs: {label}. Aprove ou rejeite no widget Aprovações de IA.",
  "La batería": "A bateria",
  "Leer todas": "Marcar todas como lidas",
  "Leyendo este dispositivo…": "Lendo este dispositivo…",
  "Libre {libre} de {total}": "Livre {libre} de {total}",
  "Linterna": "Lanterna",
  "Linterna no disponible en este navegador/dispositivo": "Lanterna não disponível neste navegador/dispositivo",
  "Listo": "Pronto",
  "Llovizna": "Garoa",
  "Lluvia": "Chuva",
  "Lluvia fuerte": "Chuva forte",
  "Lluvia leve": "Chuva leve",
  "Luz": "Luz",
  "MB → GB": "MB → GB",
  "MQTT": "MQTT",
  "Macro": "Macro",
  "Macro completa ({ok}/{total})": "Macro completa ({ok}/{total})",
  "Macro sin acciones configuradas": "Macro sem ações configuradas",
  "Macro: {ok}/{total} acciones": "Macro: {ok}/{total} ações",
  "Mantener encendida": "Manter acesa",
  "Matar": "Matar",
  "Mayormente despejado": "Predominantemente limpo",
  "Media PC": "Mídia do PC",
  "Media y volumen": "Mídia e volume",
  "Memoria": "Memória",
  "Memoria del equipo": "Memória do equipamento",
  "Memoria no disponible en este navegador": "Memória não disponível neste navegador",
  "Mensaje para la IA": "Mensagem para a IA",
  "Modelo no disponible": "Modelo não disponível",
  "Moneda": "Moeda",
  "Nada pendiente. La IA nunca ejecuta acciones sensibles sin tu aprobación.": "Nada pendente. A IA nunca executa ações sensíveis sem sua aprovação.",
  "Niebla": "Nevoeiro",
  "Nieve": "Neve",
  "No disponible en este navegador": "Não disponível neste navegador",
  "No se pudo": "Não foi possível",
  "No se pudo cargar la imagen.": "Não foi possível carregar a imagem.",
  "No se pudo copiar": "Não foi possível copiar",
  "No se pudo enviar el webhook": "Não foi possível enviar o webhook",
  "No se pudo generar": "Não foi possível gerar",
  "No se pudo hablar con la IA.": "Não foi possível falar com a IA.",
  "No se pudo mantener la pantalla": "Não foi possível manter a tela acesa",
  "No se pudo obtener la ubicación": "Não foi possível obter a localização",
  "No se pudo publicar": "Não foi possível publicar",
  "No se pudo reproducir el stream: revisá la URL o la conexión.": "Não foi possível reproduzir o stream: verifique a URL ou a conexão.",
  "Nombre de la sesión": "Nome da sessão",
  "Notas": "Notas",
  "Notificaciones": "Notificações",
  "Nublado": "Nublado",
  "Nueva sesión": "Nova sessão",
  "Nueva tarea": "Nova tarefa",
  "Nueva tarea…": "Nova tarefa…",
  "Núcleos no disponibles": "Núcleos não disponíveis",
  "Obtener ubicación": "Obter localização",
  "Oración": "Oração",
  "Orientación": "Orientação",
  "PRs de GitHub": "PRs do GitHub",
  "Panel abierto en este dispositivo": "Painel aberto neste dispositivo",
  "Pantalla": "Tela",
  "Pantalla completa": "Tela cheia",
  "Pantalla completa no disponible": "Tela cheia não disponível",
  "Parcialmente nublado": "Parcialmente nublado",
  "Pausar": "Pausar",
  "Pegar": "Colar",
  "Permiso denegado en este dispositivo": "Permissão negada neste dispositivo",
  "Permitidos": "Permitidos",
  "Pila inteligente": "Pilha inteligente",
  "Ping": "Ping",
  "Play / pausa en la PC": "Play / pausa no PC",
  "Portapapeles": "Área de transferência",
  "Portapapeles no disponible: revisá el permiso": "Área de transferência não disponível: verifique a permissão",
  "Precisión ±{n} m": "Precisão ±{n} m",
  "Probar ahora": "Testar agora",
  "Procesador": "Processador",
  "Proceso principal": "Processo principal",
  "Procesos": "Processos",
  "Proveedores IA": "Provedores de IA",
  "Próxima en {tiempo}": "Próxima em {tiempo}",
  "Publicado en {topic}": "Publicado em {topic}",
  "Publicar": "Publicar",
  "QR": "QR",
  "Quedan {n} días": "Faltam {n} dias",
  "Radio": "Rádio",
  "Radio por internet, en este dispositivo": "Rádio pela internet, neste dispositivo",
  "Reanudar": "Retomar",
  "Rechazar": "Rejeitar",
  "Red": "Rede",
  "Regla": "Regra",
  "Regla de automatización": "Regra de automação",
  "Regla ejecutada": "Regra executada",
  "Reglas activas en el agente": "Regras ativas no agente",
  "Reiniciar": "Reiniciar",
  "Reloj": "Relógio",
  "Renombrar": "Renomear",
  "Salida del sol": "Nascer do sol",
  "Salió {n} · tocá para tirar de nuevo": "Saiu {n} · toque para jogar de novo",
  "Salud general de bots.knjpro.site": "Saúde geral de bots.knjpro.site",
  "Semana del {fecha}": "Semana de {fecha}",
  "Sensor del equipo": "Sensor do equipamento",
  "Servidor": "Servidor",
  "Sesiones de IA": "Sessões de IA",
  "Sesión": "Sessão",
  "Sesión lista: abrí el widget Chat con IA": "Sessão pronta: abra o widget Chat com IA",
  "Sesión nueva": "Nova sessão",
  "Siguiente": "Próxima",
  "Silenciar": "Silenciar",
  "Sin GPU NVIDIA detectada (nvidia-smi)": "Sem GPU NVIDIA detectada (nvidia-smi)",
  "Sin avisos. Las reglas con acción «Notificar» aparecen acá.": "Sem avisos. As regras com ação «Notificar» aparecem aqui.",
  "Sin broker MQTT en el agente (DECK_MQTT_URL).": "Sem broker MQTT no agente (DECK_MQTT_URL).",
  "Sin broker configurado en el agente. Cargá DECK_MQTT_URL y DECK_MQTT_TOPICS en Coolify o en el entorno del agente.": "Sem broker configurado no agente. Carregue DECK_MQTT_URL e DECK_MQTT_TOPICS no Coolify ou no ambiente do agente.",
  "Sin clave configurada": "Sem chave configurada",
  "Sin clave configurada en el agente": "Sem chave configurada no agente",
  "Sin clave configurada en el agente. Cargá DECK_AI_API_KEY y DECK_AI_MODEL en Coolify o en el entorno del agente.": "Sem chave configurada no agente. Carregue DECK_AI_API_KEY e DECK_AI_MODEL no Coolify ou no ambiente do agente.",
  "Sin combinaciones configuradas en el agente.": "Sem combinações configuradas no agente.",
  "Sin conexión": "Sem conexão",
  "Sin conexión con el agente": "Sem conexão com o agente",
  "Sin configurar en el agente. Cargá DECK_HA_URL y DECK_HA_TOKEN en Coolify o en el entorno del agente.": "Sem configurar no agente. Carregue DECK_HA_URL e DECK_HA_TOKEN no Coolify ou no ambiente do agente.",
  "Sin corridas de Actions en este repo.": "Sem execuções do Actions neste repo.",
  "Sin datos": "Sem dados",
  "Sin datos de procesos": "Sem dados de processos",
  "Sin datos: {error}": "Sem dados: {error}",
  "Sin procesos con PID en los datos del agente.": "Sem processos com PID nos dados do agente.",
  "Sin pull requests abiertas.": "Sem pull requests abertas.",
  "Sin reglas todavía: crealas en el editor → Automatización y casa": "Sem regras ainda: crie no editor → Automação e casa",
  "Sin respuesta": "Sem resposta",
  "Sin respuesta de {host}:{port}": "Sem resposta de {host}:{port}",
  "Sin texto de respuesta.": "Sem texto de resposta.",
  "Sin vueltas": "Sem voltas",
  "Sin widgets en la pila: agregalos en el editor.": "Sem widgets na pilha: adicione no editor.",
  "Sistema": "Sistema",
  "Sonando ahora": "Tocando agora",
  "Sonando en este dispositivo": "Tocando neste dispositivo",
  "Subir volumen": "Aumentar volume",
  "Suspender": "Suspender",
  "Tareas": "Tarefas",
  "Temperatura": "Temperatura",
  "Temporizador": "Temporizador",
  "Temporizador terminado": "Temporizador terminado",
  "Terminar": "Encerrar",
  "Texto": "Texto",
  "Tipo de red no disponible en este navegador": "Tipo de rede não disponível neste navegador",
  "Tirar": "Jogar",
  "Titulares": "Manchetes",
  "Tocá generar": "Toque para gerar",
  "Tocá para tirar": "Toque para jogar",
  "Tocá para tirar de nuevo": "Toque para jogar de novo",
  "Tocá para ver tus coordenadas": "Toque para ver suas coordenadas",
  "Tocá pegar para leerlo": "Toque em colar para ler",
  "Todavía no hay muestras de la última hora.": "Ainda não há amostras da última hora.",
  "Todavía no hay sesiones. Hablá desde el widget Chat con IA.": "Ainda não há sessões. Fale pelo widget Chat com IA.",
  "Todavía no se disparó ninguna regla.": "Ainda não disparou nenhuma regra.",
  "Todo leído": "Tudo lido",
  "Tormenta": "Tempestade",
  "Tráfico": "Tráfego",
  "Tu web KNJ": "Sua web KNJ",
  "URL de webhook inválida": "URL de webhook inválida",
  "UUID": "UUID",
  "UUID copiado": "UUID copiado",
  "Ubicación": "Localização",
  "Valor": "Valor",
  "Ventana": "Janela",
  "Vertical": "Vertical",
  "Vibración no disponible en este dispositivo": "Vibração não disponível neste dispositivo",
  "Vibrar": "Vibrar",
  "Volumen": "Volume",
  "Volumen PC": "Volume do PC",
  "Vuelta": "Volta",
  "Vueltas": "Voltas",
  "Wake Lock de este dispositivo": "Wake Lock deste dispositivo",
  "Webhook": "Webhook",
  "Webhook enviado": "Webhook enviado",
  "Widget no válido en la pila.": "Widget inválido na pilha.",
  "Widget {n} de {total}": "Widget {n} de {total}",
  "Widgets de la pila": "Widgets da pilha",
  "Zona horaria inválida: {tz}": "Fuso horário inválido: {tz}",
  "ahorro de datos": "economia de dados",
  "aprox.": "aprox.",
  "borrador": "rascunho",
  "brillo {n}%": "brilho {n}%",
  "cargando": "carregando",
  "cm → pulgadas": "cm → polegadas",
  "controlar procesos solo funciona con el agente en tu PC.": "controlar processos só funciona com o agente no seu PC.",
  "densidad {n}x": "densidade {n}x",
  "descargando": "descarregando",
  "día {n}": "dia {n}",
  "días": "dias",
  "el feed no trajo titulares": "o feed não trouxe manchetes",
  "en 24 h": "em 24 h",
  "error de red": "erro de rede",
  "esperando mensajes": "aguardando mensagens",
  "este dispositivo": "este dispositivo",
  "este navegador no expone qué suena": "este navegador não expõe o que está tocando",
  "kg → libras": "kg → libras",
  "km → millas": "km → milhas",
  "las combinaciones de teclas solo funcionan con el agente en tu PC.": "as combinações de teclas só funcionam com o agente no seu PC.",
  "libras → kg": "libras → kg",
  "lluvia": "chuva",
  "límite {n} tokens ({pct}%)": "limite {n} tokens ({pct}%)",
  "mañana": "amanhã",
  "millas → km": "milhas → km",
  "moneda desconocida: {coin}": "moeda desconhecida: {coin}",
  "máx": "máx",
  "mín": "mín",
  "objetivo {n} °C": "objetivo {n} °C",
  "pulgadas → cm": "polegadas → cm",
  "quedan {tiempo}": "restam {tiempo}",
  "reglas": "regras",
  "revisión pedida a {nombres}": "revisão pedida a {nombres}",
  "semana {n}": "semana {n}",
  "sin conexión": "sem conexão",
  "sin límite cargado": "sem limite carregado",
  "sin respuesta": "sem resposta",
  "sin revisión pedida": "sem revisão pedida",
  "solo agente local": "somente agente local",
  "viento": "vento",
  "y {n} h": "e {n} h",
  "{equipo} encendido": "{equipo} ligado",
  "{n} issues abiertas · push {fecha}": "{n} issues abertas · push {fecha}",
  "{n} mensajes": "{n} mensagens",
  "{n} núcleos": "{n} núcleos",
  "{n} pedidos": "{n} pedidos",
  "{n} sin leer": "{n} não lidas",
  "{usado} de {total}": "{usado} de {total}",
  "{what} no disponible en este navegador": "{what} não disponível neste navegador",
  "¡Llegó!": "Chegou!",
  "°C → °F": "°C → °F",
  "°F → °C": "°F → °C",
  "¿{accion} el proceso {nombre} (PID {pid})?": "{accion} o processo {nombre} (PID {pid})?",
  "Ángulo {n}°": "Ângulo {n}°",
  "Última hora": "Última hora",
  "Último": "Último",
  "↗ Compartir": "↗ Compartilhar",
  "≋ Vibrar": "≋ Vibrar",
  "⛶ Alternar": "⛶ Alternar"
 },
 "en": {
  "Sin OBS configurado": "OBS not configured",
  "Sin OBS configurado: configuralo en el editor → OBS.": "OBS not configured: set it up in the editor → OBS.",
  "OBS desconectado: revisá la conexión en el editor → OBS.": "OBS disconnected: check the connection in the editor → OBS.",
  "OBS conectado": "OBS connected",
  "Activo": "Active",
  "Detenido": "Stopped",
  "En programa": "On program",
  "OBS no expone una fuente de micrófono.": "OBS exposes no microphone source.",
  "silenciado": "muted",
  "activo": "active",
  "Solo agente local": "Local agent only",
  "Volumen sin lectura en este SO": "Volume not readable on this OS",
  "micrófono": "microphone",
  "Silenciar salida": "Mute output",
  "Por aplicación": "Per app",
  "¿Seguro que querés «{name}» en la PC?": "Are you sure you want \"{name}\" on the PC?",
  "La macro incluye acciones que piden confirmación. ¿Seguir?": "The macro includes actions that need confirmation. Continue?",
  "Elegí la acción en el editor": "Pick the action in the editor",
  "Elegí las acciones en el editor": "Pick the actions in the editor",
  "Silenciar": "Mute",
  "Silenciar micrófono": "Mute microphone",
  "No encontré sesiones de Claude Code ni Codex en esta PC.": "No Claude Code or Codex sessions found on this PC.",
  "{n} activa(s) ahora": "{n} active now",
  "última": "last",
  "Solo metadatos: no se lee el contenido.": "Metadata only: content is never read.",
  "Sin estado KNJ configurado": "KNJ status not configured",
  "Tu JSON respondió, pero sin valores para resumir.": "Your JSON replied, but with no values to summarize.",
  "OBS · Escenas": "OBS · Scenes",
  "Micrófono OBS": "OBS microphone",
  "Audio de la PC": "PC audio",
  "Sesiones IA locales": "Local AI sessions",
  "Estado KNJ": "KNJ status",
  "Grabar OBS": "OBS record",
  "Stream OBS": "OBS stream",
  "(vacío)": "(empty)",
  "Abrir": "Open",
  "Abrir URL": "Open URL",
  "Accesos KNJ": "KNJ links",
  "Acción": "Action",
  "Acción permitida": "Allowed action",
  "Activado": "Activated",
  "Activar": "Activate",
  "Actualizado {hora}": "Updated {hora}",
  "Agregar": "Add",
  "Aladhan no trajo horarios": "Aladhan returned no times",
  "Almacenamiento": "Storage",
  "Anterior": "Previous",
  "Apagada": "Off",
  "Apagado": "Off",
  "Apagar": "Turn off",
  "Aprobaciones de IA": "AI approvals",
  "Aprobar": "Approve",
  "Atajo": "Shortcut",
  "Atajos de teclado": "Keyboard shortcuts",
  "Automatización": "Automation",
  "Año {n}": "Year {n}",
  "Bajar volumen": "Volume down",
  "Batería": "Battery",
  "Batería PC": "PC battery",
  "Borrar": "Delete",
  "Bots KNJ": "KNJ bots",
  "Buscando señal GPS…": "Searching for GPS signal…",
  "CI de GitHub": "GitHub CI",
  "Calculadora": "Calculator",
  "Cara": "Heads",
  "Cara o cruz": "Heads or tails",
  "Carga": "Load",
  "Cargando / conectada": "Charging / plugged in",
  "Cargando…": "Loading…",
  "Casa": "Home",
  "Caído": "Down",
  "Centro de notificaciones": "Notification center",
  "Cerca del límite mensual": "Near the monthly limit",
  "Chaparrones": "Showers",
  "Chaparrones fuertes": "Heavy showers",
  "Chat con IA": "AI chat",
  "Clima": "Weather",
  "Clima HA": "HA climate",
  "Compartir": "Share",
  "Conectado": "Connected",
  "Conexión": "Connection",
  "Configurá el topic en el editor": "Set the topic in the editor",
  "Configurá la URL de la imagen en el editor.": "Set the image URL in the editor.",
  "Configurá la URL en el editor": "Set the URL in the editor",
  "Configurá los ids en el editor": "Set the ids in the editor",
  "Consultando…": "Checking…",
  "Contador": "Counter",
  "Continuar en el chat": "Continue in chat",
  "Contraseña copiada": "Password copied",
  "Contraseña segura": "Secure password",
  "Control de procesos": "Process control",
  "Conversión": "Conversion",
  "Conversor": "Converter",
  "Copiado": "Copied",
  "Copiado para compartir": "Copied to share",
  "Copiar": "Copy",
  "Costo estimado: {moneda} {monto}": "Estimated cost: {moneda} {monto}",
  "Cotización": "Exchange rate",
  "Cripto": "Crypto",
  "Cronómetro": "Stopwatch",
  "Cruz": "Tails",
  "Cuenta regresiva": "Countdown",
  "Cuota de IA": "AI quota",
  "Cuota mensual alcanzada": "Monthly quota reached",
  "Cámara trasera de este dispositivo": "Rear camera of this device",
  "Dado": "Dice",
  "De esta app · {usado} de {total}": "This app · {usado} of {total}",
  "Descanso": "Break",
  "Descargando": "Discharging",
  "Despejado": "Clear",
  "Disco": "Disk",
  "Dispara la regla ahora": "Triggers the rule now",
  "Ejecutar": "Run",
  "Ejecutar macro": "Run macro",
  "Ejecutar regla": "Run rule",
  "El almacenamiento": "Storage",
  "El semáforo interno de IA de KNJ no es público: se ve en el panel de KNJ BOT CLOUD.": "The internal KNJ AI status light is not public: see it in the KNJ BOT CLOUD panel.",
  "Elegí el termostato en el editor": "Pick the thermostat in the editor",
  "Elegí la entidad en el editor": "Pick the entity in the editor",
  "Elegí la escena/script en el editor": "Pick the scene/script in the editor",
  "Elegí la regla en el editor": "Pick the rule in the editor",
  "En curso": "Running",
  "En línea": "Online",
  "Encender": "Turn on",
  "Encendida": "On",
  "Encendido": "On",
  "Encendido {tiempo}": "On for {tiempo}",
  "Enfoque": "Focus",
  "Entrenar,Leer,Sin azúcar": "Train,Read,No sugar",
  "Enviar": "Send",
  "Equipo": "Device",
  "Error": "Error",
  "Escena HA": "HA scene",
  "Escribí a la IA…": "Write to the AI…",
  "Escribí acá…": "Write here…",
  "Escuchar": "Listen",
  "Esperando datos…": "Waiting for data…",
  "Esperando tu aprobación": "Waiting for your approval",
  "Esta PC": "This PC",
  "Estado": "Status",
  "Este dispositivo": "This device",
  "Este equipo no expone temperatura": "This machine does not expose temperature",
  "Este equipo no reporta batería": "This machine does not report a battery",
  "Este widget no se pudo mostrar.": "This widget could not be shown.",
  "Fecha": "Date",
  "Fecha inválida: usá AAAA-MM-DD": "Invalid date: use YYYY-MM-DD",
  "GB → MB": "GB → MB",
  "GPS no disponible en este navegador": "GPS not available in this browser",
  "Generar": "Generate",
  "GitHub": "GitHub",
  "Hasta el agente Deck KNJ": "To the Deck KNJ agent",
  "Hecho": "Done",
  "Historial": "History",
  "Historial de CPU": "CPU history",
  "Historial de RAM": "RAM history",
  "Historial de batería": "Battery history",
  "Historial de la última hora": "Last hour history",
  "Historial de red": "Network history",
  "Historial de reglas": "Rule history",
  "Home Assistant": "Home Assistant",
  "Hora mundial": "World clock",
  "Horarios de oración": "Prayer times",
  "Horizontal": "Landscape",
  "Humedad": "Humidity",
  "Hábitos": "Habits",
  "IA KNJ": "KNJ AI",
  "Igual podés controlar la media de la PC:": "You can still control PC media:",
  "Imagen": "Image",
  "Iniciar": "Start",
  "Interruptor": "Switch",
  "KNJ BOT CLOUD": "KNJ BOT CLOUD",
  "KNJ BOT CLOUD · IA": "KNJ BOT CLOUD · AI",
  "La IA propuso: {label}. Aprobala o rechazala en el widget Aprobaciones de IA.": "AI proposed: {label}. Approve or reject it in the AI approvals widget.",
  "La batería": "Battery",
  "Leer todas": "Mark all read",
  "Leyendo este dispositivo…": "Reading this device…",
  "Libre {libre} de {total}": "Free {libre} of {total}",
  "Linterna": "Torch",
  "Linterna no disponible en este navegador/dispositivo": "Torch not available in this browser/device",
  "Listo": "Done",
  "Llovizna": "Drizzle",
  "Lluvia": "Rain",
  "Lluvia fuerte": "Heavy rain",
  "Lluvia leve": "Light rain",
  "Luz": "Light",
  "MB → GB": "MB → GB",
  "MQTT": "MQTT",
  "Macro": "Macro",
  "Macro completa ({ok}/{total})": "Macro complete ({ok}/{total})",
  "Macro sin acciones configuradas": "Macro with no actions configured",
  "Macro: {ok}/{total} acciones": "Macro: {ok}/{total} actions",
  "Mantener encendida": "Keep awake",
  "Matar": "Kill",
  "Mayormente despejado": "Mostly clear",
  "Media PC": "PC media",
  "Media y volumen": "Media and volume",
  "Memoria": "Memory",
  "Memoria del equipo": "Device memory",
  "Memoria no disponible en este navegador": "Memory not available in this browser",
  "Mensaje para la IA": "Message for the AI",
  "Modelo no disponible": "Model not available",
  "Moneda": "Coin",
  "Nada pendiente. La IA nunca ejecuta acciones sensibles sin tu aprobación.": "Nothing pending. AI never runs sensitive actions without your approval.",
  "Niebla": "Fog",
  "Nieve": "Snow",
  "No disponible en este navegador": "Not available in this browser",
  "No se pudo": "Could not do it",
  "No se pudo cargar la imagen.": "Could not load the image.",
  "No se pudo copiar": "Could not copy",
  "No se pudo enviar el webhook": "Could not send the webhook",
  "No se pudo generar": "Could not generate",
  "No se pudo hablar con la IA.": "Could not talk to the AI.",
  "No se pudo mantener la pantalla": "Could not keep the screen awake",
  "No se pudo obtener la ubicación": "Could not get the location",
  "No se pudo publicar": "Could not publish",
  "No se pudo reproducir el stream: revisá la URL o la conexión.": "Could not play the stream: check the URL or connection.",
  "Nombre de la sesión": "Session name",
  "Notas": "Notes",
  "Notificaciones": "Notifications",
  "Nublado": "Cloudy",
  "Nueva sesión": "New session",
  "Nueva tarea": "New task",
  "Nueva tarea…": "New task…",
  "Núcleos no disponibles": "Cores not available",
  "Obtener ubicación": "Get location",
  "Oración": "Prayer",
  "Orientación": "Orientation",
  "PRs de GitHub": "GitHub PRs",
  "Panel abierto en este dispositivo": "Panel open on this device",
  "Pantalla": "Screen",
  "Pantalla completa": "Fullscreen",
  "Pantalla completa no disponible": "Fullscreen not available",
  "Parcialmente nublado": "Partly cloudy",
  "Pausar": "Pause",
  "Pegar": "Paste",
  "Permiso denegado en este dispositivo": "Permission denied on this device",
  "Permitidos": "Allowed",
  "Pila inteligente": "Smart stack",
  "Ping": "Ping",
  "Play / pausa en la PC": "Play / pause on the PC",
  "Portapapeles": "Clipboard",
  "Portapapeles no disponible: revisá el permiso": "Clipboard not available: check the permission",
  "Precisión ±{n} m": "Accuracy ±{n} m",
  "Probar ahora": "Test now",
  "Procesador": "Processor",
  "Proceso principal": "Top process",
  "Procesos": "Processes",
  "Proveedores IA": "AI providers",
  "Próxima en {tiempo}": "Next in {tiempo}",
  "Publicado en {topic}": "Published to {topic}",
  "Publicar": "Publish",
  "QR": "QR",
  "Quedan {n} días": "{n} days left",
  "Radio": "Radio",
  "Radio por internet, en este dispositivo": "Internet radio, on this device",
  "Reanudar": "Resume",
  "Rechazar": "Reject",
  "Red": "Network",
  "Regla": "Rule",
  "Regla de automatización": "Automation rule",
  "Regla ejecutada": "Rule executed",
  "Reglas activas en el agente": "Active rules in the agent",
  "Reiniciar": "Reset",
  "Reloj": "Clock",
  "Renombrar": "Rename",
  "Salida del sol": "Sunrise",
  "Salió {n} · tocá para tirar de nuevo": "Rolled {n} · tap to roll again",
  "Salud general de bots.knjpro.site": "General health of bots.knjpro.site",
  "Semana del {fecha}": "Week of {fecha}",
  "Sensor del equipo": "Machine sensor",
  "Servidor": "Server",
  "Sesiones de IA": "AI sessions",
  "Sesión": "Session",
  "Sesión lista: abrí el widget Chat con IA": "Session ready: open the AI chat widget",
  "Sesión nueva": "New session",
  "Siguiente": "Next",
  "Silenciar": "Mute",
  "Sin GPU NVIDIA detectada (nvidia-smi)": "No NVIDIA GPU detected (nvidia-smi)",
  "Sin avisos. Las reglas con acción «Notificar» aparecen acá.": "No notices. Rules with a “Notify” action show up here.",
  "Sin broker MQTT en el agente (DECK_MQTT_URL).": "No MQTT broker in the agent (DECK_MQTT_URL).",
  "Sin broker configurado en el agente. Cargá DECK_MQTT_URL y DECK_MQTT_TOPICS en Coolify o en el entorno del agente.": "No broker configured in the agent. Set DECK_MQTT_URL and DECK_MQTT_TOPICS in Coolify or the agent environment.",
  "Sin clave configurada": "No key configured",
  "Sin clave configurada en el agente": "No key configured in the agent",
  "Sin clave configurada en el agente. Cargá DECK_AI_API_KEY y DECK_AI_MODEL en Coolify o en el entorno del agente.": "No key configured in the agent. Set DECK_AI_API_KEY and DECK_AI_MODEL in Coolify or the agent environment.",
  "Sin combinaciones configuradas en el agente.": "No combinations configured in the agent.",
  "Sin conexión": "No connection",
  "Sin conexión con el agente": "No connection to the agent",
  "Sin configurar en el agente. Cargá DECK_HA_URL y DECK_HA_TOKEN en Coolify o en el entorno del agente.": "Not configured in the agent. Set DECK_HA_URL and DECK_HA_TOKEN in Coolify or the agent environment.",
  "Sin corridas de Actions en este repo.": "No Actions runs in this repo.",
  "Sin datos": "No data",
  "Sin datos de procesos": "No process data",
  "Sin datos: {error}": "No data: {error}",
  "Sin procesos con PID en los datos del agente.": "No processes with PID in the agent data.",
  "Sin pull requests abiertas.": "No open pull requests.",
  "Sin reglas todavía: crealas en el editor → Automatización y casa": "No rules yet: create them in the editor → Automation and home",
  "Sin respuesta": "No response",
  "Sin respuesta de {host}:{port}": "No response from {host}:{port}",
  "Sin texto de respuesta.": "No reply text.",
  "Sin vueltas": "No laps",
  "Sin widgets en la pila: agregalos en el editor.": "No widgets in the stack: add them in the editor.",
  "Sistema": "System",
  "Sonando ahora": "Now playing",
  "Sonando en este dispositivo": "Playing on this device",
  "Subir volumen": "Volume up",
  "Suspender": "Suspend",
  "Tareas": "Tasks",
  "Temperatura": "Temperature",
  "Temporizador": "Timer",
  "Temporizador terminado": "Timer finished",
  "Terminar": "Terminate",
  "Texto": "Text",
  "Tipo de red no disponible en este navegador": "Network type not available in this browser",
  "Tirar": "Roll",
  "Titulares": "Headlines",
  "Tocá generar": "Tap generate",
  "Tocá para tirar": "Tap to roll",
  "Tocá para tirar de nuevo": "Tap to roll again",
  "Tocá para ver tus coordenadas": "Tap to see your coordinates",
  "Tocá pegar para leerlo": "Tap paste to read it",
  "Todavía no hay muestras de la última hora.": "No samples from the last hour yet.",
  "Todavía no hay sesiones. Hablá desde el widget Chat con IA.": "No sessions yet. Chat from the AI chat widget.",
  "Todavía no se disparó ninguna regla.": "No rule has triggered yet.",
  "Todo leído": "All read",
  "Tormenta": "Thunderstorm",
  "Tráfico": "Traffic",
  "Tu web KNJ": "Your KNJ web",
  "URL de webhook inválida": "Invalid webhook URL",
  "UUID": "UUID",
  "UUID copiado": "UUID copied",
  "Ubicación": "Location",
  "Valor": "Value",
  "Ventana": "Window",
  "Vertical": "Portrait",
  "Vibración no disponible en este dispositivo": "Vibration not available on this device",
  "Vibrar": "Vibrate",
  "Volumen": "Volume",
  "Volumen PC": "PC volume",
  "Vuelta": "Lap",
  "Vueltas": "Laps",
  "Wake Lock de este dispositivo": "Wake Lock on this device",
  "Webhook": "Webhook",
  "Webhook enviado": "Webhook sent",
  "Widget no válido en la pila.": "Invalid widget in the stack.",
  "Widget {n} de {total}": "Widget {n} of {total}",
  "Widgets de la pila": "Stack widgets",
  "Zona horaria inválida: {tz}": "Invalid time zone: {tz}",
  "ahorro de datos": "data saver",
  "aprox.": "approx.",
  "borrador": "draft",
  "brillo {n}%": "brightness {n}%",
  "cargando": "charging",
  "cm → pulgadas": "cm → inches",
  "controlar procesos solo funciona con el agente en tu PC.": "controlling processes only works with the agent on your PC.",
  "densidad {n}x": "density {n}x",
  "descargando": "discharging",
  "día {n}": "day {n}",
  "días": "days",
  "el feed no trajo titulares": "the feed returned no headlines",
  "en 24 h": "in 24 h",
  "error de red": "network error",
  "esperando mensajes": "waiting for messages",
  "este dispositivo": "this device",
  "este navegador no expone qué suena": "this browser does not expose what is playing",
  "kg → libras": "kg → pounds",
  "km → millas": "km → miles",
  "las combinaciones de teclas solo funcionan con el agente en tu PC.": "key combinations only work with the agent on your PC.",
  "libras → kg": "pounds → kg",
  "lluvia": "rain",
  "límite {n} tokens ({pct}%)": "limit {n} tokens ({pct}%)",
  "mañana": "tomorrow",
  "millas → km": "miles → km",
  "moneda desconocida: {coin}": "unknown coin: {coin}",
  "máx": "max",
  "mín": "min",
  "objetivo {n} °C": "target {n} °C",
  "pulgadas → cm": "inches → cm",
  "quedan {tiempo}": "{tiempo} left",
  "reglas": "rules",
  "revisión pedida a {nombres}": "review requested from {nombres}",
  "semana {n}": "week {n}",
  "sin conexión": "no connection",
  "sin límite cargado": "no limit set",
  "sin respuesta": "no response",
  "sin revisión pedida": "no review requested",
  "solo agente local": "local agent only",
  "viento": "wind",
  "y {n} h": "and {n} h",
  "{equipo} encendido": "{equipo} on",
  "{n} issues abiertas · push {fecha}": "{n} open issues · push {fecha}",
  "{n} mensajes": "{n} messages",
  "{n} núcleos": "{n} cores",
  "{n} pedidos": "{n} requests",
  "{n} sin leer": "{n} unread",
  "{usado} de {total}": "{usado} of {total}",
  "{what} no disponible en este navegador": "{what} not available in this browser",
  "¡Llegó!": "It is here!",
  "°C → °F": "°C → °F",
  "°F → °C": "°F → °C",
  "¿{accion} el proceso {nombre} (PID {pid})?": "{accion} process {nombre} (PID {pid})?",
  "Ángulo {n}°": "Angle {n}°",
  "Última hora": "Last hour",
  "Último": "Last",
  "↗ Compartir": "↗ Share",
  "≋ Vibrar": "≋ Vibrate",
  "⛶ Alternar": "⛶ Toggle"
 }
};

// v0.17.0: 65 widgets nuevos en pt/en (fallback es para el resto).
Object.assign(WIDGET_I18N.pt, {
 "compass": {
  "name": "Bússola",
  "description": "Rumo com o sensor de orientação, se o navegador expõe."
 },
 "bubble-level": {
  "name": "Nível bolha",
  "description": "Inclinação X/Y com o sensor de orientação."
 },
 "gps-speed": {
  "name": "Velocímetro GPS",
  "description": "Velocidade e rumo GPS deste dispositivo, com sua permissão."
 },
 "gps-altitude": {
  "name": "Altímetro GPS",
  "description": "Altitude GPS e precisão vertical, se o dispositivo expõe."
 },
 "coordinates": {
  "name": "Coordenadas",
  "description": "Coordenadas GPS para copiar ou abrir em mapas."
 },
 "network-quality": {
  "name": "Qualidade de rede",
  "description": "Tipo de rede, latência estimada e ping real ao agente."
 },
 "device-capabilities": {
  "name": "Capacidades",
  "description": "Quais APIs reais este navegador expõe: compartilhar, vibração, área de transferência e mais."
 },
 "input-devices": {
  "name": "Câmeras e microfones",
  "description": "Quantidade de câmeras, microfones e saídas que o navegador enumera."
 },
 "network-interfaces": {
  "name": "Interfaces de rede",
  "description": "Interfaces e IPs do PC/servidor do agente."
 },
 "disk-detail": {
  "name": "Detalhe dos discos",
  "description": "Uso e espaço livre dos discos montados que o SO expõe."
 },
 "agent-process": {
  "name": "Processo do agente",
  "description": "PID, memória e tempo ativo do agente Deck KNJ."
 },
 "logged-users": {
  "name": "Usuários conectados",
  "description": "Sessões de usuário que o sistema operacional expõe."
 },
 "services-status": {
  "name": "Serviços ativos",
  "description": "Serviços em execução segundo systemd, Windows ou launchd."
 },
 "listening-ports": {
  "name": "Portas em escuta",
  "description": "Portas TCP/UDP em escuta que o SO permite ver."
 },
 "fan-speed": {
  "name": "Ventiladores",
  "description": "RPM dos ventiladores se o hardware/SO expõe."
 },
 "system-health": {
  "name": "Saúde do sistema",
  "description": "Resumo calculado de CPU, RAM, disco, temperatura e bateria."
 },
 "sun-times": {
  "name": "Sol hoje",
  "description": "Nascer do sol, meio-dia solar, pôr do sol e duração do dia calculados."
 },
 "moon-phase": {
  "name": "Fase da lua",
  "description": "Fase e iluminação aproximada da Lua calculadas localmente."
 },
 "day-progress": {
  "name": "Progresso do dia",
  "description": "Quanto do dia passou e quanto resta."
 },
 "week-progress": {
  "name": "Progresso da semana",
  "description": "Avanço da semana de segunda a domingo."
 },
 "month-progress": {
  "name": "Progresso do mês",
  "description": "Avanço do mês e dias restantes."
 },
 "age-calculator": {
  "name": "Idade exata",
  "description": "Idade em anos, meses e dias desde uma data de nascimento."
 },
 "date-difference": {
  "name": "Dias entre datas",
  "description": "Diferença total e dias úteis entre duas datas."
 },
 "workweek": {
  "name": "Semana de trabalho",
  "description": "Dias úteis restantes e próximo fim de semana."
 },
 "shopping-list": {
  "name": "Lista de compras",
  "description": "Lista marcável persistente neste dispositivo."
 },
 "expenses-today": {
  "name": "Gastos de hoje",
  "description": "Registre gastos do dia e veja o total salvo localmente."
 },
 "water-intake": {
  "name": "Água diária",
  "description": "Copos de água de hoje contra uma meta configurável."
 },
 "steps-manual": {
  "name": "Passos manuais",
  "description": "Passos inseridos manualmente contra uma meta diária; o navegador não os mede."
 },
 "bmi": {
  "name": "IMC",
  "description": "Índice de massa corporal a partir de peso e altura."
 },
 "breathing": {
  "name": "Respiração guiada",
  "description": "Ciclo guiado de inspirar, segurar e expirar com vibração opcional."
 },
 "meditation-timer": {
  "name": "Meditação",
  "description": "Temporizador de meditação com vibração ao terminar."
 },
 "decision-wheel": {
  "name": "Roleta de decisões",
  "description": "Escolha ao acaso entre opções separadas por vírgula."
 },
 "name-generator": {
  "name": "Gerador de nomes",
  "description": "Nomes curtos e pronunciáveis gerados localmente."
 },
 "morse-code": {
  "name": "Código Morse",
  "description": "Texto para Morse e Morse para texto, localmente."
 },
 "text-transform": {
  "name": "Transformar texto",
  "description": "Maiúsculas, título, URL, binário, hex e contagem de palavras."
 },
 "json-formatter": {
  "name": "Formatar JSON",
  "description": "Valida e organiza JSON localmente, com erro exato se não parsear."
 },
 "weather-hourly": {
  "name": "Clima por horas",
  "description": "Próximas horas de temperatura e chuva, Open-Meteo sem chave."
 },
 "air-quality": {
  "name": "Qualidade do ar",
  "description": "AQI europeu e partículas PM2.5/PM10, Open-Meteo sem chave."
 },
 "earthquakes": {
  "name": "Terremotos recentes",
  "description": "Sismos recentes da USGS e o mais próximo das suas coordenadas."
 },
 "holidays": {
  "name": "Próximo feriado",
  "description": "Próximo feriado público segundo Nager.Date, sem chave."
 },
 "public-ip": {
  "name": "IP público",
  "description": "IP público que a internet vê para o agente, via ipify."
 },
 "dns-lookup": {
  "name": "Consulta DNS",
  "description": "Registros DNS públicos via Google Public DNS."
 },
 "domain-rdap": {
  "name": "Domínio RDAP",
  "description": "Registro e vencimento públicos de um domínio via RDAP."
 },
 "certificate-expiry": {
  "name": "Certificado SSL",
  "description": "Vencimento do certificado público mais recente segundo crt.sh."
 },
 "currency-converter": {
  "name": "Conversor de moeda",
  "description": "Converta um valor entre moedas com cotação pública."
 },
 "crypto-market": {
  "name": "Mercado cripto",
  "description": "Principais criptomoedas por capitalização, CoinGecko sem chave."
 },
 "market-index": {
  "name": "Índice de mercado",
  "description": "Cotação pública de um símbolo via Stooq, sem chave."
 },
 "trivia": {
  "name": "Trivia",
  "description": "Pergunta de trivia da Open Trivia DB, sem chave."
 },
 "volume-presets": {
  "name": "Volume rápido",
  "description": "Presets de volume exato do PC local quando o SO expõe."
 },
 "text-snippets": {
  "name": "Atalhos de texto",
  "description": "Textos frequentes salvos localmente para copiar."
 },
 "panel-clipboard": {
  "name": "Área de transferência do painel",
  "description": "Histórico local de textos que você cola ou salva no painel."
 },
 "do-not-disturb": {
  "name": "Não perturbe",
  "description": "Estado local de foco do painel com temporizador opcional."
 },
 "quick-timers": {
  "name": "Temporizadores rápidos",
  "description": "Presets de 1, 5, 10 e 25 minutos com aviso por vibração."
 },
 "ai-prompt-library": {
  "name": "Prompts IA",
  "description": "Biblioteca local de prompts para copiar ao chat com IA."
 },
 "ai-token-estimator": {
  "name": "Estimador de tokens",
  "description": "Estimativa local e honesta de tokens a partir de caracteres e palavras."
 },
 "mqtt-toggle": {
  "name": "Interruptor MQTT",
  "description": "Publica ON/OFF em um topic e mostra o último valor recebido."
 },
 "ha-dashboard": {
  "name": "Resumo da casa",
  "description": "Entidades Home Assistant por domínio e ligadas agora."
 },
 "webhook-values": {
  "name": "Valores webhook",
  "description": "Últimos valores recebidos por webhooks do agente."
 },
 "rules-overview": {
  "name": "Resumo de regras",
  "description": "Regras ativas, pausadas e último disparo em uma vista."
 },
 "obs-status": {
  "name": "Estado OBS",
  "description": "Conexão, cena, gravação e stream do OBS em uma vista."
 },
 "obs-transition": {
  "name": "Transição OBS",
  "description": "Escolha a transição atual e dispare no modo estúdio."
 },
 "obs-source-mute": {
  "name": "Fontes OBS",
  "description": "Silenciar ou ativar qualquer fonte de áudio que o OBS expõe."
 },
 "obs-stats": {
  "name": "Desempenho OBS",
  "description": "FPS, CPU, memória e frames perdidos que o OBS reporta."
 },
 "knj-sites-health": {
  "name": "Sites KNJ",
  "description": "Estado e latência de sites KNJ configurados."
 },
 "knj-release": {
  "name": "Versão Deck KNJ",
  "description": "Versão instalada, última release e atualização disponível."
 }
});
Object.assign(WIDGET_I18N.en, {
 "compass": {
  "name": "Compass",
  "description": "Heading from the orientation sensor, if the browser exposes it."
 },
 "bubble-level": {
  "name": "Bubble level",
  "description": "X/Y tilt from the orientation sensor."
 },
 "gps-speed": {
  "name": "GPS speedometer",
  "description": "GPS speed and heading for this device, with your permission."
 },
 "gps-altitude": {
  "name": "GPS altimeter",
  "description": "GPS altitude and vertical accuracy, if the device exposes it."
 },
 "coordinates": {
  "name": "Coordinates",
  "description": "GPS coordinates to copy or open in maps."
 },
 "network-quality": {
  "name": "Network quality",
  "description": "Network type, estimated latency and real ping to the agent."
 },
 "device-capabilities": {
  "name": "Capabilities",
  "description": "Which real APIs this browser exposes: share, vibration, clipboard and more."
 },
 "input-devices": {
  "name": "Cameras and microphones",
  "description": "How many cameras, microphones and outputs the browser enumerates."
 },
 "network-interfaces": {
  "name": "Network interfaces",
  "description": "Interfaces and IPs of the agent PC/server."
 },
 "disk-detail": {
  "name": "Disk details",
  "description": "Usage and free space for mounted disks the OS exposes."
 },
 "agent-process": {
  "name": "Agent process",
  "description": "PID, memory and uptime of the Deck KNJ agent."
 },
 "logged-users": {
  "name": "Logged-in users",
  "description": "User sessions the operating system exposes."
 },
 "services-status": {
  "name": "Running services",
  "description": "Running services according to systemd, Windows or launchd."
 },
 "listening-ports": {
  "name": "Listening ports",
  "description": "TCP/UDP listening ports the OS lets us see."
 },
 "fan-speed": {
  "name": "Fans",
  "description": "Fan RPM if the hardware/OS exposes it."
 },
 "system-health": {
  "name": "System health",
  "description": "Calculated summary of CPU, RAM, disk, temperature and battery."
 },
 "sun-times": {
  "name": "Sun today",
  "description": "Calculated sunrise, solar noon, sunset and day length."
 },
 "moon-phase": {
  "name": "Moon phase",
  "description": "Locally calculated Moon phase and approximate illumination."
 },
 "day-progress": {
  "name": "Day progress",
  "description": "How much of the day has passed and how much remains."
 },
 "week-progress": {
  "name": "Week progress",
  "description": "Progress through the Monday-to-Sunday week."
 },
 "month-progress": {
  "name": "Month progress",
  "description": "Progress through the month and days remaining."
 },
 "age-calculator": {
  "name": "Exact age",
  "description": "Age in years, months and days from a birth date."
 },
 "date-difference": {
  "name": "Days between dates",
  "description": "Total difference and business days between two dates."
 },
 "workweek": {
  "name": "Work week",
  "description": "Business days remaining and next weekend."
 },
 "shopping-list": {
  "name": "Shopping list",
  "description": "Persistent checkable list on this device."
 },
 "expenses-today": {
  "name": "Today expenses",
  "description": "Record today expenses and see the locally saved total."
 },
 "water-intake": {
  "name": "Daily water",
  "description": "Glasses of water today against a configurable goal."
 },
 "steps-manual": {
  "name": "Manual steps",
  "description": "Manually entered steps against a daily goal; the browser does not measure them."
 },
 "bmi": {
  "name": "BMI",
  "description": "Body mass index from weight and height."
 },
 "breathing": {
  "name": "Guided breathing",
  "description": "Guided inhale, hold and exhale cycle with optional vibration."
 },
 "meditation-timer": {
  "name": "Meditation",
  "description": "Meditation timer with vibration when it finishes."
 },
 "decision-wheel": {
  "name": "Decision wheel",
  "description": "Pick at random from comma-separated options."
 },
 "name-generator": {
  "name": "Name generator",
  "description": "Short pronounceable names generated locally."
 },
 "morse-code": {
  "name": "Morse code",
  "description": "Text to Morse and Morse to text, locally."
 },
 "text-transform": {
  "name": "Transform text",
  "description": "Uppercase, title case, URL, binary, hex and word count."
 },
 "json-formatter": {
  "name": "Format JSON",
  "description": "Validate and pretty-print JSON locally, with the exact parse error."
 },
 "weather-hourly": {
  "name": "Hourly weather",
  "description": "Next hours of temperature and rain, Open-Meteo without a key."
 },
 "air-quality": {
  "name": "Air quality",
  "description": "European AQI and PM2.5/PM10 particles, Open-Meteo without a key."
 },
 "earthquakes": {
  "name": "Recent earthquakes",
  "description": "Recent USGS earthquakes and the closest to your coordinates."
 },
 "holidays": {
  "name": "Next holiday",
  "description": "Next public holiday according to Nager.Date, without a key."
 },
 "public-ip": {
  "name": "Public IP",
  "description": "Public IP the internet sees for the agent, via ipify."
 },
 "dns-lookup": {
  "name": "DNS lookup",
  "description": "Public DNS records via Google Public DNS."
 },
 "domain-rdap": {
  "name": "Domain RDAP",
  "description": "Public registration and expiry for a domain via RDAP."
 },
 "certificate-expiry": {
  "name": "SSL certificate",
  "description": "Expiry of the newest public certificate according to crt.sh."
 },
 "currency-converter": {
  "name": "Currency converter",
  "description": "Convert an amount between currencies with a public rate."
 },
 "crypto-market": {
  "name": "Crypto market",
  "description": "Top cryptocurrencies by market cap, CoinGecko without a key."
 },
 "market-index": {
  "name": "Market index",
  "description": "Public quote for a symbol via Stooq, without a key."
 },
 "trivia": {
  "name": "Trivia",
  "description": "Trivia question from Open Trivia DB, without a key."
 },
 "volume-presets": {
  "name": "Quick volume",
  "description": "Exact local PC volume presets when the OS exposes them."
 },
 "text-snippets": {
  "name": "Text snippets",
  "description": "Frequent texts saved locally for copying."
 },
 "panel-clipboard": {
  "name": "Panel clipboard",
  "description": "Local history of texts you paste or save in the panel."
 },
 "do-not-disturb": {
  "name": "Do not disturb",
  "description": "Local panel focus state with an optional timer."
 },
 "quick-timers": {
  "name": "Quick timers",
  "description": "1, 5, 10 and 25 minute presets with vibration alert."
 },
 "ai-prompt-library": {
  "name": "AI prompts",
  "description": "Local prompt library to copy into the AI chat."
 },
 "ai-token-estimator": {
  "name": "Token estimator",
  "description": "Honest local token estimate from characters and words."
 },
 "mqtt-toggle": {
  "name": "MQTT switch",
  "description": "Publish ON/OFF to a topic and show the last received value."
 },
 "ha-dashboard": {
  "name": "Home summary",
  "description": "Home Assistant entities by domain and currently on."
 },
 "webhook-values": {
  "name": "Webhook values",
  "description": "Latest values received by agent webhooks."
 },
 "rules-overview": {
  "name": "Rules overview",
  "description": "Active and paused rules and last run in one view."
 },
 "obs-status": {
  "name": "OBS status",
  "description": "OBS connection, scene, recording and stream in one view."
 },
 "obs-transition": {
  "name": "OBS transition",
  "description": "Choose the current transition and trigger it in studio mode."
 },
 "obs-source-mute": {
  "name": "OBS sources",
  "description": "Mute or unmute any audio source OBS exposes."
 },
 "obs-stats": {
  "name": "OBS performance",
  "description": "FPS, CPU, memory and dropped frames reported by OBS."
 },
 "knj-sites-health": {
  "name": "KNJ sites",
  "description": "Status and latency for configured KNJ sites."
 },
 "knj-release": {
  "name": "Deck KNJ version",
  "description": "Installed version, latest release and available update."
 }
});
Object.assign(PROP_LABEL_I18N.pt, {
 "Fecha de nacimiento (AAAA-MM-DD)": "Data de nascimento (AAAA-MM-DD)",
 "Desde (AAAA-MM-DD)": "De (AAAA-MM-DD)",
 "Hasta (AAAA-MM-DD)": "Até (AAAA-MM-DD)",
 "Moneda": "Moeda",
 "Meta de vasos": "Meta de copos",
 "Meta de pasos": "Meta de passos",
 "Peso (kg)": "Peso (kg)",
 "Altura (cm)": "Altura (cm)",
 "Segundos por fase": "Segundos por fase",
 "Opciones separadas por coma": "Opções separadas por vírgula",
 "Prefijo (opcional)": "Prefixo (opcional)",
 "País (UY, BR, AR…)": "País (UY, BR, AR…)",
 "Dominio": "Domínio",
 "Tipo (A, AAAA, MX, TXT…)": "Tipo (A, AAAA, MX, TXT…)",
 "Monto": "Valor",
 "Símbolo Stooq (ej. ^spx)": "Símbolo Stooq (ex. ^spx)",
 "Textos separados por |": "Textos separados por |",
 "Prompts separados por |": "Prompts separados por |",
 "Payload encendido": "Payload ligado",
 "Payload apagado": "Payload desligado",
 "URLs separadas por coma": "URLs separadas por vírgula"
});
Object.assign(PROP_LABEL_I18N.en, {
 "Fecha de nacimiento (AAAA-MM-DD)": "Birth date (YYYY-MM-DD)",
 "Desde (AAAA-MM-DD)": "From (YYYY-MM-DD)",
 "Hasta (AAAA-MM-DD)": "To (YYYY-MM-DD)",
 "Moneda": "Currency",
 "Meta de vasos": "Glass goal",
 "Meta de pasos": "Step goal",
 "Peso (kg)": "Weight (kg)",
 "Altura (cm)": "Height (cm)",
 "Segundos por fase": "Seconds per phase",
 "Opciones separadas por coma": "Comma-separated options",
 "Prefijo (opcional)": "Prefix (optional)",
 "País (UY, BR, AR…)": "Country (UY, BR, AR…)",
 "Dominio": "Domain",
 "Tipo (A, AAAA, MX, TXT…)": "Type (A, AAAA, MX, TXT…)",
 "Monto": "Amount",
 "Símbolo Stooq (ej. ^spx)": "Stooq symbol (e.g. ^spx)",
 "Textos separados por |": "Texts separated by |",
 "Prompts separados por |": "Prompts separated by |",
 "Payload encendido": "On payload",
 "Payload apagado": "Off payload",
 "URLs separadas por coma": "Comma-separated URLs"
});
Object.assign(TEMPLATE_I18N.pt, {
 "vida-diaria": {
  "name": "Vida diária",
  "description": "Água, passos, respiração, compras e gastos."
 },
 "herramientas-pro": {
  "name": "Ferramentas pro",
  "description": "Texto, JSON, Morse, tokens e atalhos."
 },
 "red-y-datos": {
  "name": "Rede e dados",
  "description": "IP, DNS, domínio, certificado e portas."
 },
 "obs-pro": {
  "name": "OBS pro",
  "description": "Estado, cenas, transição, fontes e desempenho OBS."
 }
});
Object.assign(TEMPLATE_I18N.en, {
 "vida-diaria": {
  "name": "Daily life",
  "description": "Water, steps, breathing, shopping and expenses."
 },
 "herramientas-pro": {
  "name": "Pro tools",
  "description": "Text, JSON, Morse, tokens and snippets."
 },
 "red-y-datos": {
  "name": "Network and data",
  "description": "IP, DNS, domain, certificate and ports."
 },
 "obs-pro": {
  "name": "OBS pro",
  "description": "OBS status, scenes, transition, sources and performance."
 }
});
WIDGET_PHRASES.pt = { ...(WIDGET_PHRASES.pt || {}), ...{
 "Brújula": "Bússola",
 "Nivel burbuja": "Nível bolha",
 "Velocímetro GPS": "Velocímetro GPS",
 "Altímetro GPS": "Altímetro GPS",
 "Coordenadas": "Coordenadas",
 "Calidad de red": "Qualidade de rede",
 "Capacidades": "Capacidades",
 "Cámaras y micrófonos": "Câmeras e microfones",
 "Interfaces": "Interfaces",
 "Discos": "Discos",
 "Agente": "Agente",
 "Usuarios": "Usuários",
 "Servicios": "Serviços",
 "Puertos": "Portas",
 "Ventiladores": "Ventiladores",
 "Salud": "Saúde",
 "Sol": "Sol",
 "Fase lunar": "Fase da lua",
 "Progreso del día": "Progresso do dia",
 "Progreso de la semana": "Progresso da semana",
 "Progreso del mes": "Progresso do mês",
 "Edad exacta": "Idade exata",
 "Días entre fechas": "Dias entre datas",
 "Semana laboral": "Semana de trabalho",
 "Lista de compras": "Lista de compras",
 "Gastos de hoy": "Gastos de hoje",
 "Agua diaria": "Água diária",
 "Pasos manuales": "Passos manuais",
 "Respiración guiada": "Respiração guiada",
 "Meditación": "Meditação",
 "Ruleta de decisiones": "Roleta de decisões",
 "Generador de nombres": "Gerador de nomes",
 "Código Morse": "Código Morse",
 "Transformar texto": "Transformar texto",
 "Formatear JSON": "Formatar JSON",
 "Clima por horas": "Clima por horas",
 "Aire": "Ar",
 "Terremotos recientes": "Terremotos recentes",
 "Feriado": "Feriado",
 "IP pública": "IP público",
 "Consulta DNS": "Consulta DNS",
 "Conversor de moneda": "Conversor de moeda",
 "Mercado cripto": "Mercado cripto",
 "Volumen rápido": "Volume rápido",
 "Atajos de texto": "Atalhos de texto",
 "Portapapeles del panel": "Área de transferência do painel",
 "No molestar": "Não perturbe",
 "Temporizadores rápidos": "Temporizadores rápidos",
 "Prompts IA": "Prompts IA",
 "Estimador de tokens": "Estimador de tokens",
 "Resumen de la casa": "Resumo da casa",
 "Valores webhook": "Valores webhook",
 "Reglas resumen": "Resumo de regras",
 "Estado OBS": "Estado OBS",
 "Transición OBS": "Transição OBS",
 "Fuentes OBS": "Fontes OBS",
 "Rendimiento OBS": "Desempenho OBS",
 "Sitios KNJ": "Sites KNJ",
 "Versión Deck KNJ": "Versão Deck KNJ",
 "Activar sensor": "Ativar sensor",
 "Copiar": "Copiar",
 "Abrir mapa": "Abrir mapa",
 "Sin datos": "Sem dados",
 "Actualizar": "Atualizar",
 "Agregar": "Adicionar",
 "Borrar tildados": "Apagar marcados",
 "Iniciar": "Iniciar",
 "Pausar": "Pausar",
 "Reiniciar": "Reiniciar",
 "Generar": "Gerar",
 "Formatear": "Formatar",
 "Correcta": "Correta",
 "Otra pregunta": "Outra pergunta",
 "Encendido": "Ligado",
 "Apagado": "Desligado",
 "Conectado": "Conectado",
 "Actual": "Atual",
 "Disparar transición": "Disparar transição",
 "Estás al día": "Você está em dia",
 "Actualización disponible": "Atualização disponível",
 "Ver release": "Ver release"
} };
WIDGET_PHRASES.en = { ...(WIDGET_PHRASES.en || {}), ...{
 "Brújula": "Compass",
 "Nivel burbuja": "Bubble level",
 "Velocímetro GPS": "GPS speedometer",
 "Altímetro GPS": "GPS altimeter",
 "Coordenadas": "Coordinates",
 "Calidad de red": "Network quality",
 "Capacidades": "Capabilities",
 "Cámaras y micrófonos": "Cameras and microphones",
 "Interfaces": "Interfaces",
 "Discos": "Disks",
 "Agente": "Agent",
 "Usuarios": "Users",
 "Servicios": "Services",
 "Puertos": "Ports",
 "Ventiladores": "Fans",
 "Salud": "Health",
 "Sol": "Sun",
 "Fase lunar": "Moon phase",
 "Progreso del día": "Day progress",
 "Progreso de la semana": "Week progress",
 "Progreso del mes": "Month progress",
 "Edad exacta": "Exact age",
 "Días entre fechas": "Days between dates",
 "Semana laboral": "Work week",
 "Lista de compras": "Shopping list",
 "Gastos de hoy": "Today expenses",
 "Agua diaria": "Daily water",
 "Pasos manuales": "Manual steps",
 "Respiración guiada": "Guided breathing",
 "Meditación": "Meditation",
 "Ruleta de decisiones": "Decision wheel",
 "Generador de nombres": "Name generator",
 "Código Morse": "Morse code",
 "Transformar texto": "Transform text",
 "Formatear JSON": "Format JSON",
 "Clima por horas": "Hourly weather",
 "Aire": "Air",
 "Terremotos recientes": "Recent earthquakes",
 "Feriado": "Holiday",
 "IP pública": "Public IP",
 "Consulta DNS": "DNS lookup",
 "Conversor de moneda": "Currency converter",
 "Mercado cripto": "Crypto market",
 "Volumen rápido": "Quick volume",
 "Atajos de texto": "Text snippets",
 "Portapapeles del panel": "Panel clipboard",
 "No molestar": "Do not disturb",
 "Temporizadores rápidos": "Quick timers",
 "Prompts IA": "AI prompts",
 "Estimador de tokens": "Token estimator",
 "Resumen de la casa": "Home summary",
 "Valores webhook": "Webhook values",
 "Reglas resumen": "Rules overview",
 "Estado OBS": "OBS status",
 "Transición OBS": "OBS transition",
 "Fuentes OBS": "OBS sources",
 "Rendimiento OBS": "OBS performance",
 "Sitios KNJ": "KNJ sites",
 "Versión Deck KNJ": "Deck KNJ version",
 "Activar sensor": "Enable sensor",
 "Copiar": "Copy",
 "Abrir mapa": "Open map",
 "Sin datos": "No data",
 "Actualizar": "Refresh",
 "Agregar": "Add",
 "Borrar tildados": "Delete checked",
 "Iniciar": "Start",
 "Pausar": "Pause",
 "Reiniciar": "Reset",
 "Generar": "Generate",
 "Formatear": "Format",
 "Correcta": "Correct",
 "Otra pregunta": "Another question",
 "Encendido": "On",
 "Apagado": "Off",
 "Conectado": "Connected",
 "Actual": "Current",
 "Disparar transición": "Trigger transition",
 "Estás al día": "You are up to date",
 "Actualización disponible": "Update available",
 "Ver release": "View release"
} };

// v0.17.0: frases internas nuevas pt/en.
Object.assign(WIDGET_PHRASES.pt, {
 "Este navegador pide permiso para el sensor de orientación.": "Este navegador pede permissão para o sensor de orientação.",
 "Sensor no disponible en este navegador": "Sensor não disponível neste navegador",
 "Mové el dispositivo para leer el sensor.": "Mova o dispositivo para ler o sensor.",
 "{n} días": "{n} dias",
 "Quedan {tiempo}": "Restam {tiempo}",
 "Lista vacía: agregá el primer ítem.": "Lista vazia: adicione o primeiro item.",
 "Tocá para copiar": "Toque para copiar",
 "Configurá los textos en el editor.": "Configure os textos no editor.",
 "Este navegador no expone el rumbo absoluto.": "Este navegador não expõe o rumo absoluto.",
 "Rumbo absoluto del sensor": "Rumo absoluto do sensor",
 "Rumbo relativo del sensor": "Rumo relativo do sensor",
 "Este navegador no expone inclinación.": "Este navegador não expõe inclinação.",
 "Nivel": "Nível",
 "inclinación de este dispositivo": "inclinação deste dispositivo",
 "El GPS no expone velocidad en este dispositivo.": "O GPS não expõe velocidade neste dispositivo.",
 "El GPS no expone altitud en este dispositivo.": "O GPS não expõe altitude neste dispositivo.",
 "Precisión vertical ±{n} m": "Precisão vertical ±{n} m",
 "Sin precisión vertical expuesta": "Sem precisão vertical exposta",
 "Tipo": "Tipo",
 "No expuesto": "Não exposto",
 "Bajada aprox.": "Download aprox.",
 "Ping real hasta el agente; el resto lo estima el navegador.": "Ping real até o agente; o resto o navegador estima.",
 "Vibración": "Vibração",
 "Cámara/micrófono": "Câmera/microfone",
 "Lo que este navegador expone de verdad; el resto no se inventa.": "O que este navegador expõe de verdade; o resto não é inventado.",
 "Este navegador no enumera dispositivos.": "Este navegador não enumera dispositivos.",
 "Cámaras": "Câmeras",
 "Micrófonos": "Microfones",
 "Salidas de audio": "Saídas de áudio",
 "Nombres visibles con permiso concedido.": "Nomes visíveis com permissão concedida.",
 "Sin permiso, el navegador oculta los nombres pero cuenta los dispositivos.": "Sem permissão, o navegador oculta os nomes mas conta os dispositivos.",
 "No se pudieron enumerar dispositivos.": "Não foi possível enumerar dispositivos.",
 "Sin interfaces expuestas.": "Sem interfaces expostas.",
 "Sin discos expuestos por el SO.": "Sem discos expostos pelo SO.",
 "Sin datos del agente.": "Sem dados do agente.",
 "Este SO no expuso sesiones de usuario.": "Este SO não expôs sessões de usuário.",
 "Sin sesiones visibles": "Sem sessões visíveis",
 "Este SO no expuso servicios en ejecución.": "Este SO não expôs serviços em execução.",
 "Sin nombres expuestos": "Sem nomes expostos",
 "Este SO no expuso puertos en escucha.": "Este SO não expôs portas em escuta.",
 "Sin puertos visibles.": "Sem portas visíveis.",
 "{n} puertos en escucha visibles": "{n} portas em escuta visíveis",
 "Este equipo no expone RPM de ventiladores.": "Este equipamento não expõe RPM dos ventiladores.",
 "Sin métricas suficientes.": "Sem métricas suficientes.",
 "Día o noche polar en estas coordenadas.": "Dia ou noite polar nestas coordenadas.",
 "Mediodía solar": "Meio-dia solar",
 "Duración del día": "Duração do dia",
 "Calculado localmente para estas coordenadas.": "Calculado localmente para estas coordenadas.",
 "{n}% iluminada · edad {edad} días": "{n}% iluminada · idade {edad} dias",
 "años": "anos",
 "{meses} meses y {dias} días · {total} días en total": "{meses} meses e {dias} dias · {total} dias no total",
 "{n} días laborables (lun–vie)": "{n} dias úteis (seg–sex)",
 "Fin de semana": "Fim de semana",
 "A descansar: la semana laboral terminó.": "A descansar: a semana de trabalho terminou.",
 "Laborables contando hoy · fin de semana en {n} días": "Úteis contando hoje · fim de semana em {n} dias",
 "Sin gastos cargados hoy.": "Sem gastos registrados hoje.",
 "Concepto": "Descrição",
 "Monto": "Valor",
 "Cargá concepto y monto válido": "Informe descrição e valor válido",
 "Meta cumplida hoy": "Meta cumprida hoje",
 "Vasos de hoy": "Copos de hoje",
 "vaso": "copo",
 "Meta {n} · cargados a mano, el navegador no los mide": "Meta {n} · inseridos manualmente, o navegador não os mede",
 "Cargá peso y altura válidos": "Informe peso e altura válidos",
 "Peso (kg)": "Peso (kg)",
 "Altura (cm)": "Altura (cm)",
 "Peso kg · altura cm. No reemplaza consejo médico.": "Peso kg · altura cm. Não substitui conselho médico.",
 "{n} s por fase": "{n} s por fase",
 "Meditación terminada": "Meditação terminada",
 "Girar": "Girar",
 "{n} opciones: {lista}": "{n} opções: {lista}",
 "Configurá opciones separadas por coma en el editor.": "Configure opções separadas por vírgula no editor.",
 "Tocá generar para crear nombres locales.": "Toque em gerar para criar nomes locais.",
 "Escribí texto…": "Escreva texto…",
 "Escribí Morse con espacios y / entre palabras…": "Escreva Morse com espaços e / entre palavras…",
 "Morse → texto": "Morse → texto",
 "Texto → Morse": "Texto → Morse",
 "Transformación": "Transformação",
 "{palabras} palabras · {caracteres} caracteres · {lineas} líneas": "{palabras} palavras · {caracteres} caracteres · {lineas} linhas",
 "JSON inválido: {error}": "JSON inválido: {error}",
 "Open-Meteo no trajo horas": "Open-Meteo não trouxe horas",
 "Open-Meteo no trajo AQI": "Open-Meteo não trouxe AQI",
 "Sin sismos M2.5+ en las últimas 24 h según USGS.": "Sem sismos M2.5+ nas últimas 24 h segundo a USGS.",
 "profundidad {n} km": "profundidade {n} km",
 "Más fuerte 24 h: M{mag} en {lugar}": "Mais forte 24 h: M{mag} em {lugar}",
 "Nager.Date no trajo feriados para {pais}": "Nager.Date não trouxe feriados para {pais}",
 "hoy": "hoje",
 "en {n} días": "em {n} dias",
 "ipify no trajo IP": "ipify não trouxe IP",
 "IP que internet ve para el agente · ipify": "IP que a internet vê para o agente · ipify",
 "Sin registros {tipo} para {dominio}": "Sem registros {tipo} para {dominio}",
 "Vence {fecha}": "Vence {fecha}",
 "RDAP no expuso vencimiento": "RDAP não expôs vencimento",
 "Registrado {fecha}": "Registrado {fecha}",
 "crt.sh no trajo certificados vigentes": "crt.sh não trouxe certificados vigentes",
 "CoinGecko no trajo mercado": "CoinGecko não trouxe mercado",
 "Stooq no trajo cotización para {simbolo}": "Stooq não trouxe cotação para {simbolo}",
 "Open Trivia DB no trajo pregunta": "Open Trivia DB não trouxe pergunta",
 "Tu respuesta": "Sua resposta",
 "Era: {respuesta}": "Era: {respuesta}",
 "Este SO no expone volumen exacto; usá Volumen PC.": "Este SO não expõe volume exato; use Volume PC.",
 "Volumen exacto de la PC local": "Volume exato do PC local",
 "Pegá un texto y queda guardado solo en este panel.": "Cole um texto e ele fica salvo só neste painel.",
 "Pegar y guardar": "Colar e salvar",
 "Borrar historial": "Apagar histórico",
 "Portapapeles vacío": "Área de transferência vazia",
 "Foco local del panel activo": "Foco local do painel ativo",
 "Estado local: no cambia el no molestar del sistema.": "Estado local: não muda o não perturbe do sistema.",
 "Desactivar": "Desativar",
 "Activar {n} min": "Ativar {n} min",
 "Seguir": "Continuar",
 "Pegá el texto a estimar…": "Cole o texto a estimar…",
 "Rango probable {min}–{max} · {palabras} palabras · {caracteres} caracteres": "Faixa provável {min}–{max} · {palabras} palavras · {caracteres} caracteres",
 "Estimación local: cada modelo tokeniza distinto.": "Estimativa local: cada modelo tokeniza diferente.",
 "Sin Home Assistant configurado en el agente.": "Sem Home Assistant configurado no agente.",
 "entidades": "entidades",
 "{n} encendidas · {m} no disponibles": "{n} ligadas · {m} indisponíveis",
 "{n} webhooks con valor": "{n} webhooks com valor",
 "activas": "ativas",
 "Pausadas": "Pausadas",
 "Último disparo": "Último disparo",
 "Pausada": "Pausada",
 "Activa": "Ativa",
 "Escena": "Cena",
 "Grabación": "Gravação",
 "OBS no expuso transiciones.": "OBS não expôs transições.",
 "Disparar requiere modo estudio en OBS.": "Disparar requer modo estúdio no OBS.",
 "OBS no expone fuentes de audio.": "OBS não expõe fontes de áudio.",
 "OBS no expuso estadísticas.": "OBS não expôs estatísticas.",
 "Render promedio": "Render médio",
 "Frames perdidos": "Frames perdidos",
 "Configurá URLs en el editor.": "Configure URLs no editor.",
 "en línea": "online",
 "Última release: v{version}": "Última release: v{version}",
 "Sin chequeo de release todavía": "Sem verificação de release ainda",
 "IMC": "IMC",
 "Trivia": "Trivia",
 "Calidad del aire": "Qualidade do ar",
 "Próximo feriado": "Próximo feriado",
 "Dominio RDAP": "Domínio RDAP",
 "Certificado SSL": "Certificado SSL",
 "Índice de mercado": "Índice de mercado"
});
Object.assign(WIDGET_PHRASES.en, {
 "Este navegador pide permiso para el sensor de orientación.": "This browser asks permission for the orientation sensor.",
 "Sensor no disponible en este navegador": "Sensor not available in this browser",
 "Mové el dispositivo para leer el sensor.": "Move the device to read the sensor.",
 "{n} días": "{n} days",
 "Quedan {tiempo}": "{tiempo} left",
 "Lista vacía: agregá el primer ítem.": "Empty list: add the first item.",
 "Tocá para copiar": "Tap to copy",
 "Configurá los textos en el editor.": "Configure the texts in the editor.",
 "Este navegador no expone el rumbo absoluto.": "This browser does not expose absolute heading.",
 "Rumbo absoluto del sensor": "Absolute sensor heading",
 "Rumbo relativo del sensor": "Relative sensor heading",
 "Este navegador no expone inclinación.": "This browser does not expose tilt.",
 "Nivel": "Level",
 "inclinación de este dispositivo": "tilt of this device",
 "El GPS no expone velocidad en este dispositivo.": "GPS does not expose speed on this device.",
 "El GPS no expone altitud en este dispositivo.": "GPS does not expose altitude on this device.",
 "Precisión vertical ±{n} m": "Vertical accuracy ±{n} m",
 "Sin precisión vertical expuesta": "No vertical accuracy exposed",
 "Tipo": "Type",
 "No expuesto": "Not exposed",
 "Bajada aprox.": "Approx. download",
 "Ping real hasta el agente; el resto lo estima el navegador.": "Real ping to the agent; the browser estimates the rest.",
 "Vibración": "Vibration",
 "Cámara/micrófono": "Camera/microphone",
 "Lo que este navegador expone de verdad; el resto no se inventa.": "What this browser really exposes; the rest is not invented.",
 "Este navegador no enumera dispositivos.": "This browser does not enumerate devices.",
 "Cámaras": "Cameras",
 "Micrófonos": "Microphones",
 "Salidas de audio": "Audio outputs",
 "Nombres visibles con permiso concedido.": "Names visible with permission granted.",
 "Sin permiso, el navegador oculta los nombres pero cuenta los dispositivos.": "Without permission, the browser hides names but counts devices.",
 "No se pudieron enumerar dispositivos.": "Could not enumerate devices.",
 "Sin interfaces expuestas.": "No interfaces exposed.",
 "Sin discos expuestos por el SO.": "No disks exposed by the OS.",
 "Sin datos del agente.": "No agent data.",
 "Este SO no expuso sesiones de usuario.": "This OS did not expose user sessions.",
 "Sin sesiones visibles": "No visible sessions",
 "Este SO no expuso servicios en ejecución.": "This OS did not expose running services.",
 "Sin nombres expuestos": "No names exposed",
 "Este SO no expuso puertos en escucha.": "This OS did not expose listening ports.",
 "Sin puertos visibles.": "No visible ports.",
 "{n} puertos en escucha visibles": "{n} visible listening ports",
 "Este equipo no expone RPM de ventiladores.": "This computer does not expose fan RPM.",
 "Sin métricas suficientes.": "Not enough metrics.",
 "Día o noche polar en estas coordenadas.": "Polar day or night at these coordinates.",
 "Mediodía solar": "Solar noon",
 "Duración del día": "Day length",
 "Calculado localmente para estas coordenadas.": "Calculated locally for these coordinates.",
 "{n}% iluminada · edad {edad} días": "{n}% illuminated · age {edad} days",
 "años": "years",
 "{meses} meses y {dias} días · {total} días en total": "{meses} months and {dias} days · {total} days total",
 "{n} días laborables (lun–vie)": "{n} business days (Mon–Fri)",
 "Fin de semana": "Weekend",
 "A descansar: la semana laboral terminó.": "Rest: the work week is over.",
 "Laborables contando hoy · fin de semana en {n} días": "Business days counting today · weekend in {n} days",
 "Sin gastos cargados hoy.": "No expenses recorded today.",
 "Concepto": "Description",
 "Monto": "Amount",
 "Cargá concepto y monto válido": "Enter a description and valid amount",
 "Meta cumplida hoy": "Goal met today",
 "Vasos de hoy": "Glasses today",
 "vaso": "glass",
 "Meta {n} · cargados a mano, el navegador no los mide": "Goal {n} · entered manually, the browser does not measure them",
 "Cargá peso y altura válidos": "Enter valid weight and height",
 "Peso (kg)": "Weight (kg)",
 "Altura (cm)": "Height (cm)",
 "Peso kg · altura cm. No reemplaza consejo médico.": "Weight kg · height cm. Not medical advice.",
 "{n} s por fase": "{n} s per phase",
 "Meditación terminada": "Meditation finished",
 "Girar": "Spin",
 "{n} opciones: {lista}": "{n} options: {lista}",
 "Configurá opciones separadas por coma en el editor.": "Configure comma-separated options in the editor.",
 "Tocá generar para crear nombres locales.": "Tap generate to create local names.",
 "Escribí texto…": "Write text…",
 "Escribí Morse con espacios y / entre palabras…": "Write Morse with spaces and / between words…",
 "Morse → texto": "Morse → text",
 "Texto → Morse": "Text → Morse",
 "Transformación": "Transform",
 "{palabras} palabras · {caracteres} caracteres · {lineas} líneas": "{palabras} words · {caracteres} characters · {lineas} lines",
 "JSON inválido: {error}": "Invalid JSON: {error}",
 "Open-Meteo no trajo horas": "Open-Meteo returned no hours",
 "Open-Meteo no trajo AQI": "Open-Meteo returned no AQI",
 "Sin sismos M2.5+ en las últimas 24 h según USGS.": "No M2.5+ earthquakes in the last 24 h according to USGS.",
 "profundidad {n} km": "depth {n} km",
 "Más fuerte 24 h: M{mag} en {lugar}": "Strongest 24 h: M{mag} in {lugar}",
 "Nager.Date no trajo feriados para {pais}": "Nager.Date returned no holidays for {pais}",
 "hoy": "today",
 "en {n} días": "in {n} days",
 "ipify no trajo IP": "ipify returned no IP",
 "IP que internet ve para el agente · ipify": "IP the internet sees for the agent · ipify",
 "Sin registros {tipo} para {dominio}": "No {tipo} records for {dominio}",
 "Vence {fecha}": "Expires {fecha}",
 "RDAP no expuso vencimiento": "RDAP did not expose expiry",
 "Registrado {fecha}": "Registered {fecha}",
 "crt.sh no trajo certificados vigentes": "crt.sh returned no current certificates",
 "CoinGecko no trajo mercado": "CoinGecko returned no market",
 "Stooq no trajo cotización para {simbolo}": "Stooq returned no quote for {simbolo}",
 "Open Trivia DB no trajo pregunta": "Open Trivia DB returned no question",
 "Tu respuesta": "Your answer",
 "Era: {respuesta}": "It was: {respuesta}",
 "Este SO no expone volumen exacto; usá Volumen PC.": "This OS does not expose exact volume; use PC Volume.",
 "Volumen exacto de la PC local": "Exact local PC volume",
 "Pegá un texto y queda guardado solo en este panel.": "Paste text and it stays saved only in this panel.",
 "Pegar y guardar": "Paste and save",
 "Borrar historial": "Delete history",
 "Portapapeles vacío": "Clipboard empty",
 "Foco local del panel activo": "Local panel focus active",
 "Estado local: no cambia el no molestar del sistema.": "Local state: does not change system do not disturb.",
 "Desactivar": "Turn off",
 "Activar {n} min": "Turn on {n} min",
 "Seguir": "Resume",
 "Pegá el texto a estimar…": "Paste the text to estimate…",
 "Rango probable {min}–{max} · {palabras} palabras · {caracteres} caracteres": "Likely range {min}–{max} · {palabras} words · {caracteres} characters",
 "Estimación local: cada modelo tokeniza distinto.": "Local estimate: every model tokenizes differently.",
 "Sin Home Assistant configurado en el agente.": "No Home Assistant configured in the agent.",
 "entidades": "entities",
 "{n} encendidas · {m} no disponibles": "{n} on · {m} unavailable",
 "{n} webhooks con valor": "{n} webhooks with values",
 "activas": "active",
 "Pausadas": "Paused",
 "Último disparo": "Last run",
 "Pausada": "Paused",
 "Activa": "Active",
 "Escena": "Scene",
 "Grabación": "Recording",
 "OBS no expuso transiciones.": "OBS did not expose transitions.",
 "Disparar requiere modo estudio en OBS.": "Triggering requires OBS studio mode.",
 "OBS no expone fuentes de audio.": "OBS does not expose audio sources.",
 "OBS no expuso estadísticas.": "OBS did not expose stats.",
 "Render promedio": "Average render",
 "Frames perdidos": "Dropped frames",
 "Configurá URLs en el editor.": "Configure URLs in the editor.",
 "en línea": "online",
 "Última release: v{version}": "Latest release: v{version}",
 "Sin chequeo de release todavía": "No release check yet",
 "IMC": "BMI",
 "Trivia": "Trivia",
 "Calidad del aire": "Air quality",
 "Próximo feriado": "Next holiday",
 "Dominio RDAP": "Domain RDAP",
 "Certificado SSL": "SSL certificate",
 "Índice de mercado": "Market index"
});

const normalizeLang = (lang) => String(lang || 'es').toLowerCase().slice(0, 2);

export function localizeCategory(category, lang) {
  return WIDGET_CATEGORIES_I18N[normalizeLang(lang)]?.[category] ?? category;
}

// prop: objeto del registro ({key,label,...}) o la etiqueta en español.
export function localizePropLabel(prop, lang) {
  const label = typeof prop === 'string' ? prop : prop?.label;
  if (!label) return label ?? '';
  return PROP_LABEL_I18N[normalizeLang(lang)]?.[label] ?? label;
}

export function localizeWidgetDef(def, lang) {
  if (!def) return def;
  const entry = WIDGET_I18N[normalizeLang(lang)]?.[def.id];
  return {
    ...def,
    name: entry?.name ?? def.name,
    description: entry?.description ?? def.description,
    category: localizeCategory(def.category, lang),
    props: (def.props || []).map((prop) => ({
      ...prop, label: localizePropLabel(prop, lang),
    })),
  };
}

export function localizeTemplate(meta, lang) {
  if (!meta) return meta;
  const entry = TEMPLATE_I18N[normalizeLang(lang)]?.[meta.id];
  return {
    ...meta,
    name: entry?.name ?? meta.name,
    description: entry?.description ?? meta.description,
  };
}

// v0.20.0: Slack, sensores/GPU, add-ons, pronóstico de cuota.
Object.assign(WIDGET_I18N.pt, {
  'slack-mentions': { name: 'Slack',
    description: 'Menções e últimas mensagens do seu canal do Slack (token do dono no agente).' },
  'sensors-detail': { name: 'Sensores e GPU',
    description: 'Zonas térmicas, hwmon e GPU AMD/Intel/NVIDIA que o SO expõe.' },
});
Object.assign(WIDGET_I18N.en, {
  'slack-mentions': { name: 'Slack',
    description: 'Mentions and latest messages from your Slack channel (owner token in the agent).' },
  'sensors-detail': { name: 'Sensors and GPU',
    description: 'Thermal zones, hwmon and AMD/Intel/NVIDIA GPU the OS exposes.' },
});
Object.assign(WIDGET_CATEGORIES_I18N.pt, { 'Add-ons': 'Add-ons' });
Object.assign(WIDGET_CATEGORIES_I18N.en, { 'Add-ons': 'Add-ons' });
Object.assign(PROP_LABEL_I18N.pt, {
  'Canal (vacío = el del agente)': 'Canal (vazio = o do agente)',
});
Object.assign(PROP_LABEL_I18N.en, {
  'Canal (vacío = el del agente)': 'Channel (empty = agent default)',
});
Object.assign(WIDGET_PHRASES.pt, {
  'Slack': 'Slack', 'Add-on': 'Add-on',
  'menciones': 'menções',
  'Sin Slack configurado: cargá DECK_SLACK_TOKEN en el agente.':
    'Sem Slack configurado: carregue DECK_SLACK_TOKEN no agente.',
  'Sin mensajes recientes en el canal.': 'Sem mensagens recentes no canal.',
  'Escribir en Slack…': 'Escrever no Slack…',
  'Enviado a Slack': 'Enviado ao Slack',
  'Sensores y GPU': 'Sensores e GPU',
  'Este sistema no expone sensores/GPU extra (en Linux se leen de /sys; NVIDIA vía nvidia-smi).':
    'Este sistema não expõe sensores/GPU extras (no Linux são lidos de /sys; NVIDIA via nvidia-smi).',
  'Add-on no encontrado: revisá el manifiesto en data/addons/.':
    'Add-on não encontrado: revise o manifesto em data/addons/.',
  'Pronóstico fin de mes: {n} tokens · reset {fecha}':
    'Previsão fim do mês: {n} tokens · reset {fecha}',
  'Pronóstico: faltan datos · reset {fecha}':
    'Previsão: faltam dados · reset {fecha}',
  'límite en ~{n} días': 'limite em ~{n} dias',
});
Object.assign(WIDGET_PHRASES.en, {
  'Slack': 'Slack', 'Add-on': 'Add-on',
  'menciones': 'mentions',
  'Sin Slack configurado: cargá DECK_SLACK_TOKEN en el agente.':
    'No Slack configured: set DECK_SLACK_TOKEN in the agent.',
  'Sin mensajes recientes en el canal.': 'No recent messages in the channel.',
  'Escribir en Slack…': 'Write in Slack…',
  'Enviado a Slack': 'Sent to Slack',
  'Sensores y GPU': 'Sensors and GPU',
  'Este sistema no expone sensores/GPU extra (en Linux se leen de /sys; NVIDIA vía nvidia-smi).':
    'This system exposes no extra sensors/GPU (on Linux read from /sys; NVIDIA via nvidia-smi).',
  'Add-on no encontrado: revisá el manifiesto en data/addons/.':
    'Add-on not found: check the manifest in data/addons/.',
  'Pronóstico fin de mes: {n} tokens · reset {fecha}':
    'Month-end forecast: {n} tokens · reset {fecha}',
  'Pronóstico: faltan datos · reset {fecha}':
    'Forecast: not enough data · reset {fecha}',
  'límite en ~{n} días': 'limit in ~{n} days',
});

// v0.24.0: lectura total de la PC (6 widgets nuevos).
Object.assign(WIDGET_I18N.pt, {
 'pc-explorer': { name: 'Explorador do PC', description: 'Navegue por qualquer pasta do PC, busque, pré-visualize e baixe. Só leitura; o dono ativa a permissão por telefone.' },
 'pc-processes-detail': { name: 'Processos em detalhe', description: 'Todos os processos do PC com usuário, CPU, memória e comando. Só leitura.' },
 'pc-installed': { name: 'Programas instalados', description: 'Programas instalados no PC segundo o sistema operacional.' },
 'pc-env': { name: 'Variáveis de ambiente', description: 'Ambiente do agente; valores sensíveis mascarados salvo se o dono os mostrar.' },
 'pc-logs': { name: 'Logs do sistema', description: 'Eventos/logs recentes do sistema operacional, onde o SO permitir.' },
 'pc-registry': { name: 'Registro do Windows', description: 'Registro do Windows em só leitura (HKLM/HKCU…). Só no Windows.' },
});
Object.assign(WIDGET_I18N.en, {
 'pc-explorer': { name: 'PC explorer', description: 'Browse any folder on the PC, search, preview and download. Read-only; the owner enables permission per phone.' },
 'pc-processes-detail': { name: 'Processes in detail', description: 'Every process on the PC with user, CPU, memory and command. Read-only.' },
 'pc-installed': { name: 'Installed programs', description: 'Programs installed on the PC according to the operating system.' },
 'pc-env': { name: 'Environment variables', description: 'Agent environment; sensitive values masked unless the owner shows them.' },
 'pc-logs': { name: 'System logs', description: 'Recent operating system events/logs, where the OS allows it.' },
 'pc-registry': { name: 'Windows registry', description: 'Windows registry, read-only (HKLM/HKCU…). Windows only.' },
});
Object.assign(PROP_LABEL_I18N.pt, {
 'Carpeta inicial (vacío = raíces)': 'Pasta inicial (vazio = raízes)',
 'Clave (ej. HKLM\\SOFTWARE)': 'Chave (ex. HKLM\\SOFTWARE)',
});
Object.assign(PROP_LABEL_I18N.en, {
 'Carpeta inicial (vacío = raíces)': 'Start folder (empty = roots)',
 'Clave (ej. HKLM\\SOFTWARE)': 'Key (e.g. HKLM\\SOFTWARE)',
});
Object.assign(WIDGET_PHRASES.pt, {
 'Explorador de la PC': 'Explorador do PC',
 'Procesos detalle': 'Processos em detalhe',
 'Programas instalados': 'Programas instalados',
 'Variables de entorno': 'Variáveis de ambiente',
 'Logs del sistema': 'Logs do sistema',
 'Registro de Windows': 'Registro do Windows',
 'Sin respuesta del agente': 'Sem resposta do agente',
 'Bloqueado en este modo': 'Bloqueado neste modo',
 'Dueño: lectura y descarga totales': 'Dono: leitura e download totais',
 'Lectura total + descarga': 'Leitura total + download',
 'Solo lectura total': 'Só leitura total',
 'Sin permiso: el dueño lo activa en el editor → Permisos de la PC': 'Sem permissão: o dono ativa no editor → Permissões do PC',
 'Agente elevado: lee también lo protegido del sistema.': 'Agente elevado: lê também o protegido do sistema.',
 'Agente sin elevar: lee lo que tu usuario puede leer.': 'Agente sem elevar: lê o que seu usuário pode ler.',
 'No se pudo cargar el explorador': 'Não foi possível carregar o explorador',
});
Object.assign(WIDGET_PHRASES.en, {
 'Explorador de la PC': 'PC explorer',
 'Procesos detalle': 'Processes in detail',
 'Programas instalados': 'Installed programs',
 'Variables de entorno': 'Environment variables',
 'Logs del sistema': 'System logs',
 'Registro de Windows': 'Windows registry',
 'Sin respuesta del agente': 'No response from the agent',
 'Bloqueado en este modo': 'Blocked in this mode',
 'Dueño: lectura y descarga totales': 'Owner: full read and download',
 'Lectura total + descarga': 'Full read + download',
 'Solo lectura total': 'Full read-only',
 'Sin permiso: el dueño lo activa en el editor → Permisos de la PC': 'No permission: the owner enables it in the editor → PC permissions',
 'Agente elevado: lee también lo protegido del sistema.': 'Elevated agent: also reads protected system areas.',
 'Agente sin elevar: lee lo que tu usuario puede leer.': 'Non-elevated agent: reads what your user can read.',
 'No se pudo cargar el explorador': 'Could not load the explorer',
});

// v0.25.0: estado de la PC en vivo (1 widget nuevo, 179 en total).
Object.assign(WIDGET_I18N.pt, {
 'pc-live': { name: 'Estado do PC ao vivo', description: 'CPU, RAM, rede, disco, GPU, processos e mais, atualizados a cada segundo por stream do agente. Toque para ver a tela completa.' },
});
Object.assign(WIDGET_I18N.en, {
 'pc-live': { name: 'Live PC status', description: 'CPU, RAM, network, disk, GPU, processes and more, updated every second by the agent stream. Tap for the full screen.' },
});
Object.assign(WIDGET_PHRASES.pt, {
 'Estado de la PC en vivo': 'Estado do PC ao vivo',
 'En vivo · 1 muestra/s': 'Ao vivo · 1 amostra/s',
 'Pausado': 'Pausado',
 'Desconectado, reconectando…': 'Desconectado, reconectando…',
 'Conectando…': 'Conectando…',
 'Última muestra': 'Última amostra',
 'Ver en vivo': 'Ver ao vivo',
 'No se pudo cargar el estado en vivo': 'Não foi possível carregar o estado ao vivo',
 'CPU último minuto': 'CPU último minuto',
});
Object.assign(WIDGET_PHRASES.en, {
 'Estado de la PC en vivo': 'Live PC status',
 'En vivo · 1 muestra/s': 'Live · 1 sample/s',
 'Pausado': 'Paused',
 'Desconectado, reconectando…': 'Disconnected, reconnecting…',
 'Conectando…': 'Connecting…',
 'Última muestra': 'Last sample',
 'Ver en vivo': 'View live',
 'No se pudo cargar el estado en vivo': 'Could not load the live status',
 'CPU último minuto': 'CPU last minute',
});

// v0.26.0: atajos web abren en la PC, no en el teléfono.
Object.assign(WIDGET_PHRASES.pt, {
 'Abriendo en la PC…': 'Abrindo no PC…',
 'Abierta en la PC': 'Aberta no PC',
 'Abre en la PC': 'Abre no PC',
});
Object.assign(WIDGET_PHRASES.en, {
 'Abriendo en la PC…': 'Opening on the PC…',
 'Abierta en la PC': 'Opened on the PC',
 'Abre en la PC': 'Opens on the PC',
});

// v0.27.0: control de PC + rendimiento (4 widgets nuevos, 183 en total).
Object.assign(WIDGET_I18N.pt, {
 'perf-processor': { name: 'Desempenho · Processador', description: 'Cartão PROCESSOR ao vivo: modelo de CPU, % de uso, temperatura e gráfico histórico.' },
 'perf-graphics': { name: 'Desempenho · Gráficos', description: 'Cartão GRAPHICS ao vivo: modelo de GPU, % de uso, temperatura, watts e gráfico histórico.' },
 'perf-memory': { name: 'Desempenho · Memória', description: 'Cartão MEMORY ao vivo: RAM e VRAM usada/total com barras, discos com % e tempo ligado.' },
 'perf-network': { name: 'Desempenho · Rede', description: 'Cartão NETWORK ao vivo: download/upload, ping e perda %, gráfico histórico duplo.' },
});
Object.assign(WIDGET_I18N.en, {
 'perf-processor': { name: 'Performance · Processor', description: 'Live PROCESSOR card: CPU model, usage %, temperature and history chart.' },
 'perf-graphics': { name: 'Performance · Graphics', description: 'Live GRAPHICS card: GPU model, usage %, temperature, watts and history chart.' },
 'perf-memory': { name: 'Performance · Memory', description: 'Live MEMORY card: RAM and VRAM used/total with bars, disks with % and uptime.' },
 'perf-network': { name: 'Performance · Network', description: 'Live NETWORK card: download/upload, ping and loss %, dual history chart.' },
});
Object.assign(WIDGET_PHRASES.pt, {
 'Lectura + descarga + control': 'Leitura + download + controle',
 'Dueño: lectura, descarga y control totales': 'Dono: leitura, download e controle totais',
});
Object.assign(WIDGET_PHRASES.en, {
 'Lectura + descarga + control': 'Read + download + control',
 'Dueño: lectura, descarga y control totales': 'Owner: full read, download and control',
});
Object.assign(TEMPLATE_I18N.pt, {
 'rendimiento': { name: 'Desempenho', description: 'PROCESSOR, GRAPHICS, MEMORY e NETWORK ao vivo, como a captura.' },
});
Object.assign(TEMPLATE_I18N.en, {
 'rendimiento': { name: 'Performance', description: 'Live PROCESSOR, GRAPHICS, MEMORY and NETWORK, like the screenshot.' },
});
Object.assign(WIDGET_PHRASES.pt, {
 'Conectando con el agente…': 'Conectando com o agente…',
 'Este teléfono no tiene permiso de lectura de la PC': 'Este telefone não tem permissão de leitura do PC',
 'Sin conexión con el agente': 'Sem conexão com o agente',
});
Object.assign(WIDGET_PHRASES.en, {
 'Conectando con el agente…': 'Connecting to the agent…',
 'Este teléfono no tiene permiso de lectura de la PC': 'This phone has no PC read permission',
 'Sin conexión con el agente': 'No connection to the agent',
});
