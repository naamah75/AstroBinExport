#engine v8
#feature-id AstroBinExport : NAAMAH Systems > AstroBin Export
#feature-icon AstroBinExport.svg
#feature-info Export AstroBin posts, acquisition CSV files and imaging/guiding reports.
#define VERSION "1.4.1"
#include <pjsr/StdButton.jsh>
#include <pjsr/StdIcon.jsh>

(function () {
"use strict";

const title = "AstroBin Export 1.4.1";
const imageFilters = [["FITS and XISF light frames", ".fit", ".fits", ".fts", ".xisf"]];
const fields = {
   object: [["Observation:Object:Name"], ["OBJECT"]],
   camera: [["Instrument:Camera:Name"], ["INSTRUME", "CAMERA"]],
   telescope: [["Instrument:Telescope:Name"], ["TELESCOP"]],
   mount: [[], ["MOUNT", "MOUNTMOD", "MOUNTNAM"]],
   control: [[], ["SWCREATE", "CREATOR"]],
   guideCamera: [[], ["GUIDECAM", "GUIDECCD", "GUIDECM"]],
   guideScope: [[], ["GUIDESCO", "GUIDETEL"]],
   guideExposure: [[], ["GUIDEEXP", "GDEXPTIM"]],
   guideGain: [[], ["GUIDEGAIN", "GDGAIN"]],
   filter: [["Instrument:Filter:Name"], ["FILTER"]],
   date: [["Observation:Time:Start"], ["DATE-OBS"]],
   exposure: [["Instrument:ExposureTime"], ["EXPTIME", "EXPOSURE"]],
   gain: [[], ["GAIN"]],
   conversionGain: [["Instrument:Camera:Gain"], ["EGAIN"]],
   iso: [["Instrument:Camera:ISOSpeed"], ["ISOSPEED", "ISO"]],
   offset: [[], ["OFFSET"]],
   binX: [["Instrument:Camera:XBinning"], ["XBINNING", "BINNING"]],
   binY: [["Instrument:Camera:YBinning"], ["YBINNING"]],
   cooling: [[], ["SET-TEMP", "CCD-TEMP", "SENSORT"]],
   focal: [["Instrument:Telescope:FocalLength"], ["FOCALLEN"]],
   type: [[], ["IMAGETYP", "FRAMETYP"]],
   weight: [[], ["SSWEIGHT", "PSFWEIGHT"]],
   fwhm: [[], ["FWHM"]],
   eccentricity: [[], ["ECCENTR", "ECC"]],
   ra: [["Observation:Center:RA"], ["OBJCTRA", "RA"]],
   dec: [["Observation:Center:Dec"], ["OBJCTDEC", "DEC"]],
   latitude: [["Observation:Location:Latitude"], ["SITELAT", "LAT-OBS", "OBSGEO-B"]],
   longitude: [["Observation:Location:Longitude"], ["SITELONG", "SITELON", "LONG-OBS", "OBSGEO-L"]]
};

const objectFields = [
   ["type", "Object type", "For example, emission nebula, spiral galaxy or open cluster."],
   ["constellation", "Constellation", "Constellation containing the object."],
   ["distance", "Distance from Earth", "Include units, such as light-years or parsecs. A range is allowed."],
   ["angularSize", "Apparent size", "Enter the angular extent in degrees, arcminutes or arcseconds."],
   ["physicalSize", "Physical size", "Include physical units, such as light-years."],
   ["composition", "Composition or emission", "Describe the constituents or observed emission lines, according to the source."],
   ["sources", "Sources", "Enter references or URLs documenting the information."]
];

const acquisitionFields = [
   ["telescope", "Imaging telescope", "Leave blank to use the telescope from metadata."],
   ["camera", "Imaging camera", "Leave blank to use the camera from metadata."],
   ["filter", "Imaging filter", "Overrides the public filter name. Leave blank to retain multiple filter bands."],
   ["mount", "Mount", "Mount model."],
   ["guideScope", "Guide scope", "Model and focal length, if known."],
   ["guideCamera", "Guide camera", "Guide camera model."],
   ["control", "Acquisition and guiding control", "For example, ASIAIR."],
   ["dithering", "Dithering", "Enter the frequency and axes, if known."],
   ["guideExposures", "Guide exposures", "Enter exposure duration and gain, if known."]
];

function textValue(value) {
   return value == null ? "" : String(value).trim();
}

function line(value) {
   return textValue(value).replace(/[\r\n\t]+/g, " ");
}

function basename(path) {
   return path.replace(/\\/g, "/").split("/").pop();
}

function directoryOf(path) {
   return File.extractDrive(path) + File.extractDirectory(path);
}

function pathKey(path) {
   const normalized = File.fullPath(path).replace(/\\/g, "/");
   return CoreApplication.platform === "Windows" ? normalized.toLowerCase() : normalized;
}

function readMetadata(keywords, property) {
   const header = Object.create(null);
   for (const k of keywords)
      if (header[k.name.toUpperCase()] === undefined)
         header[k.name.toUpperCase()] = textValue(k.strippedValue);

   const result = {};
   for (const key of Object.keys(fields)) {
      let value = "";
      for (const id of fields[key][0]) {
         const raw = property(id);
         value = raw instanceof Date ? raw.toISOString() : textValue(raw);
         if (value) {
            if (key === "focal" && Number.isFinite(Number(value)))
               value = String(Number(value) * 1000);
            break;
         }
      }
      result[key] = value || fields[key][1].map(id => header[id]).find(Boolean) || "";
   }
   return result;
}

function readFrame(path, firstImage = false) {
   const ext = path.slice(path.lastIndexOf(".")).toLowerCase();
   if (!/^\.(?:fit|fits|fts|xisf)$/.test(ext))
      throw new Error("Unsupported light frame format");
   const file = new FileFormatInstance(new FileFormat(ext, true, false));
   try {
      const images = file.open(path, "non-interactive");
      if (!images || images.length === 0)
         throw new Error("No image in the file");
      if (!firstImage && images.length !== 1)
         throw new Error("Multiple images in file: select one light frame per file");
      const ids = new Set(file.format.canStoreImageProperties ? file.imageProperties.map(item => item[0]) : []);
      return readMetadata(file.keywords, id => ids.has(id) ? file.readImageProperty(id) : null);
   } finally {
      if (file.isOpen)
         file.close();
   }
}

function viewMetadata(view) {
   return readMetadata(view.window.keywords || [], id => view.hasProperty(id) ? view.propertyValue(id) : null);
}

function sourceFileOf(view) {
   const path = textValue(view.window.filePath);
   if (path && File.exists(path)) return path;
   try {
      if (!view.hasProperty("XISF:ResourceURL")) return path;
      const url = textValue(view.propertyValue("XISF:ResourceURL"));
      if (!url.toLowerCase().startsWith("file://")) return path;
      let local = decodeURIComponent(url.slice(7));
      if (local.startsWith("/") && /^[a-z]:$/i.test(local.slice(1, 3)) && local[3] === "/") local = local.slice(1);
      else if (!local.startsWith("/")) local = "//" + local;
      return File.exists(local) ? local : path;
   } catch (_) { return path; }
}

function inspectView(view, detailed = true) {
   const window = view.window;
   const tables = [];
   for (const container of [view.initialProcessing, view.processing]) {
      for (let i = 0; container && i < container.length; ++i) {
         const step = container[i];
         const id = step.processId();
         if (id === "ImageIntegration" || id === "FastIntegration" || id === "DrizzleIntegration") {
            try {
               const rows = id === "ImageIntegration" ? step.images :
                  id === "FastIntegration" ? step.targets : step.inputData;
               tables.push({ id, paths: Array.from(rows || [])
                  .filter(row => row[0] === true && typeof row[1] === "string" && row[1].trim())
                  .map(row => row[1]) });
            } catch (_) {
               tables.push({ id, paths: [] });
            }
         }
      }
   }
   const keywords = window.keywords || [];
   const m = readMetadata(keywords, id => view.hasProperty(id) ? view.propertyValue(id) : null);
   const img = view.image;
   return {
      id: view.id,
      file: window.filePath,
      sourceFile: sourceFileOf(view),
      dimensions: img.width + " × " + img.height + " px · " + img.numberOfChannels + " channels",
      astrometry: detailed ? window.astrometricSolutionSummary() : "",
      keywords, m, integration: tables.pop()
   };
}

function inspectMaster(path, detailed = true) {
   const existing = ImageWindow.windowByFilePath(path);
   if (existing && !existing.isNull)
      return inspectView(existing.mainView, detailed);
   for (const window of ImageWindow.openWindows) {
      const source = sourceFileOf(window.mainView);
      if (source && pathKey(source) === pathKey(path)) {
         const record = inspectView(window.mainView, detailed);
         if (record.integration && record.integration.paths.length) return record;
      }
   }
   const opened = ImageWindow.open(path, "", "non-interactive single-image", true);
   try {
      if (!opened.length)
         throw new Error("Cannot read master: " + basename(path));
      return inspectView(opened[0].mainView, detailed);
   } finally {
      for (const window of opened)
         window.forceClose();
   }
}

function numeric(value) {
   const s = textValue(value);
   if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eEdD][+-]?\d+)?$/.test(s))
      return null;
   const n = Number(s.replace(/[dD]/, "e"));
   return Number.isFinite(n) ? n : null;
}

function unitValue(value, min, max, digits) {
   const n = numeric(value);
   return n === null || n < min || n > max ? "" : String(Number(n.toFixed(digits)));
}

function validDate(value) {
   const date = /^\d{4}-\d{2}-\d{2}/.exec(value);
   if (!date)
      return "";
   const d = new Date(date[0] + "T00:00:00Z");
   return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date[0] ? date[0] : "";
}

function readFilterIds(value) {
   const ids = new Map();
   for (const pair of value.split(",").map(item => item.trim()).filter(Boolean)) {
      const match = /^([^=,]+)=\s*([1-9]\d*)$/.exec(pair);
      if (!match)
         throw new Error("Map filters using name=ID, for example Ha=123, OIII=456.");
      const key = match[1].trim().toLowerCase();
      if (!key || ids.has(key))
         throw new Error("Empty or duplicate filter name in AstroBin mapping.");
      ids.set(key, match[2]);
   }
   return ids;
}

function summarize(frames, filterIds, sessionDates = null) {
   const groups = new Map();
   const failures = [];
   const stats = { duration: 0, count: 0, missingDates: 0, groups: [], failures };
   for (const frame of frames.values()) {
      if (!frame.m) {
         failures.push(frame);
         continue;
      }
      const m = frame.m;
      const duration = unitValue(m.exposure, 0.0001, 999999.9999, 4);
      if (!duration) {
         frame.error = "Missing EXPTIME or outside CSV limits";
         failures.push(frame);
         continue;
      }
      const date = sessionDates ? (sessionDates.get(frame.path) || "") : validDate(m.date);
      const filterName = line(m.filter);
      const filter = filterIds.get(filterName.toLowerCase()) || "";
      const iso = numeric(m.iso);
      const binX = numeric(m.binX);
      const binY = numeric(m.binY);
      const binning = [1, 2, 3, 4].includes(binX) && (binY === null || binX === binY) ? binX : "";
      const gain = unitValue(m.gain, -999999, 999999, 2);
      const cooling = unitValue(m.cooling, -274, 100, 0);
      const row = [date, filter, duration, Number.isInteger(iso) && iso > 0 ? iso : "",
                   binning, gain, cooling];
      const key = JSON.stringify([row, filterName.toLowerCase(), m.camera, m.telescope, m.offset,
                                  m.focal, m.binX, m.binY]);
      if (!groups.has(key))
         groups.set(key, { row, filterName, m, count: 0 });
      ++groups.get(key).count;
      ++stats.count;
      if (!date)
         ++stats.missingDates;
      stats.duration += Number(duration);
   }
   stats.groups = Array.from(groups.values()).sort((a, b) =>
      a.row[0].localeCompare(b.row[0]) || a.filterName.localeCompare(b.filterName) ||
      Number(a.row[2]) - Number(b.row[2]));
   return stats;
}

function formatTime(seconds) {
   const hours = Math.floor(seconds / 3600);
   const minutes = Math.floor(seconds % 3600 / 60);
   const remainder = Number((seconds % 60).toFixed(4));
   return (hours ? hours + " h " : "") + (hours || minutes ? minutes + " min " : "") + remainder + " s";
}

function collectIntegrationInputs(image, masters) {
   const paths = [];
   const notes = [];
   const origins = masters.length ? masters : [image];
   for (const origin of origins) {
      const integration = origin.integration;
      if (!integration || !integration.paths.length || integration.id === "DrizzleIntegration") {
         notes.push("Light frame list unavailable for " + origin.id +
            ". For a drizzle master or one without history, select the lights used.");
         continue;
      }
      for (const path of integration.paths)
         paths.push(path);
      if (integration.id === "FastIntegration")
         notes.push("FastIntegration records enabled inputs. Check the WBPP log for rejected frames.");
   }
   return { paths, notes };
}

function readInputs(image, masters, manual) {
   const source = manual.length ? "Manually selected light frames" :
      "Enabled inputs recorded in integration history";
   const { paths, notes } = manual.length ? { paths: manual, notes: [] } :
      collectIntegrationInputs(image, masters);
   const frames = new Map();
   for (const path of paths) {
      const key = pathKey(path);
      if (frames.has(key))
         continue;
      const frame = { path };
      frames.set(key, frame);
      try {
         if (!File.exists(path))
            throw new Error("File no longer available");
         frame.m = readFrame(path);
         const type = frame.m.type.toLowerCase();
         if (/bias|offset|flat|dark|master/.test(type)) {
            frame.m = null;
            throw new Error("Calibration frame or master excluded");
         }
      } catch (error) {
         frame.error = String(error);
      }
   }
   if (!frames.size)
      notes.push("No light frames available to calculate integration.");
   return { source, frames, notes };
}

const simbadTaps = [
   "https://simbad.cfa.harvard.edu/simbad/sim-tap/sync",
   "https://simbad.cds.unistra.fr/simbad/sim-tap/sync"
];

function simbadPage(name, host = simbadTaps[0]) {
   return host.replace(/\/sim-tap\/sync$/, "/sim-id") + "?Ident=" + encodeURIComponent(line(name));
}

function catalogGet(url) {
   const transfer = new NetworkTransfer;
   transfer.setURL(url);
   transfer.setConnectionTimeout(8);
   const started = Date.now();
   let data = new ByteArray;
   transfer.onDownloadDataAvailable = chunk => {
      if (data.length + chunk.length > 2000000)
         return false;
      data.add(chunk);
      return true;
   };
   transfer.onTransferProgress = () => Date.now() - started < 15000;
   if (!transfer.download() || transfer.responseCode !== 200)
      throw new Error("Catalog response unavailable (HTTP " + transfer.responseCode + ").");
   return data.utf8ToString();
}

function simbadRows(host, query) {
   const url = host + "?request=doQuery&lang=ADQL&format=json&query=" + encodeURIComponent(query);
   const data = JSON.parse(catalogGet(url));
   if (!Array.isArray(data.data))
      throw new Error("SIMBAD returned non-tabular data.");
   return data.data;
}

function measuredNumber(value) {
   if (value == null || value === "")
      return null;
   const result = Number(value);
   return Number.isFinite(result) ? result : null;
}

function positive(value) {
   const number = measuredNumber(value);
   return number > 0 ? number : null;
}

function compactNumber(value) {
   return String(Number(value.toPrecision(3)));
}

function distanceInParsecs(value, unit) {
   const factor = { pc: 1, kpc: 1000, mpc: 1000000, ly: 1 / 3.26156, lyr: 1 / 3.26156 }
      [textValue(unit).toLowerCase()];
   return factor && positive(value) ? Number(value) * factor : null;
}

function lightYears(pc) {
   const distance = pc * 3.26156;
   if (distance >= 1000000)
      return compactNumber(distance / 1000000) + " million light-years";
   return compactNumber(distance) + " light-years";
}

function simbadObjectType(code) {
   const names = {
      G: "galaxy", AGN: "active galaxy", SyG: "Seyfert galaxy", QSO: "quasar",
      HII: "H II region", PN: "planetary nebula", SNR: "supernova remnant",
      EmN: "emission nebula", RNe: "reflection nebula", DNe: "dark nebula", Neb: "nebula",
      OpC: "open cluster", GlC: "globular cluster", Cl: "star cluster", "Cl*": "star cluster", "**": "double star", "*": "star",
      YSO: "young stellar object", WD: "white dwarf star"
   };
   return Object.prototype.hasOwnProperty.call(names, code) ? names[code] : "";
}

