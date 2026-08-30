import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import { Extension, gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const DOODLES_URL = 'https://doodles.google/';
const REFRESH_INTERVAL_HOURS = 2;

const DoodleIndicator = GObject.registerClass(
class DoodleIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, _('Google Doodles'));

        // Top bar icon
        this._icon = new St.Icon({
            icon_name: 'applications-graphics-symbolic',
            style_class: 'system-status-icon',
        });
        this.add_child(this._icon);

        this._httpSession = new Soup.Session({
            user_agent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            timeout: 15,
        });

        // Ensure cache directory exists for temporary doodle images
        this._cacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'gnome-shell-google-doodles']);
        GLib.mkdir_with_parents(this._cacheDir, 0o755);

        this._buildMenu();
        this._loadDoodles();

        // Periodic refresh timer
        this._timeoutId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            REFRESH_INTERVAL_HOURS * 3600,
            () => {
                this._loadDoodles();
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _buildMenu() {
        this._contentSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._contentSection);

        // Status / Loading placeholder
        this._statusItem = new PopupMenu.PopupMenuItem(_('Loading latest doodles...'), {
            reactive: false,
        });
        this._contentSection.addMenuItem(this._statusItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Refresh action
        const refreshItem = new PopupMenu.PopupMenuItem(_('Refresh Doodles'));
        refreshItem.connect('activate', () => this._loadDoodles());
        this.menu.addMenuItem(refreshItem);

        // Browse archive link
        const openSiteItem = new PopupMenu.PopupMenuItem(_('Open Google Doodles Library ↗'));
        openSiteItem.connect('activate', () => {
            Gio.AppInfo.launch_default_for_uri(DOODLES_URL, null);
        });
        this.menu.addMenuItem(openSiteItem);
    }

    async _loadDoodles() {
        this._statusItem.label.text = _('Checking for latest doodles...');
        const message = Soup.Message.new('GET', DOODLES_URL);

        try {
            const bytes = await this._httpSession.send_and_read_async(
                message,
                GLib.PRIORITY_DEFAULT,
                null
            );

            if (message.get_status() !== Soup.Status.OK) {
                throw new Error(`HTTP Status ${message.get_status()}`);
            }

            const html = new TextDecoder('utf-8').decode(bytes.get_data());
            const doodles = this._parseDoodlesFromHtml(html);

            if (doodles.length === 0) {
                this._statusItem.label.text = _('No recent doodles found');
                return;
            }

            this._renderDoodles(doodles);
        } catch (error) {
            console.error(`[GoogleDoodles] Failed to fetch doodles: ${error.message}`);
            this._statusItem.label.text = _('Could not load doodles (click Refresh)');
        }
    }

    _parseDoodlesFromHtml(html) {
        const datedDoodles = [];
        const seenUrls = new Set();

        // Match only actual chronological doodle cards (doodle-card-cta)
        const cardRegex = /<a[^>]+class=["'][^"']*doodle-card-cta[^"']*["'][^>]*href=["'](\/doodle\/[^/"']+[\/]?)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let match;

        while ((match = cardRegex.exec(html)) !== null) {
            const relativeUrl = match[1];
            const inner = match[2];

            if (seenUrls.has(relativeUrl)) continue;
            seenUrls.add(relativeUrl);

            const imgMatch = /<img[^>]+src=["']([^"']+)["']/i.exec(inner);
            const dateMatch = /class=["'][^"']*doodle-card-content__date[^"']*["'][^>]*>([^<]+)</i.exec(inner);
            const eventMatch = /class=["'][^"']*doodle-card-content__event[^"']*["'][^>]*>([^<]+)</i.exec(inner);

            let imgUrl = imgMatch ? imgMatch[1].trim() : '';
            let date = dateMatch ? dateMatch[1].trim() : '';
            let title = eventMatch ? eventMatch[1].trim() : '';

            if (imgUrl.startsWith('//')) {
                imgUrl = `https:${imgUrl}`;
            }

            if (!title) {
                const slug = relativeUrl.replace(/^\/doodle\/|\/$/g, '');
                title = slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
            }

            title = title.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

            datedDoodles.push({
                title,
                date,
                url: `https://doodles.google${relativeUrl}`,
                imageUrl: imgUrl,
                timestamp: date ? (Date.parse(date) || 0) : 0,
            });
        }

        // Sort dated doodles descending so newest is always first
        datedDoodles.sort((a, b) => b.timestamp - a.timestamp);

        return datedDoodles;
    }

    _renderDoodles(doodles) {
        this._contentSection.removeAll();

        if (doodles.length === 0) return;

        // Featured (Latest) Doodle
        const featured = doodles[0];

        const featuredBox = new St.BoxLayout({
            vertical: true,
            style_class: 'doodle-menu-box',
            x_expand: true,
        });

        const headerText = featured.date ? `Latest Doodle (${featured.date})` : _('Latest Doodle');
        const headerLabel = new St.Label({
            text: headerText,
            style_class: 'doodle-header-title',
        });
        featuredBox.add_child(headerLabel);

        const titleLabel = new St.Label({
            text: featured.title,
            style_class: 'doodle-title-label',
        });
        titleLabel.clutter_text.line_wrap = true;
        featuredBox.add_child(titleLabel);

        // Featured Image Widget
        if (featured.imageUrl) {
            const imageBin = new St.Bin({
                style_class: 'doodle-image-container',
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                y_expand: false,
            });
            featuredBox.add_child(imageBin);
            this._loadImageIcon(featured.imageUrl, imageBin);
        }

        const featuredItem = new PopupMenu.PopupBaseMenuItem({
            activate: true,
            hover: true,
        });
        featuredItem.add_child(featuredBox);
        featuredItem.connect('activate', () => {
            Gio.AppInfo.launch_default_for_uri(featured.url, null);
        });
        this._contentSection.addMenuItem(featuredItem);

        // Additional recent doodles
        if (doodles.length > 1) {
            this._contentSection.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            const recentHeader = new PopupMenu.PopupMenuItem(_('Recent Doodles:'), {
                reactive: false,
            });
            this._contentSection.addMenuItem(recentHeader);

            for (let i = 1; i < doodles.length; i++) {
                const doodle = doodles[i];
                const labelText = doodle.date
                    ? `• ${doodle.date}: ${doodle.title}`
                    : `• ${doodle.title}`;
                const item = new PopupMenu.PopupMenuItem(labelText);
                item.connect('activate', () => {
                    Gio.AppInfo.launch_default_for_uri(doodle.url, null);
                });
                this._contentSection.addMenuItem(item);
            }
        }
    }

    async _loadImageIcon(imageUrl, containerBin) {
        const message = Soup.Message.new('GET', imageUrl);
        try {
            const bytes = await this._httpSession.send_and_read_async(
                message,
                GLib.PRIORITY_DEFAULT,
                null
            );

            if (message.get_status() !== Soup.Status.OK) {
                return;
            }

            const data = bytes.get_data();
            const ext = imageUrl.endsWith('.png') ? '.png' : (imageUrl.endsWith('.gif') ? '.gif' : '.jpg');
            const filePath = GLib.build_filenamev([this._cacheDir, `featured_doodle${ext}`]);
            
            GLib.file_set_contents(filePath, data);

            const file = Gio.File.new_for_path(filePath);
            const fileIcon = new Gio.FileIcon({ file });
            const icon = new St.Icon({
                gicon: fileIcon,
                icon_size: 150,
            });

            containerBin.set_child(icon);
        } catch (e) {
            console.error(`[GoogleDoodles] Failed to load image: ${e.message}`);
        }
    }

    destroy() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }

        if (this._httpSession) {
            this._httpSession.abort();
            this._httpSession = null;
        }

        super.destroy();
    }
});

export default class GoogleDoodlesExtension extends Extension {
    enable() {
        this._indicator = new DoodleIndicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
