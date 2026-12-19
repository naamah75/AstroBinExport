# AstroBin Export for PixInsight

AstroBin Export creates an acquisition report and an English Markdown description for astrophotography posts. The initial interface is in Italian.

## Install

Requires PixInsight 1.9.6 with the V8 JavaScript runtime. Tested on Windows; the repository uses a platform-independent script package.

1. Open Resources → Updates → Manage Repositories in PixInsight.
2. Add the following repository URL.

   `https://raw.githubusercontent.com/naamah75/AstroBinExport/main/updates/`

3. Run Resources → Updates → Check for Updates, select AstroBin Export, and apply the update.
4. Restart PixInsight, then open Script → Utilities → AstroBin Export.

Version 1.0.0 is an unsigned release. PixInsight may ask you to confirm installation or execution under its unsigned repository and script settings.

For manual installation, add the directory containing `AstroBinExport.js` through Script → Feature Scripts.

## Usage

Select the final image. The script looks for the object in the image metadata and in the associated masters and lights. It can query astronomical catalogs automatically. Check the detected object name and select the working folder when inputs are stored elsewhere.

The script tries to retrieve the enabled light frames from the integration history of the relevant master. You can also select the exact light files manually. For Drizzle or missing integration history, select the lights used by the final integration.

Select the ASIAIR log folder if the logs are outside the working folders. Autorun/Plan and PHD2 logs are matched to the selected light exposures. The time zone field accepts an offset such as `+01:00` or `Z`. The output reports the number of matches and computes guiding RMS for usable guide samples overlapping the selected exposures. Results depend on available metadata and log coverage.

The output directory contains:

- `Post-AstroBin.txt` — an English object description and acquisition summary, in Markdown.
- `Acquisizioni-AstroBin.csv` — acquisition rows in AstroBin's CSV import format, when exposure metadata is available.
- `Dettaglio-locale.txt` — image and light metadata, data sources and acquisition diagnostics.

For CSV filter IDs, enter the corresponding IDs from AstroBin's equipment database, for example `Ha=123`. Missing or ambiguous scientific and acquisition data are omitted or flagged.

## Network and data

The script sends the object identifier to SIMBAD, NASA/IPAC NED and OpenNGC to retrieve astronomical information. FITS/XISF files, acquisition logs and generated reports are handled locally. The script writes the reports to the location selected by the user. It does not publish to AstroBin.

Astronomical data sources:

- [SIMBAD (CDS)](https://simbad.cds.unistra.fr/)
- [NASA/IPAC NED](https://ned.ipac.caltech.edu/)
- [OpenNGC, Mattia Verga / GAVO](https://dc.g-vo.org/tableinfo/openngc.data) (catalog data under CC BY-SA 4.0)
- Individual scientific and image references included in the exported object description when used.

## Build the update package

Run `python build_update.py` from the repository. This creates a ZIP with the PixInsight installation layout and writes `updates/updates.xri` with its SHA-1 checksum. The version is read from the script. The default release date is UTC today; pass `--date YYYYMMDD` to reproduce a specific release.

The script and XRI can be signed using a Certified PixInsight Developer identity before publishing a later signed release.
