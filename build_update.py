"""Build the PixInsight update package from the release script."""
from argparse import ArgumentParser
from datetime import datetime, timezone
from hashlib import sha1
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SCRIPT = Path("src/scripts/AstroBinExport/AstroBinExport.js")
ICON = SCRIPT.with_suffix(".svg")
UPDATES = ROOT / "updates"


def main() -> None:
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--date", default=datetime.now(timezone.utc).strftime("%Y%m%d"))
    args = parser.parse_args()
    release_date = datetime.strptime(args.date, "%Y%m%d")
    if release_date.strftime("%Y%m%d") != args.date:
        parser.error("Use a valid YYYYMMDD release date.")

    source = (ROOT / SCRIPT).read_bytes()
    version = re.search(rb'^#define VERSION "([0-9]+\.[0-9]+\.[0-9]+)"$', source, re.MULTILINE)
    if version is None:
        raise ValueError("Script version is missing.")
    version = version.group(1).decode("ascii")

    UPDATES.mkdir(exist_ok=True)
    package = UPDATES / f"AstroBinExport-{version}.zip"
    member = ZipInfo(SCRIPT.as_posix(), date_time=(2020, 1, 1, 0, 0, 0))
    member.compress_type = ZIP_DEFLATED
    member.external_attr = 0o644 << 16
    with ZipFile(package, "w") as archive:
        archive.writestr(member, source, compress_type=ZIP_DEFLATED, compresslevel=9)
        icon = ZipInfo(ICON.as_posix(), date_time=(2020, 1, 1, 0, 0, 0))
        icon.compress_type = ZIP_DEFLATED
        icon.external_attr = 0o644 << 16
        archive.writestr(icon, (ROOT / ICON).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)

    xri = ET.Element("xri", {"version": "1.0"})
    platform = ET.SubElement(xri, "platform", {"os": "all", "arch": "noarch", "version": "1.9.6:1.9.6"})
    item = ET.SubElement(platform, "package", {
        "fileName": package.name,
        "sha1": sha1(package.read_bytes()).hexdigest(),
        "type": "script",
        "releaseDate": args.date,
    })
    ET.SubElement(item, "title").text = f"AstroBin Export {version}"
    ET.SubElement(item, "description").text = "Astronomical object, acquisition and guiding reports for AstroBin."
    ET.indent(xri, space="  ")
    ET.ElementTree(xri).write(UPDATES / "updates.xri", encoding="utf-8", xml_declaration=True)

    print(package.relative_to(ROOT))
    print("SHA-1:", item.attrib["sha1"])


if __name__ == "__main__":
    main()
