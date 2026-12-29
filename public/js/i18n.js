// i18n de Deck KNJ (v0.10.0, 13 idiomas): español es la clave; el resto sale del
// diccionario. La función t interpola variables {nombre} en la frase.
// Persistido en localStorage 'deck-lang'; detección por navigator.language.
// También concentra helpers compartidos panel/editor sin DOM propio:
// apariencia -> variables CSS, selector de idioma y aviso de actualización.
import deDict from './i18n-de.js?v=0.28.0';
import frDict from './i18n-fr.js?v=0.28.0';
import itDict from './i18n-it.js?v=0.28.0';
import nlDict from './i18n-nl.js?v=0.28.0';
import plDict from './i18n-pl.js?v=0.28.0';
import ruDict from './i18n-ru.js?v=0.28.0';
import jaDict from './i18n-ja.js?v=0.28.0';
import zhDict from './i18n-zh.js?v=0.28.0';
import arDict from './i18n-ar.js?v=0.28.0';
import hiDict from './i18n-hi.js?v=0.28.0';
import koDict from './i18n-ko.js?v=0.28.0';
import trDict from './i18n-tr.js?v=0.28.0';
import ukDict from './i18n-uk.js?v=0.28.0';
import svDict from './i18n-sv.js?v=0.28.0';
import daDict from './i18n-da.js?v=0.28.0';
import noDict from './i18n-no.js?v=0.28.0';
import fiDict from './i18n-fi.js?v=0.28.0';
import csDict from './i18n-cs.js?v=0.28.0';
import roDict from './i18n-ro.js?v=0.28.0';
import elDict from './i18n-el.js?v=0.28.0';
import heDict from './i18n-he.js?v=0.28.0';
import idDict from './i18n-id.js?v=0.28.0';
// 25 idiomas de UI principal (v0.20.0). es/pt/en además cubren widgets
// y plantillas; el resto cae a español en textos de widget (parcial
// declarado en docs/PARIDAD.md).
export const LANGS = ['es', 'pt', 'en', 'de', 'fr', 'it', 'nl', 'pl', 'ru', 'ja', 'zh', 'ar', 'hi',
  'ko', 'tr', 'uk', 'sv', 'da', 'no', 'fi', 'cs', 'ro', 'el', 'he', 'id'];
export const RTL_LANGS = ['ar', 'he'];
const STORAGE_KEY = 'deck-lang';
const LOCALES = { es: 'es-UY', pt: 'pt-BR', en: 'en-US', de: 'de-DE', fr: 'fr-FR', it: 'it-IT', nl: 'nl-NL', pl: 'pl-PL', ru: 'ru-RU', ja: 'ja-JP', zh: 'zh-CN', ar: 'ar-EG', hi: 'hi-IN', ko: 'ko-KR', tr: 'tr-TR', uk: 'uk-UA', sv: 'sv-SE', da: 'da-DK', no: 'nb-NO', fi: 'fi-FI', cs: 'cs-CZ', ro: 'ro-RO', el: 'el-GR', he: 'he-IL', id: 'id-ID' };

