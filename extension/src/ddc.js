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

import { 
    BRIGHTNESS_VCP,
    DDCUTIL_MAX_TRIES,
} from './constants.js';


export class Ddc {
    constructor(cancellable = null) {
        this._cancellable = cancellable;
        this._path = GLib.find_program_in_path('ddcutil');
    }

    get available() {
        return this._path !== null;
    }

    async _spawn(args) {
        const proc = new Gio.Subprocess({
            argv: [this._path, ...args],
            flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
        });
        proc.init(this._cancellable);

        const cancelId = this._cancellable?.connect(() => proc.force_exit());

        try {
            const stdout = await new Promise((resolve, reject) => {
                proc.communicate_utf8_async(null, this._cancellable, (p, res) => {
                    try {
                        const [_ok, out] = p.communicate_utf8_finish(res);
                        resolve(out);
                    } catch (e) {
                        reject(e);
                    }
                });
            });

            return { 
                successful: proc.get_successful(),
                stdout: stdout ?? '',
            };
        } finally {
            if (cancelId)
                this._cancellable.disconnect(cancelId);
        }
    }

    async _run(args, displayId = null) {
        if (!this.available || this._cancellable?.is_cancelled())
            return null;

        const fullArgs = [...args, '--maxtries', DDCUTIL_MAX_TRIES];
        if (displayId !== null)
            fullArgs.push('--display', displayId);

        try {
            const { successful, stdout } = await this._spawn(fullArgs);
            return successful && stdout ? stdout.trim() : null;
        } catch {
            return null;
        }
    }

    async listMonitors() {
        const { stdout } = await this._spawn(['detect', '--brief']);
        const regex = /Display\s+(\d+)[\s\S]*?Monitor:\s*([^\r\n]+)/g;

        return [...stdout.matchAll(regex)]
            .map(([, id, model]) => ({
                id,
                model: model.trim().replace(/^Measure:\s*/i, '').replace(/:$/, ''),
            }))
            .filter(({ model }) => !model.toLowerCase().includes('invalid'));
    }

    async detectIds() {
        const output = await this._run(['detect', '--brief']);
        return output ? [...output.matchAll(/Display\s+(\d+)/g)].map(match => match[1]) : [];
    }

    async getBrightness(displayId) {
        const output = await this._run(['getvcp', BRIGHTNESS_VCP, '--brief'], displayId);

        if (!output)
            return null;

        const parts = output.split(/\s+/);
        const idx = parts.indexOf(BRIGHTNESS_VCP);

        return (idx !== -1 && parts[idx + 1] === 'C') ? parseInt(parts[idx + 2]) : null;
    }

    async setBrightness(displayId, value) {
        await this._run(['setvcp', BRIGHTNESS_VCP, value.toString()], displayId);
    }
}
