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

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { AutoDDCIndicator } from './src/indicator.js';
import { Scheduler } from './src/scheduler.js';

const INTERNAL_KEYS = [
    'cached-sunrise-time',
    'cached-sunset-time',
    'city-name',
];


export default class AutoDDCExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new AutoDDCIndicator(this._settings);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
        this._scheduler = new Scheduler(this._settings, this.metadata);

        this._settings.connectObject('changed', (_settings, key) => {
            if (INTERNAL_KEYS.includes(key))
                return;

            this._scheduler.destroy();
            this._scheduler = new Scheduler(this._settings, this.metadata);
        }, this);
    }

    disable() {
        this._settings.disconnectObject(this);

        if (this._settings.get_boolean('reset-on-exit'))
            this._scheduler.resetBrightness();

        this._scheduler.destroy();
        this._scheduler = null;

        this._indicator.destroy();
        this._indicator = null;

        this._settings = null;
    }
}