export const TRANSLATIONS = {
  pt: {
    // ---- Panel / pairing ----
    'Sin conexión': 'Sem conexão',
    'conectado': 'conectado',
    'Widget desconocido': 'Widget desconhecido',
    'Emparejado, pero no pude cargar el panel: {error}. Tocá Emparejar de nuevo o recargá.':
      'Pareado, mas não consegui carregar o painel: {error}. Toque em Parear de novo ou recarregue.',
    'error desconocido': 'erro desconhecido',
    'Aviso de una regla': 'Aviso de uma regra',
    '✓ Panel actualizado': '✓ Painel atualizado',
    'El token ya no es válido. Emparejá de nuevo.': 'O token não é mais válido. Pareie de novo.',
    'Teléfono': 'Telefone',
    'Ingresá el código.': 'Digite o código.',
    'Emparejando…': 'Pareando…',
    'Emparejar': 'Parear',
    'No se pudo emparejar': 'Não foi possível parear',
    'Código del QR cargado. Emparejando…': 'Código do QR carregado. Pareando…',
    'Ingresá el código de 6 dígitos.': 'Digite o código de 6 dígitos.',
    'Código de pairing': 'Código de pareamento',
    'Nombre del teléfono': 'Nome do telefone',
    'El código está en el editor o en los logs de Coolify. Después instalá la app desde el menú del navegador.':
      'O código está no editor ou nos logs do Coolify. Depois instale o app pelo menu do navegador.',
    'Recargar panel': 'Recarregar painel',
    'Recargar': 'Recarregar',
    'Pantalla completa': 'Tela cheia',
    'Páginas': 'Páginas',
    'Idioma': 'Idioma',
    // ---- Editor: estructura ----
    'Editor': 'Editor',
    'Cargando…': 'Carregando…',
    'Guardar': 'Salvar',
    'Layout por teléfono': 'Layout por telefone',
    '+ Página vacía': '+ Página vazia',
    'Plantillas': 'Modelos',
    'Acceso y teléfono': 'Acesso e telefone',
    'Token admin': 'Token admin',
    'Solo si entrás desde otro equipo': 'Só se você entrar de outro aparelho',
    'Usar': 'Usar',
    'Generar código nuevo': 'Gerar código novo',
    'Teléfonos emparejados': 'Telefones pareados',
    'Acciones permitidas': 'Ações permitidas',
    'Se definen en': 'São definidas em',
    ', nunca desde el panel.': ', nunca pelo painel.',
    'IA: proveedores y claves': 'IA: provedores e chaves',
    'Automatización y casa': 'Automação e casa',
    'Reglas': 'Regras',
    'Nueva regla': 'Nova regra',
    'Historial': 'Histórico',
    'Nombre de la página': 'Nome da página',
    'Borrar página': 'Excluir página',
    'Orientación de la vista previa': 'Orientação da prévia',
    'Vertical': 'Vertical',
    'Horizontal': 'Horizontal',
    'Arrastrá para ordenar. Tocá un módulo y eliminalo con el botón rojo o la tecla Supr. Todo se guarda solo y el panel se actualiza sin refresh.':
      'Arraste para ordenar. Toque em um módulo e exclua com o botão vermelho ou a tecla Delete. Tudo é salvo sozinho e o painel atualiza sem refresh.',
    'Agregar widget': 'Adicionar widget',
    'Widget seleccionado': 'Widget selecionado',
    'Ninguno. Tocá uno en la vista previa.': 'Nenhum. Toque em um na prévia.',
    'Apariencia': 'Aparência',
    // ---- Editor: estado / guardado ----
    'Guardando…': 'Salvando…',
    'Sin plantillas para esa búsqueda.': 'Sem modelos para essa busca.',
    '✓ Guardado · el panel se actualiza solo': '✓ Salvo · o painel atualiza sozinho',
    'No se pudo guardar': 'Não foi possível salvar',
    'Sin acceso: abrí «Acceso y teléfono» y pegá el token admin.':
      'Sem acesso: abra «Acesso e telefone» e cole o token admin.',
    'Arrastrar para ordenar': 'Arraste para ordenar',
    'Arrastrar página': 'Arrastar página',
    '{n} widgets': '{n} widgets',
    'Ya existe una página «{name}».\nAceptar: reemplazarla por la plantilla.\nCancelar: agregarla como copia.':
      'Já existe uma página «{name}».\nOK: substituir pelo modelo.\nCancelar: adicionar como cópia.',
    '{name} (copia)': '{name} (cópia)',
    'Sin acciones todavía.': 'Sem ações ainda.',
    'Buscar entre {n} widgets…': 'Buscar entre {n} widgets…',
    'Buscar widgets': 'Buscar widgets',
    'Ningún widget coincide con la búsqueda.': 'Nenhum widget corresponde à busca.',
    'Tocá para editar': 'Toque para editar',
    'Eliminar módulo (Supr)': 'Excluir módulo (Delete)',
    'Eliminar módulo': 'Excluir módulo',
    'Arrastrar widget': 'Arrastar widget',
    'Página vacía': 'Página vazia',
    'Agregá módulos desde la paleta de la derecha y ordenalos arrastrando.':
      'Adicione módulos pela paleta da direita e ordene arrastando.',
    'Vista previa: no ejecuta': 'Prévia: não executa',
    'posición {i} de {n}': 'posição {i} de {n}',
    'Tamaño': 'Tamanho',
    '— elegir —': '— escolher —',
    '— elegir (descubrí entidades en Automatización y casa) —':
      '— escolher (descubra entidades em Automação e casa) —',
    '— elegir regla —': '— escolher regra —',
    'Principal': 'Principal',
    '{name} (sin clave)': '{name} (sem chave)',
    '↑ Antes': '↑ Antes',
    '↓ Después': '↓ Depois',
    'Esta PC': 'Este PC',
    'Pública': 'Pública',
    'Red': 'Rede',
    'Red local': 'Rede local',
    'Escaneá con la cámara del teléfono o desde la app Deck KNJ.':
      'Escaneie com a câmera do telefone ou pelo app Deck KNJ.',
    'Código para emparejar (un solo uso):': 'Código para parear (uso único):',
    'Descubrimiento mDNS activo:': 'Descoberta mDNS ativa:',
    'USB: revisando adb…': 'USB: verificando adb…',
    'desde {date}': 'desde {date}',
    'Revocar': 'Revogar',
    'Ningún teléfono emparejado todavía.': 'Nenhum telefone pareado ainda.',
    'Tiene que quedar al menos una página.': 'Precisa ficar pelo menos uma página.',
    '¿Borrar la página «{name}» con sus {n} módulos?':
      'Excluir a página «{name}» com seus {n} módulos?',
    'Página «{name}» eliminada.': 'Página «{name}» excluída.',
    'Nueva página': 'Nova página',
    'USB/adb: solo en el agente local de tu PC.': 'USB/adb: só no agente local do seu PC.',
    'USB: adb no está instalado en esta PC. Instalá Android platform-tools para conectar por cable sin Wi-Fi.':
      'USB: o adb não está instalado neste PC. Instale o Android platform-tools para conectar por cabo sem Wi-Fi.',
    'USB: {n} teléfono(s) listo(s).': 'USB: {n} telefone(s) pronto(s).',
    'Activar USB (adb reverse)': 'Ativar USB (adb reverse)',
    'USB: adb está, pero ningún teléfono listo. Conectá el cable, activá depuración USB y aceptá la huella.':
      'USB: o adb está presente, mas nenhum telefone pronto. Conecte o cabo, ative a depuração USB e aceite a impressão digital.',
    'Activando…': 'Ativando…',
    '✓ USB activo: en el teléfono abrí {url} (o la app Deck KNJ con esa URL).':
      '✓ USB ativo: no telefone abra {url} (ou o app Deck KNJ com essa URL).',
    'No se pudo': 'Não foi possível',
    'Sin acceso admin: pegá el token admin en «Acceso y teléfono» para ver la configuración de IA.':
      'Sem acesso admin: cole o token admin em «Acesso e telefone» para ver a configuração de IA.',
    'sin cargar': 'não carregado',
    'modelo {model}': 'modelo {model}',
    '✓ clave cargada en el agente': '✓ chave carregada no agente',
    '✗ sin clave configurada': '✗ sem chave configurada',
    'Sin proveedores todavía: cargá las variables de abajo en Coolify o en el entorno del agente y redeployá/reiniciá.':
      'Sem provedores ainda: carregue as variáveis abaixo no Coolify ou no ambiente do agente e faça redeploy/reinicie.',
    'La clave vive solo en el agente: nunca en el panel ni en GitHub.':
      'A chave vive só no agente: nunca no painel nem no GitHub.',
    'Deshacer': 'Desfazer',
    '«{name}» puede tener datos tuyos (notas/tareas). ¿Eliminar el módulo?':
      '«{name}» pode ter dados seus (notas/tarefas). Excluir o módulo?',
    'Módulo «{name}» eliminado.': 'Módulo «{name}» excluído.',
    // ---- Automatización ----
    'Horario (cron)': 'Horário (cron)',
    'Webhook entrante': 'Webhook de entrada',
    'Umbral de stat': 'Limite de stat',
    'Cuota IA': 'Cota de IA',
    'Sitio caído': 'Site fora do ar',
    'Acción permitida': 'Ação permitida',
    'Webhook saliente': 'Webhook de saída',
    'Notificar al panel': 'Notificar o painel',
    'Cambiar página': 'Trocar de página',
    'Publicar MQTT': 'Publicar MQTT',
    'Registrar evento': 'Registrar evento',
    'webhook con secreto': 'webhook com segredo',
    'cuota IA ≥ {n}%': 'cota de IA ≥ {n}%',
    'sitio caído {url}': 'site fora do ar {url}',
    'acción {id}': 'ação {id}',
    'notificar «{message}»': 'notificar «{message}»',
    'página {page}': 'página {page}',
    'registrar evento': 'registrar evento',
    'requiere aprobación': 'requer aprovação',
    'Sin acceso admin: pegá el token admin en «Acceso y teléfono» para gestionar reglas, MQTT y Home Assistant.':
      'Sem acesso admin: cole o token admin em «Acesso e telefone» para gerenciar regras, MQTT e Home Assistant.',
    '● conectado': '● conectado',
    '○ sin conexión': '○ sem conexão',
    '{state} a {host}:{port} · {n} topics': '{state} em {host}:{port} · {n} tópicos',
    'sin configurar (DECK_MQTT_URL / DECK_MQTT_TOPICS)':
      'não configurado (DECK_MQTT_URL / DECK_MQTT_TOPICS)',
    'configurado ({host})': 'configurado ({host})',
    'sin configurar (DECK_HA_URL / DECK_HA_TOKEN)':
      'não configurado (DECK_HA_URL / DECK_HA_TOKEN)',
    'Webhooks salientes:': 'Webhooks de saída:',
    'hosts permitidos: {hosts}': 'hosts permitidos: {hosts}',
    'ningún host permitido todavía (DECK_WEBHOOK_HOSTS)':
      'nenhum host permitido ainda (DECK_WEBHOOK_HOSTS)',
    'Variables del agente': 'Variáveis do agente',
    'Descubrir entidades HA': 'Descobrir entidades HA',
    'Buscando…': 'Buscando…',
    'Sin datos': 'Sem dados',
    '{n} entidades ({usable} usables en widgets).': '{n} entidades ({usable} utilizáveis em widgets).',
    'Ya podés elegirlas en los ajustes de cada widget HA.':
      'Você já pode escolhê-las nos ajustes de cada widget HA.',
    'Todavía no se disparó ninguna regla.': 'Nenhuma regra foi disparada ainda.',
    'Sin reglas todavía. Creá la primera abajo.': 'Sem regras ainda. Crie a primeira abaixo.',
    'activa': 'ativa',
    'pausada': 'pausada',
    '▶ Probar': '▶ Testar',
    'Pausar': 'Pausar',
    'Activar': 'Ativar',
    'Borrar': 'Excluir',
    'Quedó esperando aprobación en el panel.': 'Ficou aguardando aprovação no painel.',
    'Ejecutada': 'Executada',
    '¿Borrar esta regla?': 'Excluir esta regra?',
    'Nombre': 'Nome',
    'Ej. Avisar CPU alta': 'Ex. Avisar CPU alta',
    'Disparador': 'Gatilho',
    'Cron (min hora día mes día-semana)': 'Cron (min hora dia mês dia-da-semana)',
    'Métrica': 'Métrica',
    'Condición': 'Condição',
    'Umbral de cuota': 'Limite de cota',
    'URL a vigilar': 'URL para vigiar',
    'El agente genera el secreto; se muestra en la regla creada.':
      'O agente gera o segredo; ele aparece na regra criada.',
    'Acción': 'Ação',
    'Sin acciones en config.json': 'Sem ações no config.json',
    'pide confirmación': 'pede confirmação',
    'solo agente local': 'só agente local',
    'Control de PC (solo agente local)': 'Controle do PC (só agente local)',
    'Personalizadas': 'Personalizadas',
    'Sin acciones disponibles': 'Sem ações disponíveis',
    'URL destino (host permitido)': 'URL de destino (host permitido)',
    'Mensaje': 'Mensagem',
    'Aviso para el panel': 'Aviso para o painel',
    'Página': 'Página',
    'Entidad': 'Entidade',
    'Servicio': 'Serviço',
    'Texto del evento': 'Texto do evento',
    'Evento registrado': 'Evento registrado',
    'Requiere aprobación en el panel antes de ejecutar':
      'Requer aprovação no painel antes de executar',
    'Crear regla': 'Criar regra',
    'Regla sin nombre': 'Regra sem nome',
    'No se pudo crear': 'Não foi possível criar',
    // ---- Layout por teléfono ----
    'Compartido (todos los teléfonos)': 'Compartilhado (todos os telefones)',
    '{name} (layout propio)': '{name} (layout próprio)',
    '{name} (usa el compartido)': '{name} (usa o compartilhado)',
    'Editando el layout compartido: se aplica a los teléfonos sin layout propio.':
      'Editando o layout compartilhado: vale para os telefones sem layout próprio.',
    'Editando el layout de {name}: solo afecta a ese teléfono.':
      'Editando o layout de {name}: afeta só esse telefone.',
    'Este teléfono todavía usa el layout compartido; al guardar, se crea su layout propio.':
      'Este telefone ainda usa o layout compartilhado; ao salvar, cria-se o layout próprio dele.',
    'Usar compartido / borrar layout propio': 'Usar compartilhado / excluir layout próprio',
    '¿Borrar el layout propio de {name} y volver al compartido?':
      'Excluir o layout próprio de {name} e voltar ao compartilhado?',
    'Layout propio borrado. Ahora editás el compartido.':
      'Layout próprio excluído. Agora você edita o compartilhado.',
    'No se pudo cargar el layout.': 'Não foi possível carregar o layout.',
    'No se pudo borrar el layout propio.': 'Não foi possível excluir o layout próprio.',
    // ---- Apariencia ----
    'Global': 'Global',
    'De este teléfono': 'Deste telefone',
    'Página actual': 'Página atual',
    'Apariencia del widget': 'Aparência do widget',
    'Heredar': 'Herdar',
    'Color de acento': 'Cor de destaque',
    'Radio': 'Raio',
    'Densidad': 'Densidade',
    'Tamaño de fuente': 'Tamanho da fonte',
    'Superficie': 'Superfície',
    'Azul': 'Azul',
    'Violeta': 'Violeta',
    'Verde': 'Verde',
    'Ámbar': 'Âmbar',
    'Rosa': 'Rosa',
    'Cian': 'Ciano',
    'Recto': 'Reto',
    'Suave': 'Suave',
    'Redondeado': 'Arredondado',
    'Compacta': 'Compacta',
    'Normal': 'Normal',
    'Amplia': 'Ampla',
    'Pequeña': 'Pequena',
    'Grande': 'Grande',
    'Sólida': 'Sólida',
    'Vidrio': 'Vidro',
    'Contorno': 'Contorno',
    'Degradado': 'Degradê',
    // ---- Smart Stack ----
    'Intervalo (segundos)': 'Intervalo (segundos)',
    'Widgets de la pila': 'Widgets da pilha',
    'La pila rota entre estos widgets en el panel.':
      'A pilha alterna entre estes widgets no painel.',
    'Sin widgets todavía: agregá el primero.': 'Sem widgets ainda: adicione o primeiro.',
    '— elegir widget —': '— escolher widget —',
    'Agregar': 'Adicionar',
    'Quitar': 'Remover',
    'Subir': 'Subir',
    'Bajar': 'Descer',
    // ---- Actualización ----
    'Hay una actualización disponible: {latest} (tenés {current}).':
      'Há uma atualização disponível: {latest} (você tem {current}).',
    'Ver actualización': 'Ver atualização',
    "Actualizar ahora": "Atualizar agora",
    "¿Actualizar Deck KNJ a {latest}? El agente se reinicia solo.": "Atualizar o Deck KNJ para {latest}? O agente reinicia sozinho.",
    "Descargando y verificando…": "Baixando e verificando…",
    "No se pudo actualizar. Probá a mano desde la release.": "Não foi possível atualizar. Tente manualmente pela release.",
    "Actualizando… el agente se reinicia solo.": "Atualizando… o agente reinicia sozinho.",
    "Actualizado a {latest}. Recargando…": "Atualizado para {latest}. Recarregando…",
    "La actualización se lanzó; si no vuelve solo, revisá la release.": "A atualização foi lançada; se não voltar sozinho, confira a release.",
    'Descartar': 'Dispensar',
    'Actualización': 'Atualização',
    'Versión instalada: {current} · Última: {latest}': 'Versão instalada: {current} · Última: {latest}',
    'Grilla de la página': 'Grade da página',
    'Preset': 'Predefinição',
    'Personalizada': 'Personalizada',
    'Columnas': 'Colunas',
    'Filas (0 = libres)': 'Linhas (0 = livres)',
    'La grilla se guarda por orientación: cambiá Vertical/Horizontal para ajustar la otra. Los tamaños de widget son libres (ej. 4x2).':
      'A grade é salva por orientação: alterne Vertical/Horizontal para ajustar a outra. Os tamanhos de widget são livres (ex. 4x2).',
    'Ancho': 'Largura',
    'Alto': 'Altura',
    "OBS (obs-websocket)": "OBS (obs-websocket)",
    "Host / IP de OBS": "Host / IP do OBS",
    "Puerto": "Porta",
    "No": "Não",
    "Sí": "Sim",
    "Contraseña de obs-websocket": "Senha do obs-websocket",
    "Borrar la contraseña guardada": "Excluir a senha salva",
    "Guardar OBS": "Salvar OBS",
    "Probar conexión": "Testar conexão",
    "En OBS: Herramientas → Ajustes de obs-websocket → activar el servidor. Ahí ves el puerto (4455 por defecto) y la contraseña en «Mostrar información de conexión». Si OBS corre en esta misma PC, el host es 127.0.0.1.": "No OBS: Ferramentas → Configurações do obs-websocket → ativar o servidor. Lá você vê a porta (4455 por padrão) e a senha em «Mostrar informações de conexão». Se o OBS roda neste mesmo PC, o host é 127.0.0.1.",
    "○ Sin configurar: cargá host, puerto y contraseña y tocá Guardar OBS.": "○ Sem configurar: informe host, porta e senha e toque em Salvar OBS.",
    "Conectado a OBS": "Conectado ao OBS",
    "escena": "cena",
    "Desconectado": "Desconectado",
    "Sin acceso admin: pegá el token admin en «Acceso y teléfono» para configurar OBS.": "Sem acesso admin: cole o token admin em «Acesso e telefone» para configurar o OBS.",
    "Guardada (dejalo vacío para conservarla)": "Salva (deixe vazio para manter)",
    "Sin contraseña": "Sem senha",
    "Conectando con OBS…": "Conectando ao OBS…",
    "Guardado y conectado a OBS": "Salvo e conectado ao OBS",
    "Guardado, pero OBS no respondió": "Salvo, mas o OBS não respondeu",
    "Conexión OK con OBS": "Conexão OK com o OBS",
    "No se pudo conectar con OBS.": "Não foi possível conectar ao OBS.",
    "layout propio": "layout próprio",
    "usa el compartido": "usa o compartilhado",
    "Color": "Cor",
    "¿Borrar este teléfono con su layout y sus datos? Los demás no se tocan.": "Excluir este telefone com seu layout e dados? Os outros não são afetados.",
    "Sin acceso admin: pegá el token admin en «Acceso y teléfono».": "Sem acesso admin: cole o token admin em «Acesso e telefone».",
    "✓ Primer uso completado": "✓ Primeiro uso concluído",
    "Listo, ya funciona": "Pronto, já funciona",
    "archivo(s)": "arquivo(s)",
    "Restaurar": "Restaurar",
    "Todavía no hay backups.": "Ainda não há backups.",
    "¿Restaurar este backup? Antes se crea otro con el estado actual.": "Restaurar este backup? Antes é criado outro com o estado atual.",
    "✓ Backup restaurado.": "✓ Backup restaurado.",
    "No se pudo restaurar": "Não foi possível restaurar",
    "Sin errores registrados.": "Sem erros registrados.",
    "Probando todo…": "Testando tudo…",
    "No se pudo crear el backup": "Não foi possível criar o backup",
    "No se pudo exportar": "Não foi possível exportar",
    "Ese archivo no es un JSON válido.": "Esse arquivo não é um JSON válido.",
    "¿Importar esta configuración en el layout actual? Antes se crea un backup.": "Importar esta configuração no layout atual? Antes é criado um backup.",
    "No se pudo importar": "Não foi possível importar",
    "✓ Configuración importada.": "✓ Configuração importada.",
    "Sin internet": "Sem internet",
    "conectado · reconectando…": "conectado · reconectando…",
    "Primer uso": "Primeiro uso",
    "Plantilla para empezar": "Modelo para começar",
    "Aplicar plantilla": "Aplicar modelo",
    "Probar todo": "Testar tudo",
    "Diagnóstico y backup": "Diagnóstico e backup",
    "Crear backup ahora": "Criar backup agora",
    "Backups locales": "Backups locais",
    "Mi configuración": "Minha configuração",
    "Exportá tu layout y perfil para mudarte de PC o teléfono. No incluye tokens ni claves.": "Exporte seu layout e perfil para mudar de PC ou telefone. Não inclui tokens nem chaves.",
    "Exportar mi configuración": "Exportar minha configuração",
    "Importar": "Importar",
    "Últimos errores": "Últimos erros",
    "Limpiar logs": "Limpar logs",
    "Agente instalado y en marcha": "Agente instalado e em execução",
    "Emparejar tu teléfono con QR": "Parear seu telefone com QR",
    "Elegir una plantilla": "Escolher um modelo",
    "Probar todo y listo": "Testar tudo e pronto",
    "Agente": "Agente",
    "Pairing": "Pareamento",
    "OBS": "OBS",
    "Audio de la PC": "Áudio do PC",
    "Backup local": "Backup local",
    "Errores recientes": "Erros recentes",
    "blue": "azul",
    "violet": "violeta",
    "green": "verde",
    "amber": "âmbar",
    "rose": "rosa",
    "cyan": "ciano",

    "Solo funciona con el agente local en tu PC.": "Só funciona com o agente local no seu PC.",
    "Sin ventana detectada todavía.": "Nenhuma janela detectada ainda.",
    "Ninguno. Poné un manifiesto JSON en data/addons/ (sin código).": "Nenhum. Coloque um manifesto JSON em data/addons/ (sem código).",
    "Página automática por ventana": "Página automática por janela",
    "Cuando la app activa en tu PC coincide, el panel salta a esa página. Una regla por línea: texto = nombre de página.": "Quando o app ativo no seu PC coincide, o painel salta para essa página. Uma regra por linha: texto = nome da página.",
    "Add-ons instalados": "Add-ons instalados",
    // ---- Legibilidad (v0.23.0) ----
    "Esta página está sobrecargada para leerse bien.": "Esta página está sobrecarregada para ler bem.",
    "En el teléfono se muestra en {n} pantallas para no achicar la letra. Podés dividirla en páginas reales:": "No telefone ela aparece em {n} telas para não encolher a letra. Você pode dividi-la em páginas reais:",
    "Dividir en {n} páginas": "Dividir em {n} páginas",
    "Parte anterior": "Parte anterior",
    "Parte siguiente": "Parte seguinte",
    "Este widget se lee mejor en {min} o más grande; ahora está en {cur} y el contenido puede cortarse.": "Este widget lê melhor em {min} ou maior; agora está em {cur} e o conteúdo pode cortar.",
    "Usar tamaño recomendado {min}": "Usar tamanho recomendado {min}",
    // ---- Conexiones desde el panel (v0.22.0) ----
    "desde el panel": "desde o painel",
    "viene del entorno": "vem do ambiente",
    "por defecto": "por padrão",
    "fuente mixta": "fonte mista",
    "{n} proveedor(es)": "{n} provedor(es)",
    "Sin configurar": "Sem configurar",
    "Configurada": "Configurada",
    "Incompleta": "Incompleta",
    "{n} host(s) permitido(s)": "{n} host(s) permitido(s)",
    "Activa": "Ativa",
    "Desactivada": "Desativada",
    "activado": "ativado",
    "desactivado": "desativado",
    "Guardada (vacío = conservar)": "Salva (vazio = manter)",
    "✓ Secreto guardado en el agente": "✓ Segredo salvo no agente",
    "Sin secreto guardado": "Sem segredo salvo",
    "Proveedor {n}": "Provedor {n}",
    "Quitar proveedor": "Remover provedor",
    "ID": "ID",
    "El ID identifica al proveedor y conserva su clave: en uno ya guardado no se cambia.": "O ID identifica o provedor e mantém sua chave: em um já salvo ele não muda.",
    "Nombre visible": "Nome visível",
    "URL base (OpenAI-compatible)": "URL base (compatível com OpenAI)",
    "Modelo": "Modelo",
    "Clave API": "Chave API",
    "Pegá la clave API": "Cole a chave API",
    "Borrar la clave guardada": "Excluir a chave salva",
    "Límite mensual de tokens": "Limite mensal de tokens",
    "Opcional: vacío = sin límite": "Opcional: vazio = sem limite",
    "Límite mensual de pedidos": "Limite mensal de pedidos",
    "Precio entrada / 1M tokens": "Preço entrada / 1M tokens",
    "Opcional, para costo estimado": "Opcional, para custo estimado",
    "Precio salida / 1M tokens": "Preço saída / 1M tokens",
    "Moneda": "Moeda",
    "Sin proveedores todavía: agregá el primero.": "Sem provedores ainda: adicione o primeiro.",
    "Agregar proveedor": "Adicionar provedor",
    "Pedidos de chat por minuto": "Pedidos de chat por minuto",
    "Sacá la clave en la consola de tu proveedor (sección API keys). La URL base y el modelo tienen que ser los exactos de ese proveedor. La clave se guarda solo en el agente y nunca se vuelve a mostrar.": "Pegue a chave no console do seu provedor (seção API keys). A URL base e o modelo precisam ser os exatos desse provedor. A chave é salva só no agente e nunca é mostrada de novo.",
    "URL de Home Assistant": "URL do Home Assistant",
    "Token de larga duración": "Token de longa duração",
    "Borrar el token guardado": "Excluir o token salvo",
    "Pegá el token": "Cole o token",
    "En Home Assistant: tu perfil → Seguridad → Tokens de larga duración → Crear token. Pegalo acá; no se vuelve a mostrar.": "No Home Assistant: seu perfil → Segurança → Tokens de longa duração → Criar token. Cole aqui; ele não é mostrado de novo.",
    "URL del broker": "URL do broker",
    "Usuario": "Usuário",
    "Contraseña": "Senha",
    "Contraseña del broker (si la pide)": "Senha do broker (se ele pedir)",
    "Topics (uno por línea)": "Tópicos (um por linha)",
    "Usá los datos de tu broker (ej. Mosquitto o el add-on de Home Assistant): mqtt://host:1883 o mqtts://host:8883. Usuario y contraseña son los del broker, si los pide.": "Use os dados do seu broker (ex. Mosquitto ou o add-on do Home Assistant): mqtt://host:1883 ou mqtts://host:8883. Usuário e senha são os do broker, se ele pedir.",
    "Token del bot": "Token do bot",
    "Canal por defecto": "Canal padrão",
    "Creá o abrí tu app en api.slack.com/apps → OAuth & Permissions y copiá el Bot User OAuth Token (xoxb-…). Invitá el bot al canal que pongas acá.": "Crie ou abra seu app em api.slack.com/apps → OAuth & Permissions e copie o Bot User OAuth Token (xoxb-…). Convide o bot para o canal que você colocar aqui.",
    "URL del JSON de estado": "URL do JSON de estado",
    "Token Bearer (si lo pide)": "Token Bearer (se ele pedir)",
    "Solo si el endpoint pide token": "Só se o endpoint pedir token",
    "Apuntá a tu JSON de estado KNJ (CRM/bots). El token es el Bearer que exige ese endpoint; si no pide token, dejalo vacío.": "Aponte para seu JSON de estado KNJ (CRM/bots). O token é o Bearer que esse endpoint exige; se não pedir token, deixe vazio.",
    "Hosts permitidos (uno por línea)": "Hosts permitidos (um por linha)",
    "Solo host o host:puerto, sin ruta. Las reglas solo pueden hacer POST a estos hosts.": "Só host ou host:porta, sem caminho. As regras só podem fazer POST para estes hosts.",
    "Buscar actualizaciones": "Buscar atualizações",
    "Actualizar automáticamente la app de PC": "Atualizar automaticamente o app do PC",
    "Automática": "Automática",
    "Solo avisa": "Só avisa",
    "Con la automática prendida, el agente descarga la release nueva, verifica su checksum, la instala en silencio y se reinicia solo: no tenés que tocar nada. Apagada, solo avisa con el banner y el botón «Actualizar ahora». En servidor/Coolify la actualización se hace por deploy.": "Com a automática ligada, o agente baixa a release nova, verifica o checksum, instala em silêncio e reinicia sozinho: você não precisa tocar em nada. Desligada, só avisa com o banner e o botão «Atualizar agora». Em servidor/Coolify a atualização é feita por deploy.",
    "La app Android no se actualiza en silencio: Android pide tu confirmación para instalar el APK nuevo.": "O app Android não se atualiza em silêncio: o Android pede sua confirmação para instalar o APK novo.",
    "Última actualización: v{to} ({at})": "Última atualização: v{to} ({at})",
    "Último intento de actualización falló: {error}": "A última tentativa de atualização falhou: {error}",
    "Error automático: {error} · intentos {n}/{max}": "Erro automático: {error} · tentativas {n}/{max}",
    "Actualizando sola a {latest}… el agente se reinicia y esta pantalla recarga.": "Atualizando sozinho para {latest}… o agente reinicia e esta tela recarrega.",
    "Cada cuántas horas": "A cada quantas horas",
    "El agente busca releases nuevas de Deck KNJ. En servidor/Coolify la actualización se hace por deploy.": "O agente busca releases novas do Deck KNJ. Em servidor/Coolify a atualização é feita por deploy.",
    "Modo demo": "Modo demo",
    "Descubrimiento mDNS": "Descoberta mDNS",
    "Carpetas de sesiones": "Pastas de sessões",
    "Vacío = carpeta por defecto": "Vazio = pasta padrão",
    "Demo muestra datos de ejemplo y bloquea acciones reales. mDNS anuncia el agente en tu red local. Las carpetas son donde cada herramienta guarda sus sesiones; vacío = carpeta por defecto.": "Demo mostra dados de exemplo e bloqueia ações reais. mDNS anuncia o agente na sua rede local. As pastas são onde cada ferramenta guarda suas sessões; vazio = pasta padrão.",
    "No se pudieron cargar las conexiones.": "Não foi possível carregar as conexões.",
    "Reintentar": "Tentar de novo",
    "Cambios sin guardar": "Alterações sem salvar",
    "El entorno manda sobre {fields}: lo que guardes en el panel se aplicará cuando quites esa variable.": "O ambiente manda sobre {fields}: o que você salvar no painel vale quando remover essa variável.",
    "El entorno manda en esta conexión: lo que guardes en el panel se aplicará cuando quites la variable.": "O ambiente manda nesta conexão: o que você salvar no painel vale quando remover a variável.",
    "Probar": "Testar",
    "Borrar configuración": "Excluir configuração",
    "Sin acceso admin: pegá el token admin en «Teléfono y acceso» y volvé a esta sección.": "Sem acesso admin: cole o token admin em «Telefone e acesso» e volte a esta seção.",
    "Ir a Teléfono y acceso": "Ir para Telefone e acesso",
    "Modo público/servidor: esta configuración exige token admin. Los secretos quedan en el agente, no en el navegador.": "Modo público/servidor: esta configuração exige token admin. Os segredos ficam no agente, não no navegador.",
    "Los secretos se guardan solo en el agente y nunca se muestran. Dejá el campo vacío para conservar el guardado.": "Os segredos são salvos só no agente e nunca são mostrados. Deixe o campo vazio para manter o salvo.",
    "Puede hacer falta reiniciar el agente para aplicar este cambio.": "Pode ser preciso reiniciar o agente para aplicar esta alteração.",
    "Estado KNJ": "Estado KNJ",
    "Webhooks salientes": "Webhooks de saída",
    "Actualización automática": "Atualização automática",
    "Sistema": "Sistema",
    "Home Assistant, MQTT y webhooks se configuran en el paso Conexiones.": "Home Assistant, MQTT e webhooks são configurados no passo Conexões.",
    "Configurar conexiones": "Configurar conexões",
    "sin configurar: cargalo en Conexiones": "não configurado: configure em Conexões",
    "ningún host permitido todavía: cargalos en Conexiones": "nenhum host permitido ainda: configure em Conexões",
    "Guardando…": "Salvando…",
    "Probando…": "Testando…",
    "Borrando…": "Excluindo…",
    "✓ Guardado": "✓ Salvo",
    "✓ Conexión OK": "✓ Conexão OK",
    "✓ Configuración borrada": "✓ Configuração excluída",
    "¿Borrar la configuración de {name} guardada en el panel? Si viene del entorno, seguirá activa hasta quitar la variable.": "Excluir a configuração de {name} salva no painel? Se vem do ambiente, continua ativa até remover a variável.",
    "¿Quitar el proveedor «{name}»? Se borra al tocar Guardar.": "Remover o provedor «{name}»? Ele é excluído ao tocar em Salvar.",
    "Lectura + descarga + control": "Leitura + download + controle",
    "lectura + control": "leitura + controle",
    "Finalizar proceso": "Finalizar processo",
    "Finalizar": "Finalizar",
    "¿Finalizar": "Finalizar",
    "También finalizar sus procesos hijos (árbol completo)": "Também finalizar os processos filhos (árvore completa)",
    "Forzar (si no, se le pide que se cierre)": "Forçar (senão, pede-se que feche)",
    "Proceso finalizado.": "Processo finalizado.",
    "Abrir programa": "Abrir programa",
    "¿Abrir": "Abrir",
    "en la PC?": "no PC?",
    "Abrir en la PC": "Abrir no PC",
    "Abriendo en la PC…": "Abrindo no PC…",
    "Desinstalar programa": "Desinstalar programa",
    "Desinstalar": "Desinstalar",
    "Vas a desinstalar": "Você vai desinstalar",
    "Se abrirá el desinstalador en la PC; esta acción no se puede deshacer desde Deck KNJ.": "O desinstalador abrirá no PC; esta ação não pode ser desfeita pelo Deck KNJ.",
    "Desinstalación silenciosa (sin ventana del desinstalador)": "Desinstalação silenciosa (sem janela do desinstalador)",
    "Escribí el nombre exacto para confirmar:": "Digite o nome exato para confirmar:",
    "Desinstalando…": "Desinstalando…",
    "con la aplicación predeterminada de la PC?": "com o aplicativo padrão do PC?",
    "Abrir esta carpeta en la PC": "Abrir esta pasta no PC",
    "Buscar programa…": "Buscar programa…",
    "Buscar programa": "Buscar programa",
    "protegido": "protegido",
    "Acción": "Ação",
    "Esperando la primera muestra…": "Aguardando a primeira amostra…",
    "Juntando muestras…": "Coletando amostras…",
    "Sin GPU legible en esta PC": "Sem GPU legível neste PC",
    "Encendida hace": "Ligado há",
    "Este teléfono no tiene permiso de control: solo puede ver la lista. El dueño lo activa en el editor → Permisos de la PC → «Lectura + descarga + control».": "Este telefone não tem permissão de controle: só pode ver a lista. O dono ativa no editor → Permissões do PC → «Leitura + download + controle».",
    "Este teléfono no tiene permiso de control de la PC. El dueño lo activa en el editor → Permisos de la PC.": "Este telefone não tem permissão de controle do PC. O dono ativa no editor → Permissões do PC.",
    "Cada dispositivo pareado tiene su propio nivel para esta PC. Lectura y descarga son permisos aparte; «Lectura + descarga + control» suma finalizar procesos, abrir y desinstalar programas (siempre con confirmación en el teléfono, desinstalar con nombre exacto). Nadie puede borrar ni editar archivos desde el explorador.": "Cada dispositivo pareado tem seu próprio nível para este PC. Leitura e download são permissões separadas; «Leitura + download + controle» soma finalizar processos, abrir e desinstalar programas (sempre com confirmação no telefone, desinstalar com nome exato). Ninguém pode excluir nem editar arquivos pelo explorador.",
    "Dueño: lectura, descarga y control totales": "Dono: leitura, download e controle totais",
    "pérdida": "perda",
    "Tu agente es v{version} y no soporta control: actualizalo.": "Seu agente é v{version} e não suporta controle: atualize-o.",
    "Tu agente no soporta control: actualizalo.": "Seu agente não suporta controle: atualize-o.",
    "El editor ya es nuevo, pero el proceso del agente que corre en la PC es anterior (quedó en memoria tras actualizar los archivos). Hasta actualizarlo o reiniciarlo, el nivel +Control queda deshabilitado; lectura y descarga siguen funcionando.": "O editor já é novo, mas o processo do agente que roda no PC é anterior (ficou na memória após atualizar os arquivos). Até atualizá-lo ou reiniciá-lo, o nível +Controle fica desabilitado; leitura e download continuam funcionando.",
    "Descargar la última versión": "Baixar a última versão",
    "Si ya actualizaste, cerrá Deck KNJ desde la bandeja (Salir) y volvé a abrirlo: al arrancar toma la versión nueva.": "Se você já atualizou, feche o Deck KNJ pela bandeja (Sair) e abra de novo: ao iniciar ele pega a versão nova.",
    "¿Actualizar Deck KNJ ahora? El agente se reinicia solo.": "Atualizar o Deck KNJ agora? O agente reinicia sozinho.",
  },
  en: {
    // ---- Panel / pairing ----
    'Sin conexión': 'Offline',
    'conectado': 'connected',
    'Widget desconocido': 'Unknown widget',
    'Emparejado, pero no pude cargar el panel: {error}. Tocá Emparejar de nuevo o recargá.':
      'Paired, but the panel could not load: {error}. Tap Pair again or reload.',
    'error desconocido': 'unknown error',
    'Aviso de una regla': 'Rule notification',
    '✓ Panel actualizado': '✓ Panel updated',
    'El token ya no es válido. Emparejá de nuevo.': 'The token is no longer valid. Pair again.',
    'Teléfono': 'Phone',
    'Ingresá el código.': 'Enter the code.',
    'Emparejando…': 'Pairing…',
    'Emparejar': 'Pair',
    'No se pudo emparejar': 'Could not pair',
    'Código del QR cargado. Emparejando…': 'QR code loaded. Pairing…',
    'Ingresá el código de 6 dígitos.': 'Enter the 6-digit code.',
    'Código de pairing': 'Pairing code',
    'Nombre del teléfono': 'Phone name',
    'El código está en el editor o en los logs de Coolify. Después instalá la app desde el menú del navegador.':
      'The code is in the editor or in the Coolify logs. Then install the app from the browser menu.',
    'Recargar panel': 'Reload panel',
    'Recargar': 'Reload',
    'Pantalla completa': 'Fullscreen',
    'Páginas': 'Pages',
    'Idioma': 'Language',
    // ---- Editor: structure ----
    'Editor': 'Editor',
    'Cargando…': 'Loading…',
    'Guardar': 'Save',
    'Layout por teléfono': 'Layout per phone',
    '+ Página vacía': '+ Empty page',
    'Plantillas': 'Templates',
    'Acceso y teléfono': 'Access and phone',
    'Token admin': 'Admin token',
    'Solo si entrás desde otro equipo': 'Only if you connect from another device',
    'Usar': 'Use',
    'Generar código nuevo': 'Generate new code',
    'Teléfonos emparejados': 'Paired phones',
    'Acciones permitidas': 'Allowed actions',
    'Se definen en': 'Defined in',
    ', nunca desde el panel.': ', never from the panel.',
    'IA: proveedores y claves': 'AI: providers and keys',
    'Automatización y casa': 'Automation and home',
    'Reglas': 'Rules',
    'Nueva regla': 'New rule',
    'Historial': 'History',
    'Nombre de la página': 'Page name',
    'Borrar página': 'Delete page',
    'Orientación de la vista previa': 'Preview orientation',
    'Vertical': 'Portrait',
    'Horizontal': 'Landscape',
    'Arrastrá para ordenar. Tocá un módulo y eliminalo con el botón rojo o la tecla Supr. Todo se guarda solo y el panel se actualiza sin refresh.':
      'Drag to reorder. Tap a module and delete it with the red button or the Delete key. Everything saves automatically and the panel updates without a refresh.',
    'Agregar widget': 'Add widget',
    'Widget seleccionado': 'Selected widget',
    'Ninguno. Tocá uno en la vista previa.': 'None. Tap one in the preview.',
    'Apariencia': 'Appearance',
    // ---- Editor: state / saving ----
    'Guardando…': 'Saving…',
    'Sin plantillas para esa búsqueda.': 'No templates for that search.',
    '✓ Guardado · el panel se actualiza solo': '✓ Saved · the panel updates itself',
    'No se pudo guardar': 'Could not save',
    'Sin acceso: abrí «Acceso y teléfono» y pegá el token admin.':
      'No access: open “Access and phone” and paste the admin token.',
    'Arrastrar para ordenar': 'Drag to reorder',
    'Arrastrar página': 'Drag page',
    '{n} widgets': '{n} widgets',
    'Ya existe una página «{name}».\nAceptar: reemplazarla por la plantilla.\nCancelar: agregarla como copia.':
      'A page named “{name}” already exists.\nOK: replace it with the template.\nCancel: add it as a copy.',
    '{name} (copia)': '{name} (copy)',
    'Sin acciones todavía.': 'No actions yet.',
    'Buscar entre {n} widgets…': 'Search {n} widgets…',
    'Buscar widgets': 'Search widgets',
    'Ningún widget coincide con la búsqueda.': 'No widget matches your search.',
    'Tocá para editar': 'Tap to edit',
    'Eliminar módulo (Supr)': 'Delete module (Delete)',
    'Eliminar módulo': 'Delete module',
    'Arrastrar widget': 'Drag widget',
    'Página vacía': 'Empty page',
    'Agregá módulos desde la paleta de la derecha y ordenalos arrastrando.':
      'Add modules from the palette on the right and drag them into order.',
    'Vista previa: no ejecuta': 'Preview: does not run actions',
    'posición {i} de {n}': 'position {i} of {n}',
    'Tamaño': 'Size',
    '— elegir —': '— choose —',
    '— elegir (descubrí entidades en Automatización y casa) —':
      '— choose (discover entities in Automation and home) —',
    '— elegir regla —': '— choose a rule —',
    'Principal': 'Main',
    '{name} (sin clave)': '{name} (no key)',
    '↑ Antes': '↑ Earlier',
    '↓ Después': '↓ Later',
    'Esta PC': 'This PC',
    'Pública': 'Public',
    'Red': 'Network',
    'Red local': 'Local network',
    'Escaneá con la cámara del teléfono o desde la app Deck KNJ.':
      'Scan with the phone camera or from the Deck KNJ app.',
    'Código para emparejar (un solo uso):': 'Pairing code (single use):',
    'Descubrimiento mDNS activo:': 'mDNS discovery active:',
    'USB: revisando adb…': 'USB: checking adb…',
    'desde {date}': 'since {date}',
    'Revocar': 'Revoke',
    'Ningún teléfono emparejado todavía.': 'No paired phones yet.',
    'Tiene que quedar al menos una página.': 'At least one page must remain.',
    '¿Borrar la página «{name}» con sus {n} módulos?':
      'Delete the page “{name}” with its {n} modules?',
    'Página «{name}» eliminada.': 'Page “{name}” deleted.',
    'Nueva página': 'New page',
    'USB/adb: solo en el agente local de tu PC.': 'USB/adb: only on the local agent on your PC.',
    'USB: adb no está instalado en esta PC. Instalá Android platform-tools para conectar por cable sin Wi-Fi.':
      'USB: adb is not installed on this PC. Install Android platform-tools to connect by cable without Wi-Fi.',
    'USB: {n} teléfono(s) listo(s).': 'USB: {n} phone(s) ready.',
    'Activar USB (adb reverse)': 'Enable USB (adb reverse)',
    'USB: adb está, pero ningún teléfono listo. Conectá el cable, activá depuración USB y aceptá la huella.':
      'USB: adb is present, but no phone is ready. Connect the cable, enable USB debugging and accept the fingerprint.',
    'Activando…': 'Enabling…',
    '✓ USB activo: en el teléfono abrí {url} (o la app Deck KNJ con esa URL).':
      '✓ USB active: on the phone open {url} (or the Deck KNJ app with that URL).',
    'No se pudo': 'It could not be done',
    'Sin acceso admin: pegá el token admin en «Acceso y teléfono» para ver la configuración de IA.':
      'No admin access: paste the admin token in “Access and phone” to see the AI configuration.',
    'sin cargar': 'not set',
    'modelo {model}': 'model {model}',
    '✓ clave cargada en el agente': '✓ key loaded on the agent',
    '✗ sin clave configurada': '✗ no key configured',
    'Sin proveedores todavía: cargá las variables de abajo en Coolify o en el entorno del agente y redeployá/reiniciá.':
      'No providers yet: set the variables below in Coolify or in the agent environment and redeploy/restart.',
    'La clave vive solo en el agente: nunca en el panel ni en GitHub.':
      'The key lives only on the agent: never on the panel or on GitHub.',
    'Deshacer': 'Undo',
    '«{name}» puede tener datos tuyos (notas/tareas). ¿Eliminar el módulo?':
      '“{name}” may contain your data (notes/tasks). Delete the module?',
    'Módulo «{name}» eliminado.': 'Module “{name}” deleted.',
    // ---- Automation ----
    'Horario (cron)': 'Schedule (cron)',
    'Webhook entrante': 'Incoming webhook',
    'Umbral de stat': 'Stat threshold',
    'Cuota IA': 'AI quota',
    'Sitio caído': 'Site down',
    'Acción permitida': 'Allowed action',
    'Webhook saliente': 'Outgoing webhook',
    'Notificar al panel': 'Notify the panel',
    'Cambiar página': 'Switch page',
    'Publicar MQTT': 'Publish MQTT',
    'Registrar evento': 'Log event',
    'webhook con secreto': 'webhook with secret',
    'cuota IA ≥ {n}%': 'AI quota ≥ {n}%',
    'sitio caído {url}': 'site down {url}',
    'acción {id}': 'action {id}',
    'notificar «{message}»': 'notify “{message}”',
    'página {page}': 'page {page}',
    'registrar evento': 'log event',
    'requiere aprobación': 'requires approval',
    'Sin acceso admin: pegá el token admin en «Acceso y teléfono» para gestionar reglas, MQTT y Home Assistant.':
      'No admin access: paste the admin token in “Access and phone” to manage rules, MQTT and Home Assistant.',
    '● conectado': '● connected',
    '○ sin conexión': '○ offline',
    '{state} a {host}:{port} · {n} topics': '{state} to {host}:{port} · {n} topics',
    'sin configurar (DECK_MQTT_URL / DECK_MQTT_TOPICS)':
      'not configured (DECK_MQTT_URL / DECK_MQTT_TOPICS)',
    'configurado ({host})': 'configured ({host})',
    'sin configurar (DECK_HA_URL / DECK_HA_TOKEN)':
      'not configured (DECK_HA_URL / DECK_HA_TOKEN)',
    'Webhooks salientes:': 'Outgoing webhooks:',
    'hosts permitidos: {hosts}': 'allowed hosts: {hosts}',
    'ningún host permitido todavía (DECK_WEBHOOK_HOSTS)':
      'no allowed hosts yet (DECK_WEBHOOK_HOSTS)',
    'Variables del agente': 'Agent variables',
    'Descubrir entidades HA': 'Discover HA entities',
    'Buscando…': 'Searching…',
    'Sin datos': 'No data',
    '{n} entidades ({usable} usables en widgets).': '{n} entities ({usable} usable in widgets).',
    'Ya podés elegirlas en los ajustes de cada widget HA.':
      'You can now pick them in each HA widget’s settings.',
    'Todavía no se disparó ninguna regla.': 'No rule has fired yet.',
    'Sin reglas todavía. Creá la primera abajo.': 'No rules yet. Create the first one below.',
    'activa': 'active',
    'pausada': 'paused',
    '▶ Probar': '▶ Test',
    'Pausar': 'Pause',
    'Activar': 'Enable',
    'Borrar': 'Delete',
    'Quedó esperando aprobación en el panel.': 'It is waiting for approval on the panel.',
    'Ejecutada': 'Ran',
    '¿Borrar esta regla?': 'Delete this rule?',
    'Nombre': 'Name',
    'Ej. Avisar CPU alta': 'E.g. Warn on high CPU',
    'Disparador': 'Trigger',
    'Cron (min hora día mes día-semana)': 'Cron (min hour day month weekday)',
    'Métrica': 'Metric',
    'Condición': 'Condition',
    'Umbral de cuota': 'Quota threshold',
    'URL a vigilar': 'URL to watch',
    'El agente genera el secreto; se muestra en la regla creada.':
      'The agent generates the secret; it is shown on the created rule.',
    'Acción': 'Action',
    'Sin acciones en config.json': 'No actions in config.json',
    'pide confirmación': 'asks for confirmation',
    'solo agente local': 'local agent only',
    'Control de PC (solo agente local)': 'PC control (local agent only)',
    'Personalizadas': 'Custom',
    'Sin acciones disponibles': 'No actions available',
    'URL destino (host permitido)': 'Destination URL (allowed host)',
    'Mensaje': 'Message',
    'Aviso para el panel': 'Panel notification',
    'Página': 'Page',
    'Entidad': 'Entity',
    'Servicio': 'Service',
    'Texto del evento': 'Event text',
    'Evento registrado': 'Event logged',
    'Requiere aprobación en el panel antes de ejecutar':
      'Requires approval on the panel before running',
    'Crear regla': 'Create rule',
    'Regla sin nombre': 'Unnamed rule',
    'No se pudo crear': 'Could not create it',
    // ---- Layout per phone ----
    'Compartido (todos los teléfonos)': 'Shared (all phones)',
    '{name} (layout propio)': '{name} (own layout)',
    '{name} (usa el compartido)': '{name} (uses shared)',
    'Editando el layout compartido: se aplica a los teléfonos sin layout propio.':
      'Editing the shared layout: it applies to phones without their own layout.',
    'Editando el layout de {name}: solo afecta a ese teléfono.':
      'Editing {name}’s layout: it only affects that phone.',
    'Este teléfono todavía usa el layout compartido; al guardar, se crea su layout propio.':
      'This phone still uses the shared layout; saving creates its own layout.',
    'Usar compartido / borrar layout propio': 'Use shared / delete own layout',
    '¿Borrar el layout propio de {name} y volver al compartido?':
      'Delete {name}’s own layout and go back to the shared one?',
    'Layout propio borrado. Ahora editás el compartido.':
      'Own layout deleted. You are now editing the shared one.',
    'No se pudo cargar el layout.': 'Could not load the layout.',
    'No se pudo borrar el layout propio.': 'Could not delete the own layout.',
    // ---- Appearance ----
    'Global': 'Global',
    'De este teléfono': 'This phone',
    'Página actual': 'Current page',
    'Apariencia del widget': 'Widget appearance',
    'Heredar': 'Inherit',
    'Color de acento': 'Accent color',
    'Radio': 'Corner radius',
    'Densidad': 'Density',
    'Tamaño de fuente': 'Font size',
    'Superficie': 'Surface',
    'Azul': 'Blue',
    'Violeta': 'Violet',
    'Verde': 'Green',
    'Ámbar': 'Amber',
    'Rosa': 'Rose',
    'Cian': 'Cyan',
    'Recto': 'Sharp',
    'Suave': 'Soft',
    'Redondeado': 'Round',
    'Compacta': 'Compact',
    'Normal': 'Normal',
    'Amplia': 'Roomy',
    'Pequeña': 'Small',
    'Grande': 'Large',
    'Sólida': 'Solid',
    'Vidrio': 'Glass',
    'Contorno': 'Outline',
    'Degradado': 'Gradient',
    // ---- Smart Stack ----
    'Intervalo (segundos)': 'Interval (seconds)',
    'Widgets de la pila': 'Stack widgets',
    'La pila rota entre estos widgets en el panel.':
      'The stack rotates through these widgets on the panel.',
    'Sin widgets todavía: agregá el primero.': 'No widgets yet: add the first one.',
    '— elegir widget —': '— choose a widget —',
    'Agregar': 'Add',
    'Quitar': 'Remove',
    'Subir': 'Move up',
    'Bajar': 'Move down',
    // ---- Update ----
    'Hay una actualización disponible: {latest} (tenés {current}).':
      'An update is available: {latest} (you have {current}).',
    'Ver actualización': 'View update',
    "Actualizar ahora": "Update now",
    "¿Actualizar Deck KNJ a {latest}? El agente se reinicia solo.": "Update Deck KNJ to {latest}? The agent restarts by itself.",
    "Descargando y verificando…": "Downloading and verifying…",
    "No se pudo actualizar. Probá a mano desde la release.": "Could not update. Try manually from the release.",
    "Actualizando… el agente se reinicia solo.": "Updating… the agent restarts by itself.",
    "Actualizado a {latest}. Recargando…": "Updated to {latest}. Reloading…",
    "La actualización se lanzó; si no vuelve solo, revisá la release.": "The update was launched; if it does not come back, check the release.",
    'Descartar': 'Dismiss',
    'Actualización': 'Update',
    'Versión instalada: {current} · Última: {latest}': 'Installed version: {current} · Latest: {latest}',
    'Grilla de la página': 'Page grid',
    'Preset': 'Preset',
    'Personalizada': 'Custom',
    'Columnas': 'Columns',
    'Filas (0 = libres)': 'Rows (0 = free)',
    'La grilla se guarda por orientación: cambiá Vertical/Horizontal para ajustar la otra. Los tamaños de widget son libres (ej. 4x2).':
      'The grid is saved per orientation: switch Portrait/Landscape to adjust the other. Widget sizes are free-form (e.g. 4x2).',
    'Ancho': 'Width',
    'Alto': 'Height',
    "OBS (obs-websocket)": "OBS (obs-websocket)",
    "Host / IP de OBS": "OBS host / IP",
    "Puerto": "Port",
    "No": "No",
    "Sí": "Yes",
    "Contraseña de obs-websocket": "obs-websocket password",
    "Borrar la contraseña guardada": "Delete the saved password",
    "Guardar OBS": "Save OBS",
    "Probar conexión": "Test connection",
    "En OBS: Herramientas → Ajustes de obs-websocket → activar el servidor. Ahí ves el puerto (4455 por defecto) y la contraseña en «Mostrar información de conexión». Si OBS corre en esta misma PC, el host es 127.0.0.1.": "In OBS: Tools → obs-websocket Settings → enable the server. There you can see the port (4455 by default) and the password under “Show Connect Info”. If OBS runs on this same PC, the host is 127.0.0.1.",
    "○ Sin configurar: cargá host, puerto y contraseña y tocá Guardar OBS.": "○ Not configured: enter host, port and password, then tap Save OBS.",
    "Conectado a OBS": "Connected to OBS",
    "escena": "scene",
    "Desconectado": "Disconnected",
    "Sin acceso admin: pegá el token admin en «Acceso y teléfono» para configurar OBS.": "No admin access: paste the admin token under “Access and phone” to configure OBS.",
    "Guardada (dejalo vacío para conservarla)": "Saved (leave blank to keep it)",
    "Sin contraseña": "No password",
    "Conectando con OBS…": "Connecting to OBS…",
    "Guardado y conectado a OBS": "Saved and connected to OBS",
    "Guardado, pero OBS no respondió": "Saved, but OBS did not respond",
    "Conexión OK con OBS": "Connection to OBS OK",
    "No se pudo conectar con OBS.": "Could not connect to OBS.",
    "layout propio": "own layout",
    "usa el compartido": "uses shared",
    "Color": "Color",
    "¿Borrar este teléfono con su layout y sus datos? Los demás no se tocan.": "Delete this phone with its layout and data? The others are untouched.",
    "Sin acceso admin: pegá el token admin en «Acceso y teléfono».": "No admin access: paste the admin token in “Access and phone”.",
    "✓ Primer uso completado": "✓ First run completed",
    "Listo, ya funciona": "Done, it works",
    "archivo(s)": "file(s)",
    "Restaurar": "Restore",
    "Todavía no hay backups.": "No backups yet.",
    "¿Restaurar este backup? Antes se crea otro con el estado actual.": "Restore this backup? A new one with the current state is created first.",
    "✓ Backup restaurado.": "✓ Backup restored.",
    "No se pudo restaurar": "Could not restore",
    "Sin errores registrados.": "No errors recorded.",
    "Probando todo…": "Testing everything…",
    "No se pudo crear el backup": "Could not create the backup",
    "No se pudo exportar": "Could not export",
    "Ese archivo no es un JSON válido.": "That file is not valid JSON.",
    "¿Importar esta configuración en el layout actual? Antes se crea un backup.": "Import this configuration into the current layout? A backup is created first.",
    "No se pudo importar": "Could not import",
    "✓ Configuración importada.": "✓ Configuration imported.",
    "Sin internet": "No internet",
    "conectado · reconectando…": "connected · reconnecting…",
    "Primer uso": "First run",
    "Plantilla para empezar": "Starter template",
    "Aplicar plantilla": "Apply template",
    "Probar todo": "Test everything",
    "Diagnóstico y backup": "Diagnostics and backup",
    "Crear backup ahora": "Create backup now",
    "Backups locales": "Local backups",
    "Mi configuración": "My configuration",
    "Exportá tu layout y perfil para mudarte de PC o teléfono. No incluye tokens ni claves.": "Export your layout and profile to move to another PC or phone. It includes no tokens or keys.",
    "Exportar mi configuración": "Export my configuration",
    "Importar": "Import",
    "Últimos errores": "Latest errors",
    "Limpiar logs": "Clear logs",
    "Agente instalado y en marcha": "Agent installed and running",
    "Emparejar tu teléfono con QR": "Pair your phone with QR",
    "Elegir una plantilla": "Choose a template",
    "Probar todo y listo": "Test everything and done",
    "Agente": "Agent",
    "Pairing": "Pairing",
    "OBS": "OBS",
    "Audio de la PC": "PC audio",
    "Backup local": "Local backup",
    "Errores recientes": "Recent errors",
    "blue": "blue",
    "violet": "violet",
    "green": "green",
    "amber": "amber",
    "rose": "rose",
    "cyan": "cyan",

    "Solo funciona con el agente local en tu PC.": "Only works with the local agent on your PC.",
    "Sin ventana detectada todavía.": "No window detected yet.",
    "Ninguno. Poné un manifiesto JSON en data/addons/ (sin código).": "None. Put a JSON manifest in data/addons/ (no code).",
    "Página automática por ventana": "Automatic page by window",
    "Cuando la app activa en tu PC coincide, el panel salta a esa página. Una regla por línea: texto = nombre de página.": "When the active app on your PC matches, the panel jumps to that page. One rule per line: text = page name.",
    "Add-ons instalados": "Installed add-ons",
    // ---- Legibilidad (v0.23.0) ----
    "Esta página está sobrecargada para leerse bien.": "This page is too crowded to read well.",
    "En el teléfono se muestra en {n} pantallas para no achicar la letra. Podés dividirla en páginas reales:": "On the phone it shows across {n} screens so text stays readable. You can split it into real pages:",
    "Dividir en {n} páginas": "Split into {n} pages",
    "Parte anterior": "Previous part",
    "Parte siguiente": "Next part",
    "Este widget se lee mejor en {min} o más grande; ahora está en {cur} y el contenido puede cortarse.": "This widget reads better at {min} or larger; it is now {cur} and content may be cut off.",
    "Usar tamaño recomendado {min}": "Use recommended size {min}",
    // ---- Conexiones desde el panel (v0.22.0) ----
    "desde el panel": "from the panel",
    "viene del entorno": "from the environment",
    "por defecto": "default",
    "fuente mixta": "mixed source",
    "{n} proveedor(es)": "{n} provider(s)",
    "Sin configurar": "Not configured",
    "Configurada": "Configured",
    "Incompleta": "Incomplete",
    "{n} host(s) permitido(s)": "{n} allowed host(s)",
    "Activa": "Active",
    "Desactivada": "Disabled",
    "activado": "on",
    "desactivado": "off",
    "Guardada (vacío = conservar)": "Saved (blank = keep)",
    "✓ Secreto guardado en el agente": "✓ Secret saved on the agent",
    "Sin secreto guardado": "No secret saved",
    "Proveedor {n}": "Provider {n}",
    "Quitar proveedor": "Remove provider",
    "ID": "ID",
    "El ID identifica al proveedor y conserva su clave: en uno ya guardado no se cambia.": "The ID identifies the provider and keeps its key: it cannot change on a saved one.",
    "Nombre visible": "Display name",
    "URL base (OpenAI-compatible)": "Base URL (OpenAI-compatible)",
    "Modelo": "Model",
    "Clave API": "API key",
    "Pegá la clave API": "Paste the API key",
    "Borrar la clave guardada": "Delete the saved key",
    "Límite mensual de tokens": "Monthly token limit",
    "Opcional: vacío = sin límite": "Optional: blank = no limit",
    "Límite mensual de pedidos": "Monthly request limit",
    "Precio entrada / 1M tokens": "Input price / 1M tokens",
    "Opcional, para costo estimado": "Optional, for estimated cost",
    "Precio salida / 1M tokens": "Output price / 1M tokens",
    "Moneda": "Currency",
    "Sin proveedores todavía: agregá el primero.": "No providers yet: add the first one.",
    "Agregar proveedor": "Add provider",
    "Pedidos de chat por minuto": "Chat requests per minute",
    "Sacá la clave en la consola de tu proveedor (sección API keys). La URL base y el modelo tienen que ser los exactos de ese proveedor. La clave se guarda solo en el agente y nunca se vuelve a mostrar.": "Get the key from your provider console (API keys section). The base URL and model must be that provider’s exact ones. The key is saved only on the agent and is never shown again.",
    "URL de Home Assistant": "Home Assistant URL",
    "Token de larga duración": "Long-lived token",
    "Borrar el token guardado": "Delete the saved token",
    "Pegá el token": "Paste the token",
    "En Home Assistant: tu perfil → Seguridad → Tokens de larga duración → Crear token. Pegalo acá; no se vuelve a mostrar.": "In Home Assistant: your profile → Security → Long-lived access tokens → Create token. Paste it here; it is never shown again.",
    "URL del broker": "Broker URL",
    "Usuario": "Username",
    "Contraseña": "Password",
    "Contraseña del broker (si la pide)": "Broker password (if it asks for one)",
    "Topics (uno por línea)": "Topics (one per line)",
    "Usá los datos de tu broker (ej. Mosquitto o el add-on de Home Assistant): mqtt://host:1883 o mqtts://host:8883. Usuario y contraseña son los del broker, si los pide.": "Use your broker details (e.g. Mosquitto or the Home Assistant add-on): mqtt://host:1883 or mqtts://host:8883. Username and password are the broker’s, if it asks for them.",
    "Token del bot": "Bot token",
    "Canal por defecto": "Default channel",
    "Creá o abrí tu app en api.slack.com/apps → OAuth & Permissions y copiá el Bot User OAuth Token (xoxb-…). Invitá el bot al canal que pongas acá.": "Create or open your app at api.slack.com/apps → OAuth & Permissions and copy the Bot User OAuth Token (xoxb-…). Invite the bot to the channel you enter here.",
    "URL del JSON de estado": "Status JSON URL",
    "Token Bearer (si lo pide)": "Bearer token (if required)",
    "Solo si el endpoint pide token": "Only if the endpoint requires a token",
    "Apuntá a tu JSON de estado KNJ (CRM/bots). El token es el Bearer que exige ese endpoint; si no pide token, dejalo vacío.": "Point to your KNJ status JSON (CRM/bots). The token is the Bearer that endpoint requires; if it needs no token, leave it blank.",
    "Hosts permitidos (uno por línea)": "Allowed hosts (one per line)",
    "Solo host o host:puerto, sin ruta. Las reglas solo pueden hacer POST a estos hosts.": "Host or host:port only, no path. Rules can only POST to these hosts.",
    "Buscar actualizaciones": "Check for updates",
    "Actualizar automáticamente la app de PC": "Update the PC app automatically",
    "Automática": "Automatic",
    "Solo avisa": "Notify only",
    "Con la automática prendida, el agente descarga la release nueva, verifica su checksum, la instala en silencio y se reinicia solo: no tenés que tocar nada. Apagada, solo avisa con el banner y el botón «Actualizar ahora». En servidor/Coolify la actualización se hace por deploy.": "With automatic on, the agent downloads the new release, verifies its checksum, installs it silently and restarts itself: you do not need to touch anything. Off, it only notifies with the banner and the “Update now” button. On a server/Coolify, updates happen by deploy.",
    "La app Android no se actualiza en silencio: Android pide tu confirmación para instalar el APK nuevo.": "The Android app does not update silently: Android asks for your confirmation to install the new APK.",
    "Última actualización: v{to} ({at})": "Last update: v{to} ({at})",
    "Último intento de actualización falló: {error}": "Last update attempt failed: {error}",
    "Error automático: {error} · intentos {n}/{max}": "Automatic error: {error} · attempts {n}/{max}",
    "Actualizando sola a {latest}… el agente se reinicia y esta pantalla recarga.": "Updating itself to {latest}… the agent restarts and this screen reloads.",
    "Cada cuántas horas": "Every how many hours",
    "El agente busca releases nuevas de Deck KNJ. En servidor/Coolify la actualización se hace por deploy.": "The agent checks for new Deck KNJ releases. On a server/Coolify, updates happen by deploy.",
    "Modo demo": "Demo mode",
    "Descubrimiento mDNS": "mDNS discovery",
    "Carpetas de sesiones": "Session folders",
    "Vacío = carpeta por defecto": "Blank = default folder",
    "Demo muestra datos de ejemplo y bloquea acciones reales. mDNS anuncia el agente en tu red local. Las carpetas son donde cada herramienta guarda sus sesiones; vacío = carpeta por defecto.": "Demo shows sample data and blocks real actions. mDNS announces the agent on your local network. The folders are where each tool stores its sessions; blank = default folder.",
    "No se pudieron cargar las conexiones.": "Connections could not be loaded.",
    "Reintentar": "Retry",
    "Cambios sin guardar": "Unsaved changes",
    "El entorno manda sobre {fields}: lo que guardes en el panel se aplicará cuando quites esa variable.": "The environment overrides {fields}: what you save in the panel will apply once you remove that variable.",
    "El entorno manda en esta conexión: lo que guardes en el panel se aplicará cuando quites la variable.": "The environment overrides this connection: what you save in the panel will apply once you remove the variable.",
    "Probar": "Test",
    "Borrar configuración": "Delete configuration",
    "Sin acceso admin: pegá el token admin en «Teléfono y acceso» y volvé a esta sección.": "No admin access: paste the admin token under “Phone & access” and come back to this section.",
    "Ir a Teléfono y acceso": "Go to Phone & access",
    "Modo público/servidor: esta configuración exige token admin. Los secretos quedan en el agente, no en el navegador.": "Public/server mode: this configuration requires the admin token. Secrets stay on the agent, not in the browser.",
    "Los secretos se guardan solo en el agente y nunca se muestran. Dejá el campo vacío para conservar el guardado.": "Secrets are saved only on the agent and never shown. Leave the field blank to keep the saved one.",
    "Puede hacer falta reiniciar el agente para aplicar este cambio.": "The agent may need a restart to apply this change.",
    "Estado KNJ": "KNJ status",
    "Webhooks salientes": "Outgoing webhooks",
    "Actualización automática": "Automatic updates",
    "Sistema": "System",
    "Home Assistant, MQTT y webhooks se configuran en el paso Conexiones.": "Home Assistant, MQTT and webhooks are configured in the Connections step.",
    "Configurar conexiones": "Configure connections",
    "sin configurar: cargalo en Conexiones": "not configured: set it up in Connections",
    "ningún host permitido todavía: cargalos en Conexiones": "no allowed hosts yet: add them in Connections",
    "Guardando…": "Saving…",
    "Probando…": "Testing…",
    "Borrando…": "Deleting…",
    "✓ Guardado": "✓ Saved",
    "✓ Conexión OK": "✓ Connection OK",
    "✓ Configuración borrada": "✓ Configuration deleted",
    "¿Borrar la configuración de {name} guardada en el panel? Si viene del entorno, seguirá activa hasta quitar la variable.": "Delete the {name} configuration saved in the panel? If it comes from the environment, it stays active until you remove the variable.",
    "¿Quitar el proveedor «{name}»? Se borra al tocar Guardar.": "Remove the “{name}” provider? It is deleted when you tap Save.",
    "Lectura + descarga + control": "Read + download + control",
    "lectura + control": "read + control",
    "Finalizar proceso": "End process",
    "Finalizar": "End",
    "¿Finalizar": "End",
    "También finalizar sus procesos hijos (árbol completo)": "Also end its child processes (full tree)",
    "Forzar (si no, se le pide que se cierre)": "Force (otherwise it is asked to close)",
    "Proceso finalizado.": "Process ended.",
    "Abrir programa": "Open program",
    "¿Abrir": "Open",
    "en la PC?": "on the PC?",
    "Abrir en la PC": "Open on the PC",
    "Abriendo en la PC…": "Opening on the PC…",
    "Desinstalar programa": "Uninstall program",
    "Desinstalar": "Uninstall",
    "Vas a desinstalar": "You are about to uninstall",
    "Se abrirá el desinstalador en la PC; esta acción no se puede deshacer desde Deck KNJ.": "The uninstaller will open on the PC; this cannot be undone from Deck KNJ.",
    "Desinstalación silenciosa (sin ventana del desinstalador)": "Silent uninstall (no uninstaller window)",
    "Escribí el nombre exacto para confirmar:": "Type the exact name to confirm:",
    "Desinstalando…": "Uninstalling…",
    "con la aplicación predeterminada de la PC?": "with the PC default app?",
    "Abrir esta carpeta en la PC": "Open this folder on the PC",
    "Buscar programa…": "Search program…",
    "Buscar programa": "Search program",
    "protegido": "protected",
    "Acción": "Action",
    "Esperando la primera muestra…": "Waiting for the first sample…",
    "Juntando muestras…": "Collecting samples…",
    "Sin GPU legible en esta PC": "No readable GPU on this PC",
    "Encendida hace": "Up for",
    "Este teléfono no tiene permiso de control: solo puede ver la lista. El dueño lo activa en el editor → Permisos de la PC → «Lectura + descarga + control».": "This phone has no control permission: it can only view the list. The owner enables it in the editor → PC permissions → “Read + download + control”.",
    "Este teléfono no tiene permiso de control de la PC. El dueño lo activa en el editor → Permisos de la PC.": "This phone has no PC control permission. The owner enables it in the editor → PC permissions.",
    "Cada dispositivo pareado tiene su propio nivel para esta PC. Lectura y descarga son permisos aparte; «Lectura + descarga + control» suma finalizar procesos, abrir y desinstalar programas (siempre con confirmación en el teléfono, desinstalar con nombre exacto). Nadie puede borrar ni editar archivos desde el explorador.": "Each paired device has its own level for this PC. Read and download are separate permissions; “Read + download + control” adds ending processes, opening and uninstalling programs (always confirmed on the phone, uninstall by exact name). Nobody can delete or edit files from the explorer.",
    "Dueño: lectura, descarga y control totales": "Owner: full read, download and control",
    "pérdida": "loss",
    "Tu agente es v{version} y no soporta control: actualizalo.": "Your agent is v{version} and does not support control: update it.",
    "Tu agente no soporta control: actualizalo.": "Your agent does not support control: update it.",
    "El editor ya es nuevo, pero el proceso del agente que corre en la PC es anterior (quedó en memoria tras actualizar los archivos). Hasta actualizarlo o reiniciarlo, el nivel +Control queda deshabilitado; lectura y descarga siguen funcionando.": "The editor is already new, but the agent process running on the PC is older (it stayed in memory after the files were updated). Until you update or restart it, the +Control level stays disabled; read and download keep working.",
    "Descargar la última versión": "Download the latest version",
    "Si ya actualizaste, cerrá Deck KNJ desde la bandeja (Salir) y volvé a abrirlo: al arrancar toma la versión nueva.": "If you already updated, close Deck KNJ from the tray (Exit) and open it again: on startup it picks up the new version.",
    "¿Actualizar Deck KNJ ahora? El agente se reinicia solo.": "Update Deck KNJ now? The agent restarts on its own.",
  },
};

