"""Independent optical calculations. Run library.py first to check source provenance."""
import argparse
import csv
from importlib.metadata import version
import io
import json
from pathlib import Path
import subprocess

import numpy as np
import tmm
from scipy.optimize import minimize_scalar

ROOT=Path(__file__).resolve().parent.parent
EX=ROOT/"examples"
prefix="export const catalog = "
records=json.loads((ROOT/"src"/"catalog.mjs").read_text(encoding="utf8").split(prefix,1)[1])
catalog={rec["key"]:rec["model"] for rec in records}
constants={"air":1,"glass":1.52,"prism":1.515}
peaks={}


def cli(*args):
    return subprocess.run(["node","cli.mjs",*map(str,args)],cwd=ROOT,check=True,
                          encoding="utf8",capture_output=True).stdout


def dump(obj,path):
    document=json.dumps(obj,indent=2,ensure_ascii=False,allow_nan=False)+"\n"
    if path:
        path.write_text(document,encoding="utf8",newline="\n")
    print(document)


def check(label,a,b,limit=2e-10):
    a,b=np.asarray(a),np.asarray(b)
    if a.shape!=b.shape:
        raise ValueError((label,a.shape,b.shape))
    error=float(np.max(abs(a-b)))
    if not np.isfinite(error) or error>limit:
        raise ValueError((label,error,limit))
    peaks[label]=max(peaks.get(label,0),error)


def index(key,w):
    if key in constants:
        return np.full(np.shape(w),constants[key],dtype=complex)
    m=catalog[key]
    if m["type"]=="table":
        grid,n,k=np.asarray(m["data"]).T
        if np.min(w)<grid[0] or np.max(w)>grid[-1]:
            raise ValueError(key)
        return np.interp(w,grid,n)+1j*np.interp(w,grid,k)
    x=(w*1e-3)**2
    a=m["coefficients"]
    if m["type"]=="cauchy":
        return a[0]+a[1]/x+a[2]/x**2
    if m["type"]!="sellmeier":
        raise ValueError(m["type"])
    return np.sqrt(1+a[0]+sum(B*x/(x-C) for B,C in zip(a[1::2],a[2::2])))


def sweeps():
    examples=json.loads(cli("examples"))
    rows=[]
    total=0
    for example in examples:
        path=EX/(example["id"]+".json")
        project=json.loads(path.read_text(encoding="utf8"))
        optics=project["sweep"]
        angle=np.deg2rad(optics["angleDeg"])
        data=np.genfromtxt(io.StringIO(cli("spectrum",path)),delimiter=",",names=True)
        wave=data["wavelengthNm"]
        check("wavelength",wave,np.linspace(optics["startNm"],optics["stopNm"],optics["points"]))
        d=[np.inf,*[l["thicknessNm"] for l in project["layers"]],np.inf]
        names=[project["incident"],*[l["material"] for l in project["layers"]],project["substrate"]]
        n=np.array([index(key,wave) for key in names]).T
        per_case=0
        for pol in ("s","p"):
            reference=[tmm.coh_tmm(pol,idx,d,angle,w) for idx,w in zip(n,wave)]
            for name in ("r","t","R","T"):
                col=name+pol
                got=data[col] if name in ("R","T") else data[col+"Re"]+1j*data[col+"Im"]
                expected=np.array([r[name] for r in reference])
                check(name,got,expected)
                per_case=max(per_case,float(np.max(abs(got-expected))))
            check("A",data["A"+pol],np.array([1-r["R"]-r["T"] for r in reference]))
            total+=len(wave)
        rows.append({"example":example["id"],"samples":len(wave),"maxDifference":per_case})
    return {"polarizedPoints":total,"sweeps":rows}


