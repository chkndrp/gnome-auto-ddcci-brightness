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

export const USER_AGENT_NAME = 'gnome-auto-ddcci-brightness';
export function getUserAgent(metadata = {}) {
    const version = metadata['version-name'] ?? metadata.version ?? 'unknown';
    const url = metadata.url ? ` (${metadata.url})` : '';

    return `${USER_AGENT_NAME}/${version}${url}`;
}

// https://operations.osmfoundation.org/policies/nominatim/
export const NOMINATIM_SEARCH_URL =
    'https://nominatim.openstreetmap.org/search';
// https://sunrise-sunset.org/api
export const SUNRISE_SUNSET_URL =
    'https://api.sunrise-sunset.org/v2';

export const NETWORK_TIMEOUT_SECONDS = 10;
export const MAX_RETRY_SECONDS = 3600;
export const SUN_TIMES_UPDATE_DELAY_MS = 500;
export const HOTPLUG_CHECK_DELAY_SECONDS = 4;

export const BRIGHTNESS_VCP = '10';
export const DDCUTIL_MAX_TRIES = '15,15,15';
export const BRIGHTNESS_STEP = 5;
export const MANUAL_RESET_BRIGHTNESS = 100;
