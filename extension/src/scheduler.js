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
import GLib from 'gi://GLib';

import { Ddc } from './ddc.js';
import { LocationProvider } from './location.js';

import { 
    createSession, 
    fetchSunTimes, 
} from './network.js';

import {
    BRIGHTNESS_STEP,
    HOTPLUG_CHECK_DELAY_SECONDS,
    MANUAL_RESET_BRIGHTNESS,
    MAX_RETRY_SECONDS,
    SUN_TIMES_UPDATE_DELAY_MS,
} from './constants.js';


export class Scheduler {
    constructor(settings, metadata) {
        this._settings = settings;
        this._name = metadata.name;
        this._cancellable = new Gio.Cancellable();
        this._ddc = new Ddc(this._cancellable);
        this._session = createSession(metadata);
        this._location = new LocationProvider(settings, () => this._queueSunTimesUpdate(), this._name);
        this._monitorStates = {};
        this._isTransitioning = false;
        this._fetchFailures = 0;
        this._retryNotBefore = 0;
        this._stepId = null;
        this._hotplugId = null;
        this._initialCheckId = null;
        this._fetchDelayId = null;

        if (!this._ddc.available)
            console.error(`${this._name}: 'ddcutil' not found in PATH.`);

        global.backend.get_monitor_manager().connectObject(
            'monitors-changed', () => this._queueHotplugCheck(), this,
        );

        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
            this._onMinute();
            return GLib.SOURCE_CONTINUE;
        });

        if (settings.get_boolean('extension-enabled') && this._ddc.available) {
            this._location.start();
            this._queueSunTimesUpdate();

            this._initialCheckId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                this._initialCheckId = null;
                this._checkTime();

                return GLib.SOURCE_REMOVE;
            });
        }
    }

    destroy() {
        this._cancellable.cancel();

        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        if (this._stepId) {
            GLib.source_remove(this._stepId);
            this._stepId = null;
        }
        if (this._hotplugId) {
            GLib.source_remove(this._hotplugId);
            this._hotplugId = null;
        }
        if (this._initialCheckId) {
            GLib.source_remove(this._initialCheckId);
            this._initialCheckId = null;
        }
        if (this._fetchDelayId) {
            GLib.source_remove(this._fetchDelayId);
            this._fetchDelayId = null;
        }

        global.backend.get_monitor_manager().disconnectObject(this);
        this._location.destroy();
        this._session.abort();
    }

    async resetBrightness() {
        const ids = Object.keys(this._monitorStates);
        const ddc = new Ddc();

        for (const id of ids)
            await ddc.setBrightness(id, MANUAL_RESET_BRIGHTNESS);
    }

    _onMinute() {
        if (!this._settings.get_boolean('extension-enabled'))
            return;

        this._checkTime();

        const now = GLib.DateTime.new_now_local();
        if ((now.get_hour() === 3 && now.get_minute() === 0) ||
            (!this._settings.get_string('cached-sunrise-time') &&
            GLib.get_monotonic_time() >= this._retryNotBefore))
            this._queueSunTimesUpdate();
    }

    _queueHotplugCheck() {
        if (this._hotplugId)
            GLib.source_remove(this._hotplugId);

        this._hotplugId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, HOTPLUG_CHECK_DELAY_SECONDS, () => {
            this._hotplugId = null;
            this._checkTime();
            return GLib.SOURCE_REMOVE;
        });
    }

    _getMinutes(prefix) {
        if (this._settings.get_string('schedule-mode') === 'clock')
            return this._settings.get_int(`${prefix}-hour`) * 60 + this._settings.get_int(`${prefix}-minute`);

        const [hour, minute] = this._settings.get_string(`cached-${prefix}-time`).split(':').map(part => parseInt(part));
        const minutes = hour * 60 + minute;

        return Number.isNaN(minutes) ? null : minutes;
    }

    _checkTime() {
        if (!this._settings.get_boolean('extension-enabled') || this._isTransitioning || !this._ddc.available)
            return;

        const now = GLib.DateTime.new_now_local();
        const nowMins = now.get_hour() * 60 + now.get_minute();
        const nowSecs = now.get_second();
        const sunriseMins = this._getMinutes('sunrise');
        const sunsetMins = this._getMinutes('sunset');

        if (sunriseMins === null || sunsetMins === null)
            return;

        const isDaytime = nowMins >= sunriseMins && nowMins < sunsetMins;
        const brighten = this._settings.get_boolean('auto-brighten-sunrise');
        const dim = this._settings.get_boolean('auto-dim-sunset');
        const isNearMinute = target => nowMins === target || (nowMins === target + 1 && nowSecs >= 30);

        if (brighten && isNearMinute(sunriseMins))
            this._startTransition(true);
        else if (dim && isNearMinute(sunsetMins))
            this._startTransition(false);
        else if (isDaytime && brighten && this._settings.get_boolean('catch-up-sunrise'))
            this._startTransition(true);
        else if (!isDaytime && dim && this._settings.get_boolean('catch-up-sunset'))
            this._startTransition(false);
    }

    async _startTransition(isBrightening) {
        this._isTransitioning = true;

        const disabled = this._settings.get_strv('disabled-monitors');
        const monitors = (await this._ddc.detectIds()).filter(id => !disabled.includes(id));

        for (const id in this._monitorStates) {
            if (!monitors.includes(id))
                delete this._monitorStates[id];
        }

        for (const id of monitors) {
            if (this._monitorStates[id] === undefined)
                this._monitorStates[id] = await this._ddc.getBrightness(id);
        }

        if (!this._cancellable.is_cancelled())
            this._queueStep(isBrightening);
    }

    _queueStep(isBrightening) {
        const delay = Math.max(1, this._settings.get_int('dim-step-delay'));

        if (this._stepId)
            GLib.source_remove(this._stepId);

        this._stepId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay, () => {
            this._stepId = null;
            this._step(isBrightening);
            return GLib.SOURCE_REMOVE;
        });
    }

    async _step(isBrightening) {
        const target = this._settings.get_int(isBrightening ? 'max-brightness' : 'min-brightness');
        let workDone = false;

        for (const id in this._monitorStates) {
            const current = await this._ddc.getBrightness(id);

            if (this._cancellable.is_cancelled())
                return;

            if (current === null || Math.abs(current - this._monitorStates[id]) > 10)
                continue;

            if (isBrightening ? current < target : current > target) {
                const next = isBrightening
                    ? Math.min(target, current + BRIGHTNESS_STEP)
                    : Math.max(target, current - BRIGHTNESS_STEP);
                this._monitorStates[id] = next;

                await this._ddc.setBrightness(id, next);
                workDone = true;
            }
        }

        if (this._cancellable.is_cancelled())
            return;

        if (workDone)
            this._queueStep(isBrightening);
        else
            this._isTransitioning = false;
    }

    _queueSunTimesUpdate() {
        if (!this._location.getCoordinates())
            return;

        if (this._fetchDelayId)
            GLib.source_remove(this._fetchDelayId);

        this._fetchDelayId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SUN_TIMES_UPDATE_DELAY_MS, () => {
            this._fetchDelayId = null;
            this._updateSunTimes();

            return GLib.SOURCE_REMOVE;
        });
    }

    async _updateSunTimes() {
        const coordinates = this._location.getCoordinates();

        if (!coordinates)
            return;

        try {
            const times = await fetchSunTimes(this._session, ...coordinates);

            if (this._cancellable.is_cancelled())
                return;

            this._fetchFailures = 0;

            if (!times)
                this._delayRetry(MAX_RETRY_SECONDS);

            this._settings.set_string('cached-sunset-time', times?.sunset ?? '');
            this._settings.set_string('cached-sunrise-time', times?.sunrise ?? '');
        } catch (e) {
            if (this._cancellable.is_cancelled())
                return;

            this._delayRetry(e.retryAfter || Math.min(60 * 2 ** this._fetchFailures++, MAX_RETRY_SECONDS));
            console.error(`${this._name}: API Error: ${e.message}`);
        }
    }

    _delayRetry(seconds) {
        this._retryNotBefore = GLib.get_monotonic_time() + seconds * GLib.USEC_PER_SEC;
    }
}
