"""Bundle the same original 72px Twemoji as dc-lang-intellij for offline use."""
import base64
import json
import re
from pathlib import Path
from zipfile import ZipFile

Path("target").mkdir(exist_ok=True)
with ZipFile("../dc-lang-intellij/src/main/twemoji-17.0.3.zip") as archive:
    images = {
        file.stem: base64.b64encode(archive.read(str(file))).decode("ascii")
        for file in map(Path, archive.namelist())
        if re.fullmatch(r"[a-f0-9-]+\.png", str(file))
    }
    Path("target/Twemoji-LICENSE.txt").write_bytes(
        b"Twemoji 17.0.3 by Twitter and contributors, CC BY 4.0, unchanged.\n"
        b"https://github.com/jdecked/twemoji/tree/v17.0.3\n"
        b"https://creativecommons.org/licenses/by/4.0/\n\n"
        + archive.read("LICENSE-GRAPHICS")
    )
    Path("target/twemoji.json").write_text(json.dumps(images, separators=(",", ":")))
