/*
 * Sync external monitor brightness with daylight cycles via DDC/CI.
 * Copyright (C) 2027 chkndrp
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
*/

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import GLib from 'gi://GLib';

import {
    ExtensionPreferences,
    gettext as _,
} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { Ddc } from './src/ddc.js';
import { createSession, geocodeCity } from './src/network.js';

const SCHEDULE_MODES = ['automatic', 'city', 'clock'];


export default class AutoDDCPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const iconsDir = this.dir.get_child('icons');
        const iconsPath = iconsDir.get_path();

        const iconTheme = Gtk.IconTheme.get_for_display(window.get_display());
        iconTheme.add_search_path(iconsPath);

        const createIcon = name => new Gtk.Image({
            gicon: Gio.FileIcon.new(iconsDir.get_child(`${name}.svg`)),
        });

        const signalIds = [];
        const connectSetting = (signal, callback) => {
            signalIds.push(settings.connect(signal, callback));
        };

        const session = createSession(this.metadata);
        const cancellable = new Gio.Cancellable();

        window.connect('close-request', () => {
            cancellable.cancel();
            session.abort();
            signalIds.forEach(id => settings.disconnect(id));

            const paths = iconTheme.get_search_path();
            const index = paths.lastIndexOf(iconsPath);
            if (index !== -1) {
                paths.splice(index, 1);
                iconTheme.set_search_path(paths);
            }

            return false;
        });
        
        const pageGeneral = new Adw.PreferencesPage({ 
            title: _('General'), 
            icon_name: 'display-symbolic',
        });
        const masterGroup = new Adw.PreferencesGroup({ 
            title: _('Master Control'),
        });
        const masterToggle = new Adw.SwitchRow({
            title: _('_Auto DDC/CI Brightness'),
            subtitle: _('Adjust external monitor brightness on a daily schedule'),
            use_underline: true,
        });
        masterToggle.add_prefix(createIcon('media-playback-start-symbolic'));
        const monitorGroup = new Adw.PreferencesGroup({ 
            title: _('Monitors'), 
            description: _('Scanning for DDC/CI monitors…'),
        });

        settings.bind(
            'extension-enabled', masterToggle, 'active',
            Gio.SettingsBindFlags.DEFAULT,
        );
        masterGroup.add(masterToggle);
        pageGeneral.add(masterGroup);
        pageGeneral.add(monitorGroup);

        const scanMonitors = async () => {
            const ddc = new Ddc(cancellable);
            if (!ddc.available) {
                monitorGroup.set_description(_('Install “ddcutil” to manage monitors'));
                return;
            }

            try {
                const monitors = await ddc.listMonitors();
                const disabledList = settings.get_strv('disabled-monitors');

                for (const { id, model } of monitors) {
                    const row = new Adw.SwitchRow({
                        title: model || _('Monitor %s').replace('%s', id),
                        subtitle: _('ID: %s').replace('%s', id),
                        use_markup: false,
                    });
                    row.add_prefix(createIcon('display-symbolic'));
                    
                    row.active = !disabledList.includes(id);

                    row.connect('notify::active', () => {
                        let currentDisabled = settings.get_strv('disabled-monitors');

                        if (!row.active) {
                            if (!currentDisabled.includes(id)) currentDisabled.push(id);
                        } else {
                            currentDisabled = currentDisabled.filter(x => x !== id);
                        }

                        settings.set_strv('disabled-monitors', currentDisabled);
                    });

                    monitorGroup.add(row);
                }

                monitorGroup.set_description(monitors.length ? _('Choose which monitors to manage:') : _('No monitors found:'));
            } catch (e) {
                if (!cancellable.is_cancelled())
                    monitorGroup.set_description(_('Scan failed: %s').replace('%s', e.message));
            }
        };

        scanMonitors();

        const locationGroup = new Adw.PreferencesGroup({
            title: _('Schedule'),
        });
        const modeRow = new Adw.ComboRow({
            title: _('Schedule mode'),
            model: Gtk.StringList.new([
                _('Automatic (GeoClue)'),
                _('Manual (City)'),
                _('Manual (Clock)'),
            ]),
            selected: SCHEDULE_MODES.indexOf(settings.get_string('schedule-mode')),
        });
        modeRow.add_prefix(createIcon('preferences-system-time-symbolic'));
        const cityRow = new Adw.EntryRow({
            title: _('City or town'),
            text: settings.get_string('city-name'),
            show_apply_button: true,
        });
        cityRow.add_prefix(createIcon('find-location-symbolic'));
        const cityResultRow = new Adw.ActionRow({
            title: _('Selected Location'),
            use_markup: false,
        });
        cityResultRow.add_prefix(createIcon('mark-location-symbolic'));
        const locationServicesRow = new Adw.ActionRow({
            title: _('Location services'),
            subtitle: `${_('Manual lookup location data provided by')} <a href="https://nominatim.openstreetmap.org/">Nominatim</a>`,
            use_markup: true,
        });
        locationServicesRow.add_prefix(createIcon('info-outline-symbolic'));
        const statusLabel = new Gtk.Label({
            label: '...', xalign: 0,
        });
        const statusRow = new Adw.ActionRow({
            title: _('Solar Times'),
        });
        statusRow.add_prefix(createIcon('info-outline-symbolic'));
        const configGroup = new Adw.PreferencesGroup({
            title: _('Configuration'),
        });
        const rowSpeed = new Adw.SpinRow({
            title: _('Step delay (seconds)'),
            subtitle: _('Time between each brightness adjustment step'),
            adjustment: new Gtk.Adjustment({ 
                lower: 1, 
                upper: 600, 
                step_increment: 1,
            }),
        });
        rowSpeed.add_prefix(createIcon('view-refresh-symbolic'));
        const resetToggle = new Adw.SwitchRow({
            title: _('_Reset on Disable'),
            subtitle: _('Restore monitors to 100% brightness'),
            use_underline: true,
        });
        resetToggle.add_prefix(createIcon('edit-undo-symbolic'));

        const clearCachedTimes = () => {
            settings.set_string('cached-sunrise-time', '');
            settings.set_string('cached-sunset-time', '');
        };
        const saveCity = (city, location) => {
            clearCachedTimes();
            settings.set_string('city-name', city);
            settings.set_value('city-location', new GLib.Variant('(sdd)', location));
        };

        let lookupPending = false;
        const updateCityRow = () => {
            const isCity = settings.get_string('schedule-mode') === 'city';
            cityRow.sensitive = !lookupPending;
            cityRow.visible = isCity;
            cityResultRow.visible = isCity;
            locationServicesRow.visible = isCity;
        };
        const showCityLocation = () => {
            const [name] = settings.get_value('city-location').deepUnpack();
            cityResultRow.subtitle = name || _('Type a city above and press enter');
        };

        const lookupCity = async () => {
            if (lookupPending)
                return;

            const city = cityRow.text.trim();
            if (!city) {
                saveCity('', ['', 0, 0]);
                return;
            }

            lookupPending = true;
            updateCityRow();
            cityResultRow.subtitle = _('Searching…');

            try {
                const location = await geocodeCity(session, city);
                if (cancellable.is_cancelled())
                    return;

                if (location) {
                    saveCity(city, location);
                    showCityLocation();
                } else {
                    cityResultRow.subtitle = _('No city or town found with that name');
                }
            } catch (e) {
                if (cancellable.is_cancelled())
                    return;

                console.warn(`${this.metadata.name}: City lookup failed: ${e.message}`);
                cityResultRow.subtitle = _('City lookup failed: %s').replace('%s', e.message);
            }

            lookupPending = false;
            updateCityRow();
        };
        cityRow.connect('apply', lookupCity);
        cityRow.connect('entry-activated', lookupCity);

        modeRow.connect('notify::selected', () => {
            const mode = SCHEDULE_MODES[modeRow.selected];
            if (mode === settings.get_string('schedule-mode'))
                return;

            clearCachedTimes();
            settings.set_string('schedule-mode', mode);
        });
        connectSetting('changed::schedule-mode', () => {
            modeRow.selected = SCHEDULE_MODES.indexOf(settings.get_string('schedule-mode'));
            updateCityRow();
        });
        connectSetting('changed::city-location', showCityLocation);
        updateCityRow();
        showCityLocation();

        settings.bind(
            'dim-step-delay', rowSpeed, 'value',
            Gio.SettingsBindFlags.DEFAULT,
        );

        settings.bind(
            'reset-on-exit', resetToggle, 'active',
            Gio.SettingsBindFlags.DEFAULT,
        );

        locationGroup.add(modeRow);
        locationGroup.add(cityRow);
        locationGroup.add(cityResultRow);
        locationGroup.add(locationServicesRow);
        statusRow.add_suffix(statusLabel);
        locationGroup.add(statusRow);
        pageGeneral.add(locationGroup);
        configGroup.add(rowSpeed);
        configGroup.add(resetToggle);
        pageGeneral.add(configGroup);

        const createSolarPage = (isSunrise) => {
            const page = new Adw.PreferencesPage({ 
                title: isSunrise ? _('Sunrise') : _('Sunset'),
                icon_name: isSunrise ? 'weather-clear-symbolic' : 'weather-clear-night-symbolic',
            });
            const group = new Adw.PreferencesGroup({
                title: isSunrise ? _('Morning') : _('Evening'),
            });
            const toggle = new Adw.SwitchRow({
                title: isSunrise ? _('Sunrise _Brightening') : _('Sunset _Dimming'),
                use_underline: true,
            });
            const bri = new Adw.SpinRow({
                title: _('Target brightness (%)'),
                adjustment: new Gtk.Adjustment({
                    lower: 0,
                    upper: 100,
                    step_increment: 5,
                }),
            });
            const hour = new Adw.SpinRow({
                title: _('Target hour'), 
                adjustment: new Gtk.Adjustment({
                    lower: 0,
                    upper: 23,
                    step_increment: 1,
                }),
            });
            const min = new Adw.SpinRow({
                title: _('Target minute'),
                adjustment: new Gtk.Adjustment({
                    lower: 0,
                    upper: 59,
                    step_increment: 1,
                }),
            });
            const catchUp = new Adw.SwitchRow({ 
                title: _('Catch-_Up'),
                subtitle: _('Start the transition immediately if the target time has passed'),
                use_underline: true,
            });

            toggle.add_prefix(createIcon('media-playback-start-symbolic'));
            bri.add_prefix(createIcon('display-brightness-symbolic'));
            hour.add_prefix(createIcon('preferences-system-time-symbolic'));
            min.add_prefix(createIcon('alarm-symbolic'));
            catchUp.add_prefix(createIcon('view-refresh-symbolic'));

            settings.bind(
                isSunrise ? 'auto-brighten-sunrise' : 'auto-dim-sunset',
                toggle, 'active', Gio.SettingsBindFlags.DEFAULT,
            );
            settings.bind(
                isSunrise ? 'max-brightness' : 'min-brightness', 
                bri, 'value', Gio.SettingsBindFlags.DEFAULT,
            );
            settings.bind(
                isSunrise ? 'sunrise-hour' : 'sunset-hour',
                hour, 'value', Gio.SettingsBindFlags.DEFAULT,
            );
            settings.bind(
                isSunrise ? 'sunrise-minute' : 'sunset-minute',
                min, 'value', Gio.SettingsBindFlags.DEFAULT,
            );
            settings.bind(
                isSunrise ? 'catch-up-sunrise' : 'catch-up-sunset',
                catchUp, 'active', Gio.SettingsBindFlags.DEFAULT,
            );

            group.add(toggle);
            group.add(bri);

            const updateTimeVisibility = () => {
                const manual = settings.get_string('schedule-mode') === 'clock';
                hour.visible = manual;
                min.visible = manual;
            };
            connectSetting('changed::schedule-mode', updateTimeVisibility);
            updateTimeVisibility();

            group.add(hour);
            group.add(min);
            group.add(catchUp); 

            page.add(group);
            return page;
        };

        const getTime = prefix => {
            if (settings.get_string('schedule-mode') !== 'clock')
                return settings.get_string(`cached-${prefix}-time`) || '--';

            return [`${prefix}-hour`, `${prefix}-minute`]
                .map(key => settings.get_int(key).toString().padStart(2, '0'))
                .join(':');
        };

        const updateLabel = () => {
            statusLabel.set_text(_('Rise: %s | Set: %s').replace('%s', getTime('sunrise')).replace('%s', getTime('sunset')));
            statusRow.subtitle = settings.get_string('schedule-mode') === 'clock'
                ? ''
                : `${_('Data provided by')} <a href="https://sunrise-sunset.org">Sunrise-Sunset.org</a>`;
        };

        connectSetting('changed', updateLabel);
        updateLabel();

        window.add(pageGeneral);
        window.add(createSolarPage(true));
        window.add(createSolarPage(false));
    }
}