Object.assign(TRANSLATIONS, { de: deDict, fr: frDict, it: itDict, nl: nlDict, pl: plDict, ru: ruDict, ja: jaDict, zh: zhDict, ar: arDict, hi: hiDict,
  ko: koDict, tr: trDict, uk: ukDict, sv: svDict, da: daDict, no: noDict, fi: fiDict, cs: csDict, ro: roDict, el: elDict, he: heDict, id: idDict });

function storage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

// detectLang('pt-BR') -> 'pt'. Sin argumento usa navigator.language.
// Idioma no soportado: español (idioma de origen de Deck KNJ).
export function detectLang(input) {
  const raw = typeof input === 'string' ? input
    : input?.language || globalThis.navigator?.language || '';
  const code = String(raw).toLowerCase().split('-')[0];
  return LANGS.includes(code) ? code : 'es';
}

let currentLang = null;
export function getLang() {
  if (!currentLang) {
    // ?lang=pt|en|es fuerza el idioma (útil para compartir/capturas) y persiste.
    const forced = typeof location !== 'undefined'
      ? new URLSearchParams(location.search).get('lang') : null;
    if (LANGS.includes(forced)) {
      currentLang = forced;
      try { storage()?.setItem(STORAGE_KEY, forced); } catch { /* sin storage */ }
    } else {
      const saved = storage()?.getItem(STORAGE_KEY);
      currentLang = LANGS.includes(saved) ? saved : detectLang();
    }
  }
  return currentLang;
}

