/**
 * OctoPrint Monitor GNOME Shell Extension
 *
 * Displays OctoPrint printer status in the GNOME panel with
 * a dropdown menu showing print progress and webcam view.
 */

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {OctoPrintClient, formatTime, formatPercent} from './api.js';

// Printer state constants
const PrinterState = {
    OFFLINE: 'offline',
    OPERATIONAL: 'operational',
    PRINTING: 'printing',
    PAUSED: 'paused',
    ERROR: 'error',
};

// Icon names for different states
const StateIcons = {
    [PrinterState.OFFLINE]: 'network-offline-symbolic',
    [PrinterState.OPERATIONAL]: 'printer-symbolic',
    [PrinterState.PRINTING]: 'media-record-symbolic',
    [PrinterState.PAUSED]: 'media-playback-pause-symbolic',
    [PrinterState.ERROR]: 'dialog-error-symbolic',
};

/**
 * OctoPrint panel indicator button.
 */
const OctoPrintIndicator = GObject.registerClass(
class OctoPrintIndicator extends PanelMenu.Button {
    /**
     * Initializes the indicator.
     *
     * Args:
     *     extension (Extension): Parent extension instance.
     */
    _init(extension) {
        super._init(0.0, 'OctoPrint Monitor', false);

        this._extension = extension;
        this._settings = extension.getSettings();
        this._client = null;
        this._timerId = null;
        this._webcamUrl = null;
        this._currentState = PrinterState.OFFLINE;
        this._menuOpenStateId = 0;
        this._cleanupTimeoutIds = new Set();

        this._buildUi();
        this._connectSettings();
        this._initClient();
        this._startPolling();
    }

    /**
     * Builds the panel button and dropdown menu UI.
     */
    _buildUi() {
        // Panel button content
        this._box = new St.BoxLayout({
            style_class: 'panel-status-menu-box',
        });

        this._icon = new St.Icon({
            icon_name: StateIcons[PrinterState.OFFLINE],
            style_class: 'system-status-icon',
        });

        this._label = new St.Label({
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'octoprint-panel-label',
        });

        this._box.add_child(this._icon);
        this._box.add_child(this._label);
        this.add_child(this._box);

        // Update label visibility
        this._updateLabelVisibility();

        // Build dropdown menu
        this._buildMenu();

        // Refresh webcam when menu opens
        this._menuOpenStateId = this.menu.connect('open-state-changed', (menu, open) => {
            if (open) {
                this._refreshWebcam();
            }
        });
    }

    /**
     * Builds the dropdown menu structure.
     */
    _buildMenu() {
        // Status section
        this._statusSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._statusSection);

        this._statusItem = new PopupMenu.PopupMenuItem('Connecting...', {
            reactive: false,
            style_class: 'octoprint-status-item',
        });
        this._statusSection.addMenuItem(this._statusItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Job section
        this._jobSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._jobSection);

        this._fileItem = new PopupMenu.PopupMenuItem('No active print', {
            reactive: false,
            style_class: 'octoprint-file-item',
        });
        this._jobSection.addMenuItem(this._fileItem);

        // Progress container
        this._progressBox = new St.BoxLayout({
            style_class: 'octoprint-progress-box',
            vertical: true,
            x_expand: true,
        });

        this._progressLabel = new St.Label({
            text: 'Progress: --%',
            style_class: 'octoprint-progress-label',
        });

        this._progressBar = new St.Widget({
            style_class: 'octoprint-progress-bar',
            x_expand: true,
            height: 8,
        });

        this._progressFill = new St.Widget({
            style_class: 'octoprint-progress-fill',
            height: 8,
            width: 0,
        });

        this._progressBar.add_child(this._progressFill);
        this._progressBox.add_child(this._progressLabel);
        this._progressBox.add_child(this._progressBar);

        const progressItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            style_class: 'octoprint-progress-item',
        });
        progressItem.add_child(this._progressBox);
        this._jobSection.addMenuItem(progressItem);

        // Time remaining
        this._timeItem = new PopupMenu.PopupMenuItem('Time remaining: --', {
            reactive: false,
            style_class: 'octoprint-time-item',
        });
        this._jobSection.addMenuItem(this._timeItem);

        // Job control buttons
        this._controlBox = new St.BoxLayout({
            style_class: 'octoprint-control-box',
            x_expand: true,
        });

        this._pauseButton = new St.Button({
            label: 'Pause',
            style_class: 'octoprint-control-button',
            x_expand: true,
            can_focus: true,
        });
        this._pauseButton.connect('clicked', () => this._onPauseClicked());

        this._cancelButton = new St.Button({
            label: 'Cancel',
            style_class: 'octoprint-control-button octoprint-cancel-button',
            x_expand: true,
            can_focus: true,
        });
        this._cancelButton.connect('clicked', () => this._onCancelClicked());

        this._controlBox.add_child(this._pauseButton);
        this._controlBox.add_child(this._cancelButton);

        const controlItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            style_class: 'octoprint-control-item',
        });
        controlItem.add_child(this._controlBox);
        this._jobSection.addMenuItem(controlItem);
        this._updateControlButtons();

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Temperature section
        this._tempSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._tempSection);

        this._nozzleTempItem = new PopupMenu.PopupMenuItem('Nozzle: --°C / --°C', {
            reactive: false,
            style_class: 'octoprint-temp-item',
        });
        this._tempSection.addMenuItem(this._nozzleTempItem);

        this._bedTempItem = new PopupMenu.PopupMenuItem('Bed: --°C / --°C', {
            reactive: false,
            style_class: 'octoprint-temp-item',
        });
        this._tempSection.addMenuItem(this._bedTempItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Webcam section
        this._webcamSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._webcamSection);

        this._webcamContainer = new St.BoxLayout({
            style_class: 'octoprint-webcam-container',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });

        this._webcamImage = new St.Bin({
            style_class: 'octoprint-webcam-image',
            x_expand: false,
        });

        this._webcamPlaceholder = new St.Label({
            text: 'Loading webcam...',
            style_class: 'octoprint-webcam-placeholder',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._webcamContainer.add_child(this._webcamImage);
        this._webcamContainer.add_child(this._webcamPlaceholder);

        const webcamItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            style_class: 'octoprint-webcam-item',
        });
        webcamItem.add_child(this._webcamContainer);
        this._webcamSection.addMenuItem(webcamItem);

        this._updateWebcamVisibility();

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Open web interface action
        this.menu.addAction('Open Web Interface', () => {
            const serverUrl = this._settings.get_string('server-url');
            if (serverUrl) {
                let url = serverUrl.trim();
                if (!url.match(/^https?:\/\//i)) {
                    url = `http://${url}`;
                }
                Gio.AppInfo.launch_default_for_uri(url, null);
            }
        });

        // Open webcam stream action
        this.menu.addAction('Open Webcam Stream', () => {
            this._openWebcamStream();
        });

        // Settings action
        this.menu.addAction('Settings', () => {
            this._extension.openPreferences();
        });
    }

    /**
     * Connects settings change handlers.
     */
    _connectSettings() {
        this._settingsChangedId = this._settings.connect('changed', (settings, key) => {
            switch (key) {
                case 'server-url':
                case 'api-key':
                    this._initClient();
                    this._updateStatus();
                    break;
                case 'poll-interval':
                    this._restartPolling();
                    break;
                case 'webcam-url':
                    this._webcamUrl = null;
                    this._refreshWebcam();
                    break;
                case 'show-webcam':
                    this._updateWebcamVisibility();
                    break;
                case 'show-label':
                    this._updateLabelVisibility();
                    break;
            }
        });
    }

    /**
     * Initializes the OctoPrint API client.
     */
    _initClient() {
        const serverUrl = this._settings.get_string('server-url');
        const apiKey = this._settings.get_string('api-key');

        if (this._client) {
            this._client.setConfig(serverUrl, apiKey);
        } else {
            this._client = new OctoPrintClient(serverUrl, apiKey);
        }

        this._webcamUrl = null;
    }

    /**
     * Starts the status polling timer.
     */
    _startPolling() {
        if (this._timerId) {
            return;
        }

        const interval = this._settings.get_int('poll-interval');

        // Immediate first update
        this._updateStatus();

        this._timerId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            interval,
            () => {
                this._updateStatus();
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    /**
     * Stops the polling timer.
     */
    _stopPolling() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
    }

    /**
     * Restarts polling with potentially new interval.
     */
    _restartPolling() {
        this._stopPolling();
        this._startPolling();
    }

    /**
     * Fetches and updates printer status from OctoPrint.
     */
    _updateStatus() {
        const serverUrl = this._settings.get_string('server-url');
        const apiKey = this._settings.get_string('api-key');

        if (!serverUrl || !apiKey) {
            this._setOfflineState('Not configured');
            return;
        }

        this._client.getJobStatus((error, data) => {
            if (error) {
                this._setOfflineState('Connection error');
                return;
            }

            this._updateFromJobData(data);
        });

        // Fetch temperature data separately
        this._client.getPrinterState((error, data) => {
            if (error) {
                this._updateTemperatures(null);
                return;
            }

            this._updateTemperatures(data);
        });
    }

    /**
     * Updates UI from job data response.
     *
     * Args:
     *     data (object): Job status data from OctoPrint.
     */
    _updateFromJobData(data) {
        const state = data.state || 'Unknown';
        const stateLower = state.toLowerCase();

        // Determine printer state
        let printerState = PrinterState.OPERATIONAL;
        if (stateLower.includes('offline') || stateLower.includes('closed')) {
            printerState = PrinterState.OFFLINE;
        } else if (stateLower.includes('printing')) {
            printerState = PrinterState.PRINTING;
        } else if (stateLower.includes('paused') || stateLower.includes('pausing')) {
            printerState = PrinterState.PAUSED;
        } else if (stateLower.includes('error')) {
            printerState = PrinterState.ERROR;
        }

        this._currentState = printerState;
        this._icon.icon_name = StateIcons[printerState];
        this._statusItem.label.text = `Status: ${state}`;
        this._updateControlButtons();

        // Update job info
        const job = data.job || {};
        const progress = data.progress || {};
        const file = job.file || {};

        if (file.name) {
            this._fileItem.label.text = file.name;
        } else {
            this._fileItem.label.text = 'No active print';
        }

        // Update progress
        const completion = progress.completion;
        if (completion !== null && completion !== undefined) {
            const percent = Math.round(completion);
            this._progressLabel.text = `Progress: ${percent}%`;
            this._label.text = `${percent}%`;

            // Update progress bar width
            const barWidth = this._progressBar.width;
            this._progressFill.width = (barWidth * completion) / 100;
        } else {
            this._progressLabel.text = 'Progress: --%';
            this._label.text = '';
            this._progressFill.width = 0;
        }

        // Update time remaining
        const timeLeft = progress.printTimeLeft;
        if (timeLeft !== null && timeLeft !== undefined) {
            this._timeItem.label.text = `Time remaining: ${formatTime(timeLeft)}`;
        } else {
            this._timeItem.label.text = 'Time remaining: --';
        }

        // Update label based on state
        if (printerState === PrinterState.OFFLINE) {
            this._label.text = 'Offline';
        } else if (printerState === PrinterState.OPERATIONAL && !file.name) {
            this._label.text = 'Idle';
        } else if (printerState === PrinterState.PAUSED) {
            this._label.text = 'Paused';
        } else if (printerState === PrinterState.ERROR) {
            this._label.text = 'Error';
        }
    }

    /**
     * Updates the pause/cancel button enabled state and label.
     */
    _updateControlButtons() {
        const active = this._currentState === PrinterState.PRINTING ||
            this._currentState === PrinterState.PAUSED;

        this._pauseButton.reactive = active;
        this._pauseButton.can_focus = active;
        this._pauseButton.opacity = active ? 255 : 100;
        this._pauseButton.label = this._currentState === PrinterState.PAUSED ? 'Resume' : 'Pause';

        this._cancelButton.reactive = active;
        this._cancelButton.can_focus = active;
        this._cancelButton.opacity = active ? 255 : 100;
    }

    /**
     * Handles Pause/Resume button click.
     */
    _onPauseClicked() {
        if (!this._client) return;

        this.menu.close();

        if (this._currentState === PrinterState.PAUSED) {
            this._client.resumeJob((error) => {
                if (!error) this._updateStatus();
            });
        } else {
            this._client.pauseJob((error) => {
                if (!error) this._updateStatus();
            });
        }
    }

    /**
     * Handles Cancel button click, with a confirmation dialog.
     */
    _onCancelClicked() {
        if (!this._client) return;

        this.menu.close();

        const dialog = new ModalDialog.ModalDialog();
        const label = new St.Label({
            text: 'Cancel the current print job?',
            style_class: 'octoprint-cancel-dialog-label',
        });
        dialog.contentLayout.add_child(label);

        dialog.setButtons([
            {
                label: 'Keep Printing',
                action: () => dialog.close(),
                key: Clutter.KEY_Escape,
            },
            {
                label: 'Cancel Print',
                action: () => {
                    dialog.close();
                    this._client.cancelJob((error) => {
                        if (!error) this._updateStatus();
                    });
                },
            },
        ]);

        dialog.open();
    }

    /**
     * Sets the indicator to offline state.
     *
     * Args:
     *     message (string): Status message to display.
     */
    _setOfflineState(message) {
        this._currentState = PrinterState.OFFLINE;
        this._icon.icon_name = StateIcons[PrinterState.OFFLINE];
        this._label.text = 'Offline';
        this._statusItem.label.text = `Status: ${message}`;
        this._fileItem.label.text = 'No active print';
        this._progressLabel.text = 'Progress: --%';
        this._progressFill.width = 0;
        this._timeItem.label.text = 'Time remaining: --';
        this._updateTemperatures(null);
        this._updateControlButtons();
    }

    /**
     * Updates temperature display from printer state data.
     *
     * Args:
     *     data (object): Printer state data from /api/printer or null.
     */
    _updateTemperatures(data) {
        if (!data || !data.temperature) {
            this._nozzleTempItem.label.text = 'Nozzle: --°C / --°C';
            this._bedTempItem.label.text = 'Bed: --°C / --°C';
            return;
        }

        const temps = data.temperature;

        // Handle nozzle (tool0) temperature
        if (temps.tool0) {
            const actual = temps.tool0.actual !== null ? Math.round(temps.tool0.actual) : '--';
            const target = temps.tool0.target !== null ? Math.round(temps.tool0.target) : '--';
            this._nozzleTempItem.label.text = `Nozzle: ${actual}°C / ${target}°C`;
        } else {
            this._nozzleTempItem.label.text = 'Nozzle: --°C / --°C';
        }

        // Handle bed temperature
        if (temps.bed) {
            const actual = temps.bed.actual !== null ? Math.round(temps.bed.actual) : '--';
            const target = temps.bed.target !== null ? Math.round(temps.bed.target) : '--';
            this._bedTempItem.label.text = `Bed: ${actual}°C / ${target}°C`;
        } else {
            this._bedTempItem.label.text = 'Bed: --°C / --°C';
        }
    }

    /**
     * Updates panel label visibility based on settings.
     */
    _updateLabelVisibility() {
        const showLabel = this._settings.get_boolean('show-label');
        this._label.visible = showLabel;
    }

    /**
     * Updates webcam section visibility based on settings.
     */
    _updateWebcamVisibility() {
        const showWebcam = this._settings.get_boolean('show-webcam');
        this._webcamSection.actor.visible = showWebcam;
    }

    /**
     * Opens the webcam MJPEG stream in the default browser.
     */
    _openWebcamStream() {
        // Check for custom webcam URL first
        const customUrl = this._settings.get_string('webcam-url');
        if (customUrl) {
            // Convert snapshot URL to stream URL
            const streamUrl = customUrl.replace('action=snapshot', 'action=stream');
            Gio.AppInfo.launch_default_for_uri(streamUrl, null);
            return;
        }

        // Build stream URL from server
        const serverUrl = this._settings.get_string('server-url');
        if (serverUrl) {
            let url = serverUrl.trim();
            if (!url.match(/^https?:\/\//i)) {
                url = `http://${url}`;
            }
            url = url.replace(/\/$/, '');
            // OctoPi default stream URL
            const streamUrl = `${url}/webcam/?action=stream`;
            Gio.AppInfo.launch_default_for_uri(streamUrl, null);
        }
    }

    /**
     * Refreshes the webcam snapshot.
     */
    _refreshWebcam() {
        if (!this._settings.get_boolean('show-webcam')) {
            return;
        }

        // Show placeholder while loading
        this._webcamImage.visible = false;
        this._webcamPlaceholder.text = 'Loading webcam...';
        this._webcamPlaceholder.visible = true;

        // Always fetch fresh webcam URL to handle config changes
        this._fetchWebcamUrl(() => {
            if (this._webcamUrl) {
                this._loadWebcamSnapshot();
            } else {
                this._webcamPlaceholder.text = 'Webcam not available';
            }
        });
    }

    /**
     * Fetches webcam URL from OctoPrint settings.
     *
     * Args:
     *     callback (function): Callback when done.
     */
    _fetchWebcamUrl(callback) {
        const customUrl = this._settings.get_string('webcam-url');
        if (customUrl) {
            this._webcamUrl = customUrl;
            callback();
            return;
        }

        // Build fallback URL first
        const serverUrl = this._settings.get_string('server-url');
        let fallbackUrl = null;
        if (serverUrl) {
            try {
                let normalizedUrl = serverUrl.trim();
                if (!normalizedUrl.match(/^https?:\/\//i)) {
                    normalizedUrl = `http://${normalizedUrl}`;
                }
                normalizedUrl = normalizedUrl.replace(/\/$/, '');
                fallbackUrl = `${normalizedUrl}/webcam/?action=snapshot`;
            } catch (e) {
                // Failed to build fallback URL
            }
        }

        this._client.getSettings((error, settings) => {
            if (error) {
                this._webcamUrl = fallbackUrl;
                callback();
                return;
            }

            this._webcamUrl = this._client.buildSnapshotUrl(settings, null);

            // Fallback to default OctoPi URL (proxied through OctoPrint)
            if (!this._webcamUrl) {
                this._webcamUrl = fallbackUrl;
            }

            callback();
        });
    }

    /**
     * Loads and displays the webcam snapshot.
     */
    _loadWebcamSnapshot() {
        if (!this._webcamUrl) {
            this._webcamPlaceholder.text = 'Webcam not configured';
            return;
        }

        this._client.getSnapshot(this._webcamUrl, (error, bytes) => {
            if (error) {
                this._webcamPlaceholder.text = `Error: ${error.message}`;
                this._webcamPlaceholder.visible = true;
                this._webcamImage.visible = false;
                return;
            }

            try {
                // Use unique temp file to avoid caching
                const timestamp = Date.now();
                const tempPath = `/tmp/octoprint-webcam-${timestamp}.jpg`;
                const file = Gio.File.new_for_path(tempPath);
                const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
                stream.write_bytes(bytes, null);
                stream.close(null);

                // Load pixbuf and scale it
                const pixbuf = GdkPixbuf.Pixbuf.new_from_file(tempPath);
                const width = pixbuf.get_width();
                const height = pixbuf.get_height();

                // Scale to max 320 width while preserving aspect ratio
                const maxWidth = 320;
                const ratio = Math.min(1, maxWidth / width);
                const scaledWidth = Math.round(width * ratio);
                const scaledHeight = Math.round(height * ratio);

                // Scale the pixbuf itself to correct dimensions
                const scaledPixbuf = pixbuf.scale_simple(
                    scaledWidth,
                    scaledHeight,
                    GdkPixbuf.InterpType.BILINEAR
                );

                // Save scaled image to a new temp file
                const scaledPath = `/tmp/octoprint-webcam-scaled-${timestamp}.jpg`;
                scaledPixbuf.savev(scaledPath, 'jpeg', [], []);
                const scaledFile = Gio.File.new_for_path(scaledPath);

                // Create St.Icon - use scaledWidth as icon_size since image is already scaled
                const gicon = Gio.FileIcon.new(scaledFile);
                const icon = new St.Icon({
                    gicon: gicon,
                    icon_size: scaledWidth,
                });

                // Replace child in bin
                this._webcamImage.set_child(icon);
                this._webcamImage.set_size(scaledWidth, scaledHeight);

                this._webcamImage.visible = true;
                this._webcamPlaceholder.visible = false;

                // Clean up temp files after a delay
                let cleanupId = 0;
                cleanupId = GLib.timeout_add(GLib.PRIORITY_LOW, 5000, () => {
                    try {
                        file.delete(null);
                        scaledFile.delete(null);
                    } catch (e) {
                        // Ignore cleanup errors
                    }
                    this._cleanupTimeoutIds.delete(cleanupId);
                    return GLib.SOURCE_REMOVE;
                });
                this._cleanupTimeoutIds.add(cleanupId);
            } catch (e) {
                this._webcamPlaceholder.text = `Display error: ${e.message}`;
                this._webcamPlaceholder.visible = true;
                this._webcamImage.visible = false;
            }
        });
    }

    /**
     * Cleans up resources when extension is disabled.
     */
    destroy() {
        this._stopPolling();

        // Remove any pending webcam temp-file cleanup timeouts
        for (const id of this._cleanupTimeoutIds) {
            GLib.source_remove(id);
        }
        this._cleanupTimeoutIds.clear();

        if (this._menuOpenStateId) {
            this.menu.disconnect(this._menuOpenStateId);
            this._menuOpenStateId = 0;
        }

        if (this._settingsChangedId) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
        }

        if (this._client) {
            this._client.destroy();
            this._client = null;
        }

        super.destroy();
    }
});

/**
 * Main extension class.
 */
export default class OctoPrintExtension extends Extension {
    /**
     * Called when extension is enabled.
     */
    enable() {
        this._indicator = new OctoPrintIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    /**
     * Called when extension is disabled.
     */
    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
