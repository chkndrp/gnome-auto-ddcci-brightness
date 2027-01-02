# gnome-auto-ddcci-brightness
A simple gnome extension to automatically adjust external monitor brightness via `DDC/CI`
based on local sunrise and sunset times, and more

## Features
- Multiple monitor support (not tested though!)
- Three schedule modes, with sunset/sunrise times from [sunrise-sunset.org](https://sunrise-sunset.org):
  - Automatic: your location is detected using `geoclue`
  - Manual (city): you enter a city or town, looked up once via [Nominatim](https://nominatim.org)
  - Manual (clock): you set the times yourself
- Sunset/Sunrise toggles, and many configuration options
- Catch up feature - if you turn on your computer late

## Installation
- Visit the [releases page](https://github.com/chkndrp/gnome-auto-ddcci-brightness/releases/latest), and follow the instructions there.
- There is also a [SourceForge mirror](https://sourceforge.net/projects/gnome-auto-ddcci-brightness/)

[![GitHub Releases](https://img.shields.io/github/downloads/chkndrp/gnome-auto-ddcci-brightness/total?style=flat&logo=github&labelColor=black&color=black)](https://github.com/chkndrp/gnome-auto-ddcci-brightness/releases) [![SourceForge Downloads](https://img.shields.io/sourceforge/dt/gnome-auto-ddcci-brightness?style=flat&logo=sourceforge&labelColor=black&color=black)](https://sourceforge.net/projects/gnome-auto-ddcci-brightness/files)

## Requirements
- Gnome 49+ (earlier versions were not tested)
- `ddcutil` installed, [and configured!](https://lexruee.ch/setting-i2c-permissions-for-non-root-users.html)
- Optionally, `geoclue` (for the automatic schedule mode)

## Building
I have included the `build.sh` script to check the schema and create a ZIP
package at `build/`:

```shell
bash ./build.sh
```
```shell
# usage: build.sh [-h,--help] [-t,--test]
#
# Build the extension package. Use --test to install it and launch a
# GNOME Shell Wayland test session.
```

It also supports testing the extension with `-t`/`--test`, however it counts on
you using `Wayland`, and that `mutter-devkit` is installed

## Attribution
- Sunrise/sunset data by [Sunrise-Sunset.org](https://sunrise-sunset.org)
- Manual city lookup data by [Nominatim](https://nominatim.org) ([OpenStreetMap](https://www.openstreetmap.org/copyright))
- Mix of icons from the [GNOME](https://www.gnome.org/) and [Adwaita icon theme](https://gitlab.gnome.org/GNOME/adwaita-icon-theme)
projects (licensed under `CC-BY-SA-3.0-US` and `CC0-1.0-UNIVERSAL`. See `extension/icons/licenses`)