export function setLang(lang) {
  currentLang = LANGS.includes(lang) ? lang : detectLang(lang);
  try { storage()?.setItem(STORAGE_KEY, currentLang); } catch { /* sin storage */ }
  if (typeof document !== 'undefined') { document.documentElement.lang = currentLang; document.documentElement.dir = RTL_LANGS.includes(currentLang) ? 'rtl' : 'ltr'; }
  return currentLang;
}

export function locale() { return LOCALES[getLang()] || 'es-UY'; }

// La clave es la frase en español; pt/en salen del diccionario y si falta
// una traducción se muestra el español (nunca una clave críptica).
export function t(key, vars) {
  const lang = getLang();
  let text = lang === 'es' ? key : (TRANSLATIONS[lang]?.[key] ?? key);
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value ?? ''));
    }
  }
  return text;
}

// Aplica data-i18n / -placeholder / -title / -aria. El valor del atributo
// es la clave en español (o vacío: se usa el texto original del elemento).
// La clave original queda guardada en dataset para poder re-aplicar al
// cambiar de idioma sin perderla.
export function applyI18n(root) {
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope?.querySelectorAll) return;
  const collect = (selector) => {
    const found = [...scope.querySelectorAll(selector)];
    if (scope.matches?.(selector)) found.unshift(scope);
    return found;
  };
  for (const el of collect('[data-i18n]')) {
    if (!el.dataset.i18nKey) {
      el.dataset.i18nKey = el.getAttribute('data-i18n') || el.textContent.trim();
    }
    el.textContent = t(el.dataset.i18nKey);
  }
  const attrs = [['data-i18n-placeholder', 'placeholder', 'i18nPlaceholderKey'],
    ['data-i18n-title', 'title', 'i18nTitleKey'],
    ['data-i18n-aria', 'aria-label', 'i18nAriaKey']];
  for (const [dataAttr, attr, datasetKey] of attrs) {
    for (const el of collect(`[${dataAttr}]`)) {
      if (!el.dataset[datasetKey]) {
        el.dataset[datasetKey] = el.getAttribute(dataAttr) || el.getAttribute(attr) || '';
      }
      if (el.dataset[datasetKey]) el.setAttribute(attr, t(el.dataset[datasetKey]));
    }
  }
  if (typeof document !== 'undefined' && scope === document) {
    document.documentElement.lang = getLang();
    document.documentElement.dir = RTL_LANGS.includes(getLang()) ? 'rtl' : 'ltr';
  }
}

