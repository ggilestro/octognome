/**
 * OctoPrint API Client Module
 *
 * Handles all communication with the OctoPrint REST API.
 */

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

/**
 * OctoPrint API client class.
 */
export class OctoPrintClient {
    /**
     * Creates a new OctoPrint API client.
     *
     * Args:
     *     serverUrl (string): Base URL of the OctoPrint server.
     *     apiKey (string): API key for authentication.
     */
    constructor(serverUrl, apiKey) {
        this._serverUrl = this._normalizeUrl(serverUrl);
        this._apiKey = apiKey;
        this._session = new Soup.Session();
        this._session.timeout = 10;
    }

    /**
     * Normalizes a URL by adding http:// if missing and removing trailing slash.
     *
     * Args:
     *     url (string): URL to normalize.
     *
     * Returns:
     *     string: Normalized URL.
     */
    _normalizeUrl(url) {
        if (!url) return '';
        let normalized = url.trim();
        if (!normalized.match(/^https?:\/\//i)) {
            normalized = `http://${normalized}`;
        }
        return normalized.replace(/\/$/, '');
    }

    /**
     * Updates the server configuration.
     *
     * Args:
     *     serverUrl (string): Base URL of the OctoPrint server.
     *     apiKey (string): API key for authentication.
     */
    setConfig(serverUrl, apiKey) {
        this._serverUrl = this._normalizeUrl(serverUrl);
        this._apiKey = apiKey;
    }

    /**
     * Creates an HTTP message with proper headers.
     *
     * Args:
     *     method (string): HTTP method (GET, POST, etc.).
     *     endpoint (string): API endpoint path.
     *
     * Returns:
     *     Soup.Message: Configured HTTP message.
     */
    _createMessage(method, endpoint) {
        const url = `${this._serverUrl}${endpoint}`;
        const message = Soup.Message.new(method, url);

        if (this._apiKey) {
            message.request_headers.append('X-Api-Key', this._apiKey);
        }
        message.request_headers.append('Accept', 'application/json');

        return message;
    }

    /**
     * Performs an async HTTP request and returns JSON data.
     *
     * Args:
     *     endpoint (string): API endpoint path.
     *     callback (function): Callback with (error, data) signature.
     */
    _getJson(endpoint, callback) {
        if (!this._serverUrl || !this._apiKey) {
            callback(new Error('Server URL or API key not configured'), null);
            return;
        }

        const message = this._createMessage('GET', endpoint);

        this._session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null,
            (session, result) => {
                try {
                    const bytes = session.send_and_read_finish(result);

                    if (message.status_code !== 200) {
                        callback(new Error(`HTTP ${message.status_code}: ${message.reason_phrase}`), null);
                        return;
                    }

                    const decoder = new TextDecoder('utf-8');
                    const text = decoder.decode(bytes.get_data());
                    const data = JSON.parse(text);

                    callback(null, data);
                } catch (e) {
                    callback(e, null);
                }
            }
        );
    }

