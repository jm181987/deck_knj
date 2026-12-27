#!/usr/bin/env python3
"""Bandeja de Deck KNJ en Linux (v0.20.0).

Usa AppIndicator (Ayatana/GTK) si está instalado; si no, lo dice claro
y sale sin romper nada. Menú: abrir editor, abrir panel, reiniciar
agente (systemd --user) y salir. El agente corre aparte (systemd).
"""
import subprocess
import sys
import webbrowser

EDITOR = "http://localhost:8766/editor"
PANEL = "http://localhost:8766/"


def restart_agent():
    subprocess.Popen(
        ["systemctl", "--user", "restart", "deck-knj"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        try:
            gi.require_version("AyatanaAppIndicator3", "0.1")
            from gi.repository import AyatanaAppIndicator3 as AppIndicator
        except (ImportError, ValueError):
            gi.require_version("AppIndicator3", "0.1")
            from gi.repository import AppIndicator3 as AppIndicator
        from gi.repository import Gtk
    except Exception as exc:  # sin GTK/AppIndicator: honesto, no inventa
        print(f"Bandeja Linux no disponible ({exc}). "
              "Instalá gir1.2-ayatanaappindicator3-0.1 (Debian/Ubuntu) "
              "o libappindicator-gtk3 (Fedora). El agente sigue por systemd.",
              file=sys.stderr)
        return 1

    indicator = AppIndicator.Indicator.new(
        "deck-knj", "deck-knj",
        AppIndicator.IndicatorCategory.APPLICATION_STATUS)
    indicator.set_status(AppIndicator.IndicatorStatus.ACTIVE)
    indicator.set_title("Deck KNJ")

    menu = Gtk.Menu()
    for label, action in [
        ("Abrir editor", lambda *_: webbrowser.open(EDITOR)),
        ("Abrir panel", lambda *_: webbrowser.open(PANEL)),
        ("Reiniciar agente", lambda *_: restart_agent()),
        ("Salir", lambda *_: Gtk.main_quit()),
    ]:
        item = Gtk.MenuItem(label=label)
        item.connect("activate", action)
        menu.append(item)
    menu.show_all()
    indicator.set_menu(menu)
    Gtk.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
