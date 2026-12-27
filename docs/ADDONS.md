# Add-ons de Deck KNJ (widgets de terceros seguros)

Un add-on es un **manifiesto JSON declarativo** en `data/addons/*.json`
del agente. No lleva código: el panel nunca ejecuta JavaScript, HTML ni
comandos de terceros. Si el manifiesto trae campos de código
(`script`, `js`, `html`, `eval`, `command`…), se rechaza entero.

## Tipos de widget permitidos

| Tipo | Qué muestra |
|---|---|
| `text` | Texto fijo del manifiesto |
| `link` | Botón a una URL `https://` |
| `value` | Último valor de un webhook del agente (`webhookKey`) |

## Ejemplo

Guardá esto como `data/addons/mi-negocio.json` y reiniciá o recargá el
editor: los widgets aparecen en la paleta, categoría **Add-ons**.

```json
{
  "id": "mi-negocio",
  "name": "Mi negocio",
  "version": "1.0.0",
  "author": "Yo",
  "description": "Accesos y datos de mi negocio",
  "widgets": [
    { "id": "tienda", "name": "Mi tienda", "type": "link",
      "icon": "🛒", "url": "https://mi-tienda.example", "label": "Abrir tienda" },
    { "id": "ventas-hoy", "name": "Ventas de hoy", "type": "value",
      "icon": "＄", "webhookKey": "ventas-hoy", "unit": "ventas" },
    { "id": "aviso", "name": "Aviso", "type": "text",
      "text": "Cerramos los domingos." }
  ]
}
```

El valor `ventas-hoy` se alimenta con el webhook del agente:
`POST /api/webhook/ventas-hoy` con token de dispositivo/admin (o el
secreto de `webhookSecrets` en la config), cuerpo `{"value": 12}`.

## Reglas

- `id` del add-on y de cada widget: minúsculas, números y guiones.
- Máximo 50 manifiestos; errores visibles en el editor
  (Página automática por ventana → Add-ons instalados) y en
  `GET /api/addons`.
- Compartir un add-on = compartir el JSON. Quien lo instala lo revisa:
  solo puede mostrar texto, abrir un link https o leer un webhook.