const LANG_NAMES = { es: 'Español', pt: 'Português', en: 'English', de: 'Deutsch', fr: 'Français', it: 'Italiano', nl: 'Nederlands', pl: 'Polski', ru: 'Русский', ja: '日本語', zh: '中文', ar: 'العربية', hi: 'हिन्दी', ko: '한국어', tr: 'Türkçe', uk: 'Українська', sv: 'Svenska', da: 'Dansk', no: 'Norsk', fi: 'Suomi', cs: 'Čeština', ro: 'Română', el: 'Ελληνικά', he: 'עברית', id: 'Bahasa Indonesia' };
// Selector compacto ES/PT/EN. onChange(lang) se llama tras persistir.
export function mountLangSelector(el, onChange) {
  if (!el) return null;
  el.innerHTML = '';
  const select = document.createElement('select');
  select.className = 'lang-select';
  select.setAttribute('aria-label', t('Idioma'));
  select.title = t('Idioma');
  for (const lang of LANGS) {
    const option = document.createElement('option');
    option.value = lang;
    option.textContent = lang.toUpperCase();
    option.title = LANG_NAMES[lang];
    select.appendChild(option);
  }
  select.value = getLang();
  select.onchange = () => { setLang(select.value); onChange?.(getLang()); };
  el.appendChild(select);
  return select;
}

