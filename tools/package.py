"""Package only approved files, with timestamps and checksums fixed by content."""
from hashlib import sha256
from pathlib import Path
import json
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT=Path(__file__).resolve().parents[1]
PROJECTS=("arc","cavity","detector","edge","edge-search","edge-refine","edge-drift","edge-all","edge-guarded","gaas","mirror",
          "oxide","sensor","splitter","thin-oxide","window")
SETTINGS=("angle-change","drift","film-change","guardbands","light","process","process-fine","refine","relative","search")
SIGNALS=("bias","counts","custom-index","led","measurement")


def bundle(folder):
    version=json.loads((ROOT/"package.json").read_text("utf8"))["version"]
    name=f"LumaStack-{version}-offline.zip"
    items={"LumaStack.html":"docs/index.html","START.txt":"docs/offline.txt",
           "materials.md":"docs/materials.md","manual.md":"docs/manual.md","methods.md":"docs/methods.md"}
    for ids,ext in [(PROJECTS+SETTINGS,"json"),(SIGNALS,"csv")]:
        for stem in ids:
            path=f"examples/{stem}.{ext}"
            items[path]=path
    data={key:(ROOT/path).read_bytes().replace(b"\r\n",b"\n") for key,path in items.items()}
    for stem in PROJECTS:
        assert json.loads(data[f"examples/{stem}.json"])["format"]=="lumastack.project.v1"
    data["SHA256SUMS.txt"]="".join(f"{sha256(content).hexdigest()}  {key}\n" for key,content in data.items()).encode()
    folder.mkdir(parents=True,exist_ok=True)
    archive=folder/name
    with ZipFile(archive,"x") as z:
        for key,content in data.items():
            entry=ZipInfo(key,date_time=(2026,12,21,0,0,0))
            entry.create_system=3
            entry.external_attr=0o100644<<16
            z.writestr(entry,content,compress_type=ZIP_DEFLATED,compresslevel=9)
    with ZipFile(archive) as z:
        if z.namelist()!=list(data) or z.testzip() or any(z.read(k)!=v for k,v in data.items()):
            raise ValueError("Archive content mismatch")
    print(name,len(data),"files",archive.stat().st_size,"bytes")
    print("SHA-256",sha256(archive.read_bytes()).hexdigest())


if __name__=="__main__":
    if len(sys.argv)!=2:
        raise SystemExit("Usage: python tools/package.py OUTPUT_DIRECTORY")
    bundle(Path(sys.argv[1]))
