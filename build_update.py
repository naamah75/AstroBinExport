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
    parser.add_argument("--signed", action="store_true", help="Include the .xsgn created by PixInsight CodeSign; sign the XRI after building.")
    args = parser.parse_args()
    release_date = datetime.strptime(args.date, "%Y%m%d")
    if release_date.strftime("%Y%m%d") != args.date:
        parser.error("Use a valid YYYYMMDD release date.")

    source = (ROOT / SCRIPT).read_bytes()
    version = re.search(rb'^#define VERSION "([0-9]+\.[0-9]+\.[0-9]+)"$', source, re.MULTILINE)
    if version is None:
        raise ValueError("Script version is missing.")
    version = version.group(1).decode("ascii")

    members = [(SCRIPT, SCRIPT), (ICON, ICON),
               (Path("LICENSE"), SCRIPT.parent / "LICENSE")]
    if args.signed:
        signature = SCRIPT.with_suffix(".xsgn")
        if not (ROOT / signature).is_file():
            parser.error("Sign the script with PixInsight CodeSign before using --signed.")
        members.append((signature, signature))

    UPDATES.mkdir(exist_ok=True)
    package = UPDATES / f"AstroBinExport-{version}.zip"
    with ZipFile(package, "w") as archive:
        for source_path, archive_path in members:
            member = ZipInfo(archive_path.as_posix(), date_time=(2020, 1, 1, 0, 0, 0))
            member.compress_type = ZIP_DEFLATED
            member.external_attr = 0o644 << 16
            archive.writestr(member, (ROOT / source_path).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)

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