function xmlText(value) {
   return value.replace(/&(?:amp|lt|gt|quot|apos);/g, entity =>
      ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" })[entity]);
}

function nedMeasurements(xml) {
   const values = {};
   for (const [table] of xml.matchAll(/<TABLE\b[^>]*>[\s\S]*?<\/TABLE>/gi)) {
      const row = /<TR\b[^>]*>([\s\S]*?)<\/TR>/i.exec(table);
      if (!row)
         continue;
      const fields = [...table.matchAll(/<FIELD\b[^>]*\bname\s*=\s*["']([^"']+)["'][^>]*>/gi)];
      const cells = [...row[1].matchAll(/<TD\b[^>]*?\/\s*>|<TD\b[^>]*>([\s\S]*?)<\/TD>/gi)];
      fields.forEach((field, index) => {
         if (cells[index])
            values[xmlText(field[1]).toLowerCase().replace(/[^a-z]/g, "")] =
               xmlText(cells[index][1] || "").trim();
      });
   }
   const pc = distanceInParsecs(values.meandistance, "Mpc");
   const major = positive(values.majoraxis);
   const diameter = distanceInParsecs(values.physicalmajoraxis, "kpc");
   return {
      distance: pc ? "about " + lightYears(pc) + " (NED mean, redshift-independent)" : "",
      angularSize: major ? compactNumber(major) + " arcsec along the major axis (NED)" : "",
      physicalSize: diameter ? "about " + lightYears(diameter) + " along the major axis (NED)" : ""
   };
}

function lookupPrimaryObject(name) {
   const alias = line(name).slice(0, 100);
   if (!alias)
      throw new Error("Enter a catalog identifier in the Object field, for example IC 1396.");
   const normalized = alias.replace(/\s+/g, " ");
   const shorthand = /^(M|NGC|IC|HD|HIP|LDN|LBN|B)\s*0*(\d+)([A-Z]?)$/i.exec(normalized);
   const forms = new Set([normalized, normalized.toUpperCase()]);
   if (shorthand)
      forms.add(shorthand[1].toUpperCase() + " " + shorthand[2] + shorthand[3].toUpperCase());
   const literals = [...forms].map(form => "'" + form.replace(/'/g, "''") + "'").join(",");
   const query = "SELECT TOP 3 b.oid,b.main_id,b.otype,b.plx_value,b.plx_err," +
      "b.galdim_majaxis,b.galdim_minaxis FROM basic AS b JOIN ident AS i ON i.oidref=b.oid " +
      "WHERE i.id IN (" + literals + ")";
   let response = null;
   let host = "";
   for (const mirror of simbadTaps) {
      try {
         response = [...new Map(simbadRows(mirror, query).map(row => [row[0], row])).values()];
         host = mirror;
         break;
      } catch (_) {
         // The CDS operates multiple mirrors for this service.
      }
   }
   const nedUrl = "https://ned.ipac.caltech.edu/NED::API/OverviewOfObject?TARGET=" + encodeURIComponent(alias);
   if (response && response.length > 1)
      throw new Error("Ambiguous SIMBAD name. Enter a more specific identifier.");
   if (!response || !response.length) {
      try {
         const ned = nedMeasurements(catalogGet(nedUrl));
         if (Object.values(ned).some(Boolean))
            return { mainId: alias + " (NED)", details: {
               ...ned, sources: "[NASA/IPAC NED](" + nedUrl + ")"
            } };
      } catch (_) {
         // The user can retry with a different designation or fill the fields manually.
      }
      throw new Error(response ? "No measurements found for this name. Check the identifier." :
         "SIMBAD search failed. Try again or open the catalog page in a browser.");
   }

   const [oid, mainId, type, plx, err, major, minor] = response[0];
   const details = {
      type: simbadObjectType(type),
      angularSize: positive(major) ? compactNumber(Number(major)) +
         (positive(minor) ? " × " + compactNumber(Number(minor)) : "") + " arcmin (SIMBAD)" : "",
      sources: "[SIMBAD](" + simbadPage(mainId, host) + ")"
   };
   if (Number.isSafeInteger(Number(oid)) && Number(oid) > 0) {
      try {
         const rows = simbadRows(host, "SELECT TOP 30 dist,unit,bibcode FROM mesDistance WHERE oidref=" +
            Number(oid) + " ORDER BY bibcode DESC");
         const usable = rows.map(([dist, unit, bib]) => ({ pc: distanceInParsecs(dist, unit), bib }))
            .filter(row => row.pc);
         if (usable.length) {
            const values = usable.map(row => row.pc);
            const first = Math.min(...values);
            const last = Math.max(...values);
            details.distance = first === last ? "about " + lightYears(first) + " (SIMBAD)" :
               lightYears(first) + " to " + lightYears(last) + " (catalogued estimates in SIMBAD)";
            for (const bib of new Set(usable.filter(row => row.pc === first || row.pc === last).map(row => row.bib))) {
               if (/^[A-Za-z0-9.&]{19}$/.test(bib || ""))
                  details.sources += " · [ADS " + bib + "](https://ui.adsabs.harvard.edu/abs/" +
                     encodeURIComponent(bib) + "/abstract)";
            }
         }
      } catch (_) {
         // The basic object data remain available if the measurements query fails.
      }
   }
   if (!details.distance && positive(plx) && positive(err) && Number(err) / Number(plx) <= 0.1)
      details.distance = "about " + lightYears(1000 / Number(plx)) + " (from SIMBAD parallax)";
   if (["galaxy", "active galaxy", "Seyfert galaxy"].includes(details.type)) {
      try {
         const ned = nedMeasurements(catalogGet(nedUrl));
         const additions = Object.entries(ned).filter(([key, value]) => value && !details[key]);
         if (additions.length) {
            Object.assign(details, Object.fromEntries(additions));
            details.sources += " · [NASA/IPAC NED](" + nedUrl + ")";
         }
      } catch (_) {
         // An unavailable NED supplement does not invalidate the SIMBAD result.
      }
   }
   return { mainId: line(mainId), catalogType: details.type || line(type), details };
}

function openNgcDetails(name) {
   const id = /^(NGC|IC|M)\s*0*(\d+)([A-Z]?)$/i.exec(name);
   if (!id)
      return {};
   const prefix = id[1].toUpperCase();
   const where = prefix === "M" ? "messier_nr=" + Number(id[2]) :
      "name='" + prefix + id[2].padStart(4, "0") + id[3].toUpperCase() + "'";
   const query = "SELECT TOP 2 name,obj_type,constellation,maj_ax_deg,min_ax_deg FROM openngc.data WHERE " + where;
   const rows = simbadRows("https://dc.g-vo.org/tap/sync", query);
   if (rows.length !== 1)
      return {};
   const [, type, constellation, major, minor] = rows[0];
   const types = {
      OCl: "open cluster", GCl: "globular cluster", "Cl+N": "star cluster and nebula",
      G: "galaxy", PN: "planetary nebula", HII: "H II region", DrkN: "dark nebula",
      EmN: "emission nebula", Neb: "nebula", RfN: "reflection nebula", SNR: "supernova remnant"
   };
   const constellations = {
      And:"Andromeda", Ant:"Antlia", Aps:"Apus", Aql:"Aquila", Aqr:"Aquarius", Ara:"Ara", Ari:"Aries",
      Aur:"Auriga", Boo:"Boötes", Cae:"Caelum", Cam:"Camelopardalis", Cap:"Capricornus", Car:"Carina",
      Cas:"Cassiopeia", Cen:"Centaurus", Cep:"Cepheus", Cet:"Cetus", Cha:"Chamaeleon", Cir:"Circinus",
      CMa:"Canis Major", CMi:"Canis Minor", Cnc:"Cancer", Col:"Columba", Com:"Coma Berenices",
      CrA:"Corona Australis", CrB:"Corona Borealis", Crt:"Crater", Cru:"Crux", Crv:"Corvus", CVn:"Canes Venatici",
      Cyg:"Cygnus", Del:"Delphinus", Dor:"Dorado", Dra:"Draco", Equ:"Equuleus", Eri:"Eridanus",
      For:"Fornax", Gem:"Gemini", Gru:"Grus", Her:"Hercules", Hor:"Horologium", Hya:"Hydra", Hyi:"Hydrus",
      Ind:"Indus", Lac:"Lacerta", Leo:"Leo", Lep:"Lepus", Lib:"Libra", LMi:"Leo Minor", Lup:"Lupus", Lyn:"Lynx",
      Lyr:"Lyra", Men:"Mensa", Mic:"Microscopium", Mon:"Monoceros", Mus:"Musca", Nor:"Norma", Oct:"Octans",
      Oph:"Ophiuchus", Ori:"Orion", Pav:"Pavo", Peg:"Pegasus", Per:"Perseus", Phe:"Phoenix", Pic:"Pictor",
      PsA:"Piscis Austrinus", Psc:"Pisces", Pup:"Puppis", Pyx:"Pyxis", Ret:"Reticulum", Scl:"Sculptor",
      Sco:"Scorpius", Sct:"Scutum", Ser:"Serpens", Sex:"Sextans", Sge:"Sagitta", Sgr:"Sagittarius", Tau:"Taurus",
      Tel:"Telescopium", TrA:"Triangulum Australe", Tri:"Triangulum", Tuc:"Tucana", UMa:"Ursa Major",
      UMi:"Ursa Minor", Vel:"Vela", Vir:"Virgo", Vol:"Volans", Vul:"Vulpecula"
   };
   return {
      type: types[type] || "",
      constellation: constellations[constellation] || "",
      angularSize: positive(major) ? compactNumber(major * 60) +
         (positive(minor) ? " × " + compactNumber(minor * 60) : "") + " arcmin (OpenNGC)" : "",
      sources: "[OpenNGC](https://dc.g-vo.org/tableinfo/openngc.data)"
   };
}

const monkeyHeadNotes = {
   constellation: "Orion",
   composition: "Hydrogen gas ionized by ultraviolet radiation, with dense clouds of gas and dust.",
   narrative: "The field around NGC 2175 includes the Monkey Head Nebula (NGC 2174), a star-forming cloud in Orion. Young, hot stars illuminate the surrounding hydrogen, while denser material stands out against the glowing gas.\n\nUltraviolet radiation and stellar winds erode the thinner parts of the cloud. The denser pockets resist longer, leaving pillars of gas and dust along the nebula’s rim.",
   sources: "[NASA/Hubble – Monkey Head Nebula](https://science.nasa.gov/asset/hubble/ngc-2174/) · [Study of the embedded clusters](https://academic.oup.com/mnras/article/414/4/3769/1000710)"
};

const sourcedObjectNotes = {
   NGC2174: { ...monkeyHeadNotes, type: "emission nebula", distance: "about 6,400 light-years (NASA/Hubble)" },
   NGC2175: { ...monkeyHeadNotes, type: "star cluster in the Monkey Head Nebula field",
      sizeContext: "NGC 2175 cluster" },
   IC405: {
      type: "emission and reflection nebula", constellation: "Auriga",
      distance: "about 1,500 light-years", physicalSize: "about 5 light-years across",
      composition: "Glowing gas and dust illuminated by the hot star AE Aurigae.",
      narrative: "IC 405, the Flaming Star Nebula, surrounds the hot star AE Aurigae in Auriga. Gas energized by the star emits light, while nearby dust scatters its blue light. These two effects give the nebula its mix of glowing gas and reflection.",
      sources: "[NASA Astronomy Picture of the Day](https://science.nasa.gov/image-article/apod-2020-january-7-ic-405-the-flaming-star-nebula/)"
   },
   IC1396A: {
      type: "dark globule within the IC 1396 emission nebula", constellation: "Cepheus",
      distance: "about 2,450 light-years", composition: "A dense cloud of gas and dust eroded by radiation from a nearby massive star.",
      narrative: "The Elephant’s Trunk (IC 1396A) is a dense globule within the larger IC 1396 complex in Cepheus. Radiation and stellar winds from a nearby massive star strip away thinner gas. The densest material resists that erosion and shields gas behind it, shaping the elongated trunk.",
      sources: "[NASA WISE / UC Berkeley](https://wise.ssl.berkeley.edu/sb/gallery_IC1396.html)"
   },
   NGC2157: {
      type: "young star cluster in the Large Magellanic Cloud", constellation: "Dorado",
      distance: "about 163,000 light-years (50 kpc adopted for the LMC in the cited study)",
      narrative: "NGC 2157 is a young star cluster in the Large Magellanic Cloud. Hubble observations found that fainter, lower-mass stars are relatively more abundant farther from the centre than near the core. The cluster offers a view of how stars of different masses are distributed in a young system.",
      sources: "[Photometry of LMC clusters, Table 1](https://www.aanda.org/articles/aa/pdf/2013/05/aa20659-12.pdf#page=10) · [Hubble study of NGC 2157](https://arxiv.org/abs/astro-ph/9710369)"
   }
};

function enrichObject(name, result) {
   const alias = catalogIdentifier(name) || name;
   const known = sourcedObjectNotes[alias.toUpperCase().replace(/\s/g, "")];
   let openNgc = {};
   try {
      openNgc = openNgcDetails(alias);
   } catch (_) {
      // The exact SIMBAD identification and sourced notes remain usable.
   }
   if (!result && !known && !Object.keys(openNgc).length)
      return null;
   const details = { ...(result ? result.details : {}) };
   for (const [field, value] of Object.entries(openNgc))
      if (field !== "sources" && value && !details[field])
         details[field] = value;
   if (openNgc.sources)
      details.sources = [details.sources, openNgc.sources].filter(Boolean).join(" · ");
   if (known) {
      const earlier = details.sources;
      Object.assign(details, known);
      details.sources = [earlier, known.sources].filter(Boolean).join(" · ");
   }
   return { mainId: result ? line(result.mainId).replace(/\s+/g, " ") : alias,
            catalogType: details.type || (result && result.catalogType), details };
}

function lookupObject(name) {
   const alias = catalogIdentifier(name) || line(name);
   let primary = null;
   let failure = null;
   try {
      primary = lookupPrimaryObject(alias);
   } catch (error) {
      failure = error;
   }
   const result = enrichObject(alias, primary);
   if (!result)
      throw failure || new Error("Object not found.");
   return result;
}

const objectCache = new Map();

function catalogIdentifier(value) {
   const candidate = line(value).replace(/_/g, " ");
   if (/\bflaming star nebula\b/i.test(candidate))
      return "IC 405";
   if (/\belephant[’']?s? trunk\b/i.test(candidate) && !/\bIC\s*1396\b(?!A)/i.test(candidate))
      return "IC 1396A";
   const match = /\b(M|NGC|IC|HD|HIP|LDN|LBN|B|Sh2)[\s-]*0*(\d+)([a-z]?)\b/i.exec(candidate);
   if (!match)
      return "";
   const prefix = match[1].toUpperCase();
   return prefix === "SH2" ? "Sh 2-" + match[2] + match[3] : prefix + " " + match[2] + match[3].toUpperCase();
}

function namedTarget(value) {
   const name = line(value);
   return /^(?:unknown|none|untitled|light(?: frame)?|master(?: light)?|final|integration|starry|deep sky)$/i.test(name)
      ? "" : name;
}

function catalogName(value) {
   const label = namedTarget(value);
   return catalogIdentifier(label) || label;
}

function objectNames(records) {
   const names = new Map();
   for (const metadata of records) {
      const name = metadata ? catalogName(metadata.object) : "";
      if (name)
         names.set(targetKey(name), name);
   }
   return [...names.values()];
}

function openMasterSubject(view) {
   const candidates = [];
   const image = view.image;
   const final = viewMetadata(view);
   for (const window of ImageWindow.windows) {
      if (window.mainView.id === view.id)
         continue;
      const metadata = viewMetadata(window.mainView);
      const name = catalogName(metadata.object) || catalogIdentifier(window.mainView.id);
      if (!name) continue;
      metadata.object = name;
      const sourceFile = sourceFileOf(window.mainView);
      const master = /^master[\s_-]*light/i.test(metadata.type) || (sourceFile && masterName(sourceFile)) ||
         window.mainView.hasProperty("PCL:Signature:Integration");
      const source = window.mainView.image;
      const sameSize = source.width === image.width && source.height === image.height;
      const validCenters = [final.ra, final.dec, metadata.ra, metadata.dec].every(value => numeric(value) !== null);
      const distance = validCenters ? Math.hypot(
         ((Number(final.ra) - Number(metadata.ra) + 540) % 360 - 180) * Math.cos(Number(final.dec) * Math.PI / 180),
         Number(final.dec) - Number(metadata.dec)) : null;
      candidates.push({ metadata, master, matches: distance === null ? sameSize : distance <= 0.2 });
   }
   const matched = objectNames(candidates.filter(candidate => candidate.master && candidate.matches)
      .map(candidate => candidate.metadata));
   if (matched.length)
      return matched.length === 1 ? matched[0] : "";
   const names = objectNames(candidates.map(candidate => candidate.metadata));
   return names.length === 1 && candidates.some(candidate => candidate.master) &&
      ![final.ra, final.dec].every(value => numeric(value) !== null) ? names[0] : "";
}

const skyCache = new Map();

function skyDistance(a, b) {
   const rad = Math.PI / 180;
   const h = Math.sin((a.y - b.y) * rad / 2) ** 2 +
      Math.cos(a.y * rad) * Math.cos(b.y * rad) * Math.sin((a.x - b.x) * rad / 2) ** 2;
   return 2 * Math.asin(Math.sqrt(Math.min(1, h))) / rad;
}

function solvedField(view) {
   const w = view.window;
   if (!w.hasAstrometricSolution) return null;
   const width = view.image.width, height = view.image.height;
   const center = w.imageToCelestial(width / 2, height / 2);
   const corners = [[0,0],[width,0],[width,height],[0,height]].map(([x,y]) => w.imageToCelestial(x,y));
   if (!center || !corners.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) return null;
   const radius = Math.max(...corners.map(p => skyDistance(center, p)));
   return Number.isFinite(radius) && radius > 0 ? { center, radius, width, height } : null;
}

function identifySolvedObject(view, preferred = "", queryRows = simbadRows) {
   try {
      const field = solvedField(view);
      if (!field) return { name: "", status: "" };
      const { center, radius, width, height } = field;
      const ra = ((center.x % 360) + 360) % 360;
      const dec = center.y;
      const key = [ra.toFixed(5), dec.toFixed(5), radius.toFixed(5)].join(",");
      if (!skyCache.has(key)) {
         const point = "POINT('ICRS',raj2000,dej2000)";
         const cone = "CIRCLE('ICRS'," + ra + "," + dec + "," + Math.min(radius * 1.05, 20) + ")";
         const query = "SELECT TOP 300 name,obj_type,raj2000,dej2000,maj_ax_deg,messier_nr FROM openngc.data " +
            "WHERE 1=CONTAINS(" + point + "," + cone + ") AND obj_type IN ('G','GPair','GTrpl','GGroup','OCl','GCl','Cl+N','PN','HII','DrkN','EmN','Neb','RfN','SNR') " +
            "ORDER BY maj_ax_deg DESC";
         skyCache.set(key, queryRows("https://dc.g-vo.org/tap/sync", query));
      }
      const candidates = [];
      for (const [name, type, x, y, size, messier] of skyCache.get(key)) {
         if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) continue;
         const point = view.window.celestialToImage(Number(x), Number(y));
         if (!point || point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
         const distance = Math.hypot((point.x - width / 2) / width, (point.y - height / 2) / height);
         const extent = Math.max(0, Number(size) || 0);
         const score = Math.min(extent / radius, 2) / (0.25 + 3 * distance) + 0.1 / (0.1 + distance);
         const aliases = [catalogIdentifier(name), messier ? "M " + Number(messier) : ""].filter(Boolean);
         if (aliases.length) candidates.push({ name: aliases[1] || aliases[0], aliases, score });
      }
      candidates.sort((a,b) => b.score - a.score);
      const exact = candidates.find(row => row.aliases.some(alias => targetKey(alias) === targetKey(preferred)));
      const selected = exact || candidates[0];
      if (!selected) return { name: "", status: "Astrometric solution available; no OpenNGC object found in the field." };
      return { name: exact ? preferred : selected.name, status: "Astrometry · OpenNGC · " + candidates.slice(0, 5).map(row => row.name).join(", ") };
   } catch (_) {
      return { name: "", status: "Astrometric solution available; coordinate catalog unavailable." };
   }
}

function findObject(image, masters, frames, subject, openName = "") {
   const preferred = catalogName(subject) || catalogName(image.m.object);
   if (preferred)
      return preferred;
   const names = objectNames([...masters.map(record => record.m), ...Array.from(frames.values(), frame => frame.m)]);
   if (names.length)
      return names.length === 1 ? names[0] : "";
   return openName || catalogIdentifier(image.file ? basename(image.file) : "") || catalogIdentifier(image.id);
}

function objectDetailsFor(name, draft, lookup = lookupObject) {
   const details = { ...draft };
   if (!name)
      return { details, status: "No catalog object identified." };
   const key = targetKey(name.replace(/\s+/g, " "));
   try {
      if (!objectCache.has(key))
         objectCache.set(key, lookup(name));
      const result = objectCache.get(key);
      const add = Object.entries(result.details).filter(([field, value]) =>
         field !== "sources" && value && !line(details[field]));
      for (const [field, value] of add)
         details[field] = value;
      const source = result.details.sources;
      if (source && (add.length || !details.sources) && !textValue(details.sources).includes(source))
         details.sources = [details.sources, source].filter(Boolean).join(" · ");
      return { details, status: [result.mainId, result.catalogType, add.length + " fields added"]
         .filter(Boolean).join(" · ") };
   } catch (error) {
      return { details, status: "Search for " + name + " · " + String(error) };
   }
}

function filterBand(name) {
   const key = line(name).normalize("NFKC").toLowerCase()
      .replace(/α/g, "alpha").replace(/β/g, "beta");
   const compact = key.replace(/[^a-z0-9]/g, "");
   if (/^(?:none|nocamfilter|nofilter|unfiltered)$/.test(compact))
      return "unfiltered";
   if (!compact || /^(?:no|clear|osc)$/.test(compact))
      return "";
   if (/\b(?:dual|tri|quad|multi)[\s-]*band\b|\bnarrow[\s-]*band\b/.test(key) ||
       /(?:lenhance|lextreme|lultimate|lsynergy|lpara|sv220|alpt|antliatriband|nbz|nb1|nb2|nb3|nbx)/.test(compact))
      return "narrowband";
   if (/(?:halpha|hbeta|oxygeniii|sulfurii)/.test(compact) ||
       /\b(?:ha|halpha|hbeta|hb|o3|oiii|s2|sii|nii|heii|sho|hoo)(?:\b|[0-9]+(?:\.[0-9]+)?\s*nm)/.test(key))
      return "narrowband";
   if (/^(?:l|r|g|b|rgb|lrgb|lum|luminance|red|green|blue|uvcut|ircut|uvircut)$/.test(compact) ||
       /\bbroad[\s-]*band\b/.test(key) || /(?:optolonglpro|^lpro$|astronomikcls)/.test(compact))
      return "broadband";
   return "";
}

function captureDates(stats) {
   const dates = [...new Set(stats.groups.map(group => group.row[0]).filter(Boolean))].sort();
   if (!dates.length)
      return "";
   const months = ["January", "February", "March", "April", "May", "June",
                   "July", "August", "September", "October", "November", "December"];
   const datesWithParts = dates.map(date => date.split("-").map(Number));
   const [firstYear, firstMonth, firstDay] = datesWithParts[0];
   const [lastYear, lastMonth, lastDay] = datesWithParts[datesWithParts.length - 1];
   const end = months[lastMonth - 1] + " " + lastDay + ", " + lastYear;
   if (dates.length === 1)
      return "on **" + end + "**";
   const start = months[firstMonth - 1] + " " + firstDay;
   if (firstYear === lastYear && firstMonth === lastMonth)
      return "during sessions from **" + start + "–" + lastDay + ", " + lastYear + "**";
   return "during sessions from **" + start + ", " + firstYear + "** to **" + end + "**";
}

function describeObject(target, details) {
   const narrative = textValue(details.notes) || textValue(details.narrative);
   if (narrative || !target)
      return narrative;
   const type = line(details.type);
   const constellation = line(details.constellation);
   const location = constellation ? " in the constellation " + constellation : "";
   let text = "**" + target + "**";
   if (type)
      text += " is " + (/^(?:[aeiou]|H II\b)/i.test(type) ? "an " : "a ") + type + location + ".";
   else if (location)
      text += " lies" + location + ".";
   if (/emission nebula|^H II region/i.test(type))
      text += " Light from ionized gas traces the parts of the cloud exposed to ultraviolet radiation from nearby stars.";
   else if (/reflection nebula/i.test(type))
      text += " The surrounding dust is visible because it scatters light from nearby stars.";
   else if (/dark nebula|dark globule/i.test(type))
      text += " Dense dust absorbs light from the background, making the cloud visible in silhouette.";
   else if (/planetary nebula/i.test(type))
      text += " Its glow comes from gas shed by an ageing star and ionized by the hot remnant at the centre.";
   else if (/supernova remnant/i.test(type))
      text += " Its structure traces the expanding debris of a stellar explosion and its interaction with surrounding gas.";
   else if (/open cluster/i.test(type))
      text += " The cluster brings together stars that formed from the same cloud and now share a region of the Galactic disk.";
   else if (/globular cluster/i.test(type))
      text += " Gravity holds its stars in a compact, roughly spherical concentration toward the core.";
   return text;
}

function makePost(image, stats, target, details, acquisition, asiair, sessions = []) {
   const sections = [];
   const narrative = describeObject(target, details);
   if (narrative)
      sections.push(narrative);

   const objectFacts = [];
   for (const [key, label] of [
      ["distance", "Distance from Earth"], ["angularSize", "Apparent size"],
      ["physicalSize", "Physical size"], ["composition", "Composition and emission"]
   ]) {
      const value = line(details[key]);
      if (value) {
         const context = (key === "angularSize" || key === "physicalSize" || key === "distance") ?
            line(details.sizeContext) : "";
         objectFacts.push("- **" + label + (context ? " (" + context + ")" : "") + ":** " + value);
      }
   }
   if (objectFacts.length)
      sections.push("**About the object**\n\n" + objectFacts.join("\n"));

   const metadata = stats.groups.length ? stats.groups.map(group => group.m) : [image.m];
   const distinct = (key, suffix = "") => {
      const values = [...new Set(metadata.map(m => line(m[key])).filter(Boolean))];
      if (!values.length && key !== "filter" && line(image.m[key]))
         values.push(line(image.m[key]));
      return values.map(value => value + suffix).join(", ");
   };
   const headerFilters = new Set(metadata.map(m => line(m.filter)).filter(Boolean));
   const filterOverride = headerFilters.size > 1 ? "" : line(acquisition.filter);
   const filter = filterOverride || distinct("filter");
   const dates = captureDates(stats);
   if (dates || filter) {
      const start = dates && stats.missingDates ? "Dated frames were captured" : "Captured";
      sections.push([start, dates, filter ? "using **" + filter + "**" : ""].filter(Boolean).join(" ") + ".");
   }
   if (textValue(acquisition.captureNotes))
      sections.push(textValue(acquisition.captureNotes));

   const equipment = [];
   const add = (label, value) => {
      if (value)
         equipment.push("- **" + label + ":** " + value);
   };
   add("Mount", line(acquisition.mount));
   add("Guide scope", line(acquisition.guideScope));
   add("Imaging filter", filter);
   const classified = [...new Set((filterOverride ? [filterOverride] : [...headerFilters]).map(filterBand))];
   const bands = classified.filter(Boolean);
   if (bands.length)
      add("Filter band", bands.join(" and ") + (classified.includes("") ? " (other filters unclassified)" : ""));

   const exposures = new Map();
   for (const group of stats.groups) {
      const [, , duration, iso, binning, gain, cooling] = group.row;
      const label = [
         filterOverride || line(group.filterName), binning ? "binning " + binning + "×" + binning : "",
         gain !== "" ? "gain " + gain : "", iso ? "ISO " + iso : "",
         group.m.offset ? "offset " + line(group.m.offset) : "", cooling !== "" ? cooling + " °C" : ""
      ].filter(Boolean).join(", ");
      const key = JSON.stringify([duration, label]);
      if (!exposures.has(key))
         exposures.set(key, { duration, label, count: 0 });
      exposures.get(key).count += group.count;
   }
   for (const { duration, label, count } of exposures.values())
      add("Sub-exposures", count + " × " + duration + " s" + (label ? ", " + label : ""));
   if (stats.count)
      add("Total integration", formatTime(stats.duration) + " across " + stats.count +
         (stats.count === 1 ? " light frame" : " light frames"));
   add("Dithering", line(acquisition.dithering));
   add("Guide exposures", line(acquisition.guideExposures) || (asiair && asiair.guideExposures.length ?
      asiair.guideExposures.map(value => value + " s").join(", ") + " (PHD2 logged)" : ""));
   if (equipment.length)
      sections.push("**Equipment and acquisition**\n\n" + equipment.join("\n"));
   if (sessions.length) {
      sections.push("**Acquisition sessions**\n\n" + sessions.map(sessionDescription).join("\n\n"));
      if (sessions.some(session => session.weatherSource === "Open-Meteo" && session.weather.length))
         sections.push("Weather estimates from [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).");
   }
   if (!sessions.length && asiair && (asiair.valid || asiair.dropped || asiair.dithers)) {
      const guide = [];
      if (asiair.valid)
         guide.push("PHD2 recorded **" + asiair.total.toFixed(2) + "″ total guiding RMS** (" +
            asiair.ra.toFixed(2) + "″ RA, " + asiair.dec.toFixed(2) + "″ Dec) across " +
            asiair.valid + " samples during " + asiair.coveredLights + " matched light exposures.");
      if (asiair.dropped)
         guide.push("PHD2 logged " + asiair.dropped + " dropped guide frames during the measured exposures.");
      if (asiair.dithers)
         guide.push("ASIAIR logged " + asiair.dithers + " dither events in short gaps between selected lights.");
      sections.push(guide.join(" "));
   }
   if (textValue(acquisition.guidingNotes))
      sections.push(textValue(acquisition.guidingNotes));

   return sections.length ? sections.join("\n\n") + "\n" : "";
}

function logTime(text, offset) {
   const match = /(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?/.exec(text);
   if (!match)
      return NaN;
   const [, year, month, day, hour, minute, second, fraction] = match;
   const stamp = year + "-" + month + "-" + day + "T" + hour + ":" + minute + ":" + second +
      "." + (fraction || "").slice(0, 3).padEnd(3, "0");
   return Date.parse(stamp + offset);
}

function fitsTime(value) {
   const stamp = textValue(value);
   const zone = /Z|[+-]\d{2}:?\d{2}$/i.exec(stamp);
   return logTime(stamp, zone ? zone[0] : "Z");
}

function asioffset(value) {
   const offset = textValue(value).replace(/^UTC/i, "").trim();
   if (offset && !/^(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(offset))
      throw new Error("Specify a time zone such as +01:00, +02:00 or Z. Leave blank for the computer's local time zone.");
   return offset;
}

function captureFileId(path) {
   return basename(path).replace(/\.(?:fit|fits|fts|xisf)$/i, "")
      .replace(/(?:_(?:c|cc|d|r|a|ln))+$/i, "").toLowerCase();
}

function acquisitionMetadata(row, settings) {
   const labels = {
      mount: "mount(?: model| name)?", telescope: "(?:imaging |main )?telescope",
      camera: "main camera|imaging camera", guideCamera: "guide camera",
      guideScope: "guide scope|guide telescope|guide focal length",
      filter: "filter name|imaging filter|filter",
      dithering: "dithering cadence|dither interval|dither every"
   };
   const payload = row.replace(/^\d{4}[/-]\d{2}[/-]\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?\s*/, "")
      .replace(/^\[[^\]]+\]\s*/, "");
   for (const [field, label] of Object.entries(labels)) {
      const match = new RegExp("^(?:" + label + ")\\s*[:=]\\s*(.+)", "i").exec(payload);
      if (match)
         settings[field] = line(match[1]);
   }
}

function readAutorun(content, offset, path) {
   const exposures = [];
   const dithers = [];
   let object = "";
   let light = null;
   let current = null;
   let settings = {};
   for (const row of content.split(/\r?\n/)) {
      acquisitionMetadata(row, settings);
      const time = logTime(row, offset);
      if (!Number.isFinite(time))
         continue;
      const start = /\[(?:Autorun|Plan)\|(?:Begin|Start)\]\s+(.+?)\s+(?:Start|Begin)\s*$/i.exec(row);
      if (start) {
         object = start[1];
         settings = { ...settings };
         light = null;
         current = null;
      }
      const series = /\bshooting\s+\d+\s+(light|dark|bias|flat)\s+frames?\b/i.exec(row);
      if (series)
         light = series[1].toLowerCase() === "light";
      const shot = /\b(?:Exposure|Exposing)\s+([\d.]+)\s*s\s*(?:[,–-]\s*)?(?:image|frame)\s*#?\s*\d+/i.exec(row);
      if (shot) {
         current = { time, duration: Number(shot[1]), object, light, path, failed: false, settings: { ...settings } };
         exposures.push(current);
      }
      const filename = /(?:^|[\\/\s"'])(Light[_-][^\\/"']*?\.(?:fit|fits|fts|xisf))(?=$|[\s"'.,;])/i.exec(row);
      if (current && filename) {
         current.fileId = captureFileId(filename[1]);
         current.light = true;
      }
      if (current && /(?:exposure|shooting|capture).{0,30}(?:fail|abort)|(?:fail|abort).{0,20}(?:exposure|shooting|capture)/i.test(row))
         current.failed = true;
      if (/\[Guide\]\s+Dither(?:\s|$)/i.test(row))
         dithers.push(time);
   }
   return { exposures: exposures.filter(shot => !shot.failed && shot.light !== false), dithers };
}

function readGuideLog(content, offset, path) {
   const blocks = [];
   let block = null;
   let columns = null;
   let settling = false;
   for (const row of content.split(/\r?\n/)) {
      const pixelScale = /\bPixel scale\s*=\s*([\d.]+)/i.exec(row);
      if (pixelScale) {
         if (block) {
            block.scale = positive(pixelScale[1]);
            const focal = /\bFocal length\s*=\s*([\d.]+)\s*mm\b/i.exec(row);
            if (focal && positive(focal[1]))
               block.focal = focal[1];
         }
      }
      if (/^Guiding Begins at\b/i.test(row)) {
         const start = logTime(row, offset);
         block = Number.isFinite(start) ? { start, path, scale: null, samples: [], exposure: null, camera: "" } : null;
         if (block)
            blocks.push(block);
         columns = null;
         settling = false;
      } else if (block && /^Guiding Ends at\b/i.test(row)) {
         block = null;
      } else if (block && /^Focal length\s*=|^Pixel scale\s*=|^Mount\s*=|^Dither\s*=/i.test(row)) {
         const focal = /\bFocal length\s*=\s*([\d.]+)\s*mm\b/i.exec(row);
         const mount = /^Mount\s*=\s*([^,]+)/i.exec(row);
         const axes = /^Dither\s*=\s*(both axes|RA only|RA axis only)/i.exec(row);
         if (focal && positive(focal[1]))
            block.focal = focal[1];
         if (mount && !/on-camera|on camera|simulator|none/i.test(mount[1]))
            block.mount = line(mount[1]);
         if (axes)
            block.axes = axes[1];
      } else if (block && /^Camera\s*=/i.test(row)) {
         block.camera = line(row.slice(row.indexOf("=") + 1).split(",")[0]);
      } else if (block && /^Exposure\s*=\s*[\d.]+\s*ms\b/i.test(row)) {
         block.exposure = Number(row.match(/[\d.]+/)[0]) / 1000;
      } else if (block && /^Frame,Time,/i.test(row)) {
         columns = row.toLowerCase().split(",").map(value => value.trim());
      } else if (block && /^(?:INFO:\s*)?DITHER\b|settling (?:started|begins)|settle begin/i.test(row)) {
         settling = true;
      } else if (block && /settling (?:complete|finished|ended|done|failed)|settle done/i.test(row)) {
         settling = false;
      } else if (block && columns && /^\d+,/.test(row) && !settling) {
         const cells = row.split(",");
         const field = name => cells[columns.indexOf(name)];
         const elapsed = measuredNumber(field("time"));
         if (elapsed === null || elapsed < 0)
            continue;
         const time = block.start + elapsed * 1000;
         if (/\bDROP\b/i.test(field("mount") || "")) {
            block.samples.push({ time, dropped: true });
            continue;
         }
         if (!/\bMount\b/i.test(field("mount") || ""))
            continue;
         const ra = measuredNumber(field("rarawdistance"));
         const dec = measuredNumber(field("decrawdistance"));
         const error = measuredNumber(field("errorcode"));
         if (ra !== null && dec !== null && (error === null || error === 0))
            block.samples.push({ time, ra, dec });
      }
   }
   return blocks;
}

function parseAsiairLogs(sources, offset) {
   const captures = [];
   const guide = [];
   const dithers = new Set();
   for (const { path, content } of sources) {
      if (/^\s*PHD2 version|^Guiding Begins at\b/im.test(content)) {
         guide.push(...readGuideLog(content, offset, path));
      } else {
         const run = readAutorun(content, offset, path);
         captures.push(...run.exposures);
         run.dithers.forEach(time => dithers.add(time));
      }
   }
   captures.sort((a, b) => a.time - b.time);
   return { captures, guide, dithers };
}

function correlateAsiair(frames, sources, offset, target, parsed = null) {
   const { captures, guide, dithers } = parsed || parseAsiairLogs(sources, offset);
   const windows = [];
   const matches = [];
   const cover = new Set();
   const byName = new Map();
   for (const shot of captures) {
      if (!shot.fileId)
         continue;
      if (!byName.has(shot.fileId))
         byName.set(shot.fileId, new Map());
      byName.get(shot.fileId).set(shot.time, shot);
   }
   for (const frame of frames.values()) {
      if (!frame.m || frame.error)
         continue;
      const duration = positive(numeric(frame.m.exposure));
      if (duration === null)
         continue;
      const targetName = frame.m.object || target;
      const targetId = targetKey(catalogIdentifier(targetName) || targetName);
      let start = fitsTime(frame.m.date);
      const named = [...(byName.get(captureFileId(frame.path)) || new Map()).values()]
         .filter(shot => Math.abs(shot.duration - duration) <= 0.6)
         .filter(shot => !Number.isFinite(start) || Math.abs(shot.time - start) <= 60000);
      if (!Number.isFinite(start) && named.length === 1)
         start = named[0].time;
      if (!Number.isFinite(start))
         continue;
      windows.push({ start, end: start + duration * 1000, path: frame.path, targetId,
                     named: named.length === 1 ? named[0] : null });
   }
   windows.sort((a, b) => a.start - b.start);
   let firstCapture = 0;
   const settings = new Map();
   for (const window of windows) {
      while (firstCapture < captures.length && captures[firstCapture].time < window.start - 8000)
         ++firstCapture;
      const candidates = new Map();
      for (let i = firstCapture; i < captures.length && captures[i].time <= window.start + 8000; ++i) {
         const shot = captures[i];
         const shotId = targetKey(catalogIdentifier(shot.object) || shot.object);
         if (window.targetId && shotId && shotId !== window.targetId)
            continue;
         if (shot.light !== true && !(shotId && shotId === window.targetId))
            continue;
         if (Math.abs(shot.duration - (window.end - window.start) / 1000) > 0.6)
            continue;
         candidates.set(shot.time, shot);
      }
      const shot = window.named || (candidates.size === 1 ? candidates.values().next().value : null);
      if (shot) {
         matches.push({ frame: window.path, log: shot.path, start: window.start, settings: shot.settings,
                        method: window.named ? "file name" : "time and duration" });
         for (const [key, value] of Object.entries(shot.settings)) {
            if (!settings.has(key))
               settings.set(key, new Set());
            settings.get(key).add(value);
         }
      }
   }
   const samples = new Map();
   const guideExposures = new Set();
   const guideCameras = new Set();
   const guideFocals = new Set();
   const mounts = new Set();
   const ditherAxes = new Set();
   let overlappingGuide = false;
   for (const block of guide) {
      let i = 0;
      for (const sample of block.samples) {
         while (i < windows.length && windows[i].end < sample.time)
            ++i;
         if (i === windows.length)
            break;
         if (sample.time < windows[i].start)
            continue;
         overlappingGuide = true;
         if (block.exposure)
            guideExposures.add(block.exposure);
         if (block.camera)
            guideCameras.add(block.camera);
         if (block.mount)
            mounts.add(block.mount);
         if (block.focal)
            guideFocals.add(block.focal);
         if (block.axes)
            ditherAxes.add(block.axes);
         if (block.scale === null && !sample.dropped)
            continue;
         cover.add(windows[i].path);
         if (!samples.has(sample.time))
            samples.set(sample.time, { ...sample, scale: block.scale });
      }
   }
   let raSq = 0, decSq = 0, valid = 0, dropped = 0;
   for (const sample of samples.values()) {
      if (sample.dropped) {
         ++dropped;
         continue;
      }
      raSq += (sample.ra * sample.scale) ** 2;
      decSq += (sample.dec * sample.scale) ** 2;
      ++valid;
   }
   const acquisitionDithers = [...dithers].filter(time =>
      windows.some((window, i) => i + 1 < windows.length && time > window.end &&
         time < windows[i + 1].start && windows[i + 1].start - window.end < 180000));
   return {
      matches, overlappingGuide, windowCount: windows.length, coveredLights: cover.size, valid, dropped,
      dithers: acquisitionDithers.length, guideExposures: [...guideExposures], guideCameras: [...guideCameras],
      guideFocals: [...guideFocals], mounts: [...mounts], ditherAxes: [...ditherAxes],
      settings: Object.fromEntries([...settings].map(([key, values]) => [key, [...values].join(", ")])),
      ra: valid ? Math.sqrt(raSq / valid) : null,
      dec: valid ? Math.sqrt(decSq / valid) : null,
      total: valid ? Math.sqrt((raSq + decSq) / valid) : null
   };
}

function asiairLogName(path) {
   return /(?:asiair|autorun|plan|phd2|guidelog).*\.(?:log|txt)$/i.test(basename(path)) &&
      !/debug/i.test(basename(path));
}

function asiairDirectories(folder, locations) {
   if (folder) {
      const children = filesIn(folder, "*", true);
      return uniquePaths([folder, ...children, ...children.flatMap(dir => filesIn(dir, "*", true))]);
   }
   const roots = uniquePaths(locations.filter(Boolean));
   return uniquePaths(roots.flatMap(dir => {
      const isLog = child => /^(?:asiair[ _-]*)?logs?$/i.test(basename(child));
      const children = filesIn(dir, "*", true);
      const deviceFolders = children.filter(child => /^(?:asiair|emmc[ _-]*images|images)$/i.test(basename(child)));
      const logs = [...children.filter(isLog), ...deviceFolders.flatMap(device => filesIn(device, "*", true).filter(isLog))];
      return [dir, ...logs, ...logs.flatMap(log => filesIn(log, "*", true))];
   }));
}

function asiairSources(folder, locations = []) {
   return uniquePaths(asiairDirectories(folder, locations).flatMap(dir =>
      filesIn(dir, "*", false).filter(asiairLogName)));
}

function asiairLocations(image, inputs, workFolder) {
   return uniquePaths([workFolder, ...(image.file ? parentDirectories(directoryOf(image.file), 4) : []),
      ...uniquePaths([...inputs.frames.keys()].slice(0, 40).map(path => directoryOf(path)))
         .flatMap(folder => parentDirectories(folder, 4))
   ].filter(dir => dir && pathKey(dir) !== pathKey(File.homeDirectory)));
}

function asiairReport(folder, offset, inputs, target, locations = []) {
   const sources = asiairSources(folder, locations);
   if (!folder && !sources.length)
      return null;
   const errors = [];
   const files = sources.flatMap(path => {
      try {
         return [{ path, content: File.readTextFile(path) }];
      } catch (error) {
         errors.push(path + " · " + error);
         return [];
      }
   });
   let clock = offset ? "UTC " + offset : "Computer local time zone at the observation dates";
   let parsed = parseAsiairLogs(files, offset);
   let correlation = correlateAsiair(inputs.frames, files, offset, target, parsed);
   if (!offset) {
      const utcParsed = parseAsiairLogs(files, "Z");
      const utc = correlateAsiair(inputs.frames, files, "Z", target, utcParsed);
      if (utc.matches.length > correlation.matches.length ||
          (!utc.matches.length && !correlation.matches.length && utc.coveredLights && !correlation.coveredLights)) {
         clock = "UTC, selected based on light frame matching";
         correlation = utc;
         parsed = utcParsed;
      }
   }
   return { ...correlation, sources, errors, clock, parsed };
}

function parseWeatherCSV(content) {
   const rows = new Map();
   let columns = null;
   let separator = ",";
   const fields = (line, sep) => {
      const values = [];
      let field = "", quoted = false;
      for (let i = 0; i < line.length; ++i) {
         const c = line[i];
         if (c === '"') {
            if (quoted && line[i + 1] === '"') { field += c; ++i; }
            else quoted = !quoted;
         } else if (c === sep && !quoted) { values.push(field.trim()); field = ""; }
         else field += c;
      }
      values.push(field.trim());
      return values;
   };
   for (const raw of content.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      if (!columns) {
         for (const sep of [",", ";", "\t"]) {
            const headers = fields(raw, sep);
            const index = headers.findIndex(h => /^(?:timestamp|time|datetime|date(?:[ _]time)?)(?:\s*\[.*\]|\s*\(.*\))?$/i.test(h));
            if (index < 0 || headers.length < 2) continue;
            const locate = pattern => headers.findIndex(h => pattern.test(h));
            const temperature = locate(/^(?:air )?temperature\b(?!.*(?:soil|dew|fahrenheit|\bK\b))/i);
            const humidity = locate(/relative humidity/i);
            const clouds = locate(/(?:total cloud cover|^cloud cover(?: total)?\s*(?:\[|\(|$))/i);
            const wind = locate(/^wind speed\b(?!.*gust)/i);
            if ([temperature, humidity, clouds, wind].every(i => i < 0)) continue;
            columns = { index, temperature, humidity, clouds, wind,
               windFactor: wind >= 0 && /(?:m\/s|m s-1)/i.test(headers[wind]) ? 3.6 : 1 };
            separator = sep;
            break;
         }
         continue;
      }
      const values = fields(raw, separator);
      let stamp = values[columns.index] || "";
      stamp = stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})$/, "$1-$2-$3T$4:$5:00Z");
      stamp = stamp.replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(Z?)$/, "$1T$2:00$3");
      const time = fitsTime(stamp);
      if (!Number.isFinite(time)) continue;
      const reading = {};
      for (const key of ["temperature", "humidity", "clouds", "wind"]) {
         const value = values[columns[key]];
         if (!value || columns[key] < 0) continue;
         const n = Number(value.replace(",", "."));
         if (!Number.isFinite(n)) continue;
         if (key === "temperature" && (n < -100 || n > 65)) continue;
         if ((key === "humidity" || key === "clouds") && (n < 0 || n > 100)) continue;
         if (key === "wind" && n < 0) continue;
         reading[key] = key === "wind" ? n * columns.windFactor : n;
      }
      if (Object.keys(reading).length) rows.set(time, reading);
   }
   if (!rows.size) throw new Error("No recognised hourly weather data in the CSV.");
   return rows;
}

function loadWeather(path) {
   if (!line(path)) return { rows: new Map(), status: "Weather: no CSV selected" };
   try {
      const rows = parseWeatherCSV(File.readTextFile(path));
      return { rows, status: "meteoblue history+ weather (UTC): " + rows.size + " rows read · " + path };
   } catch (error) {
      return { rows: new Map(), status: "Weather: " + error };
   }
}

function siteCoordinate(value, maximum) {
   const simple = numeric(value);
   if (simple !== null) return Math.abs(simple) <= maximum ? simple : null;
   const parts = /^([+-]?)(\d{1,3})[ :°]+(\d{1,2})[ :′']+(\d{1,2}(?:\.\d+)?)[″" ]*([NSEW])?$/i.exec(textValue(value));
   if (!parts || Number(parts[3]) >= 60 || Number(parts[4]) >= 60) return null;
   const n = Number(parts[2]) + Number(parts[3]) / 60 + Number(parts[4]) / 3600;
   return n <= maximum ? n * (parts[1] === "-" || /[SW]/i.test(parts[5] || "") ? -1 : 1) : null;
}

function siteFromMetadata(metadata) {
   const lat = siteCoordinate(metadata.latitude, 90), lon = siteCoordinate(metadata.longitude, 180);
   return lat === null || lon === null ? null : { lat, lon };
}

function observingSite(image, masters, frames, override) {
   if (line(override)) {
      const parts = override.split(",");
      const location = parts.length === 2 ? siteFromMetadata({ latitude: parts[0], longitude: parts[1] }) : null;
      if (!location) throw new Error("Invalid weather coordinates. Enter latitude and longitude in decimal degrees.");
      return location;
   }
   const sites = [...frames.values()].filter(frame => frame.m).map(frame => siteFromMetadata(frame.m)).filter(Boolean);
   if (!sites.length) sites.push(...[image, ...masters].map(record => siteFromMetadata(record.m)).filter(Boolean));
   if (!sites.length) return null;
   if (sites.some(site => Math.hypot(site.lat - sites[0].lat, site.lon - sites[0].lon) > 0.05))
      throw new Error("Inconsistent observing coordinates; select the weather location.");
   return sites[0];
}

function formatSite(site) {
   return site ? site.lat.toFixed(6) + ", " + site.lon.toFixed(6) : "";
}

function projectSite(image, masters, lightPaths, folder, sampled = new Map(), reader = readFrame) {
   // Sample only the selected acquisition files in the dialog; the full export checks every light.
   const samplePaths = lightPaths.length ? uniquePaths([lightPaths[0], lightPaths[Math.floor(lightPaths.length / 2)], lightPaths[lightPaths.length - 1]]) : [];
   const frames = new Map();
   for (const path of samplePaths) {
      try { frames.set(path, sampled.get(path) || { m: reader(path) }); }
      catch (_) { /* A missing metadata file does not prevent other sources from being used. */ }
   }
   try {
      const site = observingSite(image, masters, frames, "");
      if (site) return { site, source: [...frames.values()].some(frame => frame.m && siteFromMetadata(frame.m)) ? "selected light frames" : "image or master" };
   } catch (error) { return { site: null, source: "", error: String(error) }; }
   if (!folder || !File.directoryExists(folder)) return { site: null, source: "" };
   // If integration metadata was lost, use local light headers solely to recover the observing location.
   const roots = [folder, ...filesIn(folder, "*", true).filter(dir => /^(?:lights?|raw|debayered|calibrated)$/i.test(basename(dir)))];
   const folders = uniquePaths([...roots, ...roots.slice(1).flatMap(dir => filesIn(dir, "*", true)).slice(0, 20)]);
   const candidates = uniquePaths(folders.flatMap(dir => ["*.fit", "*.fits", "*.fts", "*.xisf"].flatMap(mask => filesIn(dir, mask, false))))
      .filter(path => /^light[_. -]/i.test(basename(path)));
   const regional = new Map();
   for (const path of uniquePaths(candidates.length ? [candidates[0], candidates[Math.floor(candidates.length / 2)], candidates[candidates.length - 1]] : [])) {
      try {
         const m = reader(path);
         if (!/bias|offset|flat|dark|master/i.test(m.type)) regional.set(path, { m });
      } catch (_) {}
   }
   try { return { site: observingSite(image, [], regional, ""), source: "light frames in the working folder" }; }
   catch (error) { return { site: null, source: "", error: String(error) }; }
}

const weatherCache = new Map();
function meteoblueWeather(site, key, sessions, download = catalogGet) {
   const rows = new Map();
   const wantedHours = new Set(sessions.flatMap(session => [...session.hours]));
   const hours = [...wantedHours].sort((a,b) => a-b);
   if (!hours.length) return { rows, status: "Weather: exposure timestamps unavailable", source: "meteoblue History API" };
   // Group nearby hours, limiting each billing/download interval to 31 days.
   const ranges = [];
   for (const hour of hours) {
      const last = ranges[ranges.length - 1];
      if (!last || hour - last.end > 48 * 3600000 || hour - last.start > 30 * 86400000)
         ranges.push({ start: hour, end: hour });
      else last.end = hour;
   }
   const failures = [];
   for (const range of ranges) {
      for (const [variable, field] of [["temperature","temperature"],["relativehumidity","humidity"],["totalcloudcover","clouds"],["windspeed","wind"]]) {
         const cacheKey = [site.lat, site.lon, range.start, range.end, variable].join(",");
         try {
            let response = weatherCache.get(cacheKey);
            if (!response) {
               const params = { variable, timeStart: new Date(range.start).toISOString(), timeEnd: new Date(range.end + 3600000).toISOString(),
                  lat: site.lat, lon: site.lon, resolution: "hourly", utc_offset: 0, format: "json", apikey: key };
               const url = "https://my.meteoblue.com/history/point?" + Object.entries(params).map(([k,v]) => k + "=" + encodeURIComponent(v)).join("&");
               response = JSON.parse(download(url));
               if (!response.meta || response.meta.variable !== variable || !Array.isArray(response.time) || !Array.isArray(response.data) ||
                   response.time.length !== response.data.length || Number(response.meta.utc_offset) !== 0)
                  throw new Error("Incompatible weather response");
               weatherCache.set(cacheKey, response);
            }
            const unit = textValue(response.meta.unit).toLowerCase();
            // Validate units before reporting values.
            const factor = field === "wind" && /^(?:m\/s|ms-1|m s-1)$/.test(unit) ? 3.6 : 1;
            if (field === "temperature" && !/^(?:°c|c|celsius)$/.test(unit) ||
                (field === "clouds" || field === "humidity") && unit !== "%" ||
                field === "wind" && !/^(?:m\/s|ms-1|m s-1|km\/h|kmh)$/.test(unit)) throw new Error("Unrecognised weather units");
            for (let i=0; i<response.time.length; ++i) {
               const time = fitsTime(response.time[i]);
               const value = measuredNumber(response.data[i]);
               if (!Number.isFinite(time) || value === null || !wantedHours.has(time)) continue;
               if (field === "temperature" && (value < -100 || value > 65) ||
                   (field === "clouds" || field === "humidity") && (value < 0 || value > 100) || field === "wind" && value < 0) continue;
               if (!rows.has(time)) rows.set(time, {});
               rows.get(time)[field] = value * factor;
            }
         } catch (_) {
            // Never include a URL containing the API key in reports or messages.
            failures.push(variable);
         }
      }
   }
   return { rows, source: "meteoblue History API", status: "meteoblue API weather: " + rows.size + " hours matched" +
      (failures.length ? " | Data unavailable for " + [...new Set(failures)].join(", ") + ". Check the key and History API access." : "") };
}

const openMeteoCache = new Map();
function openMeteoWeather(site, sessions, download = catalogGet) {
   const source = "Open-Meteo";
   const rows = new Map();
   const wanted = new Set(sessions.flatMap(session => [...session.hours]));
   const days = [...new Set([...wanted].map(hour => Math.floor(hour / 86400000) * 86400000))].sort((a,b) => a-b);
   if (!days.length) return { rows, source, status: "Open-Meteo: exposure timestamps unavailable." };
   const ranges = [];
   for (const day of days) {
      const last = ranges[ranges.length - 1];
      if (!last || day - last.end > 86400000 || day - last.start > 30 * 86400000)
         ranges.push({ start: day, end: day });
      else last.end = day;
   }
   const fields = [["temperature_2m", "temperature", "°C"], ["relative_humidity_2m", "humidity", "%"],
      ["cloud_cover", "clouds", "%"], ["wind_speed_10m", "wind", "km/h"]];
   let failures = 0;
   for (const range of ranges) {
      const cacheKey = [site.lat, site.lon, range.start, range.end].join(",");
      try {
         let response = openMeteoCache.get(cacheKey);
         if (!response) {
            const params = { latitude: site.lat, longitude: site.lon,
               start_date: new Date(range.start).toISOString().slice(0,10), end_date: new Date(range.end).toISOString().slice(0,10),
               hourly: fields.map(field => field[0]).join(","), timezone: "GMT", temperature_unit: "celsius", wind_speed_unit: "kmh" };
            const url = "https://archive-api.open-meteo.com/v1/archive?" + Object.entries(params).map(([k,v]) => k + "=" + encodeURIComponent(v)).join("&");
            response = JSON.parse(download(url));
         }
         if (!response.hourly || !response.hourly_units || !Array.isArray(response.hourly.time) || response.utc_offset_seconds !== 0 ||
             fields.some(([key,,unit]) => response.hourly_units[key] !== unit || !Array.isArray(response.hourly[key]) ||
                response.hourly[key].length !== response.hourly.time.length)) throw new Error("Incompatible Open-Meteo response.");
         openMeteoCache.set(cacheKey, response);
         for (let i=0; i<response.hourly.time.length; ++i) {
            const timestamp = textValue(response.hourly.time[i]);
            const hour = Date.parse(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(timestamp) ? timestamp + ":00Z" :
               /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(timestamp) ? timestamp + "Z" : timestamp);
            if (!Number.isFinite(hour) || !wanted.has(hour)) continue;
            const row = {};
            for (const [key, field] of fields) {
               const value = measuredNumber(response.hourly[key][i]);
               if (value === null || field === "temperature" && (value < -100 || value > 65) ||
                   (field === "clouds" || field === "humidity") && (value < 0 || value > 100) || field === "wind" && value < 0) continue;
               row[field] = value;
            }
            if (Object.keys(row).length) rows.set(hour,row);
         }
      } catch (_) { ++failures; }
   }
   return { rows, source, status: "Open-Meteo: " + rows.size + " of " + wanted.size + " hours matched" +
      (failures ? " | Some historical periods are unavailable." : "") };
}

const weatherProviders = [
   ["open-meteo", "Open-Meteo (no API key)"],
   ["meteoblue", "meteoblue History API"],
   ["csv", "meteoblue history+ CSV"],
   ["none", "No weather"]
];

function normalizedWeatherProvider(value) {
   return weatherProviders.some(entry => entry[0] === value) ? value : "open-meteo";
}

function weatherProviderCombo(parent, value) {
   const combo = new ComboBox(parent);
   for (const [,label] of weatherProviders) combo.addItem(label);
   combo.currentItem = weatherProviders.findIndex(entry => entry[0] === normalizedWeatherProvider(value));
   combo.toolTip = "Open-Meteo is free for non-commercial use and does not require an API key. Historical data are model estimates.";
   return combo;
}

function selectedWeatherProvider(combo) {
   return weatherProviders[combo.currentItem][0];
}

function sessionDate(time, offset, fallback) {
   if (!Number.isFinite(time)) return validDate(fallback);
   const d = new Date(time);
   let minutes = -d.getTimezoneOffset();
   if (offset === "Z") minutes = 0;
   else if (offset) minutes = (offset[0] === "-" ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4)));
   return new Date(time + (minutes - 720) * 60000).toISOString().slice(0, 10);
}

function buildSessions(frames, filterIds, offset, asiair, target, weatherRows) {
   const bins = new Map(), dates = new Map();
   const starts = new Map(asiair ? asiair.matches.map(match => [match.frame, match.start]) : []);
   for (const [key, frame] of frames) {
      if (!frame.m || !unitValue(frame.m.exposure, 0.0001, 999999.9999, 4)) continue;
      let start = fitsTime(frame.m.date);
      if (!Number.isFinite(start)) start = starts.get(frame.path);
      const date = sessionDate(start, offset, frame.m.date);
      dates.set(frame.path, date);
      if (!bins.has(date)) bins.set(date, { date, frames: new Map(), hours: new Set(), timed: 0 });
      const bin = bins.get(date);
      bin.frames.set(key, frame);
      if (Number.isFinite(start)) {
         ++bin.timed;
         const end = start + Number(frame.m.exposure) * 1000;
         for (let hour = Math.floor(start / 3600000) * 3600000; hour < end; hour += 3600000)
            bin.hours.add(hour);
      }
   }
   const sessions = [...bins.values()].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
   for (const session of sessions) {
      session.stats = summarize(session.frames, filterIds, dates);
      session.guide = asiair && asiair.parsed ? correlateAsiair(session.frames, [], "", target, asiair.parsed) : null;
      session.weather = [...session.hours].filter(hour => weatherRows.has(hour)).map(hour => weatherRows.get(hour));
   }
   return { sessions, dates };
}

function sessionDescription(session) {
   const lines = ["**" + (session.date ? "Night of " + session.date : "Undated exposures") + "**"];
   const groups = new Map();
   for (const group of session.stats.groups) {
      const label = (group.filterName ? group.filterName + ", " : "") + group.row[2] + " s";
      groups.set(label, (groups.get(label) || 0) + group.count);
   }
   lines.push("- " + [...groups].map(([label, count]) => count + " \u00d7 " + label).join("; "));
   lines.push("- Integration: " + formatTime(session.stats.duration) + " (" + session.stats.count + " light frames)");
   if (session.timed < session.stats.count)
      lines.push("- Exposure time of day available for " + session.timed + " of " + session.stats.count + " lights.");
   const guide = session.guide;
   if (guide && guide.valid)
      lines.push("- Guiding RMS: " + guide.total.toFixed(2) + "\u2033 (RA " + guide.ra.toFixed(2) + "\u2033, Dec " + guide.dec.toFixed(2) + "\u2033; " + guide.valid + " samples across " + guide.coveredLights + " lights)");
   if (guide && guide.dropped) lines.push("- Dropped guide frames: " + guide.dropped);
   if (guide && guide.dithers) lines.push("- Dither events: " + guide.dithers);
   if (session.weather.length) {
      const facts = [];
      for (const [key, label, unit] of [["temperature", "temperature", "\u00b0C"], ["humidity", "relative humidity", "%"], ["clouds", "cloud cover", "%"], ["wind", "wind speed", "km/h"]]) {
         const values = session.weather.map(row => row[key]).filter(Number.isFinite);
         if (!values.length) continue;
         const mean = values.reduce((a, b) => a + b, 0) / values.length;
         facts.push(label + " " + mean.toFixed(1) + " " + unit + (values.length < session.weather.length ? " (" + values.length + " hours)" : ""));
      }
      lines.push("- Weather (" + (session.weatherSource || "meteoblue history+") + ", modelled hourly averages): " + facts.join(", ") + ". Coverage: " + session.weather.length + " of " + session.hours.size + " acquisition hours.");
   }
   return lines.join("\n");
}

function makeReports(image, masters, inputs, stats, subject, details, acquisition, asiair, sessions = [], weatherStatus = "") {
   const target = line(subject) || line(image.m.object);
   const version = [CoreApplication.versionMajor, CoreApplication.versionMinor,
      CoreApplication.versionRelease].join(".") + "-" + CoreApplication.versionRevision;
   const detail = ["Local details · AstroBin Export", "PixInsight " + version, ""];
   const records = new Map([image, ...masters].map(record => [record.id, record]));
   for (const record of records.values()) {
      detail.push("IMAGE " + record.id, record.file || "(unsaved view)", record.dimensions,
                  "");
      if (record.sourceFile && record.sourceFile !== record.file)
         detail.push("XISF source · " + record.sourceFile, "");
      if (record.astrometry)
         detail.push("ASTROMETRIC SOLUTION", record.astrometry.trim(), "");
      detail.push("FITS KEYWORDS");
      for (const k of record.keywords)
         detail.push(line(k.name) + " | " + line(k.value) + " | " + line(k.comment));
      detail.push("", "ACQUISITION METADATA AND COORDINATES", JSON.stringify(record.m, null, 2), "");
   }
   if (line(details.sources)) detail.push("ASTRONOMICAL SOURCES", line(details.sources), "");
   detail.push("ACQUISITION AND GUIDING", JSON.stringify(acquisition || {}, null, 2), "");
   detail.push("SUBFRAME · " + inputs.source, ...inputs.notes);
   if (stats.failures.length)
      detail.push("Light frames excluded from total and CSV · " + stats.failures.length);
   if (stats.missingDates)
      detail.push("Light frames without an acquisition date · " + stats.missingDates);
   const unmapped = [...new Set(stats.groups.filter(group => group.filterName && !group.row[1])
      .map(group => group.filterName))];
   if (unmapped.length)
      detail.push("Filters requiring mapping in AstroBin · " + unmapped.join(", "));
   for (const frame of inputs.frames.values())
      detail.push("", frame.path, frame.error || "", frame.m ? JSON.stringify(frame.m) : "");

   if (asiair) {
      detail.push("", "ASIAIR / PHD2 CORRELATION", asiair.clock,
         "Exposures with valid FITS/XISF timestamps · " + asiair.windowCount,
         "Exposures matched in Autorun/Plan · " + asiair.matches.length,
         "Exposures covered by guide samples · " + asiair.coveredLights,
         "Valid samples · " + asiair.valid, "Discarded PHD2 samples · " + asiair.dropped,
         "Dither events between selected lights · " + asiair.dithers,
         "Files analysed", ...asiair.sources, ...asiair.errors);
      if (asiair.overlappingGuide && !asiair.valid)
         detail.push("Guiding overlaps exposures, but scale or valid samples for RMS in arcseconds are unavailable.");
      for (const match of asiair.matches)
         detail.push(new Date(match.start).toISOString() + " | " + match.frame + " | " + match.log);
   }

   detail.push("", "ACQUISITION SESSIONS (local evening date)", weatherStatus,
      ...sessions.map(sessionDescription));
   const csv = ["date,filter,number,duration,iso,binning,gain,sensorCooling"];
   for (const group of stats.groups) {
      const [date, filter, duration, iso, binning, gain, cooling] = group.row;
      csv.push([date, filter, group.count, duration, iso, binning, gain, cooling].join(","));
   }
   return { post: makePost(image, stats, target, details, acquisition || {}, asiair, sessions), detail: detail.join("\n") + "\n",
            csv: stats.count ? csv.join("\r\n") + "\r\n" : "" };
}

function autoAcquisition(image, inputs, asiair) {
   const metadata = Array.from(inputs.frames.values(), frame => frame.m).filter(Boolean);
   const values = key => [...new Set(metadata.map(record => line(record[key])).filter(Boolean))].join(", ") || line(image.m[key]);
   const settings = asiair ? asiair.settings : {};
   const guideExposure = values("guideExposure") || (asiair ? asiair.guideExposures.join(", ") : "");
   const guideGain = values("guideGain");
   const exposure = guideExposure ? guideExposure + (/^\d+(?:[.,]\d+)?(?:, \d+(?:\.\d+)?)*$/.test(guideExposure) ? " s" : "") : "";
   const dither = [settings.dithering, asiair ? asiair.ditherAxes.join(", ") : ""].filter(Boolean).join(", ");
   return {
      telescope: values("telescope") || settings.telescope || "",
      camera: values("camera") || settings.camera || "",
      filter: values("filter") || settings.filter || "",
      mount: values("mount") || settings.mount || (asiair ? asiair.mounts.join(", ") : ""),
      guideScope: values("guideScope") || settings.guideScope ||
         (asiair ? asiair.guideFocals.map(value => value + " mm focal length").join(", ") : ""),
      guideCamera: values("guideCamera") || settings.guideCamera ||
         (asiair ? asiair.guideCameras.join(", ") : ""),
      control: (asiair && asiair.matches.length) || /ASIAIR/i.test(values("control")) ? "ASIAIR" : "",
      dithering: dither,
      guideExposures: [exposure, guideGain ? "gain " + guideGain : ""].filter(Boolean).join(", ")
   };
}

function prepareReport(view, options) {
   const image = inspectView(view);
   const masters = options.masters.map(path => inspectMaster(path));
   if (!masters.length && options.openRecords && options.openRecords.length)
      masters.push(...options.openRecords);
   const inputs = readInputs(image, masters, options.manual);
   const fallback = findObject(image, masters, inputs.frames, options.subject, openMasterSubject(view));
   const solved = !line(options.subject) && options.autoCatalog !== false ? identifySolvedObject(view, fallback) : { name: "" };
   const name = line(options.subject) || solved.name || fallback;
   const asiair = asiairReport(options.asiairFolder, asioffset(options.asiairOffset), inputs, name,
      asiairLocations({ file: image.sourceFile || image.file }, inputs, options.workingFolder));
   if (asiair) {
      for (const match of asiair.matches) {
         const frame = inputs.frames.get(pathKey(match.frame));
         if (frame && frame.m && !frame.m.filter && match.settings.filter)
            frame.m.filter = match.settings.filter;
      }
   }
   const acquisition = autoAcquisition(image, inputs, asiair);
   return { image, masters, inputs, name, asiair, acquisition };
}

function buildReport(view, options) {
   const { image, masters, inputs, name, asiair, acquisition } = prepareReport(view, options);
   const provider = options.weatherProvider ? normalizedWeatherProvider(options.weatherProvider) :
      line(options.weatherFile) ? "csv" : line(options.weatherKey) ? "meteoblue" : "none";
   let weather = provider === "csv" ? loadWeather(options.weatherFile) : { rows: new Map(), status: "Weather disabled.", source: "" };
   const { sessions, dates } = buildSessions(inputs.frames, options.filterIds,
      asioffset(options.sessionOffset), asiair, name, weather.rows);
   let site = null, siteStatus = "";
   try {
      site = observingSite(image, masters, inputs.frames, options.weatherSite);
      if (!site && options.weatherSiteFallback) site = options.weatherSiteFallback;
      if (!site && options.workingFolder) {
         const fromFolder = projectSite(image, masters, [], options.workingFolder);
         site = fromFolder.site;
         if (fromFolder.error) siteStatus = fromFolder.error;
      }
      if (site) siteStatus = "GPS coordinates detected · " + formatSite(site);
   } catch (error) { siteStatus = String(error); }
   if ((provider === "open-meteo" || provider === "meteoblue") && options.weatherConsent !== true) {
      weather.status = "Online weather requires consent to send the observing location and dates.";
   } else if (provider === "open-meteo") {
      if (site) weather = openMeteoWeather(site, sessions);
      else weather.status = "Open-Meteo: observing coordinates are missing or inconsistent.";
   } else if (provider === "meteoblue") {
      if (line(options.weatherKey) && site) weather = meteoblueWeather(site, line(options.weatherKey), sessions);
      else if (!line(options.weatherKey)) weather.status = "Weather: a meteoblue History API key is required.";
      else weather.status = "Weather: observing coordinates are missing or inconsistent.";
   }
   if (siteStatus) weather.status += " | " + siteStatus;
   for (const session of sessions) {
      session.weather = [...session.hours].filter(hour => weather.rows.has(hour)).map(hour => weather.rows.get(hour));
      session.weatherSource = weather.source || "meteoblue history+";
   }
   if (weather.rows.size)
      weather.status += " | Sessions with matched weather: " + sessions.filter(session => session.weather.length).length;
   const stats = summarize(inputs.frames, options.filterIds, dates);
   const catalog = options.autoCatalog === false ? { details: options.details || {}, status: "" } :
      objectDetailsFor(name, options.details || {});
   const overrides = Object.fromEntries(Object.entries(options.acquisition || {}).filter(([, value]) => line(value)));
   const reports = makeReports(image, masters, inputs, stats, options.subject || name, catalog.details,
      { ...acquisition, ...overrides }, asiair, sessions, weather.status);
   if (catalog.status)
      reports.detail += "\nASTRONOMICAL CATALOG · " + catalog.status + "\n";
   for (const log of options.logs || []) {
      reports.detail += "\n\nWBPP DOCUMENTATION · " + log + "\n";
      try {
         reports.detail += File.readTextFile(log);
      } catch (error) {
         reports.detail += "Cannot read WBPP file: " + error;
      }
   }
   return { reports, image, stats, catalogStatus: catalog.status, asiair, sessions, weatherStatus: weather.status };
}

function exportReport(view, options, output, prepared = null) {
   const result = prepared || buildReport(view, options);
   const { reports, image } = result;
   const stem = image.id.slice(0, 72) + "-AstroBin-" + new Date().toISOString().replace(/[:.]/g, "-");
   let folder = output.replace(/\/$/, "") + "/" + stem;
   for (let n = 2; File.directoryExists(folder) || File.exists(folder); ++n)
      folder = output.replace(/\/$/, "") + "/" + stem + "-" + n;
   File.createDirectory(folder, false);
   File.writeFile(folder + "/Post-AstroBin.txt", ByteArray.stringToUTF8(reports.post));
   File.writeFile(folder + "/Local-Details.txt", ByteArray.stringToUTF8(reports.detail));
   if (reports.csv)
      File.writeFile(folder + "/AstroBin-Acquisitions.csv", ByteArray.stringToUTF8(reports.csv));
   return { ...result, folder };
}

function filesIn(directory, mask, directories) {
   if (!directory || !File.directoryExists(directory))
      return [];
   const finder = new FileFind;
   const paths = [];
   try {
      if (finder.begin(directory.replace(/\/$/, "") + "/" + mask))
         do {
            if (finder.name === "." || finder.name === ".." ||
                (directories ? !finder.isDirectory || finder.isRedirectionPoint : !finder.isFile))
               continue;
            paths.push(File.fullPath(directory + "/" + finder.name));
         } while (finder.next());
   } finally {
      finder.end();
   }
   return paths;
}

function uniquePaths(paths) {
   const seen = new Set();
   return paths.filter(path => {
      const key = pathKey(path);
      if (seen.has(key))
         return false;
      seen.add(key);
      return true;
   });
}

function parentDirectories(directory, levels) {
   const paths = [];
   while (directory && levels-- > 0) {
      paths.push(directory);
      const parent = directoryOf(directory.replace(/\/$/, ""));
      if (!parent || parent === directory || /^[a-z]:$/i.test(parent) || parent === "/")
         break;
      directory = parent;
   }
   return paths;
}

function wbppRoots(directory, allChildren) {
   if (!directory || pathKey(directory) === pathKey(File.homeDirectory))
      return [];
   const conventional = path => File.directoryExists(path + "/master") || File.directoryExists(path + "/logs");
   if (conventional(directory))
      return [directory];
   const nested = filesIn(directory, "*", true).filter(path =>
      (allChildren || /wbpp|weighted.?batch|preprocess/i.test(basename(path))) && conventional(path));
   if (nested.length)
      return nested;
   return filesIn(directory, "*.xisf", false).some(masterName) ? [directory] : [];
}

function targetKey(value) {
   return textValue(value).normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, "");
}

function masterName(path) {
   return /^master[_. -]*light\b|^master[_. -]*light[_-]/i.test(basename(path));
}

function compatibleMasters(candidates, target) {
   if (!target)
      return new Set(candidates.map(entry => entry.target).filter(Boolean)).size <= 1 ? candidates : [];
   const matching = candidates.filter(entry => entry.target === target);
   if (matching.length)
      return matching;
   return candidates.some(entry => entry.target) ? [] : candidates;
}

function chooseMasterVariants(entries) {
   const groups = new Map();
   for (const entry of entries) {
      const stem = basename(entry.path).toLowerCase().replace(/\.xisf$/, "");
      const key = pathKey(directoryOf(entry.path)) + "/" +
         stem.replace(/_autocrop(?=_|$)/g, "").replace(/_drizzle(?:[_-][\d.]+x?)?(?=_|$)/g, "");
      if (!groups.has(key))
         groups.set(key, []);
      groups.get(key).push(entry);
   }
   return [...groups.values()].flatMap(group => {
      const open = group.filter(entry => !ImageWindow.windowByFilePath(entry.path).isNull);
      const candidates = open.length ? open : group;
      const regular = candidates.filter(entry => !/_drizzle/i.test(basename(entry.path)));
      const variants = regular.length ? regular : candidates;
      return [variants.find(entry => !/_autocrop/i.test(basename(entry.path))) || variants[0]];
   });
}

function matchingLogs(root, anchors) {
   const groups = new Map();
   const directory = File.directoryExists(root + "/logs") ? root + "/logs" : root;
   for (const path of filesIn(directory, "*", false)) {
      const name = basename(path);
      const stamp = name.replace(/(?:\.log|_SmartReport\.txt|_ProcessContainer\.xpsm)$/i, "");
      if (stamp === name || !/^\d{4}[-_]?(?:0[1-9]|1[0-2])[-_]?(?:0[1-9]|[12]\d|3[01])/.test(stamp))
         continue;
      if (!groups.has(stamp))
         groups.set(stamp, []);
      groups.get(stamp).push(path);
   }
   const runs = [...groups.values()];
   if (runs.length <= 1)
      return runs.flat().sort();
   const anchorTimes = anchors.filter(path => path && File.exists(path))
      .map(path => new FileInfo(path).lastModified.getTime());
   const nearby = runs.filter(run => {
      const times = run.map(path => new FileInfo(path).lastModified.getTime());
      return anchorTimes.some(time => Math.abs(time - Math.max(...times)) <= 10 * 60 * 1000);
   });
   return nearby.length === 1 ? nearby[0].sort() : [];
}

function relatedOpenSources(view, target, folder) {
   const final = viewMetadata(view);
   const finalCenter = solvedField(view);
   const candidates = [];
   for (const window of ImageWindow.openWindows) {
      const other = window.mainView;
      if (other.id === view.id) continue;
      try {
         const path = sourceFileOf(other);
         const m = viewMetadata(other);
         const isMaster = path && masterName(path) || /^master[\s_-]*light/i.test(m.type);
         const record = inspectView(other, false);
         if (!isMaster && (!record.integration || !record.integration.paths.length)) continue;
         const inputPath = record.integration && record.integration.paths.find(p => File.exists(p));
         const anchor = path && File.exists(path) ? path : inputPath;
         if (folder && (!anchor || !pathKey(anchor).startsWith(pathKey(folder).replace(/\/$/, "") + "/"))) continue;
         const otherTarget = targetKey(catalogName(m.object) || catalogIdentifier(other.id));
         const center = finalCenter && solvedField(other);
         const sameField = center ? skyDistance(finalCenter.center, center.center) <= Math.max(finalCenter.radius, center.radius) : false;
         const sameSize = Math.abs(other.image.width - view.image.width) <= 2 &&
            Math.abs(other.image.height - view.image.height) <= 2;
         const exact = !!target && otherTarget === target;
         const conflict = center && !sameField || target && otherTarget && !exact && !sameField;
         if (conflict) continue;
         candidates.push({ record, path: path && File.exists(path) && /\.xisf$/i.test(path) ? path : "",
            target: otherTarget, exact, sameField, sameSize, anchor });
      } catch (_) { /* A closed or unreadable view cannot provide acquisition evidence. */ }
   }
   const supported = candidates.filter(entry => entry.exact || entry.sameField || entry.sameSize);
   if (supported.length) {
      const exact = supported.filter(entry => entry.exact || entry.sameField);
      return exact.length ? exact : supported;
   }
   // A single integration source in a workspace with no saved target metadata is a useful candidate.
   return !target && !finalCenter && !line(final.object) && candidates.length === 1 ? candidates : [];
}

function detectProject(view, folder, requestedMasters, targetText) {
   const image = inspectView(view, false);
   const targetName = catalogName(targetText) || catalogName(image.m.object) || catalogIdentifier(image.id) || openMasterSubject(view);
   const target = targetKey(targetName);
   const imageDirectory = image.sourceFile ? directoryOf(image.sourceFile) : "";
   const related = requestedMasters === null ? relatedOpenSources(view, target, folder) : [];
   const sourceRecords = [image, ...related.map(entry => entry.record)];
   const referencedDirectories = uniquePaths(sourceRecords.flatMap(record =>
      (record.integration ? record.integration.paths : []).slice(0, 20).map(directoryOf)).filter(Boolean));
   const sourceDirectories = uniquePaths([imageDirectory, ...related.map(entry => entry.anchor ? directoryOf(entry.anchor) : "")].filter(Boolean));
   const search = folder ? [folder] : uniquePaths([
      ...sourceDirectories.flatMap(dir => parentDirectories(dir, 4)),
      ...referencedDirectories.flatMap(dir => parentDirectories(dir, 4)), File.currentWorkingDirectory
   ].filter(Boolean));
   let masters = requestedMasters || [];
   let roots = [];
   // Prefer roots supported by the active image or an associated integration.
   if (folder || !related.length || sourceDirectories.length === 1) {
      for (const directory of search) {
         const found = wbppRoots(directory, folder === directory || imageDirectory === directory);
         if (found.length) { roots = found; break; }
      }
   }
   if (requestedMasters === null) {
      if (image.integration && image.sourceFile && File.exists(image.sourceFile) && masterName(image.sourceFile))
         masters = [image.sourceFile];
      else if (!image.integration) {
         const open = related.filter(entry => entry.path).map(entry => ({ path: entry.path, target: entry.target }));
         const compatibleOpen = compatibleMasters(open, target);
         const diskGroups = (compatibleOpen.length ? [] : roots).map(root => {
            const directories = [root, root + "/master", ...filesIn(root + "/master", "*", true)];
            return uniquePaths(directories.flatMap(directory => filesIn(directory, "*.xisf", false).filter(masterName))).flatMap(path => {
               try { return [{ path, target: targetKey(catalogName(readFrame(path, true).object)) }]; }
               catch (_) { return []; }
            });
         }).map(group => compatibleMasters(group, target)).filter(group => group.length);
         const exactGroups = target ? diskGroups.filter(group => group.some(entry => entry.target === target)) : [];
         const plausible = exactGroups.length ? exactGroups : diskGroups;
         // A restored master URL points directly at the source that was open in the project.
         const available = compatibleOpen.length ? compatibleOpen : plausible.length === 1 ? plausible[0] : [];
         masters = chooseMasterVariants(available).map(entry => entry.path);
      }
   }
   const records = [];
   for (const path of masters) {
      try { records.push(inspectMaster(path, false)); }
      catch (_) { /* A missing or unreadable master is reported during export. */ }
   }
   let openRecords = [];
   if (requestedMasters === null && !masters.length && !image.integration) {
      const integrations = related.map(entry => entry.record).filter(record => record.integration && record.integration.paths.length);
      if (integrations.length === 1) openRecords = integrations;
   }
   const selectedRoots = uniquePaths([...masters, ...sourceRecords.map(record => record.sourceFile).filter(Boolean)].flatMap(path =>
      parentDirectories(directoryOf(path), 4).filter(dir => File.directoryExists(dir + "/logs")).slice(0, 1)));
   const logRoots = selectedRoots.length ? selectedRoots : roots;
   const logs = logRoots.length === 1 ? matchingLogs(logRoots[0], masters.length ? masters : [image.sourceFile]) : [];
   const integration = collectIntegrationInputs(image, records.length ? records : openRecords);
   const lights = uniquePaths(integration.paths);
   const sampled = new Map();
   if (!catalogName(image.m.object) && !objectNames(records.concat(openRecords).map(record => record.m)).length)
      for (const path of lights.slice(0, 8))
         try { sampled.set(path, { m: readFrame(path) }); } catch (_) {}
   const relatedNames = [...new Set(related.map(entry => catalogName(entry.record.m.object) || catalogIdentifier(entry.record.id)).filter(Boolean))];
   const objectName = findObject(image, records.concat(openRecords), sampled, targetText,
      targetName || (relatedNames.length === 1 ? relatedNames[0] : ""));
   const masterDirectories = uniquePaths(masters.map(directoryOf).filter(Boolean));
   const workingFolder = folder || (logRoots.length === 1 ? logRoots[0] : "") || imageDirectory ||
      (masterDirectories.length === 1 ? masterDirectories[0] : "") ||
      (sourceDirectories.length === 1 ? sourceDirectories[0] : "") ||
      (referencedDirectories.length === 1 ? referencedDirectories[0] : "");
   if (openRecords.length) integration.notes.push("Inputs recovered from open integrated view: " + openRecords[0].id);
   const weatherLocation = projectSite(image, records.concat(openRecords), lights, workingFolder, sampled);
   return { masters, logs, lights, objectName, workingFolder, openRecords, weatherLocation, notes: integration.notes };
}

function showMessage(message, icon) {
   new MessageBox(message, title, icon, StdButton_Ok).execute();
}

function copyPostDescription(path, content = null) {
   const text = path ? File.readTextFile(path) : String(content == null ? "" : content);
   const process = new ExternalProcess;
   let data = ByteArray.stringToUTF8(text);
   switch (CoreApplication.platform) {
   case "Windows":
      // clip.exe accepts UTF-16LE with a byte order mark, including Unicode post text.
      data = new ByteArray(2 + text.length * 2);
      data[0] = 255;
      data[1] = 254;
      for (let i=0; i<text.length; ++i) {
         data[2 + 2*i] = text.charCodeAt(i) & 255;
         data[3 + 2*i] = text.charCodeAt(i) >>> 8;
      }
      process.start("clip.exe", []);
      break;
   case "macOS":
      process.start("/usr/bin/pbcopy", []);
      break;
   default:
      process.start("xclip", ["-selection", "clipboard", "-in"]);
      break;
   }
   if (!process.waitForStarted(5000)) throw new Error("Could not start the clipboard utility.");
   process.stdin = data;
   process.closeStandardInput();
   if (!process.waitForFinished(10000) || process.exitCode !== 0)
      throw new Error("Could not copy to the clipboard." + (path ? " The text is available at " + path : ""));
}

function openAstroBin() {
   const url = "https://app.astrobin.com/i/new";
   switch (CoreApplication.platform) {
   case "Windows": return ExternalProcess.startDetached("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
   case "macOS": return ExternalProcess.startDetached("/usr/bin/open", [url]);
   default: return ExternalProcess.startDetached("xdg-open", [url]);
   }
}

class ExportResultDialog extends Dialog {
   constructor(result, summary) {
      super();
      this.windowTitle = title;
      const message = new Label(this);
      message.text = summary.join("\n");
      message.wordWrapping = true;
      const copy = new PushButton(this);
      copy.text = "Copy description";
      const open = new PushButton(this);
      open.text = "Open AstroBin";
      const close = new PushButton(this);
      close.text = "Close";
      const status = new Label(this);
      status.wordWrapping = true;
      status.text = "Paste the description into the new image form.";
      copy.onClick = () => {
         try {
            copyPostDescription(result.folder + "/Post-AstroBin.txt");
            status.text = "Description copied. Paste it into AstroBin (Ctrl+V / Cmd+V).";
         } catch (error) {
            status.text = String(error);
         }
      };
      open.onClick = () => {
         try {
            openAstroBin();
            status.text = "AstroBin opened in the browser.";
         } catch (error) {
            status.text = "Open https://app.astrobin.com/i/new in your browser. " + error;
         }
      };
      close.onClick = () => this.ok();
      close.defaultButton = true;
      const buttons = new HorizontalSizer;
      buttons.spacing = 8;
      buttons.add(copy);
      buttons.add(open);
      buttons.addStretch();
      buttons.add(close);
      this.sizer = new VerticalSizer;
      this.sizer.margin = 12;
      this.sizer.spacing = 10;
      this.sizer.add(message);
      this.sizer.add(status);
      this.sizer.add(buttons);
      this.adjustToContents();
      this.setMinWidth(this.logicalPixelsToPhysical(580));
   }
}

function selectFiles(caption, filters) {
   const dialog = new OpenFileDialog;
   dialog.caption = caption;
   dialog.filters = filters;
   dialog.multipleSelections = true;
   return dialog.execute() ? dialog.filePaths : null;
}

function formRow(dialog, labelText, control) {
   const label = new Label(dialog);
   label.text = labelText;
   label.setMinWidth(dialog.logicalPixelsToPhysical(155));
   const sizer = new HorizontalSizer;
   sizer.spacing = 8;
   sizer.add(label);
   sizer.add(control, 100);
   return sizer;
}

class PostFieldsDialog extends Dialog {
   constructor(title, details, fields, paragraphs, catalogTarget = null) {
      super();
      this.windowTitle = title;
      this.fields = {};
      this.sizer = new VerticalSizer;
      this.sizer.margin = 12;
      this.sizer.spacing = 8;

      for (const [key, label, tip] of fields) {
         const field = new Edit(this);
         field.text = details[key] || "";
         field.toolTip = tip;
         this.fields[key] = field;
         this.sizer.add(formRow(this, label, field));
      }

      for (const [key, label] of paragraphs) {
         const caption = new Label(this);
         caption.text = label;
         this.sizer.add(caption);
         const field = new TextBox(this);
         field.text = details[key] || "";
         field.setMinHeight(this.logicalPixelsToPhysical(75));
         this.fields[key] = field;
         this.sizer.add(field, 100);
      }

      if (catalogTarget !== null && catalogTarget !== undefined) {
         const catalogName = new Edit(this);
         catalogName.text = catalogTarget;
         catalogName.toolTip = "You can replace the post title with a specific catalog identifier.";
         const catalog = new PushButton(this);
         catalog.text = "Search SIMBAD and NED";
         const status = new Label(this);
         this.catalogStatus = status;
         catalog.onClick = () => {
            catalog.enabled = false;
            try {
               const result = lookupObject(catalogName.text);
               let filled = 0;
               for (const [key, value] of Object.entries(result.details)) {
                  const field = this.fields[key];
                  if (key !== "sources" && field && value && !field.text.trim()) {
                     field.text = value;
                     ++filled;
                  }
               }
               const provenance = result.details.sources;
               const existing = this.fields.sources.text.trim();
               if (provenance && (filled || !existing) && !existing.includes(provenance))
                  this.fields.sources.text = existing ? existing + " · " + provenance : provenance;
               status.text = [result.mainId, result.catalogType, filled + " fields populated"]
                  .filter(Boolean).join(" · ");
            } catch (error) {
               showMessage(String(error), StdIcon_Warning);
            } finally {
               catalog.enabled = true;
            }
         };
         const browser = new PushButton(this);
         browser.text = "Open SIMBAD page…";
         browser.onClick = () => Dialog.openBrowser(simbadPage(catalogName.text), "SIMBAD");
         const buttons = new HorizontalSizer;
         buttons.spacing = 8;
         buttons.add(catalog);
         buttons.add(browser);
         buttons.addStretch();
         this.sizer.add(formRow(this, "Catalog name", catalogName));
         this.sizer.add(buttons);
         this.sizer.add(status);
      }

      const apply = new PushButton(this);
      apply.text = "Save details";
      apply.defaultButton = true;
      apply.onClick = () => this.ok();
      const cancel = new PushButton(this);
      cancel.text = "Cancel";
      cancel.onClick = () => this.cancel();
      const buttons = new HorizontalSizer;
      buttons.spacing = 8;
      buttons.addStretch();
      buttons.add(apply);
      buttons.add(cancel);
      this.sizer.add(buttons);
      this.adjustToContents();
      this.setMinWidth(this.logicalPixelsToPhysical(560));
   }

   values() {
      const details = {};
      for (const [key, field] of Object.entries(this.fields))
         details[key] = field.text.trim();
      return details;
   }
}

const preferencesKey = "AstroBinExport/preferences-v1";
const reusablePreferenceFields = ["filterIds", "asiairOffset", "sessionOffset", "weatherProvider"];

const keyProtection = "pjsr-aes256-v1";

function protectWeatherKey(value, password) {
   if (password.length < 12) throw new Error("Choose a passphrase of at least 12 characters.");
   const cipher = new Cipher(CipherAlgorithm.AES256, password);
   const data = ByteArray.stringToUTF8(JSON.stringify({ kind: keyProtection, key: line(value) }));
   const padding = 16 - data.length % 16;
   data.add(padding, padding);
   const encrypted = cipher.encrypt(data).toBase64();
   try {
      if (unlockWeatherKey(encrypted, password) !== line(value)) throw new Error("Key verification failed");
   } catch (_) {
      throw new Error("PixInsight could not verify the saved key. The existing preferences have been preserved. Use a session key instead.");
   }
   return encrypted;
}

function unlockWeatherKey(encrypted, password) {
   try {
      const cipher = new Cipher(CipherAlgorithm.AES256, password);
      const bytes = cipher.decrypt(ByteArray.fromBase64(encrypted));
      const padding = bytes[bytes.length - 1];
      if (padding < 1 || padding > 16 || padding > bytes.length) throw new Error("Invalid padding");
      for (let i=bytes.length-padding; i<bytes.length; ++i) if (bytes[i] !== padding) throw new Error("Invalid padding");
      const result = JSON.parse(new ByteArray(bytes, 0, bytes.length - padding).utf8ToString());
      if (result.kind !== keyProtection || typeof result.key !== "string" || !line(result.key)) throw new Error("Invalid key data");
      return result.key;
   } catch (_) { throw new Error("Incorrect passphrase or damaged saved key."); }
}

function preferenceRecord(key = preferencesKey) {
   try {
      const raw = Settings.read(key, DataType.String);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
   } catch (_) { return {}; }
}

function loadPreferences(key = preferencesKey) {
   const saved = preferenceRecord(key);
   const result = { filterIds: "", asiairOffset: "", sessionOffset: "", weatherProvider: "open-meteo",
      weatherKey: textValue(System.getEnvironmentVariable("METEOBLUE_API_KEY")), weatherConsent: saved.weatherConsent === true,
      protectedWeatherKey: textValue(saved.protectedWeatherKey), keyProtection: textValue(saved.keyProtection) };
   for (const field of reusablePreferenceFields) result[field] = line(saved[field]);
   result.weatherProvider = normalizedWeatherProvider(result.weatherProvider);
   return result;
}

function savePreferences(values, security = {}, key = preferencesKey) {
   const previous = preferenceRecord(key);
   const saved = {};
   readFilterIds(values.filterIds);
   asioffset(values.asiairOffset);
   asioffset(values.sessionOffset);
   for (const field of reusablePreferenceFields) saved[field] = line(values[field]);
   saved.weatherProvider = normalizedWeatherProvider(saved.weatherProvider);
   saved.weatherConsent = values.weatherConsent === true;
   let weatherKey = line(values.weatherKey);
   if (security.remove) weatherKey = "";
   else if (security.store) {
      if (!weatherKey) throw new Error("Enter a meteoblue API key before storing it.");
      if (security.password !== security.confirm) throw new Error("The passphrases do not match.");
      saved.protectedWeatherKey = protectWeatherKey(weatherKey, security.password);
      saved.keyProtection = keyProtection;
   } else if (previous.protectedWeatherKey) {
      saved.protectedWeatherKey = previous.protectedWeatherKey;
      if (previous.keyProtection) saved.keyProtection = previous.keyProtection;
   }
   Settings.write(key, DataType.String, JSON.stringify(saved));
   return { ...saved, weatherKey, protectedWeatherKey: textValue(saved.protectedWeatherKey), keyProtection: textValue(saved.keyProtection) };
}

class UnlockKeyDialog extends Dialog {
   constructor(encrypted) {
      super();
      this.windowTitle = "Unlock meteoblue API key";
      this.key = "";
      const password = new Edit(this);
      password.passwordMode = true;
      const status = new Label(this);
      status.wordWrapping = true;
      status.text = "Enter the passphrase used when saving this key.";
      const unlock = new PushButton(this);
      unlock.text = "Unlock";
      unlock.defaultButton = true;
      unlock.onClick = () => {
         try { this.key = unlockWeatherKey(encrypted, password.text); this.ok(); }
         catch (error) { status.text = String(error); }
      };
      const cancel = new PushButton(this);
      cancel.text = "Cancel";
      cancel.onClick = () => this.cancel();
      const buttons = new HorizontalSizer;
      buttons.spacing = 8;
      buttons.addStretch(); buttons.add(unlock); buttons.add(cancel);
      this.sizer = new VerticalSizer;
      this.sizer.margin = 12; this.sizer.spacing = 8;
      this.sizer.add(formRow(this, "Passphrase", password));
      this.sizer.add(status);
      this.sizer.add(buttons);
      this.adjustToContents();
      this.setMinWidth(this.logicalPixelsToPhysical(430));
   }
}

function instancePreferences(defaults) {
   const values = { ...defaults };
   for (const field of reusablePreferenceFields)
      if (Parameters.has(field)) values[field] = textValue(Parameters.getString(field));
   values.weatherProvider = normalizedWeatherProvider(values.weatherProvider);
   return values;
}

function setInstancePreferences(values) {
   Parameters.clear();
   for (const field of reusablePreferenceFields) Parameters.set(field, line(values[field]));
}

class PreferencesDialog extends Dialog {
   constructor(values) {
      super();
      this.windowTitle = "Preferences · " + title;
      this.saved = null;
      const key = new Edit(this);
      key.passwordMode = true;
      key.text = values.weatherKey;
      const provider = weatherProviderCombo(this, values.weatherProvider);
      const consent = new CheckBox(this);
      consent.text = "Allow online weather requests using GPS and acquisition dates";
      consent.checked = values.weatherConsent === true;
      const filters = new Edit(this);
      filters.text = values.filterIds;
      filters.toolTip = "Name=AstroBin ID; separate filters with commas.";
      const asiair = new Edit(this);
      asiair.text = values.asiairOffset;
      const session = new Edit(this);
      session.text = values.sessionOffset;
      const store = new CheckBox(this);
      store.text = "Store API key using an AES-256 passphrase";
      store.checked = !!values.weatherKey && !values.protectedWeatherKey;
      const password = new Edit(this);
      password.passwordMode = true;
      const confirm = new Edit(this);
      confirm.passwordMode = true;
      const remove = new CheckBox(this);
      remove.text = "Remove stored API key";
      remove.enabled = !!values.protectedWeatherKey;
      const update = () => { password.enabled = confirm.enabled = store.checked && !remove.checked; store.enabled = !remove.checked; };
      store.onCheck = update;
      remove.onCheck = update;
      update();
      const unlock = new PushButton(this);
      unlock.text = "Unlock saved key…";
      unlock.enabled = !!values.protectedWeatherKey && values.keyProtection === keyProtection;
      unlock.onClick = () => {
         const dialog = new UnlockKeyDialog(values.protectedWeatherKey);
         if (dialog.execute()) {
            key.text = dialog.key;
            store.checked = false;
            update();
         }
      };
      const note = new Label(this);
      note.wordWrapping = true;
      note.text = values.protectedWeatherKey && values.keyProtection !== keyProtection ?
         "A legacy Windows-protected key is stored. Enter the original API key and a new passphrase to migrate it." :
         "The encrypted key is stored locally. You can unlock it on demand, or use METEOBLUE_API_KEY for the current session.";
      const status = new Label(this);
      status.wordWrapping = true;
      const save = new PushButton(this);
      save.text = "Save preferences";
      save.defaultButton = true;
      save.onClick = () => {
         try {
            this.saved = savePreferences({ weatherKey: key.text, weatherProvider: selectedWeatherProvider(provider),
               weatherConsent: consent.checked, filterIds: filters.text, asiairOffset: asiair.text, sessionOffset: session.text },
               { store: store.checked && !remove.checked, remove: remove.checked, password: password.text, confirm: confirm.text });
            this.ok();
         } catch (error) { status.text = String(error); }
      };
      const cancel = new PushButton(this);
      cancel.text = "Cancel";
      cancel.onClick = () => this.cancel();
      const buttons = new HorizontalSizer;
      buttons.spacing = 8;
      buttons.addStretch(); buttons.add(save); buttons.add(cancel);
      this.sizer = new VerticalSizer;
      this.sizer.margin = 12; this.sizer.spacing = 8;
      this.sizer.add(formRow(this, "Weather provider", provider));
      this.sizer.add(consent);
      this.sizer.add(formRow(this, "meteoblue API key", key));
      this.sizer.add(unlock);
      this.sizer.add(store);
      this.sizer.add(formRow(this, "New passphrase", password));
      this.sizer.add(formRow(this, "Confirm passphrase", confirm));
      this.sizer.add(remove);
      this.sizer.add(formRow(this, "AstroBin filter IDs", filters));
      this.sizer.add(formRow(this, "ASIAIR log time zone", asiair));
      this.sizer.add(formRow(this, "Session time zone", session));
      this.sizer.add(note);
      this.sizer.add(status);
      this.sizer.add(buttons);
      this.adjustToContents();
      this.setMinWidth(this.logicalPixelsToPhysical(570));
   }
}

function initialTargetView() {
   if (Parameters.isViewTarget && Parameters.targetView && !Parameters.targetView.isNull)
      return Parameters.targetView.window.mainView;
   const active = ImageWindow.activeWindow;
   if (active && !active.isNull) return active.mainView;
   const windows = ImageWindow.openWindows;
   if (windows.length === 1) return windows[0].mainView;
   const visible = windows.filter(window => window.visible && !window.iconic);
   return visible.length === 1 ? visible[0].mainView : null;
}

class ExportDialog extends Dialog {
   constructor(initialView = initialTargetView()) {
      super();
      this.windowTitle = title;
      let savedPreferences = loadPreferences();
      const initialPreferences = instancePreferences(savedPreferences);
      this.masters = [];
      this.openRecords = [];
      this.manual = [];
      this.logs = [];
      const drafts = new Map();
      let draft;
      this.folder = "";
      this.autoFolder = "";
      this.asiairFolder = "";
      this.autoWeatherSite = null;
      this.autoWeatherText = "";
      this.manualFields = new Set();

      const views = new ViewList(this);
      views.getMainViews();
      if (initialView && !initialView.isNull) views.currentView = initialView;
      const subject = new Edit(this);
      subject.toolTip = "Identified from the OpenNGC astrometric field, then metadata. Review and correct the object if needed.";
      const filterIds = new Edit(this);
      filterIds.text = initialPreferences.filterIds;
      filterIds.toolTip = "Optional. Enter filter header names followed by AstroBin IDs, for example Ha=123, OIII=456.";

      const currentOptions = () => ({
         masters: this.masters, openRecords: this.openRecords, manual: this.manual, logs: this.logs, subject: subject.text,
         details: draft.details, acquisition: draft.acquisition, asiairFolder: this.asiairFolder,
         asiairOffset: asiairOffset.text, workingFolder: this.folder || this.autoFolder,
         sessionOffset: sessionOffset.text, weatherFile: weatherFile.text, weatherProvider: selectedWeatherProvider(weatherProvider),
         weatherConsent: weatherConsent.checked,
         weatherKey: weatherKey.text, weatherSite: line(weatherSite.text) !== this.autoWeatherText ? weatherSite.text : "",
         weatherSiteFallback: this.autoWeatherSite
      });

      const objectStatus = new Label(this);
      objectStatus.wordWrapping = true;
      const catalogTimer = new Timer;
      catalogTimer.interval = 0.25;
      catalogTimer.singleShot = true;
      catalogTimer.onTimeout = () => {
         const selected = draft;
         const name = catalogName(subject.text);
         if (!selected || !name)
            return;
         objectStatus.text = "Searching catalogs · " + name;
         const result = objectDetailsFor(name, selected.details);
         if (draft === selected && catalogName(subject.text) === name)
            objectStatus.text = [selected.skyStatus, result.status].filter(Boolean).join(" | ");
      };
      const scheduleCatalog = () => {
         catalogTimer.stop();
         const name = catalogName(subject.text);
         objectStatus.text = [draft && draft.skyStatus, name ? "Object detected · " + name : "Object could not be identified from available metadata."].filter(Boolean).join(" | ");
         if (name)
            catalogTimer.start();
      };
      subject.onEditCompleted = () => { invalidatePreview(); scheduleCatalog(); };

      const objectButton = new PushButton(this);
      objectButton.text = "Object details…";
      objectButton.onClick = () => {
         catalogTimer.stop();
         const name = catalogName(subject.text);
         const automatic = objectDetailsFor(name, draft.details);
         const dialog = new PostFieldsDialog("Object details", automatic.details, objectFields,
            [["notes", "Narrative introduction (multiple paragraphs allowed)"]], name);
         dialog.catalogStatus.text = automatic.status;
         if (!draft.details.notes && describeObject(name, automatic.details)) {
            const generatedDescription = new TextBox(dialog);
            generatedDescription.text = describeObject(name, automatic.details).replace(/^\*\*([^*]+)\*\*/, "$1");
            generatedDescription.readOnly = true;
            generatedDescription.setMinHeight(dialog.logicalPixelsToPhysical(100));
            dialog.sizer.insert(0, generatedDescription);
            dialog.adjustToContents();
         }
         objectStatus.text = automatic.status;
         if (dialog.execute()) {
            const values = dialog.values();
            draft.details = Object.fromEntries(Object.entries(values).filter(([key, value]) =>
               value && (draft.details[key] || value !== automatic.details[key])));
            invalidatePreview();
         }
      };

      const acquisitionButton = new PushButton(this);
      acquisitionButton.text = "Acquisition and guiding…";
      acquisitionButton.onClick = () => {
         let automatic = {};
         try {
            automatic = prepareReport(views.currentView, currentOptions()).acquisition;
         } catch (error) {
            showMessage(String(error), StdIcon_Warning);
         }
         const dialog = new PostFieldsDialog("Acquisition and guiding", { ...automatic, ...draft.acquisition }, acquisitionFields,
            [["captureNotes", "Session notes"],
             ["guidingNotes", "Guiding notes"]]);
         if (dialog.execute()) {
            draft.acquisition = Object.fromEntries(Object.entries(dialog.values()).filter(([key, value]) =>
               value && (draft.acquisition[key] || value !== automatic[key])));
            invalidatePreview();
         }
      };
      const postButtons = new HorizontalSizer;
      postButtons.spacing = 8;
      postButtons.add(objectButton);
      postButtons.add(acquisitionButton);
      postButtons.addStretch();

      const asiairButton = new PushButton(this);
      asiairButton.text = "ASIAIR log folder…";
      const asiairOffset = new Edit(this);
      asiairOffset.text = initialPreferences.asiairOffset;
      asiairOffset.toolTip = "Leave blank for the computer's local time zone at the observation dates; otherwise enter +01:00, +02:00 or Z.";
      asiairButton.onClick = () => {
         const directory = new GetDirectoryDialog;
         directory.caption = "Select the Autorun, Plan and PHD2 log folder";
         directory.initialPath = this.asiairFolder || this.folder || this.autoFolder || File.currentWorkingDirectory;
         if (directory.execute()) {
            this.asiairFolder = directory.directoryPath;
            asiairButton.text = "ASIAIR logs · " + basename(this.asiairFolder);
            asiairButton.toolTip = this.asiairFolder;
            invalidatePreview();
         }
      };
      const sessionOffset = new Edit(this);
      sessionOffset.text = initialPreferences.sessionOffset;
      sessionOffset.toolTip = "Observing-site time zone. Leave blank for the computer's local time zone, or enter +01:00, +02:00 or Z. A night runs from noon to noon.";
      const weatherProvider = weatherProviderCombo(this, initialPreferences.weatherProvider);
      const weatherConsent = new CheckBox(this);
      weatherConsent.text = "Allow online weather: send GPS and dates";
      weatherConsent.checked = initialPreferences.weatherConsent === true;
      weatherConsent.toolTip = "The selected online provider receives the geographic observation coordinates and acquisition dates only when generating the post.";
      const weatherKey = new Edit(this);
      weatherKey.passwordMode = true;
      weatherKey.text = initialPreferences.weatherKey;
      weatherKey.toolTip = savedPreferences.protectedWeatherKey && savedPreferences.keyProtection === keyProtection ?
         "A protected key is stored. Unlock it when generating a meteoblue report, or in Preferences." :
         "Personal key with History API access. Use Preferences to store it with a passphrase.";
      const weatherSite = new Edit(this);
      weatherSite.toolTip = "Geographic observing coordinates (latitude, longitude). Leave blank to obtain them from lights, masters or the image.";
      const weatherFile = new Edit(this);
      weatherFile.toolTip = "Optional hourly meteoblue history+ CSV for the observing site, UTC timestamps, temperature in °C, humidity and clouds in %, wind in km/h or m/s.";
      const weatherButton = new PushButton(this);
      weatherButton.text = "meteoblue CSV…";
      weatherButton.onClick = () => {
         const files = selectFiles("Select hourly meteoblue CSV (UTC)", [["CSV", ".csv"]]);
         if (files && files.length) {
            weatherFile.text = files[0];
            weatherProvider.currentItem = weatherProviders.findIndex(entry => entry[0] === "csv");
            updateWeatherControls();
            invalidatePreview();
         }
      };
      const weatherRow = new HorizontalSizer;
      weatherRow.spacing = 6;
      weatherRow.add(weatherFile, 1);
      weatherRow.add(weatherButton);
      const updateWeatherControls = () => {
         const provider = selectedWeatherProvider(weatherProvider);
         weatherKey.enabled = provider === "meteoblue";
         weatherConsent.enabled = provider === "open-meteo" || provider === "meteoblue";
         weatherFile.enabled = provider === "csv";
         weatherButton.enabled = provider === "csv";
         weatherSite.enabled = provider !== "none" && provider !== "csv";
      };
      const status = new Label(this);
      status.wordWrapping = true;
      const folderButton = new PushButton(this);
      folderButton.text = "Working folder…";
      folderButton.onClick = () => {
         const directory = new GetDirectoryDialog;
         directory.caption = "Select the project or WBPP output folder";
         directory.initialPath = this.folder || this.autoFolder || File.currentWorkingDirectory;
         if (directory.execute()) {
            this.folder = directory.directoryPath;
            folderButton.toolTip = this.folder;
            refresh();
         }
      };
      const refreshButton = new PushButton(this);
      refreshButton.text = "Detect again";
      refreshButton.onClick = () => refresh();
      const discoveryRow = new HorizontalSizer;
      discoveryRow.spacing = 8;
      discoveryRow.add(folderButton);
      discoveryRow.add(refreshButton);
      discoveryRow.addStretch();

      const selectors = {};
      const picker = (labelText, prop, caption, filters) => {
         const sizer = new HorizontalSizer;
         sizer.spacing = 8;
         const button = new PushButton(this);
         button.text = labelText;
         const count = new Label(this);
         const clear = new PushButton(this);
         clear.text = "Clear";
         const auto = new PushButton(this);
         auto.text = "Auto";
         selectors[prop] = (paths, openSources = []) => {
            const edited = this.manualFields.has(prop);
            count.text = openSources.length ? openSources.length + " integrated view (detected)" :
               paths.length + " file" + (paths.length ? edited ? " (manual)" : " (detected)" : "");
            count.toolTip = openSources.length ? openSources.map(record => record.id).join("\n") : paths.slice(0, 15).map(basename).join("\n") +
               (paths.length > 15 ? "\n… and another " + (paths.length - 15) : "");
            clear.enabled = paths.length > 0 || openSources.length > 0;
            auto.enabled = edited;
         };
         const setFiles = paths => {
            this[prop] = paths;
            this.manualFields.add(prop);
            selectors[prop](paths);
            invalidatePreview();
            if (prop === "masters" || prop === "manual")
               refresh();
         };
         button.onClick = () => {
            const paths = selectFiles(caption, filters);
            if (paths)
               setFiles(paths);
         };
         clear.onClick = () => setFiles([]);
         auto.onClick = () => {
            this.manualFields.delete(prop);
            this[prop] = [];
            refresh();
         };
         sizer.add(button);
         sizer.add(count, 100);
         sizer.add(clear);
         sizer.add(auto);
         return sizer;
      };

      const refresh = () => {
         invalidatePreview();
         const view = views.currentView;
         let detected = { masters: [], logs: [], lights: [], objectName: "", openRecords: [] };
         try {
            if (!view.isNull) {
               const source = sourceFileOf(view);
               if (source) this.autoFolder = directoryOf(source);
               detected = detectProject(view, this.folder,
                  this.manualFields.has("masters") ? this.masters : null,
                  draft && line(subject.text) !== draft.autoSubject ? subject.text : "");
            }
            this.autoFolder = detected.workingFolder || this.autoFolder;
            const effectiveFolder = this.folder || this.autoFolder;
            if (!view.isNull) {
               const location = this.manualFields.has("manual") && this.manual.length ?
                  projectSite({ m: viewMetadata(view) }, [], this.manual, effectiveFolder) :
                  detected.weatherLocation || { site: null, source: "" };
               const canUpdate = !line(weatherSite.text) || line(weatherSite.text) === this.autoWeatherText;
               this.autoWeatherSite = location.site;
               this.autoWeatherText = formatSite(location.site);
               if (canUpdate) weatherSite.text = this.autoWeatherText;
               weatherSite.toolTip = location.site ? "GPS detected from " + location.source + ". You can correct the geographic coordinates." :
                  location.error || "Latitude, longitude. Leave blank to detect from lights, masters or folder.";
            }
            folderButton.text = effectiveFolder ? "Folder · " + basename(effectiveFolder) : "Working folder…";
            folderButton.toolTip = effectiveFolder || "Select working folder";
            status.toolTip = detected.notes ? detected.notes.join("\n") : "";
            if (!this.asiairFolder && !view.isNull) {
               const inputPaths = this.manualFields.has("manual") ? this.manual : detected.lights;
               const frames = new Map(inputPaths.map(path => [path, null]));
               const nearby = asiairSources("", asiairLocations({ file: view.window.filePath }, { frames }, this.folder || this.autoFolder));
               asiairButton.text = nearby.length ? "ASIAIR logs · " + nearby.length + " detected" : "ASIAIR log folder…";
               asiairButton.toolTip = nearby.slice(0, 8).map(basename).join("\n");
            }
            status.text = view.isNull ? "Select the final image." :
               effectiveFolder ? "Working folder · " + effectiveFolder :
               "Searching open images and the working folder.";
         } catch (error) {
            const effectiveFolder = this.folder || this.autoFolder;
            folderButton.text = effectiveFolder ? "Folder · " + basename(effectiveFolder) : "Working folder…";
            folderButton.toolTip = effectiveFolder || "Select working folder";
            status.text = "Incomplete search · " + line(error);
            status.toolTip = String(error);
            console.warningln("AstroBin Export · " + String(error));
         }
         if (draft && line(subject.text) === draft.autoSubject) {
            const solved = view.isNull ? { name: "", status: "" } : identifySolvedObject(view, detected.objectName || draft.autoSubject);
            draft.autoSubject = solved.name || detected.objectName || draft.autoSubject;
            draft.skyStatus = solved.status || (!view.isNull && !view.window.hasAstrometricSolution && detected.objectName ?
               "Object from metadata or the associated integrated view" : "");
            subject.text = draft.autoSubject;
            subject.toolTip = draft.skyStatus || "Object from available metadata.";
         }
         if (!this.manualFields.has("masters")) {
            this.masters = detected.masters;
            this.openRecords = detected.openRecords || [];
         } else this.openRecords = [];
         if (!this.manualFields.has("logs"))
            this.logs = detected.logs;
         selectors.masters(this.masters, this.openRecords);
         selectors.logs(this.logs);
         selectors.manual(this.manualFields.has("manual") ? this.manual : detected.lights);
         if (!view.isNull) console.writeln("AstroBin Export · view " + view.id + " · folder " +
            (this.folder || this.autoFolder || "not detected") + " · master " + this.masters.length +
            " · light " + (this.manualFields.has("manual") ? this.manual.length : detected.lights.length) + " · WBPP logs " + this.logs.length);
         if (draft)
            scheduleCatalog();
      };
      const viewSelected = view => {
         this.manualFields.clear();
         this.manual = [];
         this.openRecords = [];
         this.folder = this.autoFolder = this.asiairFolder = "";
         asiairButton.text = "ASIAIR log folder…";
         weatherSite.text = "";
         this.autoWeatherSite = null;
         this.autoWeatherText = "";
         catalogTimer.stop();
         subject.text = view.isNull ? "" : catalogName(viewMetadata(view).object) || catalogIdentifier(view.id) || openMasterSubject(view);
         objectButton.enabled = acquisitionButton.enabled = !view.isNull;
         if (!view.isNull && !drafts.has(view.id))
            drafts.set(view.id, { details: {}, acquisition: {}, autoSubject: "" });
         draft = view.isNull ? null : drafts.get(view.id);
         if (draft)
            draft.autoSubject = line(subject.text);
         else
            objectStatus.text = "";
         refresh();
      };

      const preview = new TextBox(this);
      preview.readOnly = true;
      preview.setMinWidth(this.logicalPixelsToPhysical(360));
      preview.setMinHeight(this.logicalPixelsToPhysical(320));
      const previewStatus = new Label(this);
      previewStatus.wordWrapping = true;
      previewStatus.text = "Generate the post preview, then copy it to the clipboard.";
      let cachedPreview = null;
      const invalidatePreview = () => {
         cachedPreview = null;
         preview.text = "";
         previewStatus.text = "Preview needs updating.";
      };
      const getPreview = (force = false) => {
         const view = views.currentView;
         if (view.isNull) throw new Error("Select the final image.");
         if (selectedWeatherProvider(weatherProvider) === "meteoblue" && weatherConsent.checked && !line(weatherKey.text) &&
             savedPreferences.protectedWeatherKey && savedPreferences.keyProtection === keyProtection) {
            const dialog = new UnlockKeyDialog(savedPreferences.protectedWeatherKey);
            if (dialog.execute()) { weatherKey.text = dialog.key; savedPreferences.weatherKey = dialog.key; }
         }
         const options = { ...currentOptions(), filterIds: readFilterIds(filterIds.text) };
         // The cache belongs to this modal dialog and is refreshed whenever an input changes.
         const signature = JSON.stringify([view.id, options.subject, options.masters, options.manual, options.logs,
            options.openRecords.map(record => [record.id, record.sourceFile]), options.details, options.acquisition,
            options.asiairFolder, options.asiairOffset, options.workingFolder, options.sessionOffset, filterIds.text,
            options.weatherFile, options.weatherProvider, options.weatherConsent, options.weatherKey, options.weatherSite, options.weatherSiteFallback]);
         if (!cachedPreview || cachedPreview.signature !== signature || force) {
            const result = buildReport(view, options);
            cachedPreview = { signature, result };
            preview.text = result.reports.post;
            previewStatus.text = result.stats.count + " light · " + result.sessions.length + " sessions · " + result.weatherStatus;
         }
         return cachedPreview.result;
      };
      const previewButton = new PushButton(this);
      previewButton.text = "Refresh preview";
      previewButton.onClick = () => {
         try {
            previewButton.enabled = false;
            catalogTimer.stop();
            getPreview(true);
         } catch (error) { invalidatePreview(); previewStatus.text = String(error); }
         finally { previewButton.enabled = true; }
      };
      const previewTitle = new Label(this);
      previewTitle.text = "AstroBin post preview";
      const previewPanel = new VerticalSizer;
      previewPanel.spacing = 8;
      previewPanel.add(previewTitle);
      previewPanel.add(preview, 100);
      previewPanel.add(previewStatus);
      previewPanel.add(previewButton);
      const copyButton = new PushButton(this);
      copyButton.text = "Copy AstroBin post";
      copyButton.onClick = () => {
         const view = views.currentView;
         if (view.isNull) { showMessage("Select the final image.", StdIcon_Warning); return; }
         try {
            copyButton.enabled = false;
            catalogTimer.stop();
            const result = getPreview();
            copyPostDescription("", preview.text);
            status.text = "Post copied to the clipboard. " + result.weatherStatus;
         } catch (error) { showMessage(String(error), StdIcon_Error); }
         finally { copyButton.enabled = true; }
      };
      const openButton = new PushButton(this);
      openButton.text = "Open AstroBin";
      openButton.onClick = () => {
         try { openAstroBin(); } catch (error) { showMessage("Open https://app.astrobin.com/i/new. " + error, StdIcon_Warning); }
      };
      const webActions = new HorizontalSizer;
      webActions.spacing = 8;
      webActions.add(copyButton);
      webActions.add(openButton);
      webActions.addStretch();
      const exportButton = new PushButton(this);
      exportButton.text = "Export";
      exportButton.defaultButton = true;
      const applyExport = () => {
         const view = views.currentView;
         if (view.isNull) {
            showMessage("Select the final image.", StdIcon_Warning);
            return;
         }
         try {
            const ids = readFilterIds(filterIds.text);
            const directory = new GetDirectoryDialog;
            directory.caption = "Select the AstroBin report output folder";
            directory.initialPath = this.folder || this.autoFolder || File.currentWorkingDirectory;
            if (!directory.execute())
               return;
            exportButton.enabled = false;
            catalogTimer.stop();
            const result = exportReport(view, { ...currentOptions(), filterIds: ids }, directory.directoryPath, getPreview());
            const summary = ["Report saved in", result.folder, "",
               "Light frames exported to CSV: " + result.stats.count,
               "Excluded light frames: " + result.stats.failures.length,
               "Sessions: " + result.sessions.length,
               result.weatherStatus,
               "Catalog: " + result.catalogStatus];
            if (result.asiair)
               summary.push("ASIAIR/PHD2 logs read: " + result.asiair.sources.length,
                            "Lights matched to acquisition logs: " + result.asiair.matches.length,
                            "Lights with guiding samples: " + result.asiair.coveredLights);
            new ExportResultDialog(result, summary).execute();
            this.ok();
         } catch (error) {
            showMessage(String(error), StdIcon_Error);
         } finally {
            exportButton.enabled = true;
         }
      };
      exportButton.onClick = applyExport;
      const cancel = new PushButton(this);
      cancel.text = "Cancel";
      cancel.onClick = () => {
         catalogTimer.stop();
         this.cancel();
      };
      const preferenceValues = () => ({ ...savedPreferences, weatherKey: weatherKey.text, weatherConsent: weatherConsent.checked, weatherProvider: selectedWeatherProvider(weatherProvider), filterIds: filterIds.text,
         asiairOffset: asiairOffset.text, sessionOffset: sessionOffset.text });
      const usePreferences = values => {
         weatherKey.text = values.weatherKey;
         weatherConsent.checked = values.weatherConsent === true;
         weatherProvider.currentItem = weatherProviders.findIndex(entry => entry[0] === normalizedWeatherProvider(values.weatherProvider));
         updateWeatherControls();
         invalidatePreview();
         filterIds.text = values.filterIds;
         asiairOffset.text = values.asiairOffset;
         sessionOffset.text = values.sessionOffset;
      };
      const instance = new ToolButton(this);
      instance.icon = this.scaledResource(":/process-interface/new-instance.png");
      instance.setScaledFixedSize(24, 24);
      instance.toolTip = "New instance: drag the triangle onto a view or the workspace. Credentials remain in local preferences.";
      instance.onMousePress = () => {
         try {
            const values = preferenceValues();
            readFilterIds(values.filterIds);
            asioffset(values.asiairOffset);
            asioffset(values.sessionOffset);
            setInstancePreferences(values);
            instance.hasFocus = true;
            instance.pushed = false;
            this.newInstance();
         } catch (error) { showMessage(String(error), StdIcon_Warning); }
      };
      const apply = new ToolButton(this);
      apply.icon = this.scaledResource(":/process-interface/apply.png");
      apply.setScaledFixedSize(24, 24);
      apply.toolTip = "Apply to the selected view and export the report";
      apply.onClick = applyExport;
      const preferences = new ToolButton(this);
      preferences.icon = this.scaledResource(":/process-interface/edit-preferences.png");
      preferences.setScaledFixedSize(24, 24);
      preferences.toolTip = "Preferences: save API key, filter IDs and time zones";
      preferences.onClick = () => {
         const dialog = new PreferencesDialog(preferenceValues());
         if (dialog.execute() && dialog.saved) {
            savedPreferences = dialog.saved;
            usePreferences(savedPreferences);
            status.text = "Preferences saved.";
         }
      };
      const reset = new ToolButton(this);
      reset.icon = this.scaledResource(":/process-interface/reset.png");
      reset.setScaledFixedSize(24, 24);
      reset.toolTip = "Reset view-specific inputs and restore saved preferences";
      reset.onClick = () => {
         const view = views.currentView;
         if (!view.isNull) drafts.delete(view.id);
         weatherFile.text = "";
         usePreferences(savedPreferences);
         viewSelected(view);
      };
      this.instanceButton = instance;
      this.applyButton = apply;
      this.preferencesButton = preferences;
      this.resetButton = reset;
      this.preferenceValues = preferenceValues;
      const actions = new HorizontalSizer;
      actions.spacing = 6;
      actions.add(instance);
      actions.add(apply);
      actions.addStretch();
      actions.add(exportButton);
      actions.add(cancel);
      actions.add(preferences);
      actions.add(reset);

      const form = new VerticalSizer;
      form.spacing = 8;
      form.add(formRow(this, "Final image", views));
      form.add(formRow(this, "Object (optional)", subject));
      form.add(objectStatus);
      form.add(postButtons);
      form.add(webActions);
      form.add(discoveryRow);
      form.add(status);
      form.add(picker("Select XISF masters…", "masters", "Master lights used in processing",
                            [["Master XISF", ".xisf"]]));
      form.add(picker("Select used light frames…", "manual", "Only light frames actually used", imageFilters));
      form.add(picker("Attach WBPP logs…", "logs", "WBPP logs or ProcessContainers for the local report",
                            [["Logs and ProcessContainers", ".log", ".txt", ".xpsm"]]));
      form.add(formRow(this, "", asiairButton));
      form.add(formRow(this, "ASIAIR log time zone", asiairOffset));
      form.add(formRow(this, "Session time zone", sessionOffset));
      form.add(formRow(this, "Weather provider", weatherProvider));
      form.add(weatherConsent);
      form.add(formRow(this, "meteoblue API key", weatherKey));
      form.add(formRow(this, "Weather site (lat, lon)", weatherSite));
      form.add(formRow(this, "Weather CSV (optional)", weatherRow));
      form.add(formRow(this, "AstroBin filter IDs", filterIds));
      const content = new HorizontalSizer;
      content.spacing = 12;
      content.add(form);
      content.add(previewPanel, 100);
      this.sizer = new VerticalSizer;
      this.sizer.margin = 12;
      this.sizer.spacing = 8;
      this.sizer.add(content, 100);
      this.sizer.add(actions);
      this.preview = preview;
      this.previewButton = previewButton;
      this.weatherProviderControl = weatherProvider;
      this.adjustToContents();
      this.setMinWidth(this.logicalPixelsToPhysical(940));
      for (const edit of [subject, filterIds, asiairOffset, sessionOffset, weatherKey, weatherSite, weatherFile])
         edit.onTextUpdated = () => invalidatePreview();
      weatherProvider.onItemSelected = () => { updateWeatherControls(); invalidatePreview(); };
      weatherConsent.onCheck = () => invalidatePreview();
      updateWeatherControls();
      views.onViewSelected = viewSelected;
      viewSelected(views.currentView);
   }
}

new ExportDialog(initialTargetView()).execute();
})();
