/**
 * OctoPrint Monitor Extension Preferences
 *
 * GTK4/Adwaita preferences window for configuring the extension.
 */

import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';
import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import GdkPixbuf from 'gi://GdkPixbuf';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class OctoPrintPreferences extends ExtensionPreferences {
    /**
     * Fills the preferences window with settings UI.
     *
     * Args:
     *     window (Adw.PreferencesWindow): The preferences window to populate.
     */
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        // Server Configuration Page
        const serverPage = new Adw.PreferencesPage({
            title: _('Server'),
            icon_name: 'network-server-symbolic',
        });
        window.add(serverPage);

        // Connection group
        const connectionGroup = new Adw.PreferencesGroup({
            title: _('OctoPrint Connection'),
            description: _('Configure your OctoPrint server connection'),
        });
        serverPage.add(connectionGroup);

        // Server URL
        const serverUrlRow = new Adw.EntryRow({
            title: _('Server URL'),
            text: settings.get_string('server-url'),
        });
        serverUrlRow.connect('changed', () => {
            settings.set_string('server-url', serverUrlRow.text);
        });
        connectionGroup.add(serverUrlRow);

        // API Key (password entry)
        const apiKeyRow = new Adw.PasswordEntryRow({
            title: _('API Key'),
            text: settings.get_string('api-key'),
        });
        apiKeyRow.connect('changed', () => {
            settings.set_string('api-key', apiKeyRow.text);
        });
        connectionGroup.add(apiKeyRow);

        // Help text row
        const helpRow = new Adw.ActionRow({
            title: _('How to get your API key'),
            subtitle: _('In OctoPrint, go to Settings > API > Global API Key'),
        });
        helpRow.add_suffix(new Gtk.Image({
            icon_name: 'dialog-information-symbolic',
        }));
        connectionGroup.add(helpRow);

        // Test connection button
        const testRow = new Adw.ActionRow({
            title: _('Test Connection'),
            subtitle: _('Verify server connectivity'),
        });

        const testButton = new Gtk.Button({
            label: _('Test'),
            valign: Gtk.Align.CENTER,
        });
        testButton.add_css_class('suggested-action');

        const testSpinner = new Gtk.Spinner({
            valign: Gtk.Align.CENTER,
            visible: false,
        });

        const testStatus = new Gtk.Image({
            valign: Gtk.Align.CENTER,
            visible: false,
        });

        testButton.connect('clicked', () => {
            this._testConnection(
                settings.get_string('server-url'),
                settings.get_string('api-key'),
                testButton,
                testSpinner,
                testStatus,
                testRow
            );
        });

        testRow.add_suffix(testStatus);
        testRow.add_suffix(testSpinner);
        testRow.add_suffix(testButton);
        connectionGroup.add(testRow);

        // Display Options Page
        const displayPage = new Adw.PreferencesPage({
            title: _('Display'),
            icon_name: 'preferences-desktop-display-symbolic',
        });
        window.add(displayPage);

        // Panel group
        const panelGroup = new Adw.PreferencesGroup({
            title: _('Panel Indicator'),
            description: _('Configure the panel indicator appearance'),
        });
        displayPage.add(panelGroup);

        // Show label toggle
        const showLabelRow = new Adw.SwitchRow({
            title: _('Show Status Label'),
            subtitle: _('Display status text next to the icon'),
        });
        settings.bind(
            'show-label',
            showLabelRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        panelGroup.add(showLabelRow);

        // Poll interval
        const pollIntervalRow = new Adw.SpinRow({
            title: _('Update Interval'),
            subtitle: _('How often to check printer status (seconds)'),
            adjustment: new Gtk.Adjustment({
                lower: 5,
                upper: 300,
                step_increment: 5,
                page_increment: 30,
                value: settings.get_int('poll-interval'),
            }),
        });
        settings.bind(
            'poll-interval',
            pollIntervalRow,
            'value',
            Gio.SettingsBindFlags.DEFAULT
        );
        panelGroup.add(pollIntervalRow);

        // Webcam group
        const webcamGroup = new Adw.PreferencesGroup({
            title: _('Webcam'),
            description: _('Configure webcam display in the dropdown menu'),
        });
        displayPage.add(webcamGroup);

        // Show webcam toggle
        const showWebcamRow = new Adw.SwitchRow({
            title: _('Show Webcam'),
            subtitle: _('Display webcam snapshot in the dropdown menu'),
        });
        settings.bind(
            'show-webcam',
            showWebcamRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        webcamGroup.add(showWebcamRow);

        // Custom webcam URL
        const webcamUrlRow = new Adw.EntryRow({
            title: _('Custom Webcam URL'),
            text: settings.get_string('webcam-url'),
        });
        webcamUrlRow.connect('changed', () => {
            settings.set_string('webcam-url', webcamUrlRow.text);
        });
        webcamGroup.add(webcamUrlRow);

        // Webcam URL help
        const webcamHelpRow = new Adw.ActionRow({
            title: _('Leave empty to auto-detect'),
            subtitle: _('Default: http://server/webcam/?action=snapshot'),
        });
        webcamHelpRow.add_suffix(new Gtk.Image({
            icon_name: 'dialog-information-symbolic',
        }));
        webcamGroup.add(webcamHelpRow);

        // Test webcam button
        const testWebcamRow = new Adw.ActionRow({
            title: _('Test Webcam'),
            subtitle: _('Check if webcam snapshot is accessible'),
        });

        const testWebcamButton = new Gtk.Button({
            label: _('Test'),
            valign: Gtk.Align.CENTER,
        });

        const testWebcamSpinner = new Gtk.Spinner({
            valign: Gtk.Align.CENTER,
            visible: false,
        });

        const testWebcamStatus = new Gtk.Image({
            valign: Gtk.Align.CENTER,
            visible: false,
        });

        // Preview image (hidden by default)
        const previewImage = new Gtk.Picture({
            width_request: 320,
            height_request: 240,
            visible: false,
            content_fit: Gtk.ContentFit.CONTAIN,
        });

        const previewRow = new Adw.ActionRow({
            title: _('Preview'),
            visible: false,
        });
        previewRow.add_suffix(previewImage);

        testWebcamButton.connect('clicked', () => {
            this._testWebcam(
                settings.get_string('server-url'),
                settings.get_string('api-key'),
                settings.get_string('webcam-url'),
                testWebcamButton,
                testWebcamSpinner,
                testWebcamStatus,
                testWebcamRow,
                previewImage,
                previewRow
            );
        });

        testWebcamRow.add_suffix(testWebcamStatus);
        testWebcamRow.add_suffix(testWebcamSpinner);
        testWebcamRow.add_suffix(testWebcamButton);
        webcamGroup.add(testWebcamRow);
        webcamGroup.add(previewRow);

        // About Page
        const aboutPage = new Adw.PreferencesPage({
            title: _('About'),
            icon_name: 'help-about-symbolic',
        });
        window.add(aboutPage);

        const aboutGroup = new Adw.PreferencesGroup();
        aboutPage.add(aboutGroup);

        const aboutRow = new Adw.ActionRow({
            title: _('OctoPrint Monitor'),
            subtitle: _('Monitor your 3D printer from the GNOME panel'),
        });
        aboutRow.add_prefix(new Gtk.Image({
            icon_name: 'printer-symbolic',
            pixel_size: 48,
        }));
        aboutGroup.add(aboutRow);

        const versionRow = new Adw.ActionRow({
            title: _('Version'),
            subtitle: '1',
        });
        aboutGroup.add(versionRow);

        const authorRow = new Adw.ActionRow({
            title: _('Author'),
            subtitle: 'Giorgio Gilestro <giorgio@gilest.ro>',
        });
        aboutGroup.add(authorRow);

        // Set initial window size
        window.set_default_size(600, 700);
    }

    /**
     * Tests connection to OctoPrint server.
     *
     * Args:
     *     serverUrl (string): Server URL to test.
     *     apiKey (string): API key to use.
     *     button (Gtk.Button): Test button widget.
     *     spinner (Gtk.Spinner): Loading spinner widget.
     *     statusIcon (Gtk.Image): Status icon widget.
     *     row (Adw.ActionRow): Row to update subtitle.
     */
    _testConnection(serverUrl, apiKey, button, spinner, statusIcon, row) {
        if (!serverUrl || !apiKey) {
            statusIcon.icon_name = 'dialog-error-symbolic';
            statusIcon.visible = true;
            row.subtitle = _('Please enter server URL and API key');
            return;
        }

        // Show loading state
        button.visible = false;
        spinner.visible = true;
        spinner.start();
        statusIcon.visible = false;
        row.subtitle = _('Testing connection...');

        // Normalize URL - add http:// if no protocol specified
        let normalizedUrl = serverUrl.trim();
        if (!normalizedUrl.match(/^https?:\/\//i)) {
            normalizedUrl = `http://${normalizedUrl}`;
        }
        normalizedUrl = normalizedUrl.replace(/\/$/, '');
        const testUrl = `${normalizedUrl}/api/version`;

        const session = new Soup.Session();
        session.timeout = 10;

        // Validate URL before creating message
        let message;
        try {
            message = Soup.Message.new('GET', testUrl);
            if (!message) {
                throw new Error('Invalid URL format');
            }
        } catch (e) {
            spinner.stop();
            spinner.visible = false;
            button.visible = true;
            statusIcon.icon_name = 'dialog-error-symbolic';
            statusIcon.visible = true;
            row.subtitle = _('Invalid URL: ') + serverUrl;
            return;
        }
        message.request_headers.append('X-Api-Key', apiKey);

        // Create cancellable for timeout
        const cancellable = new Gio.Cancellable();

        // Set up manual timeout (10 seconds)
        const timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10000, () => {
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });

        session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            cancellable,
            (sess, result) => {
                // Clear timeout
                GLib.source_remove(timeoutId);

                // Reset UI state
                spinner.stop();
                spinner.visible = false;
                button.visible = true;
                statusIcon.visible = true;

                try {
                    const bytes = sess.send_and_read_finish(result);

                    if (message.status_code === 200) {
                        const decoder = new TextDecoder('utf-8');
                        const text = decoder.decode(bytes.get_data());
                        const data = JSON.parse(text);

                        statusIcon.icon_name = 'emblem-ok-symbolic';
                        statusIcon.add_css_class('success');
                        row.subtitle = _('Connected to OctoPrint ') + (data.server || '');
                    } else if (message.status_code === 403) {
                        statusIcon.icon_name = 'dialog-error-symbolic';
                        row.subtitle = _('Invalid API key');
                    } else if (message.status_code === 0) {
                        statusIcon.icon_name = 'dialog-error-symbolic';
                        row.subtitle = _('Connection timeout or unreachable');
                    } else {
                        statusIcon.icon_name = 'dialog-error-symbolic';
                        row.subtitle = _('HTTP ') + message.status_code;
                    }
                } catch (e) {
                    statusIcon.icon_name = 'dialog-error-symbolic';
                    if (cancellable.is_cancelled()) {
                        row.subtitle = _('Connection timeout (10s)');
                    } else {
                        row.subtitle = _('Connection failed: ') + e.message;
                    }
                }
            }
        );
    }

    /**
     * Tests webcam snapshot URL.
     *
     * Args:
     *     serverUrl (string): Server URL.
     *     apiKey (string): API key.
     *     customWebcamUrl (string): Custom webcam URL (optional).
     *     button (Gtk.Button): Test button widget.
     *     spinner (Gtk.Spinner): Loading spinner widget.
     *     statusIcon (Gtk.Image): Status icon widget.
     *     row (Adw.ActionRow): Row to update subtitle.
     *     previewImage (Gtk.Picture): Image widget for preview.
     *     previewRow (Adw.ActionRow): Row containing preview.
     */
    _testWebcam(serverUrl, apiKey, customWebcamUrl, button, spinner, statusIcon, row, previewImage, previewRow) {
        // Build webcam URL
        let webcamUrl = customWebcamUrl;

        if (!webcamUrl) {
            if (!serverUrl) {
                statusIcon.icon_name = 'dialog-error-symbolic';
                statusIcon.visible = true;
                row.subtitle = _('Please configure server URL first');
                return;
            }

            // Build default URL
            let normalizedUrl = serverUrl.trim();
            if (!normalizedUrl.match(/^https?:\/\//i)) {
                normalizedUrl = `http://${normalizedUrl}`;
            }
            normalizedUrl = normalizedUrl.replace(/\/$/, '');
            webcamUrl = `${normalizedUrl}/webcam/?action=snapshot`;
        } else {
            // Normalize custom URL
            if (!webcamUrl.match(/^https?:\/\//i)) {
                webcamUrl = `http://${webcamUrl}`;
            }
        }

        // Show loading state
        button.visible = false;
        spinner.visible = true;
        spinner.start();
        statusIcon.visible = false;
        previewRow.visible = false;
        row.subtitle = _('Testing: ') + webcamUrl;

        const session = new Soup.Session();
        session.timeout = 10;

        let message;
        try {
            message = Soup.Message.new('GET', webcamUrl);
            if (!message) {
                throw new Error('Invalid URL');
            }
        } catch (e) {
            spinner.stop();
            spinner.visible = false;
            button.visible = true;
            statusIcon.icon_name = 'dialog-error-symbolic';
            statusIcon.visible = true;
            row.subtitle = _('Invalid URL: ') + webcamUrl;
            return;
        }

        // Add API key
        if (apiKey) {
            message.request_headers.append('X-Api-Key', apiKey);
        }

        // Create cancellable for timeout
        const cancellable = new Gio.Cancellable();
        const timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10000, () => {
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });

        session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            cancellable,
            (sess, result) => {
                GLib.source_remove(timeoutId);

                spinner.stop();
                spinner.visible = false;
                button.visible = true;
                statusIcon.visible = true;

                try {
                    const bytes = sess.send_and_read_finish(result);

                    if (message.status_code === 200) {
                        const contentType = message.response_headers.get_content_type()[0];
                        const dataSize = bytes.get_size();

                        if (contentType && contentType.startsWith('image/')) {
                            statusIcon.icon_name = 'emblem-ok-symbolic';
                            row.subtitle = _('Success! ') + contentType + ` (${Math.round(dataSize/1024)}KB)`;

                            // Show preview
                            try {
                                const gbytes = bytes.get_data();
                                const inputStream = Gio.MemoryInputStream.new_from_bytes(bytes);
                                const pixbuf = GdkPixbuf.Pixbuf.new_from_stream(inputStream, null);
                                inputStream.close(null);

                                const texture = Gdk.Texture.new_for_pixbuf(pixbuf);
                                previewImage.set_paintable(texture);
                                previewImage.visible = true;
                                previewRow.visible = true;
                            } catch (imgErr) {
                                row.subtitle = _('Image received but failed to decode: ') + imgErr.message;
                            }
                        } else {
                            statusIcon.icon_name = 'dialog-warning-symbolic';
                            row.subtitle = _('Response is not an image: ') + (contentType || 'unknown type');
                        }
                    } else if (message.status_code === 0) {
                        statusIcon.icon_name = 'dialog-error-symbolic';
                        row.subtitle = _('Connection failed or timeout');
                    } else {
                        statusIcon.icon_name = 'dialog-error-symbolic';
                        row.subtitle = _('HTTP ') + message.status_code + ': ' + message.reason_phrase;
                    }
                } catch (e) {
                    statusIcon.icon_name = 'dialog-error-symbolic';
                    if (cancellable.is_cancelled()) {
                        row.subtitle = _('Connection timeout (10s)');
                    } else {
                        row.subtitle = _('Request failed: ') + e.message;
                    }
                }
            }
        );
    }
}
