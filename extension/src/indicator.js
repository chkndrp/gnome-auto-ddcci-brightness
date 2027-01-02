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
import GObject from 'gi://GObject';

import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';


const AutoDDCToggle = GObject.registerClass(
    class AutoDDCToggle extends QuickSettings.QuickToggle {
        constructor(settings) {
            super({
                title: _('Auto DDC/CI'),
                iconName: 'display-brightness-symbolic',
                toggleMode: true,
            });

            settings.bind('extension-enabled', this, 'checked', Gio.SettingsBindFlags.DEFAULT);
        }
    },
);

export const AutoDDCIndicator = GObject.registerClass(
    class AutoDDCIndicator extends QuickSettings.SystemIndicator {
        constructor(settings) {
            super();
            this.quickSettingsItems.push(new AutoDDCToggle(settings));
        }

        destroy() {
            this.quickSettingsItems.forEach(item => item.destroy());
            super.destroy();
        }
    },
);