// ---- Apariencia (global / por página / por widget) ----
export const APPEARANCE_OPTIONS = {
  accent: ['blue', 'violet', 'green', 'amber', 'rose', 'cyan'],
  radius: ['sharp', 'soft', 'round'],
  density: ['compact', 'normal', 'roomy'],
  fontScale: ['small', 'normal', 'large'],
  surface: ['solid', 'glass', 'outline', 'gradient'],
};
export const APPEARANCE_DEFAULTS = {
  accent: 'blue', radius: 'soft', density: 'normal',
  fontScale: 'normal', surface: 'solid',
};
const ACCENTS = {
  blue: ['#2ea8ff', '#67e8f9', 'rgba(46,168,255,.14)'],
  violet: ['#8b5cf6', '#c4b5fd', 'rgba(139,92,246,.16)'],
  green: ['#34d399', '#6ee7b7', 'rgba(52,211,153,.15)'],
  amber: ['#f59e0b', '#fcd34d', 'rgba(245,158,11,.16)'],
  rose: ['#f43f5e', '#fda4af', 'rgba(244,63,94,.15)'],
  cyan: ['#22d3ee', '#a5f3fc', 'rgba(34,211,238,.15)'],
};
const RADII = { sharp: '6px', soft: '16px', round: '26px' };
const DENSITIES = {
  compact: ['6px', '8px 9px', '80px', '8px', '9px'],
  normal: ['8px', '10px 11px', '94px', '10px', '11px'],
  roomy: ['12px', '14px 15px', '110px', '14px', '15px'],
};
const FONT_SCALES = { small: '0.88', normal: '1', large: '1.14' };
const SURFACES = {
  solid: ['linear-gradient(165deg,rgba(255,255,255,.045),transparent 42%),'
    + 'linear-gradient(165deg,var(--panel2),var(--panel))',
    'var(--line)', 'none', 'var(--shadow-card)'],
  glass: ['linear-gradient(165deg,rgba(255,255,255,.10),rgba(255,255,255,.03))',
    'rgba(255,255,255,.20)', 'blur(14px) saturate(1.3)', '0 12px 30px rgba(0,0,0,.35)'],
  outline: ['transparent', 'var(--line-strong)', 'none', 'none'],
  gradient: ['linear-gradient(165deg,var(--accent-soft),transparent 55%),'
    + 'linear-gradient(165deg,var(--panel2),var(--panel))',
    'var(--line)', 'none', 'var(--shadow-card)'],
};

