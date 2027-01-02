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

import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {
    NETWORK_TIMEOUT_SECONDS,
    NOMINATIM_SEARCH_URL,
    SUNRISE_SUNSET_URL,
    getUserAgent,
} from './constants.js';


export function createSession(metadata) {
    return new Soup.Session({
        timeout: NETWORK_TIMEOUT_SECONDS,
        user_agent: getUserAgent(metadata),
    });
}

function fetchJson(session, url) {
    const message = Soup.Message.new('GET', url);

    return new Promise((resolve, reject) => {
        session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, null, (_session, result) => {
            try {
                const bytes = session.send_and_read_finish(result);

                if (message.get_status() !== Soup.Status.OK) {
                    const error = new Error(`HTTP ${message.get_status()}`);
                    error.retryAfter = Number(message.get_response_headers().get_one('Retry-After'));

                    throw error;
                }

                resolve(JSON.parse(new TextDecoder().decode(bytes.toArray())));
            } catch (e) {
                reject(e);
            }
        });
    });
}

export async function geocodeCity(session, city) {
    const query = GLib.uri_escape_string(city, null, false);
    const [place] = await fetchJson(
        session, `${NOMINATIM_SEARCH_URL}?q=${query}&format=jsonv2&featureType=settlement&limit=1`,
    );

    if (!place)
        return null;

    const latitude = Number.parseFloat(place.lat);
    const longitude = Number.parseFloat(place.lon);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude))
        throw new Error('Invalid coordinates received');

    return [place.display_name, latitude, longitude];
}

export async function fetchSunTimes(session, latitude, longitude) {
    const { sunrise, sunset } = await fetchJson(
        session, `${SUNRISE_SUNSET_URL}?lat=${latitude}&lng=${longitude}`,
    );

    if (!sunrise || !sunset)
        return null;

    const format = iso => GLib.DateTime.new_from_iso8601(iso, null).to_local().format('%H:%M');

    return {
        sunrise: format(sunrise),
        sunset: format(sunset),
    };
}