    /**
     * Fetches binary data from a URL.
     *
     * Args:
     *     url (string): Full URL to fetch.
     *     callback (function): Callback with (error, bytes) signature.
     */
    _getBytes(url, callback) {
        if (!url) {
            callback(new Error('No URL provided'), null);
            return;
        }

        let message;
        try {
            message = Soup.Message.new('GET', url);
            if (!message) {
                callback(new Error(`Invalid URL: ${url}`), null);
                return;
            }
        } catch (e) {
            callback(new Error(`Invalid URL: ${url}`), null);
            return;
        }

        // Add API key if fetching from OctoPrint server
        if (this._apiKey) {
            message.request_headers.append('X-Api-Key', this._apiKey);
        }

        this._session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null,
            (session, result) => {
                try {
                    const bytes = session.send_and_read_finish(result);

                    if (message.status_code !== 200) {
                        callback(new Error(`HTTP ${message.status_code} for ${url}`), null);
                        return;
                    }

                    callback(null, bytes);
                } catch (e) {
                    callback(new Error(`Request failed: ${e.message}`), null);
                }
            }
        );
    }

    /**
     * Gets the current print job status.
     *
     * Args:
     *     callback (function): Callback with (error, jobData) signature.
     *
     * Returns via callback:
     *     object: Job data including file, progress, and state.
     */
    getJobStatus(callback) {
        this._getJson('/api/job', callback);
    }

    /**
     * Gets the current printer state.
     *
     * Args:
     *     callback (function): Callback with (error, printerData) signature.
     *
     * Returns via callback:
     *     object: Printer state including temperatures and flags.
     */
    getPrinterState(callback) {
        this._getJson('/api/printer', callback);
    }

    /**
     * Gets the OctoPrint server settings.
     *
     * Args:
     *     callback (function): Callback with (error, settings) signature.
     *
     * Returns via callback:
     *     object: Server settings including webcam configuration.
     */
    getSettings(callback) {
        this._getJson('/api/settings', callback);
    }

    /**
     * Gets the server version info (useful for connection test).
     *
     * Args:
     *     callback (function): Callback with (error, versionInfo) signature.
     *
     * Returns via callback:
     *     object: Server version information.
     */
    getVersion(callback) {
        this._getJson('/api/version', callback);
    }

    /**
     * Fetches a webcam snapshot.
     * Uses a fresh session to avoid any caching/state issues.
     *
     * Args:
     *     snapshotUrl (string): URL to fetch snapshot from.
     *     callback (function): Callback with (error, bytes) signature.
     *
     * Returns via callback:
     *     GLib.Bytes: Image data as bytes.
     */
    getSnapshot(snapshotUrl, callback) {
        if (!snapshotUrl) {
            callback(new Error('No snapshot URL provided'), null);
            return;
        }

        // Use a fresh session for webcam to avoid any state issues
        const session = new Soup.Session();
        session.timeout = 10;

        let message;
        try {
            message = Soup.Message.new('GET', snapshotUrl);
            if (!message) {
                callback(new Error(`Invalid URL: ${snapshotUrl}`), null);
                return;
            }
        } catch (e) {
            callback(new Error(`Invalid URL: ${snapshotUrl}`), null);
            return;
        }

        // Add API key for OctoPrint authentication
        if (this._apiKey) {
            message.request_headers.append('X-Api-Key', this._apiKey);
        }

        session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null,
            (sess, result) => {
                try {
                    const bytes = sess.send_and_read_finish(result);

                    if (message.status_code !== 200) {
                        callback(new Error(`HTTP ${message.status_code} for ${snapshotUrl}`), null);
                        return;
                    }

                    callback(null, bytes);
                } catch (e) {
                    callback(new Error(`Snapshot request failed: ${e.message}`), null);
                }
            }
        );
    }

    /**
     * Builds the full webcam snapshot URL.
     *
     * Args:
     *     settings (object): Full settings response from OctoPrint /api/settings.
     *     customUrl (string): Optional custom URL override.
     *
     * Returns:
     *     string: Full snapshot URL or null.
     */
    buildSnapshotUrl(settings, customUrl) {
        if (customUrl) {
            return this._makeAbsoluteUrl(customUrl);
        }

        if (!settings) {
            return null;
        }

        let snapshotUrl = null;

        // Reason: OctoPrint 1.9+ moved webcam settings into plugins.
        // Check multiple locations for backwards compatibility.

        // 1. OctoPrint 1.9+ Classic Webcam plugin settings
        if (settings.plugins?.classicwebcam?.snapshot) {
            snapshotUrl = settings.plugins.classicwebcam.snapshot;
        }
        // 2. Legacy webcam settings (OctoPrint < 1.9)
        else if (settings.webcam?.snapshotUrl) {
            snapshotUrl = settings.webcam.snapshotUrl;
        }
        // 3. Alternative legacy path
        else if (settings.webcam?.snapshot) {
            snapshotUrl = settings.webcam.snapshot;
        }

        if (!snapshotUrl) {
            return null;
        }

        return this._makeAbsoluteUrl(snapshotUrl);
    }

    /**
     * Converts a potentially relative URL to absolute, replacing localhost
     * references with the actual server hostname.
     *
     * Args:
     *     url (string): URL to convert.
     *
     * Returns:
     *     string: Absolute URL.
     */
    _makeAbsoluteUrl(url) {
        if (!url) return null;

        // Handle absolute URLs with localhost/127.0.0.1
        // These need to be converted to use the server's hostname
        // and proxied through OctoPrint (port 8080 is usually not exposed)
        if (url.match(/^https?:\/\/(localhost|127\.0\.0\.1)/i)) {
            // Extract the path portion (everything after host:port)
            const pathMatch = url.match(/^https?:\/\/[^/]+(\/.*)?$/);
            const path = pathMatch ? (pathMatch[1] || '/') : '/';

            // For webcam URLs, convert to OctoPrint's proxy path
            // http://127.0.0.1:8080/?action=snapshot -> http://server/webcam/?action=snapshot
            if (path.includes('action=snapshot') || path.includes('action=stream')) {
                const action = path.includes('action=snapshot') ? 'snapshot' : 'stream';
                return `${this._serverUrl}/webcam/?action=${action}`;
            }

            // For other localhost URLs, just replace host with server
            return `${this._serverUrl}${path}`;
        }

        // Already absolute URL (not localhost) - return as-is
        if (url.match(/^https?:\/\//i)) {
            return url;
        }

        // Relative URL starting with /
        if (url.startsWith('/')) {
            return `${this._serverUrl}${url}`;
        }

        // Relative URL without leading /
        return `${this._serverUrl}/${url}`;
    }

    /**
     * Performs a connection test to verify server accessibility.
     *
     * Args:
     *     callback (function): Callback with (error, success, message) signature.
     */
    testConnection(callback) {
        this.getVersion((error, data) => {
            if (error) {
                callback(error, false, `Connection failed: ${error.message}`);
            } else {
                const version = data.server || 'Unknown';
                callback(null, true, `Connected to OctoPrint ${version}`);
            }
        });
    }

    /**
     * Cleans up resources.
     */
    destroy() {
        this._session = null;
    }
}

/**
 * Formats seconds into human-readable time string.
 *
 * Args:
 *     seconds (number): Time in seconds.
 *
 * Returns:
 *     string: Formatted time (e.g., "1h 23m" or "45m").
 */
export function formatTime(seconds) {
    if (seconds === null || seconds === undefined || seconds < 0) {
        return '--';
    }

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    } else if (minutes > 0) {
        return `${minutes}m`;
    } else {
        return '<1m';
    }
}

/**
 * Formats a percentage value.
 *
 * Args:
 *     value (number): Percentage (0-100).
 *
 * Returns:
 *     string: Formatted percentage (e.g., "45%").
 */
export function formatPercent(value) {
    if (value === null || value === undefined) {
        return '--%';
    }
    return `${Math.round(value)}%`;
}
