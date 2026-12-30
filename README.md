# AstroBin Export for PixInsight

AstroBin Export creates an acquisition report and an English Markdown description for astrophotography posts. The user interface, report and documentation are in English. Developed by NAAMAH Systems and released under the [MIT License](LICENSE).

## Install

Requires PixInsight 1.9.6 with the V8 JavaScript runtime. Tested on Windows; the repository uses a platform-independent script package.

1. Open Resources → Updates → Manage Repositories in PixInsight.
2. Add the following repository URL.

   `https://raw.githubusercontent.com/naamah75/AstroBinExport/main/updates/`

3. Run Resources → Updates → Check for Updates, select AstroBin Export, and apply the update.
4. Restart PixInsight, then open Script → NAAMAH Systems → AstroBin Export.

Version 1.4.1 and its update catalog are signed by NAAMAH Systems (`naamah75`). PixInsight 1.9.6 build 1727 and later include this signing identity. On earlier 1.9.6 builds, install the certified developers database update from **Resources → Updates → Check for Updates** before adding the repository.

For manual installation, add the directory containing `AstroBinExport.js` through Script → Feature Scripts.

## Usage

Select the final image. If the view has an astrometric solution, the script reads the celestial footprint using PixInsight and queries OpenNGC for extended objects in the field. A matching metadata identifier is preferred among the candidates; otherwise the proposed subject uses object extent and proximity to the image center. Review the suggested target, especially for wide fields with multiple objects. If no candidate is available, the script falls back to the existing image, master and light metadata.

The working folder is derived from the active image file path, including its Windows drive, or from associated masters and integration paths for unsaved images when available. For restored PixInsight projects, the script also uses the original XISF resource URL and compatible integrated views already open in the workspace. The PixInsight console reports the selected view and detected master, light and WBPP log counts. It is displayed in the main dialog. Use the folder picker to override it.

The script tries to retrieve the enabled light frames from the integration history of the relevant master. You can also select the exact light files manually. For Drizzle or missing integration history, select the lights used by the final integration.

Select the ASIAIR log folder if the logs are outside the working folders. Autorun/Plan and PHD2 logs are matched to the selected light exposures. The time zone field accepts an offset such as `+01:00` or `Z`. The output reports the number of matches and computes guiding RMS for usable guide samples overlapping the selected exposures. Results depend on available metadata and log coverage.

### Preferences and instance controls

The bottom toolbar uses the standard PixInsight process-interface icons. The wrench opens preferences for the weather provider, meteoblue key, filter-ID mappings and time-zone offsets. Explicitly save the preferences to restore them in future sessions. An optional meteoblue key can be stored in PixInsight script settings using its native AES-256 Cipher and a user-defined passphrase. Unlock the stored key in Preferences or when generating a meteoblue report. The script verifies that a newly encrypted key can be decrypted before saving it. Native AES round-trip validation failed on the tested PixInsight 1.9.6 installation; on affected builds, use a session key or the environment variable until the native Cipher works correctly. You can also use the `METEOBLUE_API_KEY` environment variable or enter a key for the current session. Select **Remove stored API key** to delete local saved credentials. Older Windows-protected credentials require re-entering the API key with a new passphrase to migrate. Neither the API key nor the passphrase is included in process instances or reports.

Drag the triangle onto another image or the workspace to create/use a script instance with reusable weather-provider, filter and time-zone settings. The square applies the exporter to the selected view and asks for the output directory. Reset clears the current image-specific selections and restores the saved preferences, while re-detecting the current image's acquisition inputs.

### Acquisition sessions

The post and AstroBin CSV group selected lights by observing night. A night starts at noon in the observing site's time zone and ends at noon the following day. The session date is the evening date, including subsequent exposures after midnight. Set the session time zone if the observing site differs from the computer; leaving it blank uses the computer's local time zone at each exposure date. For a known date without a time, the script retains that date. Undated lights are reported separately. Guiding RMS and dithers are calculated separately for each session from the correlated logs.

### Weather providers