// Variables CSS para una apariencia parcial: solo las claves válidas y
// presentes (vacío = heredar, no se emite variable).
export function appearanceVars(appearance) {
  const vars = {};
  if (!appearance || typeof appearance !== 'object') return vars;
  const accent = ACCENTS[appearance.accent];
  if (accent) {
    [vars['--accent'], vars['--accent2'], vars['--accent-soft']] = accent;
  } else if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(appearance.accent || '')) {
    // El backend también acepta un acento hex libre en la config.
    vars['--accent'] = appearance.accent;
    vars['--accent2'] = appearance.accent;
    vars['--accent-soft'] = `color-mix(in srgb, ${appearance.accent} 16%, transparent)`;
  }
  if (RADII[appearance.radius]) vars['--radius'] = RADII[appearance.radius];
  const density = DENSITIES[appearance.density];
  if (density) {
    [vars['--grid-gap'], vars['--widget-pad'], vars['--row-h'],
      vars['--widget-pad-y'], vars['--widget-pad-x']] = density;
  }
  if (FONT_SCALES[appearance.fontScale]) {
    vars['--widget-font'] = FONT_SCALES[appearance.fontScale];
  }
  const surface = SURFACES[appearance.surface];
  if (surface) {
    [vars['--widget-bg'], vars['--widget-border'],
      vars['--widget-blur'], vars['--widget-shadow']] = surface;
  }
  return vars;
}