def local():
    positions=0
    for name,wl,deg in [("splitter",550,45),("arc",625,57),("detector",605,0),("sensor",633,72),
                        ("gaas",770,5),("cavity",1550,0),("mirror",1095,23)]:
        path=EX/(name+".json")
        project=json.loads(path.read_text(encoding="utf8"))
        d=np.array([np.inf,*[l["thicknessNm"] for l in project["layers"]],np.inf])
        media=[project["incident"],*[l["material"] for l in project["layers"]],project["substrate"]]
        n=np.array([index(key,float(wl)) for key in media])
        angle=np.deg2rad(deg)
        out=json.loads(cli("point",path,wl,deg))
        for pol in ("s","p"):
            m=tmm.coh_tmm(pol,n,d,angle,wl)
            check("layerAbsorption",out[pol]["layers"],tmm.absorp_in_each_layer(m)[1:-1])
            for i,row in enumerate(out[pol]["gradient"]):
                def calc(step):
                    dd=d.copy()
                    dd[i+1]+=step
                    return tmm.coh_tmm(pol,n,dd,angle,wl)
                step=1e-4
                a,b=calc(step),calc(-step)
                for key in ["R","T","r","t"]:
                    diff=(a[key]-b[key])/(2*step)
                    value=row[key] if key in ["R","T"] else complex(*row[key])
                    check("thicknessDerivative",value,diff,4e-8)
        if project["sweep"]["angleDeg"]!=deg:
            continue
        obs=json.loads(cli("field",path,wl,17))
        pol=project["sweep"]["polarization"]
        both={p:tmm.coh_tmm(p,n,d,angle,wl) for p in (("s","p") if pol=="mean" else [pol])}
        for x in obs["rows"]:
            q=[tmm.position_resolved(x["layer"],x["localNm"],r) for r in both.values()]
            check("fieldIntensity",x["intensity"],np.mean([sum(abs(v[k])**2 for k in ("Ex","Ey","Ez")) for v in q]),2e-8)
            check("flux",x["flux"],np.mean([v["poyn"] for v in q]))
            check("absorptionPerNm",x["absorptionPerNm"],np.mean([v["absor"] for v in q]))
            positions+=1
    return positions


def window():
    path=EX/"window.json"
    data=np.genfromtxt(io.StringIO(cli("window",path,1,1)),delimiter=",",names=True)
    thickness=json.loads(path.read_text(encoding="utf8"))["layers"][0]["thicknessNm"]
    for row in data:
        wl=row["wavelengthNm"]
        ref=tmm.inc_tmm("s",[1,index("fluoride",wl),1.52,1],[np.inf,thickness,1e6,np.inf],
                        ["i","c","i","i"],0,wl)
        for key in ("R","T"):
            check("incoherentWindow",row[key],ref[key])
    return len(data)


def sensor():
    wl=633
    data=json.loads(cli("sensor",EX/"sensor.json",wl,66,79,521,.005))
    for label,dn in [("baseline",0),("shifted",.005)]:
        def reflect(theta):
            return tmm.coh_tmm("p",[1.515,index("gold",wl),index("water",wl)+dn],
                               [np.inf,48,np.inf],np.deg2rad(theta),wl)["R"]
        opt=minimize_scalar(reflect,bounds=(68,76),method="bounded",options={"xatol":1e-11})
        check("dipAngleDeg",data[label]["angleDeg"],opt.x,2e-6)
        check("dipReflectance",data[label]["reflectance"],opt.fun,2e-10)
    return {k:data[k] for k in ["shiftDeg","sensitivityDegPerRIU"]}


def photocurrent():
    path=EX/"detector.json"
    from scipy.constants import h,c,k,e
    wl=np.linspace(400,1100,351)
    light=(wl*1e-9)**-5/np.expm1(h*c/(wl*1e-9*k*5778))
    light*=1000/np.trapezoid(light,wl)
    ns=np.array([index(key,wl) for key in ["air","nitride","silicon","silver","glass"]]).T
    active=[]
    for n,x in zip(ns,wl):
        model=tmm.coh_tmm("s",n,[np.inf,72,1350,120,np.inf],0,x)
        active.append(tmm.absorp_in_each_layer(model)[2])
    value=np.trapezoid(active*light*.85*e*wl*1e-9/(h*c),wl)/10
    report=json.loads(cli("detector",path,EX/"light.json"))
    check("currentMAcm2",report["currentMAcm2"],value)
    return float(value)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    summary={"numpy":np.__version__,"tmm":version("tmm"),"scipy":version("scipy"),
             **sweeps(),"fieldLocations":local(),"windowSamples":window(),"sensor":sensor(),
             "simulatedCurrentMAcm2":photocurrent(),"maxDifference":peaks}
    dump(summary,args.output)
