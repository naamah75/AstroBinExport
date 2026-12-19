# AstroBin Export for PixInsight

AstroBin Export creates an acquisition report and an English Markdown description for astrophotography posts. The initial interface is in Italian.

## Install

Requires PixInsight 1.9.6 with the V8 JavaScript runtime. Tested on Windows; the repository uses a platform-independent script package.

1. Open Resources → Updates → Manage Repositories in PixInsight.
2. Add the following repository URL.

   `https://raw.githubusercontent.com/naamah75/AstroBinExport/main/updates/`

3. Run Resources → Updates → Check for Updates, select AstroBin Export, and apply the update.
4. Restart PixInsight, then open Script → Utilities → AstroBin Export.

Version 1.3.0 is an unsigned release. PixInsight may ask you to confirm installation or execution under its unsigned repository and script settings.

For manual installation, add the directory containing `AstroBinExport.js` through Script → Feature Scripts.

## Usage

Select the final image. If the view has an astrometric solution, the script reads the celestial footprint using PixInsight and queries OpenNGC for extended objects in the field. A matching metadata identifier is preferred among the candidates; otherwise the proposed subject uses object extent and proximity to the image center. Review the suggested target, especially for wide fields with multiple objects. If no candidate is available, the script falls back to the existing image, master and light metadata.

The working folder is derived from the active image file path, including its Windows drive, or from associated masters and integration paths for unsaved images when available. For restored PixInsight projects, the script also uses the original XISF resource URL and compatible integrated views already open in the workspace. The PixInsight console reports the selected view and detected master, light and WBPP log counts. It is displayed in the main dialog. Use the folder picker to override it.

The script tries to retrieve the enabled light frames from the integration history of the relevant master. You can also select the exact light files manually. For Drizzle or missing integration history, select the lights used by the final integration.

Select the ASIAIR log folder if the logs are outside the working folders. Autorun/Plan and PHD2 logs are matched to the selected light exposures. The time zone field accepts an offset such as `+01:00` or `Z`. The output reports the number of matches and computes guiding RMS for usable guide samples overlapping the selected exposures. Results depend on available metadata and log coverage.

### Preferences and instance controls

The bottom toolbar uses the standard PixInsight process-interface icons. The wrench opens preferences for the weather provider, meteoblue key, filter-ID mappings and time-zone offsets. Explicitly save the preferences to restore them in future sessions. On Windows the key is encrypted with DPAPI for the current Windows user; clearing the key field and saving removes the saved credential. On other platforms, provide the key through `METEOBLUE_API_KEY` or the current dialog. The key is never part of a process instance or public report.

Drag the triangle onto another image or the workspace to create/use a script instance with reusable weather-provider, filter and time-zone settings. The square applies the exporter to the selected view and asks for the output directory. Reset clears the current image-specific selections and restores the saved preferences, while re-detecting the current image's acquisition inputs.

### Acquisition sessions

The post and AstroBin CSV group selected lights by observing night. A night starts at noon in the observing site's time zone and ends at noon the following day. The session date is the evening date, including subsequent exposures after midnight. Set the session time zone if the observing site differs from the computer; leaving it blank uses the computer's local time zone at each exposure date. For a known date without a time, the script retains that date. Undated lights are reported separately. Guiding RMS and dithers are calculated separately for each session from the correlated logs.

### Weather providers

The **Sorgente meteo** selector offers Open-Meteo (default), meteoblue History API, a meteoblue history+ CSV, and no weather. [Open-Meteo historical data](https://open-meteo.com/en/docs/historical-weather-api) are available without an API key for non-commercial use under CC BY 4.0; the exported post includes the required attribution. The archive returns hourly modelled weather for the selected site and acquisition dates. Hours unavailable in the archive are reported as missing.

For meteoblue, enter your personal key enabled for the [History API](https://docs.meteoblue.com/en/weather-apis/history-api/overview), or set the `METEOBLUE_API_KEY` environment variable before launching PixInsight. The script requests historical hourly temperature, humidity, total cloud cover and wind speed for the selected exposures. The geographic observation location is detected from selected light headers, masters or the active image and displayed in the meteo field. If integration metadata has been lost, the script can recover geographic coordinates from light headers in the working folder without counting those files as integration inputs. The full export checks the selected lights for coordinate consistency. If no geographic location is available, enter latitude and longitude in decimal degrees. The key is not stored in reports. Requests consume the API allowance associated with the key. If the service is unavailable or the key lacks History API access, the export continues and reports the missing weather data.

For manual import, export hourly historical weather for your observing site and dates using [meteoblue history+](https://www.meteoblue.com/en/historyplus) or the [weather archive export](https://www.meteoblue.com/en/weather/archive/export). Include the following morning and choose UTC timestamps, temperature in Celsius, relative humidity and total cloud cover in percent, and wind speed in km/h (m/s is supported when identified in the column header). Select CSV as the weather provider and the file in the **Meteo CSV (facoltativo)** field. Select **Nessun meteo** to omit weather.

The script uses hourly values matching the actual selected exposures, including exposures after midnight, and reports their means and available coverage for each session. These are modelled historical weather estimates. A history+ subscription or API access may be needed to obtain data for your site. Manual CSV import reads the file locally and needs no API key in the script. Real observations and seeing measurements are not inferred from the modelled weather.

Use **Aggiorna anteprima** to generate and review the current English Markdown description in the main dialog. **Copia post AstroBin** copies that exact text to the clipboard without exporting files. Changes to the selected inputs invalidate the preview and copying regenerates it when needed. **Apri AstroBin** opens the new-image form in the default browser. After exporting, both actions are also available in the results dialog.

The output directory contains:

- `Post-AstroBin.txt` — an English object description and acquisition summary, in Markdown. The catalog source links, imaging telescope, camera, focal length, guide camera and acquisition control are retained in the local report instead.
- `Acquisizioni-AstroBin.csv` — acquisition rows in AstroBin's CSV import format, when exposure metadata is available.
- `Dettaglio-locale.txt` — image and light metadata, data sources and acquisition diagnostics.

For CSV filter IDs, enter the corresponding IDs from AstroBin's equipment database, for example `Ha=123`. Missing or ambiguous scientific and acquisition data are omitted or flagged.

## Network and data

The script sends the object identifier to SIMBAD, NASA/IPAC NED and OpenNGC to retrieve astronomical information. With a valid astrometric solution, it sends the celestial field coordinates to OpenNGC. When the user generates a report using an online weather provider, the request sends geographic observing coordinates and dates to the selected Open-Meteo or meteoblue service. The meteoblue request also uses the user's History API key. FITS/XISF files, acquisition logs and generated reports are handled locally. The script writes the reports to the location selected by the user. It does not publish to AstroBin.

Astronomical data sources:

- [SIMBAD (CDS)](https://simbad.cds.unistra.fr/)
- [NASA/IPAC NED](https://ned.ipac.caltech.edu/)
- [OpenNGC, Mattia Verga / GAVO](https://dc.g-vo.org/tableinfo/openngc.data) (catalog data under CC BY-SA 4.0)
- Individual astronomical references included in the local report when used.
- [Open-Meteo](https://open-meteo.com/) historical weather data (CC BY 4.0), when selected.

## Build the update package

Run `python build_update.py` from the repository. This creates a ZIP with the PixInsight installation layout and writes `updates/updates.xri` with its SHA-1 checksum. The version is read from the script. The default release date is UTC today; pass `--date YYYYMMDD` to reproduce a specific release.

The script and XRI can be signed using a Certified PixInsight Developer identity before publishing a later signed release.