The **Weather provider** selector offers Open-Meteo (default), meteoblue History API, a meteoblue history+ CSV, and no weather. [Open-Meteo historical data](https://open-meteo.com/en/docs/historical-weather-api) are available without an API key for non-commercial use under CC BY 4.0; the exported post includes the required attribution. The archive returns hourly modelled weather for the selected site and acquisition dates. Before requesting online weather, enable **Allow online weather: send GPS and dates**. This consent is stored only when saved through Preferences. Hours unavailable in the archive are reported as missing.

For meteoblue, enter your personal key enabled for the [History API](https://docs.meteoblue.com/en/weather-apis/history-api/overview), or set the `METEOBLUE_API_KEY` environment variable before launching PixInsight. The script requests historical hourly temperature, humidity, total cloud cover and wind speed for the selected exposures. The geographic observation location is detected from selected light headers, masters or the active image and displayed in the meteo field. If integration metadata has been lost, the script can recover geographic coordinates from light headers in the working folder without counting those files as integration inputs. The full export checks the selected lights for coordinate consistency. If no geographic location is available, enter latitude and longitude in decimal degrees. The key is not stored in reports. Requests consume the API allowance associated with the key. If the service is unavailable or the key lacks History API access, the export continues and reports the missing weather data.

For manual import, export hourly historical weather for your observing site and dates using [meteoblue history+](https://www.meteoblue.com/en/historyplus) or the [weather archive export](https://www.meteoblue.com/en/weather/archive/export). Include the following morning and choose UTC timestamps, temperature in Celsius, relative humidity and total cloud cover in percent, and wind speed in km/h (m/s is supported when identified in the column header). Select CSV as the weather provider and the file in the **Weather CSV (optional)** field. Select **No weather** to omit weather.

The script uses hourly values matching the actual selected exposures, including exposures after midnight, and reports their means and available coverage for each session. These are modelled historical weather estimates. A history+ subscription or API access may be needed to obtain data for your site. Manual CSV import reads the file locally and needs no API key in the script. Real observations and seeing measurements are not inferred from the modelled weather.

Use **Refresh preview** to generate and review the current English Markdown description in the main dialog. **Copy AstroBin post** copies that exact text to the clipboard without exporting files. Changes to the selected inputs invalidate the preview and copying regenerates it when needed. **Open AstroBin** opens the new-image form in the default browser. After exporting, both actions are also available in the results dialog.

The output directory contains:

- `Post-AstroBin.txt` — an English object description and acquisition summary, in Markdown. The catalog source links, imaging telescope, camera, focal length, guide camera and acquisition control are retained in the local report instead.
- `AstroBin-Acquisitions.csv` — acquisition rows in AstroBin's CSV import format, when exposure metadata is available.
- `Local-Details.txt` — image and light metadata, data sources and acquisition diagnostics.

For CSV filter IDs, enter the corresponding IDs from AstroBin's equipment database, for example `Ha=123`. Missing or ambiguous scientific and acquisition data are omitted or flagged.

## Network and data

The script is a report exporter implemented in PJSR. It reads image metadata, astrometric solutions, selected acquisition headers and log files locally. It does not upload image pixels, stream acquisition logs to external services, perform telemetry or publish posts to AstroBin.

### Network requests

All report-generation requests use HTTPS and parse structured responses with metadata/data validation. These are the endpoints used:

| Service | Endpoint | Data sent |
| --- | --- | --- |
| SIMBAD (Harvard mirror) | `https://simbad.cfa.harvard.edu/simbad/sim-tap/sync` | Astronomical catalog identifier or object-distance query |
| SIMBAD (CDS mirror) | `https://simbad.cds.unistra.fr/simbad/sim-tap/sync` | Same query when the other mirror is unavailable |
| OpenNGC / GAVO | `https://dc.g-vo.org/tap/sync` | Catalog object identifier or celestial field coordinates |
| NASA/IPAC NED | `https://ned.ipac.caltech.edu/NED::API/OverviewOfObject` | Astronomical object identifier |
| Open-Meteo | `https://archive-api.open-meteo.com/v1/archive` | Geographic observing coordinates, dates and requested weather variables, only with explicit user consent |
| meteoblue | `https://my.meteoblue.com/history/point` | Same location/date data and personal API key, only with explicit user consent and when selected |

Clicking **Open AstroBin** opens `https://app.astrobin.com/i/new` in the user's default browser. Clicking **Open SIMBAD page** from the object dialog opens the relevant SIMBAD page in a browser. These actions do not submit image details or credentials to AstroBin.

### Local storage and external programs

- Reports are written to the output folder selected by the user (`Post-AstroBin.txt`, `AstroBin-Acquisitions.csv` and `Local-Details.txt`). Local details may include FITS/XISF metadata, geographic coordinates, local file paths, source references and attached WBPP log contents; review that file before sharing it.
- PixInsight's private script Settings namespace `AstroBinExport/preferences-v1` stores reusable preferences, the weather-network consent choice and the optional AES-encrypted key. A passphrase is never stored. Catalog and weather results are cached for the running script only.
- Copying a description launches the operating-system clipboard tool on explicit request: Windows `clip.exe`, macOS `/usr/bin/pbcopy`, or Linux `xclip` (if installed by the user). The only input to it is the public post text.
- Opening AstroBin launches the system URL handler on explicit request: Windows `rundll32.exe` with `url.dll,FileProtocolHandler`, macOS `/usr/bin/open`, or Linux `xdg-open`. It passes only the fixed upload-page URL.
- The script does not use external programming-language interpreters, helper servers, custom installers or elevated privileges. It does not modify PixInsight system settings, security preferences or other developers' software.

Astronomical data sources:

- [SIMBAD (CDS)](https://simbad.astro.unistra.fr/simbad/) — maintained by CDS, Strasbourg; catalogue measurements and bibliographic references are acknowledged in the local report.
- [NASA/IPAC NED](https://ned.ipac.caltech.edu/node/7) — use is acknowledged as requested by NED.
- [OpenNGC, Mattia Verga / GAVO Data Center](https://dc.g-vo.org/openngc/q/web/howtocite) — catalog data licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Individual astronomical references included in the local report when used.
- [Open-Meteo](https://open-meteo.com/) historical weather data ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), when selected. The public post includes the required weather attribution.
- [meteoblue History API](https://docs.meteoblue.com/en/weather-apis/history-api/overview) is used only through the user's account and available access terms, when selected.

## Build the update package

Run `python build_update.py` from the repository. This creates a ZIP with the PixInsight installation layout and writes `updates/updates.xri` with its SHA-1 checksum. The version is read from the script. The default release date is UTC today; pass `--date YYYYMMDD` to reproduce a specific release.

For a signed release, use PixInsight **Script → Development → CodeSign** to sign `src/scripts/AstroBinExport/AstroBinExport.js`; keep the generated `.xsgn` beside it. Run `python build_update.py --signed` to include the signature and generate the package and XRI checksum. Sign `updates/updates.xri` with CodeSign after building, then publish the package and signed index together. Any subsequent change requires a new signature. Keep the protected `.xssk` identity file and its password outside the repository. No special script entitlements are currently used.

This is an independent third-party script by NAAMAH Systems, a Certified PixInsight Developer (`naamah75`). See the [Certified PixInsight Developer Program Rules](https://pixinsight.com/security/cpd-rules/) and [code-signing documentation](https://pixinsight.com/doc/docs/CodeSigning/CodeSigning.html).