const APPEARANCE_VAR_NAMES = ['--accent', '--accent2', '--accent-soft', '--radius',
  '--grid-gap', '--widget-pad', '--widget-pad-y', '--widget-pad-x',
  '--row-h', '--widget-font',
  '--widget-bg', '--widget-border', '--widget-blur', '--widget-shadow'];

// Aplica (o limpia, para heredar) las variables en un elemento y marca la
// superficie con clase surf-<valor> para ajustes CSS puntuales.
export function applyAppearance(el, appearance) {
  if (!el?.style) return;
  const vars = appearanceVars(appearance);
  for (const name of APPEARANCE_VAR_NAMES) {
    if (vars[name]) el.style.setProperty(name, vars[name]);
    else el.style.removeProperty(name);
  }
  for (const surface of APPEARANCE_OPTIONS.surface) {
    el.classList?.toggle(`surf-${surface}`, appearance?.surface === surface);
  }
}

// ---- Actualización desde GitHub Releases (panel y editor) ----
// El agente chequea solo; acá se muestra el banner y, si este cliente
// es admin del agente local, el botón «Actualizar ahora» dispara la
// descarga verificada e instalación. En servidor/Coolify no hay botón:
// ahí la actualización es por deploy.
// Versión instalada siempre visible (editor y panel): se lee de
// /api/update (trae instalada y última) con /api/health de respaldo.
export function versionTexts(info) {
  const current = info?.current || info?.version || null;
  if (!current) return null;
  const latest = info?.latest || current;
  return { current, latest, badge: `v${current}`,
    info: t('Versión instalada: {current} · Última: {latest}', { current, latest }) };
}
export async function initVersionBadge({ api, badge, info: infoEl }) {
  let info = null;
  try { info = await api('/api/update'); } catch { info = null; }
  let texts = versionTexts(info);
  if (!texts) {
    try { texts = versionTexts(await api('/api/health')); } catch { texts = null; }
  }
  if (!texts) return null;
  if (badge) { badge.textContent = texts.badge; badge.title = `Deck KNJ ${texts.badge}`; }
  if (infoEl) infoEl.textContent = texts.info;
  return texts;
}

export async function initUpdateBanner({ api, mount }) {
  if (!mount || typeof document === 'undefined') return null;
  let session = null;
  try { session = globalThis.sessionStorage; } catch { /* sin storage */ }
  let info = null;
  try { info = await api('/api/update'); } catch { info = null; }
  if (!info?.ok || !info.updateAvailable) return null;
  if (session?.getItem('deck-update-dismissed') === String(info.latest)) {
    mount.replaceChildren(); return null;
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const banner = document.createElement('div');
  banner.className = 'update-banner';
  banner.setAttribute('role', 'status');
  const note = info.applyBlockedReason || '';
  const autoOn = Boolean(info.auto?.auto && info.canApply);
  banner.innerHTML = `<span>${esc(autoOn
    ? t('Actualizando sola a {latest}… el agente se reinicia y esta pantalla recarga.', { latest: info.latest || '?' })
    : t('Hay una actualización disponible: {latest} (tenés {current}).',
      { latest: info.latest || '?', current: info.current || '?' }))}</span>`
    + (note ? `<span class="update-how">${esc(note)}</span>` : '')
    + (info.canApply
      ? `<button type="button" class="update-apply">${esc(t('Actualizar ahora'))}</button>` : '')
    + (info.url ? `<a href="${esc(info.url)}" target="_blank" rel="noopener">${esc(t('Ver actualización'))}</a>` : '')
    + `<span class="update-status" aria-live="polite"></span>`
    + `<button type="button" class="update-dismiss" aria-label="${esc(t('Descartar'))}">✕</button>`;
  banner.querySelector('.update-dismiss').onclick = () => {
    try { session?.setItem('deck-update-dismissed', String(info.latest)); } catch { /* sin storage */ }
    banner.remove();
  };
  const applyBtn = banner.querySelector('.update-apply');
  if (applyBtn) {
    applyBtn.onclick = async () => {
      const status = banner.querySelector('.update-status');
      if (!globalThis.confirm(t('¿Actualizar Deck KNJ a {latest}? El agente se reinicia solo.',
        { latest: info.latest }))) return;
      applyBtn.disabled = true;
      status.textContent = t('Descargando y verificando…');
      let r = null;
      try { r = await api('/api/update/apply', { method: 'POST', body: '{}' }); }
      catch { r = null; }
      if (!r?.ok) {
        applyBtn.disabled = false;
        status.textContent = r?.error || t('No se pudo actualizar. Probá a mano desde la release.');
        return;
      }
      status.textContent = r.message || t('Actualizando… el agente se reinicia solo.');
      // Esperar a que el agente vuelva con la versión nueva y recargar.
      const deadline = Date.now() + 180_000;
      const poll = async () => {
        try {
          const h = await api('/api/health');
          if (h?.version && h.version !== info.current) {
            status.textContent = t('Actualizado a {latest}. Recargando…', { latest: h.version });
            setTimeout(() => globalThis.location.reload(), 800);
            return;
          }
        } catch { /* agente reiniciando */ }
        if (Date.now() < deadline) setTimeout(poll, 3000);
        else status.textContent = t('La actualización se lanzó; si no vuelve solo, revisá la release.');
      };
      setTimeout(poll, 3000);
    };
  }
  mount.replaceChildren(banner);
  if (autoOn) {
    // La automática instala y reinicia el agente: esperar la versión
    // nueva y recargar solos (panel/editor quedan al día sin tocar).
    const status = banner.querySelector('.update-status');
    const deadline = Date.now() + 300_000;
    const poll = async () => {
      try {
        const h = await api('/api/health');
        if (h?.version && h.version !== info.current) {
          if (status) status.textContent = t('Actualizado a {latest}. Recargando…', { latest: h.version });
          setTimeout(() => globalThis.location.reload(), 800);
          return;
        }
      } catch { /* agente reiniciando */ }
      if (Date.now() < deadline) setTimeout(poll, 3000);
    };
    setTimeout(poll, 3000);
  }
  return banner;
}
