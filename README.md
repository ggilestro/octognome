# OctoGNOME - OctoPrint Monitor for GNOME Shell

A GNOME Shell extension that monitors your OctoPrint 3D printer directly from the top panel.

![GNOME Shell 49](https://img.shields.io/badge/GNOME%20Shell-49-blue)
![License](https://img.shields.io/badge/license-GPL--3.0-green)

## Features

- **Panel Indicator**: Shows printer status with contextual icons (idle, printing, paused, error, offline)
- **Print Progress**: Displays current print percentage and time remaining
- **Temperature Monitoring**: Real-time nozzle and bed temperatures (actual/target)
- **Live Webcam View**: Snapshot preview of your print directly in the dropdown menu
- **Quick Access**: One-click to open OctoPrint web interface in your browser
- **Configurable**: Adjustable polling interval, optional webcam display, and panel label visibility

## Screenshots

The extension adds a printer icon to your GNOME top panel. Clicking it reveals:

- Current printer status
- Active print file name
- Progress bar with percentage
- Time remaining estimate
- Nozzle and bed temperatures
- Live webcam snapshot
- Quick links to web interface and settings

## Requirements

- GNOME Shell 49
- OctoPrint server with API access
- OctoPrint API key (found in OctoPrint Settings → API)

## Installation

### Manual Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/ggilestro/octognome.git
   cd octognome
   ```

2. Copy the extension to your GNOME extensions directory:
   ```bash
   cp -r octoprint@gilest.ro ~/.local/share/gnome-shell/extensions/
   ```

3. Compile the GSettings schema:
   ```bash
   glib-compile-schemas ~/.local/share/gnome-shell/extensions/octoprint@gilest.ro/schemas/
   ```

4. Restart GNOME Shell:
   - On **X11**: Press `Alt+F2`, type `r`, and press Enter
   - On **Wayland**: Log out and log back in

5. Enable the extension:
   ```bash
   gnome-extensions enable octoprint@gilest.ro
   ```

### From GNOME Extensions Website

*Coming soon*

## Configuration

Open the extension preferences through:
- GNOME Extensions app
- The "Settings" option in the extension's dropdown menu
- Command line: `gnome-extensions prefs octoprint@gilest.ro`

### Settings

| Setting | Description |
|---------|-------------|
| **Server URL** | Your OctoPrint server address (e.g., `http://octopi.local` or `192.168.1.100`) |
| **API Key** | Your OctoPrint API key (from OctoPrint Settings → API) |
| **Poll Interval** | How often to refresh status (5-300 seconds, default: 10) |
| **Webcam URL** | Custom webcam snapshot URL (leave empty for auto-detection) |
| **Show Webcam** | Toggle webcam preview in dropdown |
| **Show Label** | Toggle status text next to panel icon |

### Webcam Setup

The extension automatically detects your webcam URL from OctoPrint settings. This works with:
- OctoPrint 1.9+ Classic Webcam plugin
- Legacy OctoPrint webcam configuration
- OctoPi default webcam setup (`/webcam/?action=snapshot`)

If auto-detection fails, you can manually specify the webcam snapshot URL in settings.

## File Structure

```
octoprint@gilest.ro/
├── metadata.json          # Extension metadata
├── extension.js           # Main extension code (panel indicator, menu)
├── prefs.js              # Preferences window (GTK4/Adwaita)
├── api.js                # OctoPrint API client
├── stylesheet.css        # Custom styling
├── schemas/
│   └── org.gnome.shell.extensions.octoprint.gschema.xml
└── icons/
    └── octoprint-symbolic.svg
```

## API Endpoints Used

The extension communicates with OctoPrint using the following REST API endpoints:

- `GET /api/job` - Print job status, progress, and file info
- `GET /api/printer` - Printer state and temperature data
- `GET /api/settings` - Server settings (for webcam URL auto-detection)

## Troubleshooting

### Extension not appearing
1. Ensure the extension is enabled: `gnome-extensions list --enabled`
2. Check for errors: `journalctl -f -o cat /usr/bin/gnome-shell`
3. Verify the schemas are compiled in the extension directory

### Connection errors
1. Verify OctoPrint is accessible from your browser
2. Check that the API key is correct
3. Ensure the URL includes `http://` or `https://`
4. Check firewall settings if OctoPrint is on a different machine

### Webcam not loading
1. Test the webcam URL directly in your browser
2. Try setting a custom webcam URL in preferences
3. Use the "Test Webcam" button in preferences to debug
4. For OctoPi, try: `http://your-server/webcam/?action=snapshot`

### Changes not taking effect
On Wayland, GNOME Shell extensions require a full logout/login to reload JavaScript changes. Disabling and re-enabling only refreshes settings, not code.

## Development

### Building from source

```bash
# Clone the repository
git clone https://github.com/ggilestro/octognome.git
cd octognome

# Make changes to the extension files in octoprint@gilest.ro/

# Compile schemas after modifying gschema.xml
glib-compile-schemas octoprint@gilest.ro/schemas/

# Install for testing
cp -r octoprint@gilest.ro ~/.local/share/gnome-shell/extensions/

# View logs
journalctl -f -o cat /usr/bin/gnome-shell
```

### Debug logging

To enable debug output, monitor the GNOME Shell journal:
```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i octoprint
```

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly on GNOME Shell 49
5. Submit a pull request

## License

This project is licensed under the GNU General Public License v3.0 - see the [LICENSE](LICENSE) file for details.

## Credits

- [OctoPrint](https://octoprint.org/) - The amazing 3D printer web interface
- [GNOME Shell](https://wiki.gnome.org/Projects/GnomeShell) - The desktop environment
- Icon based on the OctoPrint logo

## Author

Giorgio Gilestro ([@ggilestro](https://github.com/ggilestro))

---

*Made with Claude Code*
