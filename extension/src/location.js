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

import Gio from 'gi://Gio';


export class LocationProvider {
    constructor(settings, onLocationChanged, name) {
        this._settings = settings;
        this._onLocationChanged = onLocationChanged;
        this._name = name;
        this._cancellable = new Gio.Cancellable();
        this._client = null;
    }

    async start() {
        if (this._settings.get_string('schedule-mode') !== 'automatic')
            return;

        try {
            const { default: Geoclue } = await import('gi://Geoclue');
            const client = await new Promise((resolve, reject) => {
                Geoclue.Simple.new('org.gnome.Shell', Geoclue.AccuracyLevel.CITY, this._cancellable, (_obj, res) => {
                    try {
                        resolve(Geoclue.Simple.new_finish(res));
                    } catch (e) {
                        reject(e);
                    }
                });
            });

            if (this._cancellable.is_cancelled())
                return;

            this._client = client;
            client.connectObject('notify::location', () => this._onLocationChanged(), this);

            if (client.location)
                this._onLocationChanged();
        } catch (e) {
            if (!this._cancellable.is_cancelled())
                console.error(`${this._name}: Geoclue Error: ${e.message}`);
        }
    }

    getCoordinates() {
        const mode = this._settings.get_string('schedule-mode');

        if (mode === 'automatic') {
            const location = this._client?.location;
            return location ? [location.latitude, location.longitude] : null;
        }

        if (mode === 'city') {
            const [name, latitude, longitude] = this._settings.get_value('city-location').deepUnpack();
            return name ? [latitude, longitude] : null;
        }

        return null;
    }

    destroy() {
        this._cancellable.cancel();
        this._client?.disconnectObject(this);
        this._client = null;
    }
}
